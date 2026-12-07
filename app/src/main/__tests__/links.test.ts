import { describe, expect, it } from 'vitest';
import { linkTextForPath, normalizeTarget, parseNoteLinks, preferredLinkText } from '../../shared/links';

describe('parseNoteLinks', () => {
  it('parses plain wiki links', () => {
    const [link] = parseNoteLinks('see [[Some Note]] please');
    expect(link).toMatchObject({ target: 'Some Note', embed: false, alias: null, heading: null });
  });

  it('captures aliases, headings and block ids', () => {
    const [alias] = parseNoteLinks('[[Note|pretty name]]');
    expect(alias).toMatchObject({ target: 'Note', alias: 'pretty name' });
    const [heading] = parseNoteLinks('[[Note#Deep Section]]');
    expect(heading).toMatchObject({ target: 'Note', heading: 'Deep Section', blockId: null });
    const [block] = parseNoteLinks('[[Note#^abc123]]');
    expect(block).toMatchObject({ target: 'Note', blockId: 'abc123', heading: null });
  });

  it('parses embeds and local references', () => {
    const [embed] = parseNoteLinks('![[Other Note]]');
    expect(embed).toMatchObject({ target: 'Other Note', embed: true });
    const [local] = parseNoteLinks('[[#Local Heading]]');
    expect(local).toMatchObject({ target: '', heading: 'Local Heading' });
    const [localBlock] = parseNoteLinks('[[#^localblock]]');
    expect(localBlock).toMatchObject({ target: '', blockId: 'localblock' });
  });

  it('reports offsets so callers can rewrite in place', () => {
    const content = 'a [[b]] c [[d|e]]';
    const links = parseNoteLinks(content);
    expect(content.slice(links[0]!.index, links[0]!.index + links[0]!.text.length)).toBe('[[b]]');
    expect(content.slice(links[1]!.index, links[1]!.index + links[1]!.text.length)).toBe('[[d|e]]');
  });

  it('ignores empty links and links inside other brackets', () => {
    expect(parseNoteLinks('[[]]')).toEqual([]);
    expect(parseNoteLinks('![[image.png]]')).toHaveLength(1);
  });
});

describe('preferredLinkText', () => {
  const all = ['notes/Alpha.md', 'archive/Alpha.md', 'Unique.md'];

  it('uses the bare title when it is unique', () => {
    expect(preferredLinkText('Unique.md', all)).toBe('Unique');
  });

  it('uses the path when the title clashes', () => {
    expect(preferredLinkText('notes/Alpha.md', all)).toBe('notes/Alpha');
  });
});

describe('linkTextForPath / normalizeTarget', () => {
  it('strips the extension', () => {
    expect(linkTextForPath('a/b/Note.md')).toBe('a/b/Note');
  });

  it('normalizes case, slashes and extension', () => {
    expect(normalizeTarget('/Notes\\Sub\\Note.MD')).toBe('notes/sub/note');
    expect(normalizeTarget('Plain')).toBe('plain');
  });
});
