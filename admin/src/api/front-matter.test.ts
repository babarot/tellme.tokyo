import { describe, expect, it } from 'vitest';
import { readMeta } from './front-matter';

describe('readMeta', () => {
  it('reads the title, the day of the date and the state', () => {
    const source = '---\ntitle: "A: B"\ndate: "2025-01-29T00:00:00+09:00"\ndraft: true\nhidden: false\ntags:\n  - a\n---\n\nbody';
    expect(readMeta(source)).toEqual({ title: 'A: B', date: '2025-01-29', draft: true, hidden: false });
  });

  it('takes an unquoted value up to a comment', () => {
    expect(readMeta('---\ntitle: plain # note\ndate: 2026-10-01\n---\n')).toMatchObject({ title: 'plain', date: '2026-10-01', draft: false });
  });

  it('has empty values for a file without front matter', () => {
    expect(readMeta('# just text')).toEqual({ title: '', date: '', draft: false, hidden: false });
  });
});
