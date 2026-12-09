# admin

The post editor at https://dont.tellme.tokyo/: a Worker of its own, apart from the blog's (the repository root), behind Cloudflare Access. Only the author can open it.

It imports nothing from the blog and the blog imports nothing from it. It is its own pnpm project (`pnpm-workspace.yaml` here), so the blog's install and build leave it alone.

## How a request gets in

Every request, the page's files too, goes through `src/worker.ts` first (`run_worker_first`). It is let in only with a valid Access JWT in `Cf-Access-Jwt-Assertion` (`src/access.ts`): signed by the team's key (RS256), for this application's AUD tag, from the team's issuer, not expired, and issued to `ALLOWED_EMAIL`. Anything else gets the same plain 404, including a Worker whose secrets are not set yet.

Access in front is not relied on alone: `workers_dev` and `preview_urls` are off, since those URLs would reach the Worker without Access, and the JWT check stops a request that reaches it some other way or under an Access policy widened by mistake.

## Develop

```sh
cd admin
pnpm install
echo 'DEV_EMAIL=you@example.com' > .dev.vars   # gitignored
pnpm dev     # vite build, then wrangler dev on http://localhost:8787/
pnpm test
pnpm check   # wrangler types, then tsc
```

No Access stands in front of `wrangler dev`, so `DEV_EMAIL` lets requests in, and only on localhost (`pnpm dev` runs `wrangler dev --host localhost`; without `--host`, wrangler hands the Worker the custom domain as the request's host). It is never set on the deployed Worker.

## Set up on Cloudflare

Once, by hand:

1. Zero Trust > Access > Applications: a self-hosted application for `dont.tellme.tokyo`, with a policy that allows only the author's address (one-time PIN by email). Note its Application Audience (AUD) tag.
2. Deploy once from here, `pnpm build && pnpm exec wrangler deploy`, since a build configuration can only be attached to a Worker that exists. This adds `dont.tellme.tokyo` as the Worker's custom domain (`routes` in `wrangler.jsonc`); until the secrets are set it answers 404 to everyone.
3. Workers Builds: connect the Worker to this repository, with root directory `admin`, build command `pnpm build`, deploy command `pnpm exec wrangler deploy`, build watch paths `admin/*`, and builds for non-production branches off (there are no preview URLs to build for).
4. The Worker's secrets (Settings > Variables and Secrets, as Secret): `ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`), `ACCESS_AUD`, `ALLOWED_EMAIL`. Secrets, not plain variables, so a deploy never resets them.
5. The blog's Workers Builds project: exclude `admin/*` from its build watch paths, so a change here does not rebuild the blog.
