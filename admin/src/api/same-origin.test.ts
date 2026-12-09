import { describe, expect, it } from 'vitest';
import { fromOwnPage } from './same-origin';

const post = (headers: Record<string, string>) => new Request('https://dont.tellme.tokyo/api/post', { method: 'POST', headers, body: '{}' });

describe('fromOwnPage', () => {
  it('takes JSON from the page itself', () => {
    expect(fromOwnPage(post({ origin: 'https://dont.tellme.tokyo', 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(fromOwnPage(post({ origin: 'https://dont.tellme.tokyo', 'content-type': 'application/json; charset=utf-8' }))).toBe(true);
  });

  it('refuses a form another site posts', () => {
    expect(fromOwnPage(post({ origin: 'https://evil.example', 'content-type': 'text/plain' }))).toBe(false);
    expect(fromOwnPage(post({ origin: 'https://evil.example', 'content-type': 'application/json' }))).toBe(false);
    expect(fromOwnPage(post({ origin: 'https://dont.tellme.tokyo', 'content-type': 'text/plain' }))).toBe(false);
    expect(fromOwnPage(post({ origin: 'https://dont.tellme.tokyo', 'content-type': 'application/x-www-form-urlencoded' }))).toBe(false);
    expect(fromOwnPage(post({ 'content-type': 'application/json' }))).toBe(false);
    expect(fromOwnPage(post({ origin: 'null', 'content-type': 'application/json' }))).toBe(false);
    expect(fromOwnPage(post({ origin: 'https://dont.tellme.tokyo', 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }))).toBe(false);
  });
});
