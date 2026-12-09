// Unsaved edits kept in the browser (localStorage), per post, with the sha the
// edit started from: after a tab is closed, the next open of the post offers
// them back. Storage that fails (private mode, full) is ignored, so editing
// and saving work without it.
export type Draft = { text: string; sha: string; at: number };

const key = (path: string) => `draft:${path}`;

export function readDraft(path: string, storage: Storage = localStorage): Draft | undefined {
  try {
    const value = storage.getItem(key(path));
    return value ? (JSON.parse(value) as Draft) : undefined;
  } catch {
    return undefined;
  }
}

export function writeDraft(path: string, draft: Draft, storage: Storage = localStorage): boolean {
  try {
    storage.setItem(key(path), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function dropDraft(path: string, storage: Storage = localStorage) {
  try {
    storage.removeItem(key(path));
  } catch {
    // nothing kept, nothing to drop
  }
}
