const fs = require('fs');
const path = require('path');

// Directories that need manifest files
const collections = ['nyheter', 'artikler', 'events', 'klubber', 'grener', 'dokumenter', 'lenker'];

collections.forEach(collection => {
  const dir = path.join(__dirname, 'public', 'content', collection);
  if (!fs.existsSync(dir)) {
    console.log(`Skipping ${collection}: directory not found`);
    return;
  }

  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.json') && f !== 'index.json')
    .sort()
    .reverse(); // newest first (filenames start with date)

  const manifestPath = path.join(dir, 'index.json');
  fs.writeFileSync(manifestPath, JSON.stringify(files, null, 2));
  console.log(`${collection}/index.json: ${files.length} entries`);
});

console.log('Manifests generated successfully.');

// Inject hero content from home.json into index.html so there is no flash of the static stand-in
(() => {
  const homePath = path.join(__dirname, 'public', 'content', 'pages', 'home.json');
  const indexPath = path.join(__dirname, 'public', 'index.html');
  if (!fs.existsSync(homePath) || !fs.existsSync(indexPath)) {
    console.log('Hero injection skipped: home.json or index.html not found');
    return;
  }
  const home = JSON.parse(fs.readFileSync(homePath, 'utf8'));
  let html = fs.readFileSync(indexPath, 'utf8');
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const sub = (re, val) => { if (val) html = html.replace(re, (m, p1, p2) => p1 + esc(val) + p2); };
  sub(/(<img id="hero-image"[^>]*\ssrc=")[^"]*(")/, home.hero_image);
  sub(/(<span id="hero-badge"[^>]*>)[\s\S]*?(<\/span>)/, home.hero_badge);
  sub(/(<h1 id="hero-title"[^>]*>)[\s\S]*?(<\/h1>)/, home.hero_title);
  sub(/(<p id="hero-subtitle"[^>]*>)[\s\S]*?(<\/p>)/, home.hero_subtitle);
  sub(/(<a id="hero-cta"[^>]*>)[\s\S]*?(<\/a>)/, home.hero_cta_text);
  sub(/(<a id="hero-secondary-cta"[^>]*>)[\s\S]*?(<\/a>)/, home.hero_secondary_cta);
  // CTA-lenkene kan overstyres fra home.json
  const href = (id, val) => {
    if (!val) return;
    html = html.replace(
      new RegExp(`(<a id="${id}"[^>]*\\shref=")[^"]*(")`),
      (m, p1, p2) => p1 + esc(val) + p2
    );
  };
  href('hero-cta', home.hero_cta_url);
  href('hero-secondary-cta', home.hero_secondary_cta_url);
  fs.writeFileSync(indexPath, html);
  console.log('Hero injected into index.html from home.json');
})();

// Inject legendekoppen content from legendekoppen.json
(() => {
  const lkPath = path.join(__dirname, 'public', 'content', 'pages', 'legendekoppen.json');
  const lkHtmlPath = path.join(__dirname, 'public', 'legendekoppen', 'index.html');
  if (!fs.existsSync(lkPath) || !fs.existsSync(lkHtmlPath)) {
    console.log('Legendekoppen injection skipped: files not found');
    return;
  }
  const lk = JSON.parse(fs.readFileSync(lkPath, 'utf8'));
  let html = fs.readFileSync(lkHtmlPath, 'utf8');
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const subSpan = (id, val) => {
    if (!val) return;
    html = html.replace(
      new RegExp(`(<[^>]+id="${id}"[^>]*>)[\\s\\S]*?(<\/[^>]+>)`),
      (m, open, close) => open + esc(val) + close
    );
  };
  subSpan('lk-badge',        lk.badge);
  subSpan('lk-title',        lk.title);
  subSpan('lk-subtitle',     lk.subtitle);
  subSpan('lk-hero-title',   lk.hero_title);
  subSpan('lk-hero-accent',  lk.hero_title_accent);
  subSpan('lk-hero-eyebrow', lk.hero_eyebrow);
  subSpan('lk-hero-cta',     lk.hero_cta);
  subSpan('lk-hero-cta2',    lk.hero_cta_secondary);
  subSpan('lk-stat1-label',  lk.hero_stat1_label);
  subSpan('lk-stat2-label',  lk.hero_stat2_label);
  subSpan('lk-stat3-label',  lk.hero_stat3_label);
  subSpan('lk-why-label',    lk.why_label);
  subSpan('lk-why-title',    lk.why_title);
  subSpan('lk-why-subtitle', lk.why_subtitle);
  subSpan('lk-why-junior',   lk.why_junior_tekst);
  subSpan('lk-wall-title',   lk.wall_title);
  subSpan('lk-wall-subtitle',lk.wall_subtitle);
  // hero-tekst er i en span
  if (lk.hero_tekst) {
    html = html.replace(
      /(<span id="lk-hero-tekst">)[\s\S]*?(<\/span>)/,
      (m, o, cl) => o + esc(lk.hero_tekst) + cl
    );
  }
  fs.writeFileSync(lkHtmlPath, html);
  console.log('Legendekoppen content injected from legendekoppen.json');
})();

// Artikler: generer én statisk side per artikkel på /artikler/<slug>/
// Kilde: public/content/artikler/ÅÅÅÅ-MM-DD-<slug>.json (redigeres i CMS).
// Slug = filnavnet uten dato-prefiks og .json. Oversikten ligger i public/artikler/index.html.
(() => {
  const dir = path.join(__dirname, 'public', 'content', 'artikler');
  const outRoot = path.join(__dirname, 'public', 'artikler');
  if (!fs.existsSync(dir) || !fs.existsSync(outRoot)) {
    console.log('Artikler skipped: directory not found');
    return;
  }
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // Enkel markdown → HTML (overskrifter, avsnitt, lister, sitat, fet/kursiv, lenker, bilder)
  const inline = (t) => esc(t)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" class="rounded-2xl my-6 w-full"/>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" class="text-primary underline underline-offset-2 hover:text-secondary">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  const md = (src) => {
    const lines = String(src || '').replace(/\r/g, '').split('\n');
    const out = [];
    let para = [], list = null, quote = [];
    const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
    const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
    const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`); quote = []; } };
    const flushAll = () => { flushPara(); flushList(); flushQuote(); };
    for (const raw of lines) {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) { flushAll(); continue; }
      if ((m = line.match(/^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/))) {
        flushAll();
        out.push(`<figure class="my-10"><div class="relative rounded-2xl overflow-hidden"><img src="${esc(m[2])}" alt="${esc(m[1])}" loading="lazy" class="w-full"/></div>${m[3] ? `<figcaption class="mt-2 text-sm text-on-surface-variant">${inline(m[3])}</figcaption>` : ''}</figure>`);
        continue;
      }
      if ((m = line.match(/^(#{2,4})\s+(.*)$/))) { flushAll(); const lvl = m[1].length; out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`); continue; }
      if ((m = line.match(/^\s*[-*]\s+(.*)$/))) { flushPara(); flushQuote(); if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); continue; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushPara(); flushQuote(); if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); continue; }
      if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); flushList(); quote.push(m[1]); continue; }
      flushList(); flushQuote(); para.push(line.trim());
    }
    flushAll();
    return out.join('\n');
  };
  const datoTekst = (d) => {
    const dt = new Date(d);
    if (isNaN(dt)) return '';
    const mnd = ['januar','februar','mars','april','mai','juni','juli','august','september','oktober','november','desember'];
    return `${dt.getUTCDate()}. ${mnd[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
  };

  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json');
  let n = 0;
  for (const f of files) {
    let a;
    try { a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { console.log(`Artikkel ${f}: ugyldig JSON, hoppet over`); continue; }
    if (a.draft) continue;
    const slug = f.replace(/\.json$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '');
    const url = `https://nbk.no/artikler/${slug}/`;
    const img = a.image ? (a.image.startsWith('http') ? a.image : `https://nbk.no${a.image}`) : '';
    const ld = {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: a.title, description: a.summary || '', datePublished: a.date,
      author: { '@type': 'Organization', name: a.author || 'Norsk Brettseilerklubb' },
      publisher: { '@type': 'Organization', name: 'Norsk Brettseilerklubb', url: 'https://nbk.no/' },
      mainEntityOfPage: url, ...(img ? { image: img } : {})
    };
    const html = `<!DOCTYPE html>
<html class="light" lang="no"><head>
<meta charset="utf-8"/>
<meta content="width=device-width, initial-scale=1.0" name="viewport"/>
<title>${esc(a.title)} | NBK</title>
<meta name="description" content="${esc(a.summary || '')}"/>
<link rel="canonical" href="${url}"/>
<meta property="og:type" content="article"/>
<meta property="og:title" content="${esc(a.title)}"/>
<meta property="og:description" content="${esc(a.summary || '')}"/>
<meta property="og:url" content="${url}"/>
${img ? `<meta property="og:image" content="${esc(img)}"/>` : ''}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml"/><link rel="icon" href="/favicon.ico" sizes="32x32"/><link rel="apple-touch-icon" href="/apple-touch-icon.png"/>
<link href="https://fonts.googleapis.com" rel="preconnect"/>
<link crossorigin="" href="https://fonts.gstatic.com" rel="preconnect"/>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300..700&amp;family=Plus+Jakarta+Sans:ital,wght@0,200..800;1,200..800&amp;family=Lexend:wght@100..900&amp;display=swap" rel="stylesheet"/>
<script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
<script>
  tailwind.config = { theme: { extend: { colors: {
    "primary": "#1d5a90", "on-primary": "#ffffff", "secondary": "#ab3600", "on-secondary": "#ffffff", "secondary-container": "#ff6e39",
    "outline-variant": "#c1c7d1", "outline": "#727780", "on-surface-variant": "#42474f", "on-surface": "#161c27",
    "surface": "#f9f9ff", "surface-container-low": "#f1f3ff", "surface-container-lowest": "#ffffff"
  }, fontFamily: { headline: ["Space Grotesk", "sans-serif"], body: ["Plus Jakarta Sans", "sans-serif"], label: ["Lexend", "sans-serif"] } } } };
</script>
<style>
  body { background: #f9f9ff; font-family: 'Plus Jakarta Sans', sans-serif; color: #161c27; }
  .artikkel { font-size: 1.125rem; line-height: 1.8; color: #2a303d; }
  .artikkel p { margin: 0 0 1.25em; }
  .artikkel h2 { font-family: 'Space Grotesk', sans-serif; font-weight: 800; font-style: italic; text-transform: uppercase; letter-spacing: -0.02em; color: #1d5a90; font-size: 1.75rem; line-height: 1.15; margin: 2.2em 0 0.6em; }
  .artikkel h3 { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 1.3rem; margin: 1.8em 0 0.5em; }
  .artikkel h4 { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 1.1rem; margin: 1.5em 0 0.4em; }
  .artikkel ul, .artikkel ol { margin: 0 0 1.25em 1.25em; }
  .artikkel ul { list-style: disc; } .artikkel ol { list-style: decimal; }
  .artikkel li { margin: 0.3em 0; padding-left: 0.25em; }
  .artikkel blockquote { border-left: 4px solid #ff6e39; padding: 0.2em 0 0.2em 1.2em; margin: 1.5em 0; font-style: italic; color: #42474f; }
</style>
</head>
<body>

<nav class="bg-surface/95 backdrop-blur-md sticky top-0 z-40 border-b border-outline-variant/30">
<div class="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
<a href="/"><img src="/img/nbk-logo-bla.svg" alt="NBK – Norsk Brettseilerklubb" class="h-10 w-auto"/></a>
<div class="hidden md:flex items-center gap-6 font-headline font-bold uppercase text-sm tracking-tight">
<a href="/" class="hover:text-primary">Nyheter</a>
<a href="/artikler/" class="text-primary border-b-2 border-primary pb-1">Artikler</a>
<a href="/grener/" class="hover:text-primary">Grener</a>
<a href="/events/" class="hover:text-primary">Events</a>
<a href="/medlemskap/" class="hover:text-primary">Medlemskap</a>
<a href="/om-oss/" class="hover:text-primary">Om Oss</a>
<a href="/seilnummer/" class="hover:text-primary">Seilnummer</a>
<a href="/legender/" class="hover:text-primary">Legender</a>
</div>
<a href="/medlemskap/" class="px-6 py-2.5 rounded-full bg-gradient-to-r from-secondary to-secondary-container text-on-secondary font-headline font-bold uppercase text-sm tracking-tight hover:scale-105 transition">Bli Medlem</a>
</div>
</nav>

<article class="max-w-3xl mx-auto px-6 pt-14 pb-20">
<a href="/artikler/" class="font-label text-xs font-bold uppercase tracking-[0.2em] text-outline hover:text-primary">&larr; Alle artikler</a>
<div class="mt-8 flex items-center gap-3 font-label text-sm">
${a.category ? `<span class="text-secondary font-bold uppercase tracking-[0.2em]">${esc(a.category)}</span><span class="w-1 h-1 rounded-full bg-outline-variant"></span>` : ''}
<time datetime="${esc(a.date)}" class="text-on-surface-variant">${datoTekst(a.date)}</time>
</div>
<h1 class="mt-4 font-headline text-4xl md:text-6xl font-black italic uppercase tracking-tighter leading-[0.95] text-on-surface">${esc(a.title)}</h1>
${a.summary ? `<p class="mt-6 text-xl text-on-surface-variant leading-relaxed">${esc(a.summary)}</p>` : ''}
${a.image ? `<div class="relative mt-10 rounded-3xl overflow-hidden shadow-2xl shadow-primary/10"><img src="${esc(a.image)}" alt="${esc(a.image_alt || a.title)}" class="w-full"/></div>` : ''}
<div class="artikkel mt-12">
${md(a.body)}
</div>
<p class="mt-12 pt-6 border-t border-outline-variant/50 text-sm text-on-surface-variant">${esc(a.author || 'Norsk Brettseilerklubb')}</p>
</article>

<footer class="bg-on-surface text-white py-12">
<div class="max-w-7xl mx-auto px-6 text-center">
<div class="font-headline italic font-bold text-2xl">NBK</div>
<p class="mt-2 text-sm text-white/60">Norsk Brettseilerklubb · Klasseklubb under Norges Seilforbund</p>
<p class="mt-1 text-sm text-white/60"><a href="mailto:post@nbk.no" class="hover:text-white">post@nbk.no</a> · Org.nr 974 459 183</p>
</div>
</footer>
<script src="/js/bildekreditt.js"></script>
</body></html>
`;
    const outDir = path.join(outRoot, slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
    n++;
  }
  console.log(`Artikler: ${n} sider generert`);
})();
