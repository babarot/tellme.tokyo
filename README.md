<picture>
  <source media="(prefers-color-scheme: dark)" srcset="content/post/2016/2179/2026-10-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="content/post/2016/2179/2026-10-light.png">
  <img alt="tellme.tokyo" src="content/post/2016/2179/2026-10-light.png">
</picture>

<!--
Past looks, each named by the month it began:

![2015-05](content/post/2016/2179/2015-05.png)
![2017-07](content/post/2016/2179/2017-07.png)
![2024-12-light](content/post/2016/2179/2024-12-light.png)
![2024-12-dark](content/post/2016/2179/2024-12-dark.png)
-->

babarot's blog, at https://tellme.tokyo/. Built with [Astro](https://astro.build/) and served from Cloudflare Workers.

```sh
mise install       # Node
mise run dev       # http://localhost:4321/, installing the dependencies first when they changed
mise run post ls   # list posts; also open, tags and check
mise run post edit # pick posts with fzf and open them in the editor
pnpm test
pnpm build         # into dist/
```

`mise run dev --help` and `mise run post --help` show the options.

Posts are in `content/post/<year>/<slug>/`. How the site is put together, and how to write posts: [AGENTS.md](AGENTS.md).

The Markdown plugins (gallery, carousel, link cards and the rest) are in `src/plugins/`, each folder standing on its own: [src/plugins/README.md](src/plugins/README.md).
