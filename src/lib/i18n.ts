// The languages a page can be in. The site is Japanese; a post may have a
// translation next to it, content/post/<year>/<slug>/index.<lang>.mdx, served
// at /<lang>/post/<date>/<slug>/ (src/lib/posts.ts). Only the posts that have
// one are translated: there is no English index or feed.
//
// The text the site itself puts on a post page, per language. The Markdown
// plugins take theirs as options, picked per file (src/lib/per-lang.ts).

export const LANGS = ['ja', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const ui = {
  ja: {
    name: '日本語',
    ogLocale: 'ja_JP',
    description: 'babarot のブログ',
    updated: '更新',
    toc: '目次',
    original: '',
    copy: 'コピー',
    copied: 'コピーしました',
    lightbox: { prev: '前の写真', next: '次の写真', close: '閉じる' },
  },
  en: {
    name: 'English',
    ogLocale: 'en_US',
    description: "babarot's blog",
    updated: 'updated',
    toc: 'Contents',
    // after the link to the Japanese post, which is the original
    original: '(original)',
    copy: 'Copy',
    copied: 'Copied',
    lightbox: { prev: 'Previous photo', next: 'Next photo', close: 'Close' },
  },
} satisfies Record<Lang, unknown>;

// Options of the Markdown plugins, per language
export const markdown = {
  ja: {
    revision: { addendum: '{date} 追記', latest: '最新の文章', previous: '前の文章', tabs: '版' },
    carousel: { prev: '前の写真', next: '次の写真', slide: '{n} 枚目' },
    footnotes: { label: '脚注', backLabel: '本文に戻る' },
    xpost: { likes: 'いいね {n}', replies: '返信 {n}', replyingTo: '{user} への返信' },
  },
  en: {
    revision: { addendum: 'Added {date}', latest: 'Latest', previous: 'Previous', tabs: 'Versions' },
    carousel: { prev: 'Previous photo', next: 'Next photo', slide: 'Photo {n}' },
    footnotes: { label: 'Footnotes', backLabel: 'Back to content' },
    xpost: { likes: '{n} likes', replies: '{n} replies', replyingTo: 'Replying to {user}' },
  },
} satisfies Record<Lang, unknown>;

// "content/post/2025/gomi/index.en.mdx" -> "en"; a post's own file is Japanese
export function langOfFile(file: string | undefined): Lang {
  const lang = file?.match(/\/index\.([a-z]{2})\.mdx?$/)?.[1];
  return (LANGS as readonly string[]).includes(lang ?? '') ? (lang as Lang) : 'ja';
}
