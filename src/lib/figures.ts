// HTML figures (figures/<name>.part.html next to a post), found through Vite.
// Shared by <Partial> and the figure catalog at /dev/figures/; one figure and
// how it is rendered: figure.ts.
import { toFigure, type Figure } from './figure';

const sources = import.meta.glob(['/content/post/**/figures/*.part.html'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export type { Figure };

export function allFigures(): Figure[] {
  return Object.entries(sources)
    .map(([path, source]) => toFigure(path, source))
    .sort((a, b) => b.key.localeCompare(a.key));
}

export function getFigure(postDir: string, name: string): Figure {
  const path = `/${postDir}/figures/${name}.part.html`;
  const source = sources[path];
  if (source === undefined) {
    throw new Error(`Figure not found: ${path}`);
  }
  return toFigure(path, source);
}
