# admin

The post editor at https://dont.tellme.tokyo/: a Worker of its own, apart from the blog's (the repository root), behind Cloudflare Access. Only the author can open it.

It is its own pnpm project (`pnpm-workspace.yaml` here), so the blog's install and build leave it alone. The blog imports nothing from it. It imports from the blog only what its preview needs to render a post as the blog does: the plugins (`src/plugins/`), the Markdown settings (`src/lib/markdown.ts`) and the figure renderer (`src/lib/figure.ts`), with what they import. So building it needs the blog's dependencies installed too (`pnpm install` at the repository root).

## What it does

- `#/`: the posts, newest first, from one GraphQL query (`src/api/github.ts`).
- `#/new` (the + on the list): a new post from a year, a slug and a title, as `content/post/<year>/<slug>/index.mdx` with the front matter in the schema's order and `draft: true`, committed to `GITHUB_BRANCH` and opened in the editor (`src/api/new-post.ts`). A folder that has a post already, as `index.md` or `index.mdx`, is refused: Astro takes both as the same post.
- `#/edit/<path>`: the post in CodeMirror. Saving is one commit to `GITHUB_BRANCH` through the Contents API, from the blob the edit started at: when the file changed since, GitHub answers 409 and nothing is written. Unsaved edits are kept in localStorage per post and offered back on the next open.
- The editor shows the Markdown as the blog's article sets it on the lines the cursor is not on: the marks of headings, emphasis, inline code, links and quotes are hidden and a `-` list shows bullets (`src/page/live.ts`). Only the view changes. What the blog renders its own way (the front matter, a directive's own lines, footnote definitions, MDX components, HTML, tables, images, fenced code), a link with no text and anything written over several lines stays as written.
- The round button swaps the editor and the preview. The preview (`/preview/`) is a post page of the live blog with its `<article>` replaced by the post being edited, rendered in the browser with the blog's plugins (`src/preview/`), so it has the blog's CSS, fonts and themes. The Worker passes the blog's `/_astro/`, `/fonts/` and `/link-previews/` through, since the blog's fonts are not served to other origins (`src/api/frame.ts`). Images, figures and the committed caches are read from raw.githubusercontent.com. What differs from the blog: images are the original files (the build makes WebP copies with sizes), a link not yet in the cache gets its card from the Worker (`/api/link-preview`) but no image until the next build, and characters no post has used yet fall back from the subset body font.

## API (`src/worker.ts`)

| | |
|---|---|
| `GET /api/posts` | the list: path, title, date, draft, hidden |
| `GET /api/post?path=` | a post's text and blob sha |
| `PUT /api/post` | `{ path, text, sha, message }`: commit; 409 when the file changed since `sha` |
| `GET /api/new-post?year=&slug=` | the post already in that folder, if any |
| `POST /api/post` | `{ year, slug, title, message }`: commit a new post; 409 when the folder has one |
| `GET /api/link-preview?url=` | a link card for the preview, by the blog's fetcher |

## How a request gets in

Every request, the page's files too, goes through `src/worker.ts` first (`run_worker_first`). It is let in only with a valid Access JWT in `Cf-Access-Jwt-Assertion` (`src/access.ts`): signed by the team's key (RS256), for this application's AUD tag, from the team's issuer, not expired, and issued to `ALLOWED_EMAIL`. Anything else gets the same plain 404, including a Worker whose secrets are not set yet.

Access in front is not relied on alone: `workers_dev` and `preview_urls` are off, since those URLs would reach the Worker without Access, and the JWT check stops a request that reaches it some other way or under an Access policy widened by mistake.

## Develop

```sh
cd admin
pnpm install
(cd .. && pnpm install)   # the blog's dependencies, for the preview
printf 'DEV_EMAIL=you@example.com\nGITHUB_TOKEN=...\n' > .dev.vars   # gitignored
pnpm dev     # vite build, then wrangler dev on http://localhost:8787/
pnpm test
pnpm check   # wrangler types, then tsc for the Worker and for the page (tsconfig.page.json)
```

No Access stands in front of `wrangler dev`, so `DEV_EMAIL` lets requests in, and only on localhost (`pnpm dev` runs `wrangler dev --host localhost`; without `--host`, wrangler hands the Worker the custom domain as the request's host). It is never set on the deployed Worker. `GITHUB_TOKEN` there writes to the real repository: a save from `wrangler dev` is a commit to `main`, which deploys the blog.

## Set up on Cloudflare

Once, by hand:

1. Zero Trust > Access > Applications: a self-hosted application for `dont.tellme.tokyo`, with a policy that allows only the author's address (one-time PIN by email). Note its Application Audience (AUD) tag.
2. Deploy once from here, `pnpm build && pnpm exec wrangler deploy`, since a build configuration can only be attached to a Worker that exists. This adds `dont.tellme.tokyo` as the Worker's custom domain (`routes` in `wrangler.jsonc`); until the secrets are set it answers 404 to everyone.
3. Workers Builds: connect the Worker to this repository, with root directory `admin`, build command `pnpm -C .. install --frozen-lockfile && pnpm build` (the preview imports the blog's code), deploy command `pnpm exec wrangler deploy`, and builds for non-production branches off (there are no preview URLs to build for). Build watch paths: `admin/*`, and what the preview imports from the blog, `src/plugins/*`, `src/lib/markdown.ts`, `src/lib/figure.ts`, `src/lib/i18n.ts`, `src/lib/per-lang.ts`, `package.json` and `pnpm-lock.yaml`; without them, a change to a plugin would deploy the blog but leave the preview on the old code.
4. A fine-grained personal access token for this repository only, with Contents: read and write. Saves are commits as its owner.
5. The Worker's secrets (Settings > Variables and Secrets, as Secret, or `pnpm exec wrangler secret put <name>`): `ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`), `ACCESS_AUD`, `ALLOWED_EMAIL`, `GITHUB_TOKEN`. Secrets, not plain variables, so a deploy never resets them. The repository and branch are plain variables in `wrangler.jsonc`.
6. The blog's Workers Builds project: exclude `admin/*` from its build watch paths, so a change here does not rebuild the blog.
