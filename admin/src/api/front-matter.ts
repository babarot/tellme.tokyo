// The front matter keys the list shows, read the way tools/post.ts reads them
// (plain scalars and lists, no full YAML): enough for the blog's posts.
export type Meta = { title: string; date: string; draft: boolean; hidden: boolean };

export function readMeta(source: string): Meta {
  const block = source.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/)?.[1] ?? '';
  const data: Record<string, string> = {};
  for (const line of block.split(/\r?\n/)) {
    const pair = line.match(/^([A-Za-z_]\w*):\s*(.*)$/);
    if (pair) data[pair[1]] = scalar(pair[2]);
  }
  return {
    title: data.title ?? '',
    date: (data.date ?? '').slice(0, 10),
    draft: data.draft === 'true',
    hidden: data.hidden === 'true',
  };
}

// A quoted value as written inside its quotes; an unquoted one up to a comment
function scalar(s: string): string {
  return s.match(/^(["'])(.*)\1\s*(#.*)?$/)?.[2] ?? s.replace(/\s+#.*$/, '').trim();
}
