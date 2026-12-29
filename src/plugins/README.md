# plugins

Self-contained pieces of the Markdown pipeline and the article UI. Each folder
works on its own: it does not import site code (only `shared/`), and its CSS
takes colors from CSS variables with fallbacks, so a folder can be copied into
another Astro (or any unified) project as is.

| plugin | what it does | parts |
|---|---|---|
| `gallery` | `:::gallery` of images as a justified gallery (rows of equal height filling the width); smaller copies via srcset for the grid | remark, style, client, layout, thumbnails |
| `carousel` | `:::carousel` of images, one at a time with prev/next, indicators, autoplay, swipe; image titles as captions | remark, style, client, state |
| `lightbox` | click a photo inside `[data-lightbox]` to see it large; prev/next, counter, keys, swipe | style, client, viewer |
| `toc` | table of contents from the headings; marks the section being read; a heading hidden until an input is checked (an ancestor with `data-shown-by="<input id>"`) is shown when its link is clicked | style, client, toc |
| `embed` | `::tweet` (X's own embed, loaded by its script), `::youtube`, `::spotify`, `::slideshare` | remark, style, client, providers |
| `mermaid` | ```` ```mermaid ```` code blocks drawn as diagrams; follows the color scheme | remark, style, client |
| `revision` | updates to an old post that keep what it said: `:::addendum` (a dated note) and `::::revisions` of `:::version` blocks, newest first (past ones under `<details>`, or `view=tabs`: tabs switched by CSS radios, no script); passes `updated` and the ids of past versions' headings (`revisionHiddenHeadings`) to the page as front matter | remark, style |
| `img` | `:::img` for one image, or several side by side in one row, with options: `width` (most px), `scheme` (light or dark only), `frame` (a thin line around it) | remark, style |
| `kv` | `:::kv` of `key \| value` lines as a table without a header row, the keys as row headers | remark, style |
| `github-code` | `::github{url="https://github.com/<owner>/<repo>/blob/<ref>/<path>#L9-L19"}` shows those lines of the file, numbered as in the file, under a one-line header linking to it, with the ref (read at build time and cached in the `cache` store; `lang=` overrides the language) | remark, source, fetch, cache, style |
| `code-block` | a copy button on every code block (on hover; none on touch screens); ```` ```json:package.json ```` shows the file name above the code | remark, style, client |
| `link-preview` | a paragraph that is only a URL becomes a card with the page's title, description, image and icon (cached in the `cache` store; the image is saved once as a WebP by the `images` store, `imageFiles(dir)` in a build, and served from the site; failed fetches are retried after 30 days; `pnpm prune:link-previews` drops entries and images no post uses) | remark, urls, parse, fetch, image, cache, html, style |
| `heading-levels` | keeps the post title the only h1 without rewriting the source | remark |
| `figure-caption` | `![alt](src "caption")` alone in a paragraph (or wrapped in a link) becomes a figure with a caption | rehype |
| `footnote-labels` | renames the footnote section's heading and the back links' accessible name, for files that need other labels than remark-rehype's (a post in another language) | rehype |
| `directive-fallback` | turns directives nothing handled back into their text (`ratio:16` stays as written) | remark |
| `xpost` | `::xpost` becomes a card drawn from the post as read at build time from X's embed endpoint, or from its oEmbed API when that refuses (text, name and date only), with no script from X; a reply is drawn with the post it replies to, as `parent=cards|thread|snippet|false` says (cached in the `cache` store; the avatar and photos are saved by the `images` store, `imageFiles(dir)` in a build; failed fetches are retried after 30 days; a post that cannot be read stays a quote linking to it) | remark, parse, oembed, fetch, cache, html, style |
| `shared` | helpers shared by the plugins: directives, swipe, tests; `store.ts` is where a cache is kept; the Node-only pieces a build passes in as options are `image-file.ts` (gallery's `imageSize`, which also reads remote images once and keeps their sizes in a `cache` store; carousel's `edgeColor`; with sharp), `json-file.ts` (a cache in a JSON file) and `link-preview/image.ts`'s `imageFiles`. No remark plugin imports Node, so they also run in a browser | |

## Parts

- `remark.ts` / `rehype.ts`: the unified plugin, default export, options as its argument
- `style.css`: plain CSS (no Tailwind), colors via `--<plugin>-*` variables with fallbacks
- `client.ts`: browser behavior, an exported `init*()` to call from a page `<script>`
- the decisions behind that behavior, without the DOM: `gallery/layout.ts`, `carousel/state.ts`, `lightbox/viewer.ts`. `client.ts` only feeds them events and draws what they return, so the rules can be tested without a browser
- `*.test.ts`: tests, next to what they test (Vitest; browser-side ones run in happy-dom)

## Tests

```sh
pnpm test          # run once
pnpm test:watch    # rerun on change
```

The tests fix the behavior in place, in three layers:

- the DOM-free decisions (`layout`, `state`, `viewer`, `swipe`): the rules
  themselves, e.g. wrapping, autoplay timing, loading order. Most tests live here.
- what each remark/rehype plugin outputs, as HTML
- `client.test.ts` (happy-dom): only that the page is wired to those decisions,
  written from what a reader sees (buttons by their label, the photo by its alt)

happy-dom does no layout or painting, so anything that depends on them (sizes
on screen, image decoding in a real browser) is checked in a browser. `gallery/layout.test.ts` also pins how the galleries of
a real post are split into rows, so a change to the layout algorithm shows up.
`shared/test-utils.ts` runs Markdown through a unified pipeline like Astro's
(`gfm: true` to turn on GFM autolinks).

## Wiring (this site)

- plugins and their options: `src/lib/markdown.ts` (used by `astro.config.ts`)
- CSS and the color variables: `src/styles/global.css`
- client scripts: `src/layouts/Post.astro`
- options per language (a translated post): `perLang` in `src/lib/per-lang.ts`, labels in `src/lib/i18n.ts`

Directive plugins need `remark-directive` before them and `directive-fallback`
after them. `code-block` goes after `mermaid`, which takes its code blocks first, and
after `github-code`, whose code blocks get its copy button too.

## Options

```ts
[remarkGallery, { rowHeight: 150, gap: 5, thumbnailWidths: [300, 600, 900, 1200] }]
[remarkCarousel, { interval: 7000, autoplay: true, ratio: '16/9', indicator: 'dot', labels: { prev: 'Previous photo', next: 'Next photo', slide: 'Photo {n}' } }]
[rehypeFootnoteLabels, { label: 'Footnotes', backLabel: 'Back to content' }]
initLightbox(document, { prev: 'Previous photo', next: 'Next photo', close: 'Close' })
[remarkGitHubCode, { cacheFile: '.embeds/github-code.json' }]
[remarkLinkPreview, { cacheFile: '.embeds/link-previews.json', imageDir: 'public/link-previews', imageBase: '/link-previews/', retryAfterDays: 30 }]
[remarkXpost, { cache: jsonFile('.embeds/xposts.json'), images: imageFiles('public/xposts'), imageBase: '/xposts/', timeZone: 'Asia/Tokyo', localize: (path) => ({ locale: 'ja', labels: { likes: 'いいね {n}', replies: '返信 {n}', replyingTo: '{user} への返信' } }) }]
[remarkRevision, { labels: { addendum: 'Added {date}', latest: 'Latest', previous: 'Previous', tabs: 'Versions' } }]
```

Per use, as directive attributes:

```md
:::gallery{rowHeight=200 minRows=2}
::xpost{id=2105225009363128796 user=b4b4r07 layout=stack stats=true}
::xpost{id=2129117633098424626 user=almonk parent=thread layout=quote}
:::carousel{interval=5000 indicator=bar ratio=4/3 autoplay=false fit=contain backdrop=edge}
::::revisions{view=tabs}
```
