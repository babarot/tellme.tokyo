// A translation's Open Graph image, next to it: /en/post/2025/01/29/gomi/og.png.
// None when the design in use has one image for the whole site.
import type { APIContext } from 'astro';
import { getTranslations, postPath, formatDate, langOf, type Post, type Translation } from '../../../../lib/posts';
import { perPostOg, renderOg } from '../../../../og/render';

export async function getStaticPaths() {
  if (!perPostOg) return [];
  const translations = (await getTranslations()).filter(({ translation }) => langOf(translation) === 'en');
  return translations.map(({ post, translation }) => ({
    params: { path: postPath(post).replace(/^\/post\/|\/$/g, '') },
    props: { post, translation },
  }));
}

export async function GET({ props }: APIContext) {
  const { post, translation } = props as { post: Post; translation: Translation };
  const png = await renderOg({ title: translation.data.title, date: formatDate(post.data.date) });
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
}
