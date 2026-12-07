// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderNote } from '../lib/preview';

const baseOptions = () => ({
  notePaths: new Set(['note.md', 'other.md']),
  noteTitles: new Map([
    ['note.md', 'Note'],
    ['other.md', 'Other'],
  ]),
});

describe('renderNote — basic safety', () => {
  it('strips script tags and event handlers from embedded HTML', () => {
    const { html } = renderNote('hello <script>alert(1)</script><img src="x" onerror="alert(2)">', baseOptions());
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
  });

  it('assigns slug anchors to headings', () => {
    const { html, headings } = renderNote('## Hello There, World!', baseOptions());
    expect(html).toContain('id="hello-there-world"');
    expect(headings).toEqual([{ id: 'hello-there-world', level: 2, text: 'Hello There, World!' }]);
  });

  it('renders wiki links with resolution state', () => {
    const { html } = renderNote('links to [[Note]] and [[Ghost]]', baseOptions());
    expect(html).toContain('data-target="Note"');
    expect(html).not.toContain('is-missing" data-target="Note"');
    expect(html).toContain('is-missing');
    expect(html).toContain('data-target="Ghost"');
  });

  it('renders tag chips', () => {
    const { html } = renderNote('tags like #ideas/spark here', baseOptions());
    expect(html).toContain('data-tag="ideas/spark"');
  });

  it('does not turn plain numbers after # into tags', () => {
    const { html } = renderNote('issue #42 fixed', baseOptions());
    expect(html).not.toContain('data-tag="42"');
  });
});

describe('renderNote — callouts', () => {
  it('renders a foldable collapsed callout with title', () => {
    const { html } = renderNote('> [!warning]- Careful\n> body text', baseOptions());
    expect(html).toContain('class="callout callout-warning tone-warning is-foldable is-collapsed"');
    expect(html).toContain('Careful');
    expect(html).toContain('body text');
    expect(html).not.toContain('[!warning]');
  });

  it('renders plain callouts without fold classes', () => {
    const { html } = renderNote('> [!tip]\n> try this', baseOptions());
    expect(html).toContain('callout-tip');
    expect(html).not.toContain('is-foldable');
    expect(html).not.toContain('is-collapsed');
  });

  it('resolves unknown types to the note fallback', () => {
    const { html } = renderNote('> [!madeup] Title\n> body', baseOptions());
    expect(html).toContain('callout-note');
    expect(html).toContain('Title');
  });
});

describe('renderNote — math', () => {
  it('renders inline math through KaTeX', () => {
    const { html } = renderNote('Euler: $e^{i\\pi}+1=0$', baseOptions());
    expect(html).toContain('katex');
  });

  it('renders block math', () => {
    const { html } = renderNote('$$\\int_0^1 x^2\\,dx$$', baseOptions());
    expect(html).toContain('math-block');
    expect(html).toContain('katex');
  });

  it('leaves currency-like dollar signs alone', () => {
    const { html } = renderNote('costs $5 and $10 today', baseOptions());
    expect(html).not.toContain('katex-error');
  });
});

describe('renderNote — block references', () => {
  it('anchors a block and hides the marker', () => {
    const { html } = renderNote('This is important ^blk42', baseOptions());
    expect(html).toContain('id="block-blk42"');
    expect(html).not.toContain('^blk42');
  });

  it('links to blocks with data-fragment', () => {
    const { html } = renderNote('see [[Note#^blk42]]', baseOptions());
    expect(html).toContain('data-fragment="^blk42"');
  });
});

describe('renderNote — embeds', () => {
  const embeds = new Map([
    ['Other', { path: 'other.md', title: 'Other', markdown: 'embedded **body**' }],
  ]);

  it('inlines a resolved embed card', () => {
    const { html } = renderNote('![[Other]]', { ...baseOptions(), embeds });
    expect(html).toContain('embed-card');
    expect(html).toContain('Other');
    expect(html).toContain('<strong>body</strong>');
  });

  it('renders a missing-embed card when unresolved', () => {
    const { html } = renderNote('![[Ghost]]', { ...baseOptions(), embeds: new Map() });
    expect(html).toContain('is-missing');
    expect(html).toContain('Not found');
  });
});

describe('renderNote — literals and tasks', () => {
  it('leaves wiki links inside inline code and fenced code untouched', () => {
    const { html } = renderNote('`[[Not A Link]]` and\n\n```\n[[Also Not A Link]]\n```', baseOptions());
    expect(html).not.toContain('data-target="Not A Link"');
    expect(html).not.toContain('data-target="Also Not A Link"');
  });

  it('leaves tags inside code untouched', () => {
    const { html } = renderNote('`#nottag`', baseOptions());
    expect(html).not.toContain('data-tag="nottag"');
  });

  it('renders GFM task lists as disabled checkboxes', () => {
    const { html } = renderNote('- [x] done\n- [ ] open', baseOptions());
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('disabled');
    expect(html).toContain('checked');
  });
});

describe('renderNote — footnotes', () => {
  it('renders footnote references and the footnotes section', () => {
    const { html } = renderNote('A claim[^1].\n\n[^1]: The evidence.', baseOptions());
    expect(html).toContain('footnote-ref-1');
    expect(html).toContain('The evidence.');
  });
});
