// Setter Open Graph-tagger (bilde, tittel, ingress) for enkeltnyheter på /nyheter/?a=<slug>,
// slik at Facebook, LinkedIn, Messenger m.fl. viser riktig forhåndsvisning når en nyhet deles.
// Nyhetssiden rendres i nettleseren, så delingsrobotene ser ellers bare «NBK | Nyheter».

const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export default async (request, context) => {
  const url = new URL(request.url);
  const slug = url.searchParams.get('a');
  const response = await context.next();

  if (!slug || !/^[\p{L}\p{N}_-]+$/u.test(slug)) return response;
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response;

  let n;
  try {
    const r = await fetch(new URL(`/content/nyheter/${encodeURIComponent(slug)}.json`, url.origin));
    if (!r.ok) return response;
    n = await r.json();
  } catch {
    return response;
  }
  if (!n || !n.title) return response;

  const pageUrl = `${url.origin}/nyheter/?a=${encodeURIComponent(slug)}`;
  const image = n.image ? new URL(encodeURI(n.image), url.origin).href : `${url.origin}/apple-touch-icon.png`;
  const description = n.summary || '';

  const tags = [
    `<meta name="description" content="${esc(description)}"/>`,
    `<meta property="og:type" content="article"/>`,
    `<meta property="og:site_name" content="Norsk Brettseilerklubb"/>`,
    `<meta property="og:locale" content="nb_NO"/>`,
    `<meta property="og:url" content="${esc(pageUrl)}"/>`,
    `<meta property="og:title" content="${esc(n.title)}"/>`,
    `<meta property="og:description" content="${esc(description)}"/>`,
    `<meta property="og:image" content="${esc(image)}"/>`,
    n.date ? `<meta property="article:published_time" content="${esc(n.date)}"/>` : '',
    `<meta name="twitter:card" content="summary_large_image"/>`,
    `<link rel="canonical" href="${esc(pageUrl)}"/>`,
  ]
    .filter(Boolean)
    .join('\n');

  let html = await response.text();
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>NBK | ${esc(n.title)}</title>\n${tags}`);

  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(html, { status: response.status, headers });
};

export const config = { path: ['/nyheter', '/nyheter/'] };
