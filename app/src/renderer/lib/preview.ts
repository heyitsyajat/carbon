import DOMPurify from 'dompurify';
import { marked } from 'marked';
import katex from 'katex';
import markedFootnote from 'marked-footnote';
import 'katex/dist/katex.min.css';
import {
  parseFrontmatter,
  slugifyHeading,
} from '@shared/markdown';
import { parseCalloutHeader } from '@shared/callouts';
import { parseNoteLinks } from '@shared/links';

/* -------------------------------------------------------------------------- */
/* KaTeX math                                                                 */
/* -------------------------------------------------------------------------- */

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
      output: 'htmlAndMathml',
    });
  } catch {
    return `<code class="math-error">${escapeHtml(tex)}</code>`;
  }
}

/* -------------------------------------------------------------------------- */
/* KaTeX math                                                                 */
/* -------------------------------------------------------------------------- */

const mathBlock = {
  name: 'mathBlock',
  level: 'block' as const,
  start(src: string) {
    return src.indexOf('$$');
  },
  tokenizer(src: string) {
    const match = /^\$\$([\s\S]+?)\$\$/.exec(src);
    if (match?.[1]) return { type: 'mathBlock', raw: match[0], text: match[1].trim() };
    return undefined;
  },
  renderer(token: { text?: string }) {
    return `<div class="math-block">${renderMath(token.text ?? '', true)}</div>\n`;
  },
};

const mathInline = {
  name: 'mathInline',
  level: 'inline' as const,
  start(src: string) {
    return src.indexOf('$');
  },
  tokenizer(src: string) {
    const match = /^\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/.exec(src);
    if (match?.[1]) return { type: 'mathInline', raw: match[0], text: match[1] };
    return undefined;
  },
  renderer(token: { text?: string }) {
    return renderMath(token.text ?? '', false);
  },
};

marked.use({ extensions: [mathBlock, mathInline] });
marked.use(markedFootnote());
marked.setOptions({ gfm: true, breaks: false });

export interface RenderedNote {
  html: string;
  headings: Array<{ id: string; level: number; text: string }>;
}

/** Resolved `![[...]]` embed for this render pass. */
export interface EmbedResolution {
  /** Path of the note the embed resolved to. */
  path: string;
  /** Display title (note title or, for attachments, the file name). */
  title: string;
  /** Markdown fragment to inline (empty for attachments/images). */
  markdown: string;
}

export interface RenderNoteOptions {
  notePaths: Set<string>;
  noteTitles: Map<string, string>;
  /** Pre-resolved embeds keyed by the raw target text, e.g. `Note#Heading`. */
  embeds?: Map<string, EmbedResolution | null>;
  /** Internal recursion guard for nested embeds. */
  depth?: number;
}

const TAG = /(^|[\s(])#([\p{L}\p{N}_/-]+)/gu;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const ATTACHMENT_EXT = /\.(pdf|mp4|webm|mov|mp3|wav|ogg|flac|zip|canvas)$/i;

const STRICT_SANITIZE = {
  ADD_TAGS: ['math', 'semantics', 'annotation', 'mrow', 'msup', 'msubsup', 'munderover', 'mtext', 'mi', 'mn', 'mo', 'mspace', 'mfrac', 'msqrt', 'mroot', 'msub', 'munder', 'mover', 'mtable', 'mtr', 'mtd', 'mstyle', 'menclose', 'mglyph'],
  ADD_ATTR: ['encoding', 'displaystyle', 'mathvariant', 'mathsize', 'mathcolor', 'mathbackground'],
  ADD_URI_SAFE_PROTOCOL: ['carbon-media'],
  FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'link', 'meta'],
  FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'onfocus', 'style'],
};

const FINAL_SANITIZE = {
  ...STRICT_SANITIZE,
  // Our own post-processing adds trusted KaTeX classes/styles and data hooks.
  ADD_ATTR: [
    ...STRICT_SANITIZE.ADD_ATTR,
    'style',
    'data-target',
    'data-tag',
    'data-fragment',
    'data-embed-target',
    'data-path',
    'target',
    'rel',
    'checked',
    'disabled',
    'type',
    'id',
  ],
  FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'onfocus'],
};

