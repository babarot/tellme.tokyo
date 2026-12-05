---
name: translate-post
description: Write the English version of a post (index.en.mdx next to it) as an English post that says the same things as the Japanese one, not as a sentence-by-sentence translation; or bring an existing English version up to date after the original changed. Use when the user asks to translate a post or make an English version ("記事を英語化して", "英訳して", "英語版を作って", "英語版も直して", "英語版を追従させて").
---

# English version of a post

AGENTS.md says when a post gets an English version and what it is (the "translation" paragraph under "Writing posts"). This skill is how to write one. The model is the gomi post: `content/post/2025/gomi/index.en.mdx` against `index.mdx`. Read both before writing.

## What the author asked for

The first English gomi post followed the Japanese sentence by sentence, with a title translated word for word ("I updated gomi, a tool of mine"). It read stiff, and the author had it rewritten as "an English text that is not a translation at all but says the same thing" (commit `89cf84b`, `git show 89cf84b` shows every change). So:

- Write it as a post a native speaker would write about the same thing. Each paragraph says what the Japanese paragraph says; how it says it is free.
- Never add or remove a fact or a claim. Reordering, merging or splitting sentences, and dropping words that are filler in English, are fine. When in doubt whether something is filler or a fact, keep it.
- The title names the subject. Japanese titles often say what the author did ("自作ツールの gomi をアップデートした"); in English that tells the reader nothing, so name what the post is about ("Rewriting gomi's UI with Bubble Tea"). Offer two or three titles with a recommendation unless the user already chose one.

## Voice

The Japanese posts are written in plain form (常体), casual and first person. The English matches that, not a formal register:

- Contractions: didn't, it's, I'm, hasn't.
- Plain words over stiff ones: "What it does hasn't changed" rather than "The core functionality has not changed"; "the logic" rather than "the processing".
- Drop what only Japanese needs: 久しぶりに, 実は, らしい stacked on every sentence, explicit "I think" on each opinion. Keep one hedge where the original is really unsure ("it seems to have shaped React").
- Recast idiom rather than carrying it over: "使ってみたい気持ちの方が大きかった" became "I wanted to try it badly enough that I went ahead".
- Counting may change form if the fact holds: "UI を書き換えたのは2回目" became "the UI's third incarnation".
- No self-deprecation the original does not have, and none added for an English tone.

Before and after, from the gomi post:

> Until now, the UI was built with promptui. A few things bothered me, though: Ctrl+W (delete a word) did not work, interrupting with Ctrl+C broke the UI, and development had been stalled for a while in the first place.

> The old UI was built on promptui, which had a few rough edges: Ctrl+W didn't delete a word, Ctrl+C left the screen in a mess, and the project had stopped moving.

## What stays as it is

- Every link, image, footnote, directive and its options, code block and figure, in the same places. Translate text the reader sees: link text, image alt text and titles, captions, directive bodies (`addendum`, `revisions`/`version`), footnote text, Japanese comments in code. Keep command output and quoted text as they are.
- Names as their projects write them: "Bubble Tea", not "bubbletea (Bubble Tea)", when the original glosses one with the other.
- A link to a page that is only in Japanese gets " (in Japanese)" after it. This was the one addition the author kept in the gomi post.
- `addendum` and `version` dates are the original's.

## The file

`content/post/<year>/<slug>/index.en.mdx`, always `.mdx`, even when the original is a migrated `index.md`. MDX is stricter than Markdown: escape `{`, `}` and a bare `<` in text, and drop HTML comments (`<!-- -->`), which MDX does not accept.

Front matter, only these keys, in this order:

```yaml
---
title: "…"
description: ""        # an English description if the original has one
draft: true            # until the author has read it
hidden: false
langSwitch: true       # false drops the links between the two posts; ask if unsure
---
```

Date, slug and tags come from the original. The page is `/en/post/<YYYY>/<MM>/<DD>/<slug>/` and shows in the original's states (draft, hidden) as well as its own.

Figures: `<Partial name="…" />` resolves to the original's `figures/`, so a figure with no Japanese in it is shared as is. A figure with Japanese text gets an English copy, `figures/<name>-en.part.html`, used as `<Partial name="<name>-en" />` in the English post only; never change the original's figure. Run `pnpm check:figures` after.

## Updating an existing English version

When the original got an `addendum`, a `revisions` block or an in-place fix, bring the English version along in the same commit or the next one: add the same addendum or version in English, and reword the English text in place for in-place fixes. Text inside a past `version` is never edited, in either language.

## Steps

1. Read the original, the gomi pair, and `git show 89cf84b`.
2. Write `index.en.mdx` as above. Translate the whole post in one go, not paragraph by paragraph against the Japanese.
3. Read the English alone, without the Japanese, and fix whatever reads as translated. Then read it against the Japanese once more, paragraph by paragraph, for a fact or claim added or lost.
4. `pnpm check:posts`, `pnpm build` (with drafts if it is a draft: `POST_STATES=published,draft pnpm build`), and `pnpm check:figures` if a figure was added. Open `/en/post/…/` on the dev server in both color schemes if a figure, carousel or gallery is in the post (`/crit-live` reviews it there).
5. Report in the reply: the title and its alternatives, and every place the English departs from the Japanese in form (a merged sentence that changes emphasis, a recast count, a dropped gloss, an added "(in Japanese)"), so the author can check them. Leave it uncommitted or commit it as AGENTS.md says; the commit subject is like "Add an English translation of the <subject> post".
