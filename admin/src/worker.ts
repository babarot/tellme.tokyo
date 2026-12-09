import { accessConfig, verifyAccess } from './access';

type Bindings = {
  ASSETS: Fetcher;
  // .dev.vars only: the address `wrangler dev` acts as, since no Access
  // stands in front of it. Honored on localhost alone.
  DEV_EMAIL?: string;
};

export default {
  async fetch(request: Request, env: Bindings): Promise<Response> {
    if (!(await allowed(request, env))) return notFound();
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return out;
  },
} satisfies ExportedHandler<Bindings>;

async function allowed(request: Request, env: Bindings): Promise<boolean> {
  const host = new URL(request.url).hostname;
  if (env.DEV_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return true;
  const config = accessConfig(env);
  return !!config && !!(await verifyAccess(request, config));
}

// The same answer for every way of not getting in (no token, a bad one, the
// Worker not set up yet), so nothing tells what is behind it
function notFound(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
