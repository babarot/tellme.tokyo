// The preview, inside the editor's iframe: a post page of the live blog
// (src/api/frame.ts) whose <article> is replaced with the post being edited,
// rendered here on every message from the editor.
import { initGalleries } from '../../../src/plugins/gallery/client';
import { initCarousels } from '../../../src/plugins/carousel/client';
import { initLightbox } from '../../../src/plugins/lightbox/client';
import { initToc } from '../../../src/plugins/toc/client';
import { initTweets } from '../../../src/plugins/embed/client';
import { initMermaid } from '../../../src/plugins/mermaid/client';
import { initCodeBlocks } from '../../../src/plugins/code-block/client';
import { ui } from '../../../src/lib/i18n';
import { articleHtml } from './article';
import { browserIO } from './io';
import { createRenderer, resolveImages } from './render';
import type { PreviewMessage } from './protocol';
import './preview.css';

declare global {
  interface Window {
    twttr?: { widgets?: { load(el?: Element): void } };
  }
}

const article = document.querySelector('article')!;
let renderer: ReturnType<typeof createRenderer> | undefined;
let rawBase = '';
let cleanup: (() => void)[] = [];
// the newest message wins: a render still running when the next comes is dropped
let latest = 0;

async function show({ path, text, raw }: Extract<PreviewMessage, { type: 'render' }>) {
  const id = ++latest;
  if (!renderer || raw !== rawBase) {
    rawBase = raw;
    renderer = createRenderer(await browserIO({ raw }), raw, async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return res.text();
    });
  }
  let html: string;
  try {
    const rendered = await renderer(text, path);
    rendered.html = resolveImages(rendered.html, `${raw}${path.replace(/\/[^/]+$/, '')}`);
    html = articleHtml(rendered);
  } catch (e) {
    if (id !== latest) return;
    html = `<div class="preview-error"><p>描けなかった。</p><pre>${String((e as Error).message ?? e).replace(/</g, '&lt;')}</pre></div>`;
  }
  if (id !== latest) return;
  const y = window.scrollY;
  for (const stop of cleanup) stop();
  article.innerHTML = html;
  // Post.astro's script, on the new content
  const t = ui.ja;
  initGalleries(article);
  cleanup = [initCarousels(article), initToc(article)];
  initLightbox(article, t.lightbox);
  initTweets(article);
  // widgets.js loads once; tweets added after that are not turned into embeds
  // by themselves
  window.twttr?.widgets?.load(article);
  initMermaid();
  initCodeBlocks(article, { label: t.copy, copiedLabel: t.copied });
  window.scrollTo(0, y);
}

addEventListener('message', (e: MessageEvent<PreviewMessage>) => {
  if (e.origin !== location.origin || e.data?.type !== 'render') return;
  void show(e.data);
});

parent.postMessage({ type: 'ready' } satisfies PreviewMessage, location.origin);
