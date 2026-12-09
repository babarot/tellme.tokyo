// Where a plugin keeps what it fetched (a cache), as one JSON value. A build
// passes jsonFile() (json-file.ts), which keeps it in a file to commit; a page
// in a browser can pass one that holds the committed file's contents.
export type JsonStore<T> = { read(): T; write(value: T): void };

// Kept in memory only: the default when no store is given.
export function memoryStore<T>(value: T): JsonStore<T> {
  return { read: () => value, write: (next) => void (value = next) };
}
