// Renders a post the way the blog's build does: .md through Astro's own
// Markdown processor (@astrojs/markdown-remark, its browser build) and .mdx
// through @mdx-js/mdx with the plugins in the order Astro's MDX puts them,
// both with the blog's plugins and options (src/lib/markdown.ts).
import { createMarkdownProcessor, parseFrontmatter, rehypeHeadingIds, rehypeShiki, remarkCollectImages } from '@astrojs/markdown-remark';
import { evaluate, nodeTypes } from '@mdx-js/mdx';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import { VFile } from 'vfile';
import { markdownOptions, shikiConfig, type MarkdownIO } from '../../../src/lib/markdown';
import { figureHtml, toFigure } from '../../../src/lib/figure';
import { Fragment, jsx, raw as rawHtml, toHtml } from './html-jsx';

export type Heading = { depth: number; slug: string; text: string };
export type Rendered = {
  html: string;
  frontmatter: Record<string, any>;
  headings: Heading[];
  // what plugins add to the front matter (src/plugins/revision/: updated,
  // revisionHiddenHeadings)
  derived: Record<string, any>;
};

// `raw`: the raw.githubusercontent.com base the post's figures are read from
export function createRenderer(io: MarkdownIO, raw: string, readText: (url: string) => Promise<string>) {
  const options = markdownOptions(io);
  const md = createMarkdownProcessor({ ...options, shikiConfig, syntaxHighlight: 'shiki', gfm: true } as any);

  // `path`: the post's path in the repository ("content/post/2026/foo/index.md").
  // The plugins get it as a file path from the root ("/content/..."), as a
  // build gives them one, and find the post's images next to it (io.ts).
  return async function render(source: string, path: string): Promise<Rendered> {
    const { frontmatter, content } = parseFrontmatter(source);
    const file = `/${path}`;
    if (!path.endsWith('.mdx')) {
      const out = await (await md).render(content, { fileURL: new URL(`file://${file}`), frontmatter } as any);
      return { html: out.code, frontmatter, headings: out.metadata.headings, derived: out.metadata.frontmatter };
    }
    // <Partial name="x" />: figures/x.part.html next to the post
    const postDir = path.replace(/\/[^/]+$/, '');
    const names = [...content.matchAll(/<Partial\s+name="([^"]+)"/g)].map((m) => m[1]);
    const figures = new Map(await Promise.all(names.map(async (n) => [n, await readText(`${raw}${postDir}/figures/${n}.part.html`).catch(() => '')] as const)));
    const Partial = ({ name }: { name: string }) => rawHtml(figureHtml(toFigure(`/${postDir}/figures/${name}.part.html`, figures.get(name) ?? '')));
    const vfile = new VFile({ value: content, path: file, data: { astro: { frontmatter: { ...frontmatter } } } });
    // Astro's order (@astrojs/markdown-remark dist/mdx/create-processor.js):
    // remark-gfm, the remark plugins, image collection; rehype-raw first among
    // the rehype plugins, then Shiki, the rehype plugins and heading ids
    const mod = await evaluate(vfile as any, {
      jsx,
      jsxs: jsx,
      Fragment,
      elementAttributeNameCase: 'html',
      stylePropertyNameCase: 'css',
      remarkPlugins: [remarkGfm, ...options.remarkPlugins, remarkCollectImages],
      rehypePlugins: [[rehypeRaw, { passThrough: nodeTypes }], [rehypeShiki, shikiConfig], ...options.rehypePlugins, rehypeHeadingIds],
      remarkRehypeOptions: options.remarkRehype,
    } as any);
    const astro: any = vfile.data.astro ?? {};
    return { html: toHtml((mod.default as any)({ components: { Partial } })), frontmatter, headings: astro.headings ?? [], derived: astro.frontmatter ?? {} };
  };
}

// Points the post's images at their files: Astro's processor marks local
// images for its image pipeline (__astro_image_), which is a build step;
// the preview shows the original file instead, from GitHub.
export function resolveImages(html: string, postUrl: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const abs = (src: string) => (/^[a-z]+:|^\//i.test(src) ? src : new URL(src, `${postUrl}/`).href);
  for (const img of doc.querySelectorAll('img')) {
    const marked = img.getAttribute('__astro_image_');
    if (marked) {
      const props = JSON.parse(marked);
      img.removeAttribute('__astro_image_');
      for (const [k, v] of Object.entries(props)) if (k !== 'src' && k !== 'index' && typeof v !== 'object') img.setAttribute(k, String(v));
      img.setAttribute('src', abs(props.src));
    } else if (img.getAttribute('src')) {
      img.setAttribute('src', abs(img.getAttribute('src')!));
    }
  }
  return doc.body.innerHTML;
}
