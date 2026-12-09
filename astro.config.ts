import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import tailwindcss from '@tailwindcss/vite';
import remarkDirective from 'remark-directive';
import remarkGallery from './src/plugins/gallery/remark';
import remarkCarousel from './src/plugins/carousel/remark';
import { edgeColor, imageSize } from './src/plugins/shared/image-file';
import { jsonFile } from './src/plugins/shared/json-file';
import { imageFiles } from './src/plugins/link-preview/image';
import remarkImg from './src/plugins/img/remark';
import remarkEmbed from './src/plugins/embed/remark';
import remarkGitHubCode from './src/plugins/github-code/remark';
import remarkRevision from './src/plugins/revision/remark';
import remarkMermaid from './src/plugins/mermaid/remark';
import remarkCodeBlock from './src/plugins/code-block/remark';
import remarkDirectiveFallback from './src/plugins/directive-fallback/remark';
import remarkHeadingLevels from './src/plugins/heading-levels/remark';
import remarkLinkPreview from './src/plugins/link-preview/remark';
import rehypeFigureCaption from './src/plugins/figure-caption/rehype';
import rehypeFootnoteLabels from './src/plugins/footnote-labels/rehype';
import { markdown as labels } from './src/lib/i18n';
import { perLang } from './src/lib/per-lang';
import bodyFont from './src/fonts/integration';

export default defineConfig({
  site: 'https://tellme.tokyo',
  trailingSlash: 'always',
  build: { format: 'directory' },
  markdown: {
    // unified instead of the default Sätteri, for the remark/rehype plugin ecosystem
    processor: unified({
      // Plugins live in src/plugins/ (see the README there). The directive ones
      // need remark-directive first and directive-fallback after them.
      // perLang: options per the post's language (a translation, index.en.mdx,
      // is in English; src/lib/i18n.ts).
      remarkPlugins: [
        remarkDirective,
        [remarkGallery, { rowHeight: 150, gap: 5, imageSize }],
        perLang(remarkCarousel, {
          ja: { interval: 7000, ratio: '16/9', indicator: 'dot', labels: labels.ja.carousel, edgeColor },
          en: { interval: 7000, ratio: '16/9', indicator: 'dot', labels: labels.en.carousel, edgeColor },
        }),
        remarkImg,
        remarkEmbed,
        [remarkGitHubCode, { cache: jsonFile('.cache/github-code.json') }],
        perLang(remarkRevision, { ja: { labels: labels.ja.revision }, en: { labels: labels.en.revision } }),
        remarkDirectiveFallback,
        remarkHeadingLevels,
        remarkMermaid,
        remarkCodeBlock,
        [remarkLinkPreview, { cache: jsonFile('.cache/link-previews.json'), images: imageFiles('public/link-previews'), imageBase: '/link-previews/' }],
      ],
      // remarkRehype's labels are the Japanese ones; rehypeFootnoteLabels
      // gives the other languages theirs
      rehypePlugins: [rehypeFigureCaption, perLang(rehypeFootnoteLabels, { en: labels.en.footnotes })],
      remarkRehype: { footnoteLabel: labels.ja.footnotes.label, footnoteBackLabel: labels.ja.footnotes.backLabel },
      smartypants: false,
    }),
    shikiConfig: {
      // light/dark for every site theme; extra keys are used by one theme only
      // (see "Shiki per theme" in src/styles/global.css)
      themes: { light: 'github-light', dark: 'github-dark', 'tokyo-night': 'tokyo-night' },
    },
  },
  // sitemap-index.xml (Hugo's /sitemap.xml redirects to it: public/_redirects);
  // bodyFont: the body font, subset to the site's characters (src/fonts/)
  integrations: [mdx(), sitemap(), bodyFont()],
  vite: {
    plugins: [tailwindcss()],
  },
});
