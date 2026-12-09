import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessConfig, clearKeyCache, verifyAccess, type AccessConfig, type FetchKeys } from './access';

const config: AccessConfig = { teamDomain: 'team.cloudflareaccess.com', aud: 'aud-tag', email: 'me@example.com' };
const NOW = Date.UTC(2026, 11, 10, 12);
const seconds = NOW / 1000;

let keys: CryptoKeyPair;
let other: CryptoKeyPair;
let jwks: (JsonWebKey & { kid?: string })[];
let fetched: number;
const fetchKeys: FetchKeys = async () => {
  fetched++;
  return jwks;
};

const rsa = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };

beforeAll(async () => {
  keys = (await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])) as CryptoKeyPair;
  other = (await crypto.subtle.generateKey(rsa, true, ['sign', 'verify'])) as CryptoKeyPair;
});

beforeEach(async () => {
  clearKeyCache();
  fetched = 0;
  jwks = [await jwk(keys.publicKey, 'k1')];
});

// The Workers types give exportKey a union of the jwk and raw results
const jwk = async (key: CryptoKey, kid: string) => ({ ...((await crypto.subtle.exportKey('jwk', key)) as JsonWebKey), kid });

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const part = (value: object) => b64(new TextEncoder().encode(JSON.stringify(value)));

async function token(claims: object, opts: { kid?: string; alg?: string; key?: CryptoKey } = {}): Promise<string> {
  const head = part({ alg: opts.alg ?? 'RS256', kid: opts.kid ?? 'k1', typ: 'JWT' });
  const body = part(claims);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', opts.key ?? keys.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64(new Uint8Array(sig))}`;
}

const good = {
  aud: ['aud-tag'],
  iss: 'https://team.cloudflareaccess.com',
  exp: seconds + 600,
  iat: seconds - 60,
  email: 'me@example.com',
};

const request = (jwt?: string) =>
  new Request('https://dont.tellme.tokyo/', jwt ? { headers: { 'Cf-Access-Jwt-Assertion': jwt } } : {});

const check = (jwt?: string, now = NOW) => verifyAccess(request(jwt), config, fetchKeys, now);

describe('verifyAccess', () => {
  it('lets in a token signed by the team for the allowed address', async () => {
    expect(await check(await token(good))).toBe('me@example.com');
  });

  it('takes an aud given as a string and an address in other case', async () => {
    expect(await check(await token({ ...good, aud: 'aud-tag', email: 'Me@Example.com' }))).toBe('Me@Example.com');
  });

  it('refuses a request without a token', async () => {
    expect(await check()).toBeUndefined();
  });

  it('refuses a token that is not a JWT', async () => {
    expect(await check('garbage')).toBeUndefined();
    expect(await check('a.b.c')).toBeUndefined();
  });

  it('refuses a token signed by another key', async () => {
    expect(await check(await token(good, { key: other.privateKey }))).toBeUndefined();
  });

  it('refuses a token whose claims were changed after signing', async () => {
    const [head, , sig] = (await token(good)).split('.');
    expect(await check(`${head}.${part({ ...good, email: 'me@example.com ' })}.${sig}`)).toBeUndefined();
  });

  it('refuses an algorithm other than RS256', async () => {
    expect(await check(await token(good, { alg: 'none' }))).toBeUndefined();
    expect(await check(await token(good, { alg: 'HS256' }))).toBeUndefined();
  });

  it('refuses another application, another team, another address', async () => {
    expect(await check(await token({ ...good, aud: ['other'] }))).toBeUndefined();
    expect(await check(await token({ ...good, iss: 'https://evil.cloudflareaccess.com' }))).toBeUndefined();
    expect(await check(await token({ ...good, email: 'someone@example.com' }))).toBeUndefined();
    expect(await check(await token({ ...good, email: undefined }))).toBeUndefined();
  });

  it('refuses an expired token, one without exp, and one not valid yet', async () => {
    expect(await check(await token({ ...good, exp: seconds - 1 }))).toBeUndefined();
    expect(await check(await token({ ...good, exp: undefined }))).toBeUndefined();
    expect(await check(await token({ ...good, nbf: seconds + 60 }))).toBeUndefined();
  });

  it('keeps the keys, and fetches them again for an unknown kid at most once a minute', async () => {
    await check(await token(good));
    await check(await token(good));
    expect(fetched).toBe(1);

    // Access rotated its keys: k2 is new
    jwks = [...jwks, await jwk(other.publicKey, 'k2')];
    const rotated = await token(good, { kid: 'k2', key: other.privateKey });
    expect(await check(rotated, NOW + 30_000)).toBeUndefined();
    expect(fetched).toBe(1);
    expect(await check(rotated, NOW + 61_000)).toBe('me@example.com');
    expect(fetched).toBe(2);
  });

  it('refuses when the keys cannot be fetched', async () => {
    const failing: FetchKeys = async () => {
      throw new Error('down');
    };
    expect(await verifyAccess(request(await token(good)), config, failing, NOW)).toBeUndefined();
  });
});

describe('accessConfig', () => {
  it('reads the secrets, tolerating a scheme and a trailing slash on the team domain', () => {
    expect(
      accessConfig({ ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com/', ACCESS_AUD: 'aud-tag', ALLOWED_EMAIL: 'me@example.com' }),
    ).toEqual(config);
  });

  it('is undefined while any secret is missing', () => {
    expect(accessConfig({ ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', ACCESS_AUD: 'aud-tag' })).toBeUndefined();
    expect(accessConfig({ ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', ACCESS_AUD: ' ', ALLOWED_EMAIL: 'me@example.com' })).toBeUndefined();
  });
});
