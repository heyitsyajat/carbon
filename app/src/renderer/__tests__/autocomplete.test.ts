import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';
import { calloutSource, tagSource, wikiLinkSource } from '../lib/autocomplete';

const notes = [
  { path: 'garden/Meadow.md', title: 'Meadow' },
  { path: 'Notes/Meetings.md', title: 'Meetings' },
  { path: 'clash/Alpha.md', title: 'Alpha' },
  { path: 'other/Alpha.md', title: 'Alpha' },
];
const tags = ['meeting', 'garden/meadow', 'idea'];

const sources = {
  notes: () => notes,
  tags: () => tags,
};

function context(doc: string, explicit = false): CompletionContext {
  const state = EditorState.create({ doc });
  return new CompletionContext(state, doc.length, explicit);
}

describe('wikiLinkSource', () => {
  it('completes notes after [[', () => {
    const result = wikiLinkSource(sources)(context('See [[Mea'));
    expect(result).not.toBeNull();
    expect(result!.options.map((option) => option.label)).toEqual(['Meadow']);
    // `from` points at the start of the typed query
    expect('See [[Mea'.slice(result!.from)).toBe('Mea');
  });

  it('uses the plain title when it is unique, the path when it clashes', () => {
    const result = wikiLinkSource(sources)(context('[[Alp'));
    const alpha = result!.options.filter((option) => option.label === 'Alpha');
    expect(alpha).toHaveLength(2);
    // Both clashing Alphas apply with their path to disambiguate
    expect(alpha.every((option) => String(option.apply && (option as { detail?: string }).detail).includes('/'))).toBe(true);
  });

  it('embeds work the same (![[)', () => {
    const result = wikiLinkSource(sources)(context('![[Mea'));
    expect(result).not.toBeNull();
    expect(result!.options.map((option) => option.label)).toContain('Meadow');
  });

  it('yields nothing before [[ and does not complete inside a fragment', () => {
    expect(wikiLinkSource(sources)(context('plain text'))).toBeNull();
    expect(wikiLinkSource(sources)(context('[[Meadow#Head'))).toBeNull();
  });

  it('offers the full list on explicit request', async () => {
    const result = wikiLinkSource(sources)(context('[[', true));
    expect(result!.options.length).toBe(notes.length);
  });
});

describe('tagSource', () => {
  it('completes known tags after #', () => {
    const result = tagSource(sources)(context('noted #meet'));
    expect(result!.options.map((option) => option.label)).toEqual(['meeting']);
    expect(tagSource(sources)(context('noted #me'))!.options.map((option) => option.label)).toEqual(
      expect.arrayContaining(['meeting', 'garden/meadow']),
    );
  });

  it('matches nested tags', () => {
    const result = tagSource(sources)(context('noted #garden/'));
    expect(result!.options.map((option) => option.label)).toEqual(['garden/meadow']);
  });

  it('does not trigger mid-word or right after text without a space', () => {
    expect(tagSource(sources)(context('email me@x.com #'))).not.toBeNull(); // bare # is still a tag start
    expect(tagSource(sources)(context('word#tag'))?.options.length ?? 0).toBe(0);
  });
});

describe('calloutSource', () => {
  it('completes callout types inside a quote', () => {
    const result = calloutSource()(context('> ['));
    const labels = result!.options.map((option) => option.label);
    expect(labels).toEqual(expect.arrayContaining(['note', 'warning', 'tip', 'faq', 'tldr']));
    const warning = result!.options.find((option) => option.label === 'warning');
    expect(warning!.apply).toBe('[!warning] ');
  });

  it('completes with the exclamation already typed', () => {
    const result = calloutSource()(context('> [!wa'));
    expect(result!.options.map((option) => option.label)).toContain('warning');
  });

  it('does not fire outside a quote', () => {
    expect(calloutSource()(context('[!wa'))).toBeNull();
  });
});