/**
 * Renders Markdown to sanitized HTML, turning `[[wiki links]]` into in-app
 * links, `#tags` into clickable chips, callouts into toned panels and
 * `![[embeds]]` into inline transclusions.
 */
export function renderNote(content: string, options: RenderNoteOptions): RenderedNote {
  const depth = options.depth ?? 0;
  const { body } = parseFrontmatter(content);
  const rawHtml = marked.parse(body, { async: false });

  // Sanitize the marked output BEFORE it ever touches the DOM. This is the
  // security boundary: raw HTML embedded in Markdown cannot reach the page.
  const sanitized = DOMPurify.sanitize(rawHtml, STRICT_SANITIZE);

  const container = document.createElement('div');
  container.innerHTML = sanitized;

  rewriteRelativeImages(container);
  const headings = assignHeadingAnchors(container);
  applyBlockAnchors(container);
  applyCallouts(container);
  applyEmbeds(container, options, depth);
  applyWikiLinks(container, options);
  applyTags(container);

  container.querySelectorAll('a[href^="http"]').forEach((anchor) => {
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noreferrer noopener');
  });

  const html = DOMPurify.sanitize(container.innerHTML, FINAL_SANITIZE);

  return { html, headings };
}

/* -------------------------------------------------------------------------- */
/* Images and media                                                           */
/* -------------------------------------------------------------------------- */

function rewriteRelativeImages(container: HTMLElement): void {
  container.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src') ?? '';
    if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('#') || src.startsWith('//')) return;
    img.setAttribute('src', `carbon-media:///${src.split('/').map(encodeURIComponent).join('/')}`);
    img.setAttribute('class', `${img.getAttribute('class') ?? ''} embed-asset`.trim());
  });
}

/* -------------------------------------------------------------------------- */
/* Headings                                                                   */
/* -------------------------------------------------------------------------- */

function assignHeadingAnchors(container: HTMLElement): RenderedNote['headings'] {
  const used = new Map<string, number>();
  const headings: RenderedNote['headings'] = [];
  container.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((element) => {
    const text = element.textContent?.trim() ?? '';
    const base = slugifyHeading(text) || 'section';
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    element.id = count === 0 ? base : `${base}-${count}`;
    headings.push({ id: element.id, level: Number(element.tagName.slice(1)), text });
  });
  return headings;
}

/** Hides trailing `^block-id` markers and anchors the block for `[[#^id]]`. */
function applyBlockAnchors(container: HTMLElement): void {
  const BLOCK_TAIL = /[ \t]*\^([A-Za-z0-9-]+)[ \t]*$/;
  for (const element of Array.from(
    container.querySelectorAll<HTMLElement>('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote'),
  )) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      textNodes.push(node as Text);
    }
    const last = textNodes[textNodes.length - 1];
    if (!last) continue;
    const match = BLOCK_TAIL.exec(last.data);
    if (!match) continue;
    element.id = `block-${match[1]}`;
    element.classList.add('md-block');
    last.data = last.data.slice(0, match.index);
  }
}

/* -------------------------------------------------------------------------- */
/* Callouts                                                                   */
/* -------------------------------------------------------------------------- */

const CALLOUT_ICONS: Record<string, string> = {
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L10 16l-4 1 1-4Z"/></svg>',
  abstract:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h8"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-5M12 8h.01"/></svg>',
  tip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z"/></svg>',
  success:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>',
  question:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/></svg>',
  warning:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  failure:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
  danger:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 2 20h20L12 2z"/><path d="M12 10v4M12 17h.01"/></svg>',
  bug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="6" width="8" height="14" rx="4"/><path d="M9 6V4M15 6V4M4 13h4M16 13h4M5 19l3-2M19 19l-3-2M12 10v6"/></svg>',
  example:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  quote:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 8v6a3 3 0 0 1-3 3M17 8v6a3 3 0 0 1-3 3"/></svg>',
};

