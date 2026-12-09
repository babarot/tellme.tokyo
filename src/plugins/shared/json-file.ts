// A JsonStore (store.ts) kept in a JSON file, for a build. Node only.
import fs from 'node:fs';
import path from 'node:path';
import type { JsonStore } from './store';

// An object keyed by URL or the like. A missing file reads as {}; keys are
// written sorted, so the committed file changes only where an entry does.
export function jsonFile<T extends Record<string, unknown>>(file: string): JsonStore<T> {
  const abs = path.resolve(file);
  return {
    read: () => (fs.existsSync(abs) ? JSON.parse(fs.readFileSync(abs, 'utf8')) : {}),
    write(value) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      const sorted = Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
      fs.writeFileSync(abs, JSON.stringify(sorted, null, 2) + '\n');
    },
  };
}
