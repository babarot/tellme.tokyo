// CodeMirror 6 with Markdown highlighting, colored from the page's roles
// (style.css). No live preview in the editor itself (S4).
import { EditorView, keymap } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { syntaxHighlighting } from '@codemirror/language';
import { classHighlighter } from '@lezer/highlight';

export function createEditor(parent: HTMLElement, doc: string, onChange: (text: string) => void, onSave: () => void): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        history(),
        keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (onSave(), true) }, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        // the front matter as YAML: as Markdown, its closing --- would make the
        // line above it a heading
        yamlFrontmatter({ content: markdown() }),
        syntaxHighlighting(classHighlighter),
        EditorView.lineWrapping,
        // over CodeMirror's own theme (a monospace font)
        EditorView.theme({ '.cm-scroller': { fontFamily: 'var(--font-sans)', lineHeight: '1.9' } }),
        EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        EditorView.updateListener.of((u) => u.docChanged && onChange(u.state.doc.toString())),
      ],
    }),
  });
}

export function setText(view: EditorView, text: string) {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
}