function applyCallouts(container: HTMLElement): void {
  for (const element of Array.from(container.querySelectorAll('blockquote'))) {
    const firstPara = element.querySelector('p');
    if (!firstPara) continue;
    const rawLine = (firstPara.textContent ?? '').split('\n', 1)[0] ?? '';
    const parsed = parseCalloutHeader(rawLine);
    if (!parsed) continue;

    // Strip the `[!type]…` marker line from the paragraph.
    const walker = document.createTreeWalker(firstPara, NodeFilter.SHOW_TEXT);
    const firstText = walker.nextNode() as Text | null;
    if (firstText) {
      firstText.data = firstText.data.replace(/^\s*\[![A-Za-z0-9_-]+\][+-]?[^\n]*(\n)?/, '');
      if (!firstText.data.trim()) firstText.remove();
    }
    if (!firstPara.textContent?.trim() && firstPara.children.length === 0) firstPara.remove();

    const tone = parsed.definition.tone;
    const wrapper = document.createElement('div');
    wrapper.className = [
      'callout',
      `callout-${parsed.definition.type}`,
      `tone-${tone}`,
      parsed.fold ? 'is-foldable' : '',
      parsed.fold === 'closed' ? 'is-collapsed' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const title = document.createElement('button');
    title.type = 'button';
    title.className = 'callout-title';
    title.setAttribute('aria-expanded', parsed.fold === 'closed' ? 'false' : 'true');
    title.innerHTML = `${CALLOUT_ICONS[parsed.definition.type] ?? CALLOUT_ICONS.note}<span>${escapeHtml(parsed.title)}</span>${
      parsed.fold ? '<svg class="callout-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' : ''
    }`;

    const body = document.createElement('div');
    body.className = 'callout-content';
    while (element.firstChild) body.appendChild(element.firstChild);

    wrapper.append(title, body);
    element.replaceWith(wrapper);
  }
}

/* -------------------------------------------------------------------------- */
/* Embeds (![[...]])                                                          */
/* -------------------------------------------------------------------------- */

const SOLE_EMBED = /^\s*!\[\[([^\]\n]+?)\]\]\s*$/;

function applyEmbeds(container: HTMLElement, options: RenderNoteOptions, depth: number): void {
  for (const paragraph of Array.from(container.querySelectorAll('p'))) {
    const sole = SOLE_EMBED.exec(paragraph.textContent ?? '');
    if (!sole) continue;
    const rawKey = sole[1]!.trim();
    const card = buildEmbedCard(rawKey, options, depth);
    if (card) paragraph.replaceWith(card);
  }
}

function buildEmbedCard(rawKey: string, options: RenderNoteOptions, depth: number): HTMLElement | null {
  const hash = rawKey.indexOf('#');
  const notePart = (hash === -1 ? rawKey : rawKey.slice(0, hash)).trim();

  // Attachment embeds land on the carbon-media protocol directly.
  if (IMAGE_EXT.test(notePart) || ATTACHMENT_EXT.test(notePart)) {
    const figure = document.createElement('figure');
    const mediaName = notePart.split('/').pop() ?? notePart;
    if (IMAGE_EXT.test(notePart)) {
      figure.className = 'embed-image-wrap';
      figure.innerHTML = `<img class="embed-image" src="carbon-media:///${notePart.split('/').map(encodeURIComponent).join('/')}" alt="${escapeHtml(mediaName)}"/>`;
      return figure;
    }
    figure.className = 'embed-card is-attachment';
    figure.innerHTML = `<div class="embed-card-header">${CALLOUT_ICONS.example}<span class="embed-title">${escapeHtml(mediaName)}</span></div>`;
    return figure;
  }

  const resolution = options.embeds?.get(rawKey);
  const card = document.createElement('div');
  const targetLabel = notePart || 'this note';

  if (resolution) {
    card.className = 'embed-card';
    card.dataset.target = resolution.path;
    const inner =
      depth < 3
        ? renderNote(resolution.markdown, {
            ...options,
            embeds: undefined,
            depth: depth + 1,
          }).html
        : `<p class="embed-depth-note">${escapeHtml(targetLabel)} (embed depth limit reached)</p>`;
    card.innerHTML = `<div class="embed-card-header" data-target="${escapeHtml(resolution.path)}">${CALLOUT_ICONS.quote}<span class="embed-title">${escapeHtml(resolution.title)}</span></div><div class="embed-body markdown">${inner}</div>`;
    return card;
  }

  card.className = 'embed-card is-missing';
  card.dataset.target = notePart;
  card.innerHTML = `<div class="embed-card-header" data-target="${escapeHtml(notePart)}">${CALLOUT_ICONS.warning}<span class="embed-title">${escapeHtml(targetLabel)}</span><span class="embed-hint">Not found</span></div>`;
  return card;
}

