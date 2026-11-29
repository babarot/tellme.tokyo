import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Posts: content/post/<year>/<slug>/index.mdx, or index.md for the posts
// migrated from Hugo (tools/hugo-to-astro.py)
const SOURCES = ['content/post/**/index.{md,mdx}'];

const post = defineCollection({
  loader: glob({
    pattern: SOURCES,
    base: '.',
    // "content/post/2026/foo/index.mdx" -> "2026/foo"
    generateId: ({ entry }) => entry.replace(/^content\/post\//, '').replace(/\/index\.mdx?$/, ''),
  }),
  schema: z.object({
    title: z.string(),
    // Kept as the raw string: the URL takes YYYY-MM-DD from it as written,
    // which is what Hugo did, so no timezone conversion can shift the day.
    // An unquoted YAML date (date: 2026-09-27) arrives as a Date at UTC midnight.
    date: z
      .union([z.string(), z.date()])
      .transform((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d))
      .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
    slug: z.string().optional(),
    description: z.string().optional().default(''),
    // draft: still being written; built only in dev and previews.
    // hidden: withdrawn; never built for production or previews, as if the
    // post did not exist (only a local build asked for it: src/lib/posts.ts).
    draft: z.boolean().optional().default(false),
    hidden: z.boolean().optional().default(false),
    // show a table of contents (h2 and h3)
    toc: z.boolean().optional().default(false),
    tags: z.array(z.string()).optional().default([]),
  }),
});

// Translations of a post, next to it: content/post/<year>/<slug>/index.<lang>.mdx.
// The date, slug and tags are the post's; a translation has only its own
// title and description, and is shown in the states the post is (draft and
// hidden of its own as well).
const translation = defineCollection({
  loader: glob({
    pattern: ['content/post/**/index.*.{md,mdx}'],
    base: '.',
    // "content/post/2025/gomi/index.en.mdx" -> "2025/gomi/en"
    generateId: ({ entry }) => entry.replace(/^content\/post\//, '').replace(/\/index\.([a-z]{2})\.mdx?$/, '/$1'),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional().default(''),
    draft: z.boolean().optional().default(false),
    hidden: z.boolean().optional().default(false),
    // the links between the post and this translation under their titles
    // (both ways); hreflang stays either way
    langSwitch: z.boolean().optional().default(true),
  }),
});

export const collections = { post, translation };
