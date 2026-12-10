import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { headingLevels, liveRanges, type Live } from './live';

// what the live preview does to a document, as text: the hidden spans, the
// bullets, and each class with the text it covers (or the line, for a line)
function live(doc: string, shown: number[] = []) {
  const state = EditorState.create({ doc, extensions: [yamlFrontmatter({ content: markdown({ base: markdownLanguage }) })] });
  const tree = ensureSyntaxTree(state, doc.length, 5000)!;
  const ranges = liveRanges(state, tree, 0, doc.length, new Set(shown), headingLevels(doc));
  const text = (r: Live) => doc.slice(r.from, r.to);
  return {
    hidden: ranges.filter((r) => r.kind === 'hide').map(text),
    bullets: ranges.filter((r) => r.kind === 'bullet').length,
    marks: ranges.flatMap((r) => (r.kind === 'mark' ? [`${r.cls}:${text(r)}`] : [])),
    lines: ranges.flatMap((r) => (r.kind === 'line' ? [`${r.cls}:${state.doc.lineAt(r.from).number}`] : [])),
  };
}

describe('liveRanges', () => {
  it('hides the marks of headings, emphasis, code, links and quotes', () => {
    const out = live('## 節\n\n**太字**と*斜体*と~~消す~~と`code`と[リンク](https://example.com "t")。\n\n> 引用\n');
    expect(out.hidden).toEqual(['## ', '**', '**', '*', '*', '~~', '~~', '`', '`', '[', '](https://example.com "t")', '> ']);
    expect(out.marks).toEqual(['cm-live-strong:**太字**', 'cm-live-em:*斜体*', 'cm-live-strike:~~消す~~', 'cm-live-code:`code`', 'cm-live-link:リンク']);
    expect(out.lines).toEqual(['cm-live-h2:1', 'cm-live-quote:5']);
  });

  it('shows the marks again on the lines the cursor is on, keeping the look', () => {
    const out = live('## 節\n\n**太字**\n', [1, 3]);
    expect(out.hidden).toEqual([]);
    expect(out.marks).toEqual(['cm-live-strong:**太字**']);
    expect(out.lines).toEqual(['cm-live-h2:1']);
  });

  it('puts bullets for - but leaves numbers', () => {
    const out = live('- a\n- b\n\n1. c\n');
    expect(out.bullets).toBe(2);
    expect(out.hidden).toEqual([]);
  });

  it('never hides across a line break', () => {
    const out = live('[リンク](\nhttps://example.com\n) と **二行に\nまたがる太字**\n');
    expect(out.hidden).toEqual([]);
  });

  it('leaves alone what the blog renders its own way', () => {
    const doc = [
      '---',
      'title: "A **b**"',
      '---',
      '',
      '```ts',
      '## not a heading **x**',
      '```',
      '',
      '![alt **x**](a.png)',
      '',
      '<Partial name="fig" />',
      '',
      '| a | **b** |',
      '|---|---|',
      '| `c` | d |',
      '',
      ':::gallery',
      'text',
      ':::',
      '',
      '脚注[^x]と参照[ref]。',
      '',
      'https://example.com/',
    ].join('\n');
    const out = live(doc);
    expect(out.hidden).toEqual([]);
    expect(out.marks).toEqual([]);
    expect(out.lines).toEqual(['cm-live-codeblock:5', 'cm-live-codeblock:6', 'cm-live-codeblock:7', 'cm-live-table:13', 'cm-live-table:14', 'cm-live-table:15']);
  });

  it('leaves a directive\'s own line and a footnote definition as written, and lives inside a directive', () => {
    const out = live(':::addendum{title="**補足**"}\n本文の**太字**\n:::\n\n::github{url="https://x"}\n\n[^note]: [参照](https://example.com)\n');
    expect(out.hidden).toEqual(['**', '**']);
    expect(out.marks).toEqual(['cm-live-strong:**太字**']);
  });

  it('leaves a link with no text as written, so it does not vanish or throw', () => {
    const out = live('[](/post/foo/) と [ ](x)\n');
    expect(out.marks).toEqual([]);
    expect(out.hidden).toEqual([]);
  });

  it('levels the headings as the blog does', () => {
    expect(live('# 章\n\n## 節\n').lines).toEqual(['cm-live-h2:1', 'cm-live-h3:3']);
    expect(live('---\ntitle: T\n---\n\n# T\n\n## 節\n').lines).toEqual(['cm-live-title:5', 'cm-live-h2:7']);
    expect(live('---\ntitle: T\n---\n\n# T\n\n# 章\n').lines).toEqual(['cm-live-title:5', 'cm-live-h2:7']);
  });
});

describe('headingLevels', () => {
  it('does not count a # inside fenced code or the front matter', () => {
    expect(headingLevels('---\ntitle: x\n---\n\n```sh\n# comment\n```\n\n## 節\n').shift).toBe(0);
    expect(headingLevels('## 節\n\n# 章\n').shift).toBe(1);
  });
});
