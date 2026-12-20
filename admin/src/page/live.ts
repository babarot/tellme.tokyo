// The live preview inside the editor: on the lines the cursor is not on,
// Markdown's marks (##, **, `, [](url), >) are hidden and the text is set
// as the blog's article sets it. Only the view changes; the text saved is
// the text typed.
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
type Tree = ReturnType<typeof syntaxTree>;
import { readMeta } from '../api/front-matter';

// What the live preview does to a span of the text: hide it, show a bullet
// in its place, or give it a class (a span of text, or a whole line)
export type Live = { from: number; to: number } & ({ kind: 'hide' } | { kind: 'bullet' } | { kind: 'mark'; cls: string } | { kind: 'line'; cls: string });

// How the blog levels the headings (src/plugins/heading-levels/remark.ts): a
// first `# heading` that repeats the title is dropped, and if the body still
// has a `#` heading, every heading goes one level lower. Fenced code and the
// front matter are not headings.
export function headingLevels(text: string): { shift: number; titleLine: number | null } {
  const lines = text.split('\n');
  let i = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) i = end + 1;
  }
  const title = readMeta(text).title.trim();
  let fence: string | null = null;
  let first = true;
  let titleLine: number | null = null;
  let shift = 0;
  for (; i < lines.length; i++) {
    const line = lines[i];
    const open = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && !line.slice(open[0].length).trim()) fence = null;
      continue;
    }
    if (open) {
      fence = open[1];
      first = false;
      continue;
    }
    if (!line.trim()) continue;
    const h1 = line.match(/^ {0,3}#(?:[ \t]+(.*?))?[ \t]*#*[ \t]*$/);
    if (first && h1 && (h1[1] ?? '').trim() === title && title) titleLine = i + 1;
    else if (h1) shift = 1;
    first = false;
  }
  return { shift, titleLine };
}

