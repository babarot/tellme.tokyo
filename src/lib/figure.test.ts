import { describe, expect, it } from 'vitest';
import { figureHtml, toFigure } from './figure';

const figure = (source: string) => toFigure('/content/post/2026/foo/figures/bar.part.html', source);

describe('toFigure', () => {
  it('names a figure by its post and file', () => {
    expect(figure('')).toMatchObject({ key: 'content/post/2026/foo/figures/bar', postDir: 'content/post/2026/foo', name: 'bar' });
  });
});

describe('figureHtml', () => {
  it('scopes the figure\'s own styles to its wrapper', () => {
    expect(figureHtml(figure('<style>.box { color: red }</style><div class="box">x</div>'))).toBe(
      '<style>@scope ([data-fig="content/post/2026/foo/figures/bar"]) {.box { color: red }}</style>' +
        '<div class="fig not-prose" data-fig="content/post/2026/foo/figures/bar"><div class="box">x</div></div>',
    );
  });

  it('adds no style element to a figure without styles', () => {
    expect(figureHtml(figure('<p>x</p>'))).toBe('<div class="fig not-prose" data-fig="content/post/2026/foo/figures/bar"><p>x</p></div>');
  });
});
