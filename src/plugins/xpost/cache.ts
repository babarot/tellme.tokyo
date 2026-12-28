// Posts kept in a JSON file (commit it), so a build does not depend on X, and
// a card stays when the post or X's endpoint goes away. What is kept is what
// the post looked like when it was first read, the counts included. A failed
// fetch is kept too, and tried again once it is older than `retryAfterDays`.
// The pictures are saved as files by an ImageStore and named here.
import type { JsonStore } from '../shared/store';
import type { Tweet } from './parse';

export type SavedImage = { file: string; width: number; height: number };

// Where the pictures are saved: link-preview's imageFiles() in a build.
export type ImageStore = {
  /** whether the saved image `file` is there */
  has(file: string): boolean;
  /** fetches and saves an image. null: it could not be saved */
  save(url: string): Promise<SavedImage | null>;
};

export type TweetEntry = Tweet & {
  fetchedAt: string;
  /** the saved copies of `avatar` and of each of `media` (null: not saved) */
  saved?: { avatar: SavedImage | null; media: (SavedImage | null)[] };
  /** when saving one of the pictures last failed */
  imageFailedAt?: string;
};
export type Entry = TweetEntry | { id: string; failed: true; fetchedAt: string };
export type Entries = Record<string, Entry>;

/** a post with the saved copies of its pictures, ready to draw */
export type Card = Tweet & { avatarImage: SavedImage | null; mediaImages: (SavedImage | null)[] };

const olderThan = (date: string, now: Date, days: number) => now.getTime() - new Date(date).getTime() >= days * 86_400_000;

// Whether an entry is still good to use (pure).
export function isFresh(entry: Entry | undefined, now: Date, retryAfterDays: number): entry is Entry {
  if (!entry) return false;
  if (!('failed' in entry)) return true;
  return !olderThan(entry.fetchedAt, now, retryAfterDays);
}

// Whether to try saving the pictures again (pure): one is missing, and the
// last failure is older than the retry period.
export function needsImages(entry: TweetEntry, has: (file: string) => boolean, now: Date, retryAfterDays: number): boolean {
  const ok = (image: SavedImage | null | undefined) => !!image && has(image.file);
  const complete = !!entry.saved && (!entry.avatar || ok(entry.saved.avatar)) && entry.media.every((_, i) => ok(entry.saved!.media[i]));
  if (complete) return false;
  return !entry.imageFailedAt || olderThan(entry.imageFailedAt, now, retryAfterDays);
}

export type CacheOptions = {
  store: JsonStore<Entries>;
  images: ImageStore;
  /** days before a failed fetch or image is tried again. Default 30 */
  retryAfterDays?: number;
  now?: () => Date;
};

export function createCache({ store, images, retryAfterDays = 30, now = () => new Date() }: CacheOptions) {
  let entries: Entries | undefined;
  const load = () => (entries ??= store.read());
  const save = () => store.write(load());
  // One fetch per post, and one save per picture, even when several posts
  // embed it at once.
  const pending = new Map<string, Promise<Card | null>>();
  const pendingImages = new Map<string, Promise<SavedImage | null>>();
  const saveImage = (url: string) => {
    if (!pendingImages.has(url)) pendingImages.set(url, images.save(url).catch(() => null));
    return pendingImages.get(url)!;
  };
  const usable = (image: SavedImage | null | undefined) => (image && images.has(image.file) ? image : null);

  async function withImages(entry: TweetEntry): Promise<Card> {
    if (needsImages(entry, images.has, now(), retryAfterDays)) {
      const keep = (image: SavedImage | null | undefined, url: string) => usable(image) ?? saveImage(url);
      const [avatar, ...media] = await Promise.all([
        entry.avatar ? keep(entry.saved?.avatar, entry.avatar) : null,
        ...entry.media.map((m, i) => keep(entry.saved?.media[i], m.url)),
      ]);
      entry.saved = { avatar, media };
      if ((avatar || !entry.avatar) && media.every(Boolean)) delete entry.imageFailedAt;
      else entry.imageFailedAt = now().toISOString();
      save();
    }
    const { fetchedAt, saved, imageFailedAt, ...tweet } = entry;
    return { ...tweet, avatarImage: usable(saved?.avatar), mediaImages: tweet.media.map((_, i) => usable(saved?.media[i])) };
  }

  return {
    // The post `id` with its pictures, from the cache or else from `fetchTweet`.
    // null: it could not be read.
    async get(id: string, fetchTweet: (id: string) => Promise<Tweet | null>): Promise<Card | null> {
      if (!pending.has(id)) {
        pending.set(
          id,
          (async () => {
            let entry = load()[id];
            if (!isFresh(entry, now(), retryAfterDays)) {
              const tweet = await fetchTweet(id).catch(() => null);
              const fetchedAt = now().toISOString();
              entry = load()[id] = tweet ? { ...tweet, fetchedAt } : { id, failed: true, fetchedAt };
              save();
            }
            return 'failed' in entry ? null : withImages(entry);
          })(),
        );
      }
      return pending.get(id)!;
    },
  };
}
