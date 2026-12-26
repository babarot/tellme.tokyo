// :::kv is a table of keys and values, one pair per line, for facts about one
// thing: Markdown's own tables always need a header row.
//
//   :::kv
//   License | MIT
//   Source | [example/repo](https://example.com/repo)
//   :::
//
// The first | of a line ends its key; a later one belongs to the value. Both
// may hold inline Markdown. The keys become row headers (<th scope="row">).
// Needs remark-directive before it.
import { eachContainer, element } from '../shared/directive';

export type KvOptions = {
  /** directive name, default "kv" */
  name?: string;
};

// The lines of a paragraph, each as its inline nodes.
function linesOf(paragraph: any): any[][] {
  const lines: any[][] = [[]];
  for (const node of paragraph.children) {
    if (node.type === 'break') {
      lines.push([]);
    } else if (node.type === 'text') {
      for (const [i, value] of node.value.split(/\r?\n/).entries()) {
        if (i > 0) lines.push([]);
        if (value) lines.at(-1)!.push({ type: 'text', value });
      }
    } else {
      lines.at(-1)!.push(node);
    }
  }
  return lines;
}

// Without the spaces around the text; empty when nothing else is left.
function trim(nodes: any[]): any[] {
  const out = [...nodes];
  if (out[0]?.type === 'text') out[0] = { ...out[0], value: out[0].value.trimStart() };
  const last = out.length - 1;
  if (out[last]?.type === 'text') out[last] = { ...out[last], value: out[last].value.trimEnd() };
  return out.filter((node) => node.type !== 'text' || node.value);
}

function pairOf(line: any[]) {
  const at = line.findIndex((node) => node.type === 'text' && node.value.includes('|'));
  if (at < 0) return undefined;
  const { value } = line[at];
  const bar = value.indexOf('|');
  return {
    key: trim([...line.slice(0, at), { type: 'text', value: value.slice(0, bar) }]),
    value: trim([{ type: 'text', value: value.slice(bar + 1) }, ...line.slice(at + 1)]),
  };
}

export default function remarkKv({ name = 'kv' }: KvOptions = {}) {
  return async (tree: any, file: any) => {
    await eachContainer(tree, name, (node) => {
      const fail = (line: number | undefined, message: string) => {
        throw new Error(`${file.path ?? 'post'}:${line ?? '?'}: :::${name} ${message}`);
      };
      if (node.children.length === 0) fail(node.position?.start.line, 'holds "key | value" lines, found none');

      const rows = node.children.flatMap((child: any) => {
        const start = child.position?.start.line;
        if (child.type !== 'paragraph') fail(start, `holds only "key | value" lines, found a ${child.type}`);
        return linesOf(child).map((line, i) => {
          const pair = pairOf(line);
          if (!pair?.key.length || !pair.value.length) fail(start === undefined ? undefined : start + i, 'needs "key | value" on each line');
          return element('tr', {}, [element('th', { scope: 'row' }, pair!.key), element('td', {}, pair!.value)]);
        });
      });
      return element('table', { className: ['kv'] }, [element('tbody', {}, rows)]);
    });
  };
}
