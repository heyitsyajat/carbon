import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { setState, useApp } from '../state/store';
import { openNote, openSearch } from '../state/actions';
import { renderNote, type EmbedResolution } from '../lib/preview';
import { collectEmbedTargets, resolveEmbeds, resolveNotePath } from '../lib/embeds';
import { slugifyHeading } from '@shared/markdown';
import { Icon } from './Icons';

/** Live Markdown preview with in-app wiki-link and tag navigation. */
export function PreviewPane({ content }: { content: string }) {
  const notes = useApp((state) => state.notes);
  const activePath = useApp((state) => state.activePath);
  const theme = useApp((state) => state.theme);
  const [embeds, setEmbeds] = useState<Map<string, EmbedResolution | null>>(() => new Map());
  const previewRef = useRef<HTMLDivElement>(null);

  const localResolveNotePath = (target: string): string | null => resolveNotePath(target, notes, activePath);

  /* ------------------------------ embeds ------------------------------ */

  const embedTargets = useMemo(() => collectEmbedTargets(content), [content]);
  const embedSignature = embedTargets.map((entry) => entry.raw).join('|');

  useEffect(() => {
    let cancelled = false;
    if (embedTargets.length === 0) {
      setEmbeds(new Map());
      return;
    }
    void resolveEmbeds(content, { notes, activePath, read: (path) => window.carbon.vault.read(path) }).then((next) => {
      if (!cancelled) setEmbeds(next);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedSignature, notes, activePath]);

  const rendered = useMemo(() => {
    const notePaths = new Set(notes.map((note) => note.path.toLowerCase()));
    const noteTitles = new Map(notes.map((note) => [note.path, note.title]));
    return renderNote(content, { notePaths, noteTitles, embeds });
  }, [content, notes, embeds]);

  /* ------------------------------ mermaid ------------------------------ */

  useEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    const blocks = Array.from(root.querySelectorAll('code.language-mermaid'));
    if (blocks.length === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: theme === 'dark' ? 'dark' : 'default',
          fontFamily: 'inherit',
        });
        let index = 0;
        for (const block of blocks) {
          const source = block.textContent ?? '';
          const pre = block.closest('pre');
          if (!pre) continue;
          const id = `carbon-mermaid-${Date.now()}-${index++}`;
          try {
            const { svg } = await mermaid.render(id, source);
            if (cancelled) return;
            const holder = document.createElement('div');
            holder.className = 'mermaid-diagram';
            holder.innerHTML = svg;
            pre.replaceWith(holder);
          } catch {
            pre.classList.add('mermaid-error');
          }
        }
      } catch (error) {
        console.warn('[mermaid] could not load:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rendered.html, theme]);

  /* ------------------------------- clicks ------------------------------ */

  const scrollToFragment = (fragment: string) => {
    const root = previewRef.current;
    if (!root) return;
    const wanted = fragment.startsWith('^') ? `block-${fragment.slice(1)}` : slugifyHeading(fragment);
    const target = root.querySelector(`#${CSS.escape(wanted)}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    // Foldable callout header: click toggles the body.
    const calloutTitle = (event.target as HTMLElement).closest<HTMLElement>('.callout-title');
    if (calloutTitle?.closest('.is-foldable')) {
      event.preventDefault();
      const callout = calloutTitle.closest('.callout');
      if (callout) {
        callout.classList.toggle('is-collapsed');
        calloutTitle.setAttribute('aria-expanded', callout.classList.contains('is-collapsed') ? 'false' : 'true');
      }
      return;
    }

    // Embed card header: click opens the source note.
    const embedHeader = (event.target as HTMLElement).closest<HTMLElement>('.embed-card-header[data-target]');
    if (embedHeader) {
      const path = localResolveNotePath(embedHeader.dataset.target ?? '');
      if (path) void openNote(path);
      return;
    }

    const anchor = (event.target as HTMLElement).closest<HTMLElement>('.wiki-link, .tag-chip');
    if (!anchor) return;
    event.preventDefault();

    if (anchor.classList.contains('wiki-link')) {
      const target = anchor.dataset.target ?? '';
      const fragment = anchor.dataset.fragment ?? '';
      if (!target && fragment) {
        // Local link: [[#Heading]] / [[#^block]]
        scrollToFragment(fragment);
        return;
      }
      const path = localResolveNotePath(target);
      if (path) {
        if (fragment && path === activePath) {
          scrollToFragment(fragment);
          return;
        }
        void openNote(path);
        return;
      }
      setState({
        prompt: { kind: 'new-note', title: `Create “${target}”`, value: `${target}.md` },
      });
      return;
    }

    const tag = anchor.dataset.tag ?? '';
    if (tag) openSearch({ tag });
  };

  if (!content.trim()) {
    return (
      <div className="preview">
        <div className="preview-empty">
          <Icon name="edit" size={18} />
          <p>Nothing written yet.</p>
          <p className="muted">Start typing — the preview follows along.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="preview" onClick={onClick} ref={previewRef}>
      <article className="preview-content markdown" dangerouslySetInnerHTML={{ __html: rendered.html }} />
    </div>
  );
}