// What to do to the text between `from` and `to`, given the syntax tree and
// the lines (1-based) whose marks stay shown
export function liveRanges(state: EditorState, tree: Tree, from: number, to: number, shown: Set<number>, levels: { shift: number; titleLine: number | null }): Live[] {
  const out: Live[] = [];
  const doc = state.doc;
  const lineOf = (pos: number) => doc.lineAt(pos).number;
  // a directive's own line (`:::gallery`, `::github{url="…"}`, a closing
  // `:::`) and a footnote's definition (`[^x]: …`) stay as written: GFM
  // reads them as paragraphs, but the blog does not
  const RAW = /^\s*(:{2,}[A-Za-z]|:{3,}\s*$|\[\^[^\]]+\]:)/;
  const raw = (pos: number) => RAW.test(doc.lineAt(pos).text);
  const hidden = (pos: number) => !shown.has(lineOf(pos)) && !raw(pos);
  const mark = (a: number, b: number, cls: string) => {
    if (a < b && !raw(a)) out.push({ from: a, to: b, kind: 'mark', cls });
  };
  // never across a line break: CodeMirror refuses that from a plugin
  const hide = (a: number, b: number) => {
    if (a < b && hidden(a) && !doc.sliceString(a, b).includes('\n')) out.push({ from: a, to: b, kind: 'hide' });
  };
  // a mark and the space after it (`## `, `> `)
  const withSpace = (a: number, b: number) => (doc.sliceString(b, b + 1) === ' ' ? b + 1 : b);
  // a construct written over several lines stays as written, marks and all
  const oneLine = (a: number, b: number) => !doc.sliceString(a, b).includes('\n');
  const eachLine = (a: number, b: number, cls: string) => {
    for (let n = lineOf(a); n <= lineOf(b); n++) {
      const line = doc.line(n);
      out.push({ from: line.from, to: line.from, kind: 'line', cls });
    }
  };

  tree.iterate({
    from,
    to,
    enter(node) {
      const name = node.name;
      const heading = name.match(/^ATXHeading(\d)$/);
      if (heading) {
        const line = lineOf(node.from);
        const level = Math.min(Number(heading[1]) + levels.shift, 6);
        out.push({ from: doc.line(line).from, to: doc.line(line).from, kind: 'line', cls: line === levels.titleLine ? 'cm-live-title' : `cm-live-h${level}` });
        return;
      }
      switch (name) {
        // shown as written: the blog renders these its own way
        case 'FencedCode':
          eachLine(node.from, node.to, 'cm-live-codeblock');
          return false;
        // a table as written, in a monospace font so its columns line up
        case 'Table':
          eachLine(node.from, node.to, 'cm-live-table');
          return false;
        case 'CodeBlock':
        case 'HTMLBlock':
        case 'Image':
        case 'Frontmatter':
          return false;
        case 'HeaderMark': {
          // `## ` before the text; a closing `##` with the space before it
          const line = doc.lineAt(node.from);
          if (node.from === line.from || /^\s*$/.test(doc.sliceString(line.from, node.from))) hide(node.from, withSpace(node.from, node.to));
          else hide(doc.sliceString(node.from - 1, node.from) === ' ' ? node.from - 1 : node.from, node.to);
          return;
        }
        case 'StrongEmphasis':
          mark(node.from, node.to, 'cm-live-strong');
          if (!oneLine(node.from, node.to)) return false;
          return;
        case 'Emphasis':
          mark(node.from, node.to, 'cm-live-em');
          if (!oneLine(node.from, node.to)) return false;
          return;
        case 'Strikethrough':
          mark(node.from, node.to, 'cm-live-strike');
          if (!oneLine(node.from, node.to)) return false;
          return;
        case 'EmphasisMark':
        case 'StrikethroughMark':
          hide(node.from, node.to);
          return;
        case 'InlineCode': {
          mark(node.from, node.to, 'cm-live-code');
          const marks = node.node.getChildren('CodeMark');
          if (marks.length === 2) {
            hide(marks[0].from, marks[0].to);
            hide(marks[1].from, marks[1].to);
          }
          return false;
        }
        case 'Link': {
          // only [text](url): a reference or a footnote ([^x]) stays as written
          const marks = node.node.getChildren('LinkMark');
          // a link with no text would vanish: it stays as written
          if (!node.node.getChild('URL') || marks.length < 3 || !oneLine(node.from, node.to) || !doc.sliceString(marks[0].to, marks[1].from).trim()) return;
          mark(marks[0].to, marks[1].from, 'cm-live-link');
          hide(marks[0].from, marks[0].to);
          hide(marks[1].from, node.to);
          return;
        }
        case 'Blockquote':
          eachLine(node.from, node.to, 'cm-live-quote');
          return;
        case 'QuoteMark':
          hide(node.from, withSpace(node.from, node.to));
          return;
        case 'ListMark':
          if (node.node.parent?.parent?.name === 'BulletList' && hidden(node.from)) out.push({ from: node.from, to: node.to, kind: 'bullet' });
          return;
      }
    },
  });
  return out;
}

class Bullet extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-bullet';
    span.textContent = '•';
    return span;
  }
}

const hideDeco = Decoration.replace({});
const bulletDeco = Decoration.replace({ widget: new Bullet() });

function decorations(view: EditorView, levels: { shift: number; titleLine: number | null }): DecorationSet {
  const state = view.state;
  // the lines a cursor or a selection is on, while the editor has focus
  const shown = new Set<number>();
  if (view.hasFocus)
    for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) shown.add(n);
  const tree = syntaxTree(state);
  const ranges: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges)
    for (const r of liveRanges(state, tree, from, to, shown, levels)) {
      if (r.kind === 'hide') ranges.push(hideDeco.range(r.from, r.to));
      else if (r.kind === 'bullet') ranges.push(bulletDeco.range(r.from, r.to));
      else if (r.kind === 'mark') ranges.push(Decoration.mark({ class: r.cls }).range(r.from, r.to));
      else ranges.push(Decoration.line({ class: r.cls }).range(r.from));
    }
  return Decoration.set(ranges, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    levels: { shift: number; titleLine: number | null };
    constructor(view: EditorView) {
      this.levels = headingLevels(view.state.doc.toString());
      this.decorations = decorations(view, this.levels);
    }
    update(u: ViewUpdate) {
      if (u.docChanged) this.levels = headingLevels(u.state.doc.toString());
      // the tree grows as the parser catches up, without a doc change
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state))
        this.decorations = decorations(u.view, this.levels);
    }
  },
  { decorations: (v) => v.decorations },
);
