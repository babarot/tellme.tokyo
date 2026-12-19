import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { imageSizes, type SizeEntries } from './image-file';
import { memoryStore } from './store';

const jpeg = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#888' } }).jpeg().toBuffer();
const url = 'https://example.com/a.jpg';

describe('imageSizes for a remote image', () => {
  it('downloads it once, reads its size and keeps it in the cache', async () => {
    const cache = memoryStore<SizeEntries>({});
    const fetchImage = vi.fn(async () => jpeg(400, 100));
    const size = imageSizes({ cache, fetchImage });
    const [a, b] = await Promise.all([size(url, 'post.md'), size(url, 'other.md')]);
    expect(a).toEqual({ width: 400, height: 100 });
    expect(b).toEqual(a);
    expect(fetchImage).toHaveBeenCalledTimes(1);
    expect(cache.read()).toEqual({ [url]: { width: 400, height: 100 } });
  });

  it('answers from the cache without downloading', async () => {
    const fetchImage = vi.fn(async () => null);
    const size = imageSizes({ cache: memoryStore<SizeEntries>({ [url]: { width: 3, height: 4 } }), fetchImage });
    expect(await size(url, 'post.md')).toEqual({ width: 3, height: 4 });
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it('keeps nothing when the image cannot be read, so the next build tries again', async () => {
    for (const fetchImage of [async () => null, async () => Buffer.from('not an image'), async () => Promise.reject(new Error('down'))]) {
      const cache = memoryStore<SizeEntries>({});
      expect(await imageSizes({ cache, fetchImage })(url, 'post.md')).toBeUndefined();
      expect(cache.read()).toEqual({});
    }
  });

  it('reads no remote image without a cache', async () => {
    const fetchImage = vi.fn(async () => jpeg(400, 100));
    expect(await imageSizes({ fetchImage })(url, 'post.md')).toBeUndefined();
    expect(fetchImage).not.toHaveBeenCalled();
  });
});
