import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { jsonFile } from './json-file';

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'json-file-'));
  file = path.join(dir, 'sub', 'cache.json');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('jsonFile', () => {
  it('writes sorted by key and reads it back', () => {
    jsonFile(file).write({ 'https://b/': 1, 'https://a/': 2 });
    expect(fs.readFileSync(file, 'utf8')).toBe('{\n  "https://a/": 2,\n  "https://b/": 1\n}\n');
    expect(Object.keys(jsonFile(file).read())).toEqual(['https://a/', 'https://b/']);
  });

  it('reads a missing file as empty', () => {
    expect(jsonFile(file).read()).toEqual({});
  });
});
