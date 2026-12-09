// One HTML figure (figures/<name>.part.html next to a post) and how it is
// rendered. No Vite or Astro here, so the post editor's preview (admin/)
// renders figures with the same code; figures.ts finds them for the site.

export type Figure = {
  // "content/post/2026/foo/figures/zsh-startup": unique across the blog, used
  // as the @scope key so figures with the same name in two posts never mix
  key: string;
  // "content/post/2026/foo"
  postDir: string;
  name: string;
  source: string;
};

// The figure in the file at `path` ("/content/post/2026/foo/figures/x.part.html")
export function toFigure(path: string, source: string): Figure {
  const key = path.replace(/^\//, '').replace(/\.part\.html$/, '');
  const [postDir, name] = key.split('/figures/');
  return { key, postDir, name, source };
}

// Pulls the figure's own <style> blocks out and scopes them to the figure, so
// a plain `.box { }` in one figure never leaks into another.
export function renderFigure(figure: Figure): { html: string; css: string } {
  const styles: string[] = [];
  const html = figure.source.replace(/<style>([\s\S]*?)<\/style>/g, (_, css: string) => {
    styles.push(css);
    return '';
  });
  const css = styles.length ? `@scope ([data-fig="${figure.key}"]) {${styles.join('\n')}}` : '';
  return { html, css };
}

// The figure as it goes into a page: its scoped styles, then its HTML in a
// wrapper that `.fig` styles and the @scope rules find by data-fig.
export function figureHtml(figure: Figure): string {
  const { html, css } = renderFigure(figure);
  return (css ? `<style>${css}</style>` : '') + `<div class="fig not-prose" data-fig="${figure.key}">${html}</div>`;
}
