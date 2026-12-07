import { describe, expect, it } from 'vitest';
import { CALLOUT_DEFINITIONS, calloutNames, parseCalloutHeader, resolveCallout, stripQuotePrefix } from '../../shared/callouts';

describe('parseCalloutHeader', () => {
  it('parses a basic callout with default title', () => {
    const parsed = parseCalloutHeader('[!note]');
    expect(parsed?.definition.type).toBe('note');
    expect(parsed?.title).toBe('Note');
    expect(parsed?.fold).toBeNull();
  });

  it('parses title and fold markers', () => {
    expect(parseCalloutHeader('[!warning]- Careful out there')).toMatchObject({
      title: 'Careful out there',
      fold: 'closed',
    });
    expect(parseCalloutHeader('[!tip]+ Open me')).toMatchObject({ title: 'Open me', fold: 'open' });
  });

  it('resolves aliases to their canonical callout', () => {
    expect(parseCalloutHeader('[!tldr] short')?.definition.type).toBe('abstract');
    expect(parseCalloutHeader('[!hint] lightbulb')?.definition.type).toBe('tip');
    expect(parseCalloutHeader('[!faq] Question?')?.definition.type).toBe('question');
  });

  it('falls back to note for unknown types', () => {
    expect(parseCalloutHeader('[!not-a-thing] hello')?.definition.type).toBe('note');
  });

  it('rejects non-callout lines', () => {
    expect(parseCalloutHeader('just text')).toBeNull();
    expect(parseCalloutHeader('x [!note] indented marker')).toBeNull();
    expect(parseCalloutHeader('[!] empty type')).toBeNull();
  });
});

describe('resolveCallout', () => {
  it('is case-insensitive', () => {
    expect(resolveCallout('WARNING').type).toBe('warning');
  });

  it('every canonical definition resolves to itself', () => {
    for (const definition of CALLOUT_DEFINITIONS) {
      expect(resolveCallout(definition.type).type).toBe(definition.type);
    }
  });
});

describe('calloutNames', () => {
  it('includes canonical types and aliases', () => {
    expect(calloutNames()).toEqual(expect.arrayContaining(['note', 'warning', 'tldr', 'hint', 'faq']));
  });
});

describe('stripQuotePrefix', () => {
  it('removes the leading blockquote marker', () => {
    expect(stripQuotePrefix('> hello')).toBe('hello');
    expect(stripQuotePrefix('   > hello')).toBe('hello');
    expect(stripQuotePrefix('plain')).toBe('plain');
  });
});
