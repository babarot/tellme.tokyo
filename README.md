<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/2026-10-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/2026-10-light.png">
  <img alt="tellme.tokyo" src="docs/screenshots/2026-10-light.png">
</picture>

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
