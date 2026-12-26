import { describe, expect, it } from 'vitest';
import { render } from '../shared/test-utils';
import remarkKv from './remark';

const kv = (source: string) => render(source, { remark: [remarkKv], path: 'post.md', gfm: true });
const row = (key: string, value: string) => `<tr><th scope="row">${key}</th><td>${value}</td></tr>`;
const table = (...rows: string[]) => `<table class="kv"><tbody>${rows.join('')}</tbody></table>`;

describe('remarkKv', () => {
  it('makes a row of each line, its key the row header', async () => {
    expect(await kv(':::kv\n行数 | 91,099\nテスト比率|1.16\n:::')).toBe(table(row('行数', '91,099'), row('テスト比率', '1.16')));
  });

  it('keeps inline Markdown in keys and values', async () => {
    expect(await kv(':::kv\n`a|b` | see [docs](https://example.com) **now**\n:::')).toBe(
      table(row('<code>a|b</code>', 'see <a href="https://example.com">docs</a> <strong>now</strong>')),
    );
  });

  it('leaves later bars to the value', async () => {
    expect(await kv(':::kv\nstate | on | off\n:::')).toBe(table(row('state', 'on | off')));
  });

  it('reads lines set apart by a blank line as one table', async () => {
    expect(await kv(':::kv\na | 1\n\nb | 2\n:::')).toBe(table(row('a', '1'), row('b', '2')));
  });

  it.each([
    [':::kv\n:::', 3, 'holds "key | value" lines, found none'],
    [':::kv\na | 1\nb\n:::', 5, 'needs "key | value" on each line'],
    [':::kv\n| 1\n:::', 4, 'needs "key | value" on each line'],
    [':::kv\na |\n:::', 4, 'needs "key | value" on each line'],
    [':::kv\n- a | 1\n:::', 4, 'holds only "key | value" lines, found a list'],
  ])('fails the build on a mistake, naming the line: %s', async (source, line, message) => {
    await expect(kv(`text\n\n${source}`)).rejects.toThrow(`post.md:${line}: :::kv ${message}`);
  });
});
