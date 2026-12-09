// A new post: where it goes and what it starts with. Used by the Worker,
// which creates it, and by the page, which shows it before it is created.

// A post's folder name, as isPostPath (github.ts) takes it
export const SLUG = /^[a-z0-9][a-z0-9._-]*$/;

export const postPath = (year: string, slug: string) => `content/post/${year}/${slug}/index.mdx`;

// Today in Japan, where the author is: YYYY-MM-DD
export function today(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

// The front matter in the schema's order (tools/post.ts KEYS), starting as a
// draft so a commit to main does not publish it
export function newPostText({ title, slug, date }: { title: string; slug: string; date: string }): string {
  return ['---', `title: ${yamlString(title)}`, `date: ${date}`, `slug: ${yamlString(slug)}`, 'description: ""', 'draft: true', 'hidden: false', 'toc: false', 'tags: []', '---', '', ''].join('\n');
}

// A string as the posts write it: plain when YAML can only read it as that
// string, double-quoted otherwise (JSON's escapes are YAML's). Plain needs
// what no number, boolean, null or date has: a letter first, or a character
// past ASCII anywhere ("2026年に作ったもの"); and nothing YAML reads as
// structure. The blog reads it with the core schema (Astro's
// parseYaml); new-post.test.ts checks against it.
export function yamlString(s: string): string {
  const plain =
    (/^[A-Za-z]/.test(s) || (/[^\x00-\x7f]/.test(s) && /^[^\s\-?:,[\]{}#&*!|>'"%@`]/.test(s))) &&
    !/^(true|false|null)$/i.test(s) &&
    !/\s$/.test(s) &&
    !/: |:$| #|[\n\r\t]/.test(s);
  return plain ? s : JSON.stringify(s);
}
