import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { extractOutline, extractTags } from '@shared/markdown';
import type { HistoryEntry } from '@shared/types';
import { activeTab, setState, useApp, vaultTags } from '../state/store';
import {
  addTagToActive,
  openGraph,
  openNote,
  openSearch,
  requestDeleteTag,
  requestRenameTag,
  restoreHistoryVersion,
} from '../state/actions';
import { editor } from '../lib/editor-bridge';
import { AIPanel } from './AIPanel';
import { Icon } from './Icons';

type PanelTab = 'assistant' | 'outline' | 'links' | 'tags' | 'history';

const TABS: Array<{ id: PanelTab; label: string; icon: 'assistant' | 'outline' | 'link' | 'tag' | 'history' }> = [
  { id: 'assistant', label: 'Assistant', icon: 'assistant' },
  { id: 'outline', label: 'Outline', icon: 'outline' },
  { id: 'links', label: 'Links', icon: 'link' },
  { id: 'tags', label: 'Tags', icon: 'tag' },
  { id: 'history', label: 'History', icon: 'history' },
];

export function RightPanel() {
  const [tab, setTab] = useState<PanelTab>('outline');
  const [tagDraft, setTagDraft] = useState('');
  const active = useApp(activeTab);
  const notes = useApp((state) => state.notes);
  const links = useApp((state) => state.links);
  const aiOpen = useApp((state) => state.ai.open);

  // Opening the assistant (ribbon, shortcut, menu) reveals its tab.
  useEffect(() => {
    if (aiOpen) setTab('assistant');
  }, [aiOpen]);

  const outline = useMemo(() => (active ? extractOutline(active.content) : []), [active]);
  const noteTags = useMemo(() => (active ? extractTags(active.content) : []), [active]);
  const tags = useMemo(() => vaultTags(notes), [notes]);
  const path = active?.path ?? '';
  const backlinks = links.backlinks[path] ?? [];
  const embeds = links.embeds[path] ?? [];
  const outgoing = links.outgoing[path] ?? [];
  const mentions = (links.mentions[path] ?? []).filter((source) => !backlinks.includes(source));

  const onAddTag = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = tagDraft.trim();
    if (!value) return;
    void addTagToActive(value);
    setTagDraft('');
  };

  const titleOf = (notePath: string) => notePath.replace(/\.md$/i, '');

  return (
    <aside className="right-panel" aria-label="Side panel">
      <div className="right-tabs" role="tablist" aria-label="Side panel sections">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            className={`right-tab${tab === entry.id ? ' is-active' : ''}`}
            onClick={() => setTab(entry.id)}
            aria-label={entry.label}
            title={entry.label}
          >
            <Icon name={entry.icon} size={14} />
            <span>{entry.label}</span>
          </button>
        ))}
      </div>

      <div className="right-body">
        {tab === 'assistant' ? <AIPanel /> : null}

        {tab === 'outline' ? (
          <section className="panel-section">
            {outline.length > 0 ? (
              <ul className="outline-list">
                {outline.map((item, index) => (
                  <li key={`${item.line}-${index}`} style={{ paddingLeft: (item.level - 1) * 11 }}>
                    <button
                      type="button"
                      className="outline-item"
                      onClick={() => editor()?.scrollToLine(item.line + 1)}
                      title={item.text}
                    >
                      {item.text || 'Untitled heading'}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="panel-empty">Headings in this note appear here. Add one with <code>#</code>.</p>
            )}
            <button type="button" className="panel-link" onClick={openGraph}>
              <Icon name="graph" size={13} /> Open graph view
            </button>
          </section>
        ) : null}

        {tab === 'links' ? (
          <>
            <section className="panel-section">
              <h3 className="panel-heading">Backlinks</h3>
              {backlinks.length > 0 ? (
                <ul className="link-list">
                  {backlinks.map((notePath) => (
                    <li key={notePath}>
                      <button type="button" className="link-item" onClick={() => void openNote(notePath)}>
                        <Icon name="link" size={12} />
                        <span>{titleOf(notePath)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="panel-empty">No note links here yet.</p>
              )}
            </section>

            <section className="panel-section">
              <h3 className="panel-heading">Links from this note</h3>
              {outgoing.length > 0 ? (
                <ul className="link-list">
                  {outgoing.map((notePath) => (
                    <li key={notePath}>
                      <button type="button" className="link-item" onClick={() => void openNote(notePath)}>
                        <Icon name="arrow-right" size={12} />
                        <span>{titleOf(notePath)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="panel-empty">This note does not link anywhere yet.</p>
              )}
            </section>

            {embeds.length > 0 ? (
              <section className="panel-section">
                <h3 className="panel-heading">Embedded by</h3>
                <ul className="link-list">
                  {embeds.map((notePath) => (
                    <li key={notePath}>
                      <button type="button" className="link-item" onClick={() => void openNote(notePath)}>
                        <Icon name="copy" size={12} />
                        <span>{titleOf(notePath)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="panel-section">
              <h3 className="panel-heading">Unlinked mentions</h3>
              {mentions.length > 0 ? (
                <ul className="link-list">
                  {mentions.map((notePath) => (
                    <li key={notePath}>
                      <button type="button" className="link-item is-muted" onClick={() => void openNote(notePath)}>
                        <Icon name="search" size={12} />
                        <span>{titleOf(notePath)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="panel-empty">No unlinked mentions of this title.</p>
              )}
            </section>

            {links.unresolved.length > 0 ? (
              <section className="panel-section">
                <h3 className="panel-heading">Unresolved links</h3>
                <ul className="link-list">
                  {links.unresolved.slice(0, 10).map((target) => (
                    <li key={target}>
                      <button
                        type="button"
                        className="link-item is-missing"
                        onClick={() =>
                          setState({ prompt: { kind: 'new-note', title: `Create “${target}”`, value: `${target}.md` } })
                        }
                      >
                        <Icon name="plus" size={12} />
                        <span>{target}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}

        {tab === 'tags' ? (
          <>
            <section className="panel-section">
              <h3 className="panel-heading">All tags</h3>
              {active ? (
                <form className="tag-add-row" onSubmit={onAddTag}>
                  <span aria-hidden="true">#</span>
                  <input
                    value={tagDraft}
                    onChange={(event) => setTagDraft(event.target.value)}
                    placeholder="Add tag to current note…"
                    aria-label="Add tag to the current note"
                    spellCheck={false}
                  />
                  <button type="submit" className="tag-add-button" disabled={!tagDraft.trim()} aria-label="Add tag">
                    <Icon name="plus" size={13} />
                  </button>
                </form>
              ) : null}
              {tags.length > 0 ? (
                <ul className="tag-index">
                  {tags.map(({ tag, count }) => (
                    <li key={tag}>
                      <div className="tag-index-row">
                        <button type="button" className="tag-index-item" onClick={() => openSearch({ tag })}>
                          <span className="tag-index-name">#{tag}</span>
                          <span className="tag-index-count">{count}</span>
                        </button>
                        <span className="tag-index-actions">
                          <button
                            type="button"
                            className="icon-button"
                            title={`Rename #${tag}`}
                            aria-label={`Rename #${tag}`}
                            onClick={() => requestRenameTag(tag)}
                          >
                            <Icon name="pencil" size={12} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            title={`Remove #${tag} everywhere`}
                            aria-label={`Remove #${tag} everywhere`}
                            onClick={() => requestDeleteTag(tag)}
                          >
                            <Icon name="trash" size={12} />
                          </button>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="panel-empty">No tags yet. Add <code>#topic</code> to a note.</p>
              )}
            </section>
            {noteTags.length > 0 ? (
              <section className="panel-section">
                <h3 className="panel-heading">In this note</h3>
                <div className="tag-list">
                  {noteTags.map((tag) => (
                    <button key={tag} type="button" className="tag-pill" onClick={() => openSearch({ tag })}>
                      #{tag}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            {active ? (
              <section className="panel-section">
                <p className="panel-meta">{path}</p>
                <button
                  type="button"
                  className="panel-link"
                  onClick={() => void window.carbon.showItemInFolder(path)}
                >
                  <Icon name="external" size={12} /> Show file in Explorer
                </button>
              </section>
            ) : null}
          </>
        ) : null}
        {tab === 'history' ? <HistorySection path={active?.path ?? null} /> : null}
      </div>
    </aside>
  );
}

/** Per-note version history ("File recovery"), stored in the vault's .carbon folder. */
function HistorySection({ path }: { path: string | null }) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setExpanded(null);
    setPreview(null);
    setError(null);
    if (!path) {
      setEntries([]);
      return;
    }
    window.carbon.history
      .list(path)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setEntries([]);
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const toggleExpand = async (id: string) => {
    if (expanded === id) {
      setExpanded(null);
      setPreview(null);
      return;
    }
    setExpanded(id);
    setPreview(null);
    if (!path) return;
    try {
      setPreview(await window.carbon.history.read(path, id));
    } catch {
      setPreview(null);
    }
  };

  const restore = (entry: HistoryEntry) => {
    if (!path) return;
    setState({
      confirm: {
        title: 'Restore this version?',
        message:
          'The note is overwritten with the chosen version. The version being replaced is kept in History, so you can always come back.',
        confirmLabel: 'Restore version',
        onConfirm: () => {
          setState({ confirm: null });
          void restoreHistoryVersion(path, entry.id).then(() => {
            window.carbon.history.list(path).then(setEntries).catch(() => undefined);
          });
        },
      },
    });
  };

  if (!path) {
    return (
      <section className="panel-section">
        <p className="panel-empty">Open a note to browse the versions Carbon kept for it.</p>
      </section>
    );
  }

  return (
    <section className="panel-section">
      <p className="panel-meta">
        Carbon keeps up to 30 versions of each note in <code>.carbon/history</code>, written before every save and
        delete.
      </p>
      {error ? <p className="panel-empty">History could not be read: {error}</p> : null}
      {entries === null ? <p className="panel-empty">Loading versions…</p> : null}
      {entries !== null && entries.length === 0 && !error ? (
        <p className="panel-empty">No earlier versions yet. Snapshots are created when you edit or delete this note.</p>
      ) : null}
      <ul className="history-list">
        {(entries ?? []).map((entry) => (
          <li key={entry.id} className="history-item">
            <div className="history-item-row">
              <button type="button" className="history-item-toggle" onClick={() => void toggleExpand(entry.id)}>
                <Icon name="history" size={13} />
                <span className="history-when">{formatTimestamp(entry.timestamp)}</span>
                <span className="history-size">{formatBytes(entry.size)}</span>
              </button>
              <button type="button" className="icon-button" title="Restore this version" onClick={() => restore(entry)}>
                <Icon name="refresh" size={13} />
              </button>
            </div>
            <button type="button" className="history-preview" onClick={() => void toggleExpand(entry.id)}>
              {entry.preview || '(empty note)'}
            </button>
            {expanded === entry.id ? (
              <pre className="history-full">{preview ?? 'Loading…'}</pre>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? `Today, ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
