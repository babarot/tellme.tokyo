// Checks the JWT that Cloudflare Access puts on every request it lets through
// (the Cf-Access-Jwt-Assertion header). Access in front is not relied on
// alone: a request that reaches the Worker another way, or under a policy
// widened by mistake, has no valid token for the one allowed address.

export type AccessConfig = {
  teamDomain: string; // <team>.cloudflareaccess.com
  aud: string; // the application's AUD tag
  email: string; // the one address let in
};

type Jwk = JsonWebKey & { kid?: string };
export type FetchKeys = (url: string) => Promise<Jwk[]>;

type Claims = {
  aud?: string | string[];
  iss?: string;
  exp?: number;
  nbf?: number;
  email?: string;
};

// Reads the settings from the Worker's secrets; undefined when any is missing,
// so a Worker deployed before it is set up lets no one in.
export function accessConfig(env: Record<string, unknown>): AccessConfig | undefined {
  const text = (k: string) => (typeof env[k] === 'string' ? (env[k] as string).trim() : '');
  const teamDomain = text('ACCESS_TEAM_DOMAIN')
    .replace(/^https:\/\//, '')
    .replace(/\/+$/, '');
  const aud = text('ACCESS_AUD');
  const email = text('ALLOWED_EMAIL');
  return teamDomain && aud && email ? { teamDomain, aud, email } : undefined;
}

// The address the token was issued to, or undefined when the request is not
// to be let in. Never throws.
export async function verifyAccess(
  request: Request,
  config: AccessConfig,
  fetchKeys: FetchKeys = fetchAccessKeys,
  now = Date.now(),
): Promise<string | undefined> {
  try {
    const token = request.headers.get('Cf-Access-Jwt-Assertion');
    if (!token) return;
    const parts = token.split('.');
    if (parts.length !== 3) return;
    const [head, body, sig] = parts;
    const header = JSON.parse(decodeText(head)) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return;

    const key = await signingKey(config.teamDomain, header.kid, fetchKeys, now);
    if (!key) return;
    const signed = new TextEncoder().encode(`${head}.${body}`);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(sig), signed))) return;

    const claims = JSON.parse(decodeText(body)) as Claims;
    const seconds = now / 1000;
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(config.aud)) return;
    if (claims.iss !== `https://${config.teamDomain}`) return;
    if (typeof claims.exp !== 'number' || claims.exp <= seconds) return;
    if (typeof claims.nbf === 'number' && claims.nbf > seconds) return;
    if (!claims.email || claims.email.toLowerCase() !== config.email.toLowerCase()) return;
    return claims.email;
  } catch {
    return;
  }
}

async function fetchAccessKeys(url: string): Promise<Jwk[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
}

// The team's public keys, kept for an hour. Access rotates them, so a kid not
// in the cache fetches them again, at most once a minute.
const KEEP = 60 * 60 * 1000;
const RETRY = 60 * 1000;
const cache = new Map<string, { keys: Map<string, CryptoKey>; at: number }>();

async function signingKey(
  teamDomain: string,
  kid: string,
  fetchKeys: FetchKeys,
  now: number,
): Promise<CryptoKey | undefined> {
  const cached = cache.get(teamDomain);
  const age = cached ? now - cached.at : Infinity;
  if (cached && age < KEEP && (cached.keys.has(kid) || age < RETRY)) return cached.keys.get(kid);

  const keys = new Map<string, CryptoKey>();
  for (const jwk of await fetchKeys(`https://${teamDomain}/cdn-cgi/access/certs`)) {
    if (!jwk.kid || jwk.kty !== 'RSA') continue;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
      'verify',
    ]);
    keys.set(jwk.kid, key);
  }
  cache.set(teamDomain, { keys, at: now });
  return keys.get(kid);
}

// For tests: forget the cached keys
export function clearKeyCache(): void {
  cache.clear();
}

function decode(part: string): Uint8Array<ArrayBuffer> {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function decodeText(part: string): string {
  return new TextDecoder().decode(decode(part));
}
