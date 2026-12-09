// Helpers shared by the directive-based plugins (gallery, carousel).

// Image nodes inside a directive, in order.
export function imagesIn(node: any, out: any[] = []): any[] {
  if (node.type === 'image') out.push(node);
  for (const child of node.children ?? []) imagesIn(child, out);
  return out;
}

// Calls fn for every container directive named `name`, replacing it in place.
export async function eachContainer(tree: any, name: string, fn: (node: any) => Promise<any> | any) {
  const jobs: Promise<void>[] = [];
  const walk = (node: any) => {
    for (const [i, child] of (node.children ?? []).entries()) {
      if (child.type === 'containerDirective' && child.name === name) {
        jobs.push(Promise.resolve(fn(child)).then((out) => void (node.children[i] = out)));
      } else {
        walk(child);
      }
    }
  };
  walk(tree);
  await Promise.all(jobs);
}

// What the plugins read from an image referenced from a post (`url` as
// written in the post, `postFile` the post's path). Undefined for remote
// images or files that cannot be read. The build passes the ones in
// image-file.ts, which read the files with sharp; a page in a browser can
// pass its own.
export type ImageSize = (url: string, postFile: string | undefined) => Promise<{ width: number; height: number } | undefined>;
export type EdgeColor = (url: string, postFile: string | undefined) => Promise<string | undefined>;

// An mdast node that becomes the given hast element, keeping `children` as
// mdast (so images in it still go through Astro's image pipeline).
export function element(tagName: string, properties: Record<string, unknown>, children: any[]) {
  return { type: 'directiveElement', children, data: { hName: tagName, hProperties: properties } };
}
