// Reads images from the post's folder with sharp, for the gallery and carousel
// plugins' imageSize and edgeColor options (shared/directive.ts). Node only.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { EdgeColor, ImageSize } from './directive';

// Width and height of an image referenced from a post, read from the file.
// Undefined for remote images or files that cannot be read.
export const imageSize: ImageSize = async (url, postFile) => {
  const file = localImage(url, postFile);
  if (!file) return undefined;
  try {
    const { width, height, orientation } = await sharp(file).metadata();
    if (!width || !height) return undefined;
    // EXIF orientations 5-8 are rotated by 90 degrees
    return orientation && orientation >= 5 ? { width: height, height: width } : { width, height };
  } catch {
    return undefined;
  }
};

// The color most of an image's outermost pixels share, as "#rrggbb": for a
// screenshot, the background its content sits on. Undefined for remote images
// or files that cannot be read. An animated image is read from its first frame.
export const edgeColor: EdgeColor = async (url, postFile) => {
  const file = localImage(url, postFile);
  if (!file) return undefined;
  try {
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const counts = new Map<number, number>();
    const add = (x: number, y: number) => {
      const i = (y * width + x) * channels;
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
    };
    for (let x = 0; x < width; x++) (add(x, 0), add(x, height - 1));
    for (let y = 1; y < height - 1; y++) (add(0, y), add(width - 1, y));
    const [rgb] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
    return `#${rgb.toString(16).padStart(6, '0')}`;
  } catch {
    return undefined;
  }
};

// The file of an image referenced from a post, if it is local and exists.
function localImage(url: string, postFile: string | undefined) {
  if (!postFile || /^[a-z]+:/i.test(url) || url.startsWith('/')) return undefined;
  const file = path.resolve(path.dirname(postFile), decodeURI(url));
  return fs.existsSync(file) ? file : undefined;
}
