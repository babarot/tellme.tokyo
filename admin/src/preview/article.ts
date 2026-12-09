// The inside of the blog's <article> (src/layouts/Post.astro) for a rendered
// post: the title, date, updated date and state, the table of contents twice
// (beside the column, and at the top below xl), and the body. Copied from
// Post.astro, as its classes; change the two together.
import { buildToc, tocHtml } from '../../../src/plugins/toc/toc';
import { ui } from '../../../src/lib/i18n';
import type { Rendered } from './render';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The date as src/content.config.ts keeps it: the string as written, or an
// unquoted YAML date (a Date at UTC midnight) as YYYY-MM-DD
const dateOf = (value: unknown) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? ''));

export function articleHtml({ html, frontmatter, headings, derived }: Rendered): string {
  const t = ui.ja;
  const date = dateOf(frontmatter.date);
  // formatDate (src/lib/posts.ts)
  const day = date.slice(0, 10);
  const updated = derived.updated > day ? derived.updated : undefined;
  const state = frontmatter.hidden ? 'hidden' : frontmatter.draft ? 'draft' : 'published';
  const hidden = new Set<string>(['footnote-label', ...(derived.revisionHiddenHeadings ?? [])]);
  const toc = frontmatter.toc ? tocHtml(buildToc(headings.filter((h) => !hidden.has(h.slug)))) : '';
  return `
    ${toc ? `<aside class="absolute top-0 left-full ml-12 hidden h-full w-56 xl:block"><nav class="toc sticky top-16" aria-label="${t.toc}"><p class="toc-label">${t.toc}</p>${toc}</nav></aside>` : ''}
    <header class="mb-10">
      <h1 class="text-xl leading-snug font-semibold text-heading md:text-2xl">${esc(String(frontmatter.title ?? ''))}</h1>
      <p class="mt-2 text-sm text-subtle tabular-nums">
        <time datetime="${esc(date)}" class="font-mono">${esc(day)}</time>
        ${updated ? `<span class="ml-2">(<time datetime="${esc(updated)}" class="font-mono">${esc(updated)}</time> ${t.updated})</span>` : ''}
        ${state !== 'published' ? `<span class="ml-2 text-[10px] font-semibold tracking-wider uppercase ${state === 'hidden' ? 'text-hidden' : 'text-draft'}">${state}</span>` : ''}
      </p>
    </header>
    ${toc ? `<nav class="toc toc-chapters xl:hidden" aria-label="${t.toc}"><p class="toc-label">${t.toc}</p>${toc}</nav>` : ''}
    <div class="article">${html}</div>`;
}
