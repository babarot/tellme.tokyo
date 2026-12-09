// Whether a request that writes comes from the editor's own page. Access
// lets a request in on its cookie, which a browser also sends with a form
// another site posts here; such a request has that site's Origin, and a
// form cannot send application/json without a preflight this Worker never
// answers. Both are required, so one that slips does not let it through.
export function fromOwnPage(request: Request): boolean {
  const url = new URL(request.url);
  const type = request.headers.get('content-type') ?? '';
  return request.headers.get('origin') === url.origin && /^application\/json\s*(;|$)/i.test(type) && request.headers.get('sec-fetch-site') !== 'cross-site';
}
