// A JSX runtime that makes an HTML string, for evaluating an .mdx post in the
// browser (@mdx-js/mdx's evaluate). Astro renders the same tree with its own
// runtime; attribute names come as in HTML (elementAttributeNameCase: 'html')
// and styles as CSS text (stylePropertyNameCase: 'css').
export type Node = string | number | null | undefined | boolean | { raw: string } | { type: unknown; props: any } | Node[];

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const text = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (t: string) => text(t).replace(/"/g, '&quot;');

export const Fragment = Symbol('Fragment');
export const jsx = (type: unknown, props: unknown) => ({ type, props });

// HTML to put in as it is (a figure), from a component
export const raw = (html: string) => ({ raw: html });

export function toHtml(node: Node): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return text(String(node));
  if (Array.isArray(node)) return node.map(toHtml).join('');
  if ('raw' in node) return node.raw;
  const { type, props } = node;
  if (type === Fragment) return toHtml(props.children);
  if (typeof type === 'function') return toHtml(type(props));
  let out = `<${type as string}`;
  for (const [key, value] of Object.entries(props ?? {})) {
    if (key === 'children' || value == null || value === false) continue;
    if (key === 'style' && typeof value === 'object')
      out += ` style="${attr(Object.entries(value as object).map(([k, v]) => `${k}:${v}`).join(';'))}"`;
    else if (value === true) out += ` ${key}=""`;
    else out += ` ${key}="${attr(Array.isArray(value) ? value.join(' ') : String(value))}"`;
  }
  out += '>';
  return VOID.has(type as string) ? out : out + toHtml(props.children) + `</${type as string}>`;
}
