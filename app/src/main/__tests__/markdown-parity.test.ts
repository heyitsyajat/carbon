import { describe, expect, it } from 'vitest';
import {
  containsMath,
  extractBlock,
  extractHeadings,
  extractSection,
  parseBlockId,
  parseFrontmatter,
  replaceTagInContent,
  slugifyHeading,
  stripBlockId,
  extractAliases,
} from '../../shared/markdown';

describe('parseBlockId / stripBlockId', () => {
  it('extracts a trailing block id', () => {
    expect(parseBlockId('Idea worth keeping ^abc123')).toBe('abc123');
    expect(parseBlockId('no id here')).toBeNull();
    expect(parseBlockId('mid ^abc123 word')).toBeNull();
  });

  it('strips the marker', () => {
    expect(stripBlockId('Idea worth keeping ^abc123')).toBe('Idea worth keeping');
  });
});

describe('extractSection', () => {
  const doc = [
    '# Top',
    'intro',
    '## Alpha',
    'a1',
    'a2',
    '### Alpha nested',
    'deep',
    '## Beta',
    'b1',
  ].join('\n');

  it('returns the section up to the next same-level heading', () => {
    expect(extractSection(doc, 'Alpha')).toBe('a1\na2\n### Alpha nested\ndeep');
    expect(extractSection(doc, 'Beta')).toBe('b1');
  });

  it('is case-insensitive and ignores frontmatter', () => {
    expect(extractSection('---\ntags: [x]\n---\n## Alpha\nbody', 'alpha')).toBe('body');
  });

  it('returns empty for a missing heading', () => {
    expect(extractSection(doc, 'Gamma')).toBe('');
  });
});

describe('extractBlock', () => {
  it('returns only the tagged line', () => {
    const doc = 'first\nkeep this ^blk42\nthird';
    expect(extractBlock(doc, 'blk42')).toBe('keep this');
    expect(extractBlock(doc, 'nope')).toBe('');
  });
});

describe('slugifyHeading / extractHeadings', () => {
  it('produces stable slugs', () => {
    expect(slugifyHeading('Hello, World!')).toBe('hello-world');
    expect(slugifyHeading('`code` and *emphasis*')).toBe('code-and-emphasis');
    expect(slugifyHeading('Déjà vu — été')).toBe('déjà-vu-été');
    expect(slugifyHeading('[[Note|Aliased Link]]')).toBe('aliased-link');
  });

  it('extracts headings with inline markup stripped', () => {
    const entries = extractHeadings('## Hello `code`\ntext\n### Plain\n');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ level: 2, text: 'Hello code', slug: 'hello-code' });
    expect(entries[1]).toMatchObject({ level: 3, text: 'Plain' });
  });
});

describe('containsMath', () => {
  it('detects inline and block math only', () => {
    expect(containsMath('Euler: $e^{i\\pi} + 1 = 0$')).toBe(true);
    expect(containsMath('$$\\int_0^1 x$$')).toBe(true);
    expect(containsMath('no math here')).toBe(false);
  });
});

describe('frontmatter aliases', () => {
  it('parses aliases as an array and exposes them', () => {
    const doc = '---\naliases: [Alt Name, Other]\n---\nbody';
    expect(parseFrontmatter(doc).data.aliases).toEqual(['Alt Name', 'Other']);
    expect(extractAliases(doc)).toEqual(['Alt Name', 'Other']);
  });

  it('handles YAML list style aliases', () => {
    const doc = '---\naliases:\n  - First Alias\n  - Second Alias\n---\nbody';
    expect(extractAliases(doc)).toEqual(['First Alias', 'Second Alias']);
  });
});

describe('replaceTagInContent', () => {
  it('renames inline tags and their nested children', () => {
    const { content, changed } = replaceTagInContent('#parent\ntext #parent/child\nkeep #parented', 'parent', 'moved');
    expect(changed).toBe(true);
    expect(content).toContain('#moved\n');
    expect(content).toContain('#moved/child');
    expect(content).toContain('#parented');
  });

  it('renames tags inside frontmatter arrays and lists', () => {
    const inline = replaceTagInContent('---\ntags: [parent, keep]\n---\nbody', 'parent', 'moved');
    expect(inline.content).toContain('tags: [moved, keep]');
    const list = replaceTagInContent('---\ntags:\n  - parent\n  - keep\n---\n', 'parent', 'moved');
    expect(list.content).toContain('  - moved');
    expect(list.content).toContain('  - keep');
  });

  it('removes tags everywhere when to is null', () => {
    const { content } = replaceTagInContent('a #parent b #parent/child c #keep\n---\ntags: [parent]\n---', 'parent', null);
    expect(content).toContain('a  b  c #keep');
    const fm = replaceTagInContent('---\ntags: [parent, keep]\n---\nbody', 'parent', null);
    expect(fm.content).toContain('tags: [keep]');
  });

  it('reports changed=false on no-ops', () => {
    const { changed } = replaceTagInContent('no tags', 'parent', 'moved');
    expect(changed).toBe(false);
    expect(replaceTagInContent('#parent', 'parent', 'parent').changed).toBe(false);
  });
});
