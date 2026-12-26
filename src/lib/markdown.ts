// How posts are rendered: the remark/rehype plugins in their order with their
// options, and Shiki's themes. astro.config.ts uses it with the Node pieces a
// build passes in (images read with sharp, caches in committed files); the post
// editor's preview (admin/) uses it with ones that work in a browser, so both
// render a post the same way.
import remarkDirective from 'remark-directive';
import remarkGallery from '../plugins/gallery/remark';
import remarkCarousel from '../plugins/carousel/remark';
import remarkImg from '../plugins/img/remark';
import remarkKv from '../plugins/kv/remark';
import remarkEmbed from '../plugins/embed/remark';
import remarkGitHubCode, { type GitHubCodeOptions } from '../plugins/github-code/remark';
import remarkRevision from '../plugins/revision/remark';
import remarkMermaid from '../plugins/mermaid/remark';
import remarkCodeBlock from '../plugins/code-block/remark';
import remarkDirectiveFallback from '../plugins/directive-fallback/remark';
import remarkHeadingLevels from '../plugins/heading-levels/remark';
import remarkLinkPreview, { type LinkPreviewOptions } from '../plugins/link-preview/remark';
import remarkXpost, { type XpostOptions } from '../plugins/xpost/remark';
import rehypeFigureCaption from '../plugins/figure-caption/rehype';
import rehypeFootnoteLabels from '../plugins/footnote-labels/rehype';
import type { EdgeColor, ImageSize } from '../plugins/shared/directive';
import { langOfFile, markdown as labels } from './i18n';
import { perLang } from './per-lang';

// What reads images and keeps the caches, by where the posts are rendered
export type MarkdownIO = {
  imageSize?: ImageSize;
  edgeColor?: EdgeColor;
  githubCode?: Pick<GitHubCodeOptions, 'cache' | 'fetchText'>;
  linkPreview?: Pick<LinkPreviewOptions, 'cache' | 'images' | 'fetchPreview'>;
  xpost?: Pick<XpostOptions, 'cache' | 'images' | 'fetchTweet'>;
};

// light/dark for every site theme; extra keys are used by one theme only
// (see "Shiki per theme" in src/styles/global.css)
export const shikiConfig = {
  themes: { light: 'github-light', dark: 'github-dark', 'tokyo-night': 'tokyo-night' } as const,
};

// The options of @astrojs/markdown-remark's unified processor
export function markdownOptions(io: MarkdownIO = {}) {
  const carousel = { interval: 7000, ratio: '16/9', indicator: 'dot', edgeColor: io.edgeColor } as const;
  return {
    // Plugins live in src/plugins/ (see the README there). The directive ones
    // need remark-directive first and directive-fallback after them.
    // perLang: options per the post's language (a translation, index.en.mdx,
    // is in English; src/lib/i18n.ts).
    remarkPlugins: [
      remarkDirective,
      [remarkGallery, { rowHeight: 150, gap: 5, imageSize: io.imageSize }],
      perLang(remarkCarousel, {
        ja: { ...carousel, labels: labels.ja.carousel },
        en: { ...carousel, labels: labels.en.carousel },
      }),
      remarkImg,
      remarkKv,
      remarkEmbed,
      [
        remarkXpost,
        {
          ...io.xpost,
          imageBase: '/xposts/',
          timeZone: 'Asia/Tokyo',
          localize: (path: string | undefined) => {
            const lang = langOfFile(path);
            return { locale: lang, labels: labels[lang].xpost };
          },
        },
      ],
      [remarkGitHubCode, { ...io.githubCode }],
      perLang(remarkRevision, { ja: { labels: labels.ja.revision }, en: { labels: labels.en.revision } }),
      remarkDirectiveFallback,
      remarkHeadingLevels,
      remarkMermaid,
      remarkCodeBlock,
      [remarkLinkPreview, { ...io.linkPreview, imageBase: '/link-previews/' }],
    ] as any[],
    // remarkRehype's labels are the Japanese ones; rehypeFootnoteLabels
    // gives the other languages theirs
    rehypePlugins: [rehypeFigureCaption, perLang(rehypeFootnoteLabels, { en: labels.en.footnotes })] as any[],
    remarkRehype: { footnoteLabel: labels.ja.footnotes.label, footnoteBackLabel: labels.ja.footnotes.backLabel },
    smartypants: false,
  };
}
