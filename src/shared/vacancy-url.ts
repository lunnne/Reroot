/**
 * Safe vacancy-URL key: lowercase scheme and host (done by URL), default port dropped,
 * fragment and known tracking parameters (utm_*, fbclid, gclid) removed, parameter order
 * normalised. Path case, trailing slash, "www.", other parameters and ports are kept
 * because they may identify a different vacancy or requisition.
 */
export function canonicalUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  for (const key of [...u.searchParams.keys()])
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
  u.searchParams.sort();
  return `${u.protocol}//${u.host}${u.pathname}${u.search}`;
}