/* -------------------------------------------------------------------------- */
/* Wiki links and tags                                                        */
/* -------------------------------------------------------------------------- */

function applyWikiLinks(container: HTMLElement, options: RenderNoteOptions): void {
  const targets: Array<{ node: Text }> = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    if ((text.includes('[[') || text.includes('![[')) && !(node.parentElement?.closest('.embed-card, .math-block, .katex, code, pre'))) {
      targets.push({ node: node as Text });
    }
  }

  for (const { node } of targets) {
    const text = node.textContent ?? '';
    const fragment = document.createElement('span');
    let cursor = 0;
    let changed = false;
    for (const link of parseNoteLinks(text)) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, link.index)));
      const anchor = document.createElement('a');
      anchor.href = '#';
      const notePart = link.target;
      const key = notePart.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.md$/i, '').toLowerCase();
      const known =
        !notePart ||
        options.notePaths.has(`${key}.md`) ||
        [...options.noteTitles.values()].some((value) => value.toLowerCase() === key);
      anchor.className = `${link.embed ? 'embed-inline ' : ''}wiki-link${known ? '' : ' is-missing'}`;
      anchor.dataset.target = notePart;
      const fragmentPart = link.blockId ? `^${link.blockId}` : (link.heading ?? '');
      if (fragmentPart) anchor.dataset.fragment = fragmentPart;
      anchor.textContent = (link.alias ?? (notePart ? displayLabel(notePart, link) : fragmentPart.replace(/^\^?/, ''))).trim();
      fragment.appendChild(anchor);
      cursor = link.index + link.text.length;
      changed = true;
    }
    if (!changed) continue;
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
    node.replaceWith(fragment);
  }

  function displayLabel(target: string, link: { heading: string | null; blockId: string | null }): string {
    if (link.heading) return link.heading;
    if (link.blockId) return `#^${link.blockId}`;
    return target;
  }
}

function applyTags(container: HTMLElement): void {
  const targets: Array<{ node: Text }> = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    if (text.includes('#') && !node.parentElement?.closest('.embed-card, .math-block, .katex, code, pre')) {
      targets.push({ node: node as Text });
    }
  }

  for (const { node } of targets) {
    const text = node.textContent ?? '';
    const html = text.replace(TAG, (_match, prefix: string, tag: string) => {
      if (/^\d+$/.test(tag)) return `${prefix}#${tag}`;
      return `${prefix}<a href="#" class="tag-chip" data-tag="${escapeHtml(tag.toLowerCase())}">#${escapeHtml(tag)}</a>`;
    });
    if (html !== text) {
      const fragment = document.createElement('span');
      fragment.innerHTML = html;
      node.replaceWith(fragment);
    }
  }
}

/** Neutralises user text before it is placed in generated HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Suggests notes while typing a wiki link inside the editor. */
export function completeWikiLink(query: string, notes: Array<{ path: string; title: string }>): string[] {
  const needle = query.toLowerCase();
  return notes
    .filter(
      (note) =>
        note.title.toLowerCase().includes(needle) ||
        note.path.toLowerCase().includes(needle),
    )
    .slice(0, 8)
    .map((note) => note.path.replace(/\.md$/i, ''));
}
