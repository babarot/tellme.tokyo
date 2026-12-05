---
name: crit-live
description: Review a post as it renders on the local dev server with Crit's live mode, so the comments land on the page the reader sees (layout, figures, link cards) while every fix goes into the post's source. Use when the user asks to review the rendered page or preview with Crit ("critでプレビューをレビュー", "crit liveで開いて", "ブラウザの表示でcritレビュー"), or hands over a localhost URL of a post together with crit. For a review of the .mdx source text, use crit-mdx.
---

# Crit live review of a post on the dev server

Follow the global `crit` skill for the review loop (launching in the background, relaying the URL, waiting for Finish Review, reading comments, replying, the next round). This skill settles which URL Crit opens and where fixes go.

## The URL

Crit drops the trailing slash and the query string from the URL it is given, and Astro's dev server answers 404 to a post URL without the trailing slash. So never hand Crit the post URL as is: append `index.html`, which the dev server serves and Crit leaves alone.

```
http://localhost:4321/post/<YYYY>/<MM>/<DD>/<slug>/index.html
http://localhost:4321/en/post/<YYYY>/<MM>/<DD>/<slug>/index.html   # an English translation
```

The date and slug come from the post's front matter (`date`, `slug`). If the user gave a URL, keep its path and only make it end in `/index.html`.

## Steps

1. Make sure the dev server is up and serves this worktree:

   ```bash
   mise run dev status
   ```

   If it is not running, start it with `mise run dev --background` (published and draft posts, which covers a draft). If it is running from another worktree (`lsof -a -p <pid> -d cwd`), ask before stopping it; it may be the user's.

2. Check the page answers before launching Crit, so a wrong date or slug shows up here and not as a blank review:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$url"   # expect 200
   ```

3. Run `crit status`. If it lists a live review of another URL for this worktree, stop it first with `crit stop`.

4. Launch in the background, as the global skill says, and relay the `open http://localhost:<port>/live` line from its output:

   ```bash
   crit live "$url"
   ```

   A warning `upstream returned 404` on startup means the URL is wrong; stop and fix it rather than handing the user a 404 page.

   If the daemon fails with `proxy port <n> already in use`, another process holds Crit's default port; do not stop it. Pick a free port with `-p <port>` (the proxy takes the next one).

5. Comments point at the rendered page, not at source lines. Find the text in the source by the comment's quote and fix it there:
   - body text: `content/post/<year>/<slug>/index.mdx` (or `index.en.mdx`)
   - a figure: `content/post/<year>/<slug>/figures/<name>.part.html`
   - layout, components or styles shared by every post: under `src/`; say so in the reply, since the change reaches other posts

   The dev server reloads the page after each edit, so the next round shows the fixes without restarting Crit.

   The round's output lists comments but not the user's replies to them. Before treating a round with no new comments as approval, read the review file (`crit status` prints its path) for replies on unresolved comments. Look at every reply by the user on an unresolved comment, not only those after a time you guess; a reply can come in while you are still fixing the previous round.

6. When the review is approved, stop the daemon with `crit stop`. Leave the dev server running if it was already running before step 1; stop it (`mise run dev stop`) only if this skill started it.
