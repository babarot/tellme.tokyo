import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import tailwindcss from '@tailwindcss/vite';
import { markdownOptions, shikiConfig } from './src/lib/markdown';
import { edgeColor, imageSizes } from './src/plugins/shared/image-file';
import { jsonFile } from './src/plugins/shared/json-file';
import { imageFiles } from './src/plugins/link-preview/image';
import bodyFont from './src/fonts/integration';

export default defineConfig({
  site: 'https://tellme.tokyo',
  trailingSlash: 'always',
  build: { format: 'directory' },
  markdown: {
    // unified instead of the default Sätteri, for the remark/rehype plugin
    // ecosystem. The plugins and their options: src/lib/markdown.ts
    // What the embeds were read as is committed in .embeds/, not in .cache/:
    // a production build was seen using an earlier build's .cache/ instead of
    // the committed one.
    processor: unified(
      markdownOptions({
        imageSize: imageSizes({ cache: jsonFile('.embeds/image-sizes.json') }),
        edgeColor,
        githubCode: { cache: jsonFile('.embeds/github-code.json') },
        linkPreview: { cache: jsonFile('.embeds/link-previews.json'), images: imageFiles('public/link-previews') },
        xpost: { cache: jsonFile('.embeds/xposts.json'), images: imageFiles('public/xposts') },
      }),
    ),
    shikiConfig,
  },
  // sitemap-index.xml (Hugo's /sitemap.xml redirects to it: public/_redirects);
  // bodyFont: the body font, subset to the site's characters (src/fonts/)
  integrations: [mdx(), sitemap(), bodyFont()],
  vite: {
    plugins: [tailwindcss()],
  },
});
