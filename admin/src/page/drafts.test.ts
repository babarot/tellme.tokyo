import { describe, expect, it } from 'vitest';
import { dropDraft, readDraft, writeDraft } from './drafts';

function memory(): Storage {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) } as Storage;
}

const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } } as unknown as Storage;

describe('drafts', () => {
  it('keeps a draft per post until it is dropped', () => {
    const s = memory();
    writeDraft('content/post/2026/a/index.md', { text: 'x', sha: 'abc', at: 1 }, s);
    expect(readDraft('content/post/2026/a/index.md', s)).toEqual({ text: 'x', sha: 'abc', at: 1 });
    expect(readDraft('content/post/2026/b/index.md', s)).toBeUndefined();
    dropDraft('content/post/2026/a/index.md', s);
    expect(readDraft('content/post/2026/a/index.md', s)).toBeUndefined();
  });

  it('works on without a storage that can be used', () => {
    expect(writeDraft('p', { text: 'x', sha: 'a', at: 1 }, broken)).toBe(false);
    expect(readDraft('p', broken)).toBeUndefined();
    expect(() => dropDraft('p', broken)).not.toThrow();
  });
});
