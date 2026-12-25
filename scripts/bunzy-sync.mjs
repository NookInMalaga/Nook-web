// Descarga los artículos publicados en Bunzy y genera /blog con el diseño de Nook.
// Lo ejecuta .github/workflows/bunzy-blog.yml; los cambios llegan como pull request
// (versión de prueba en Vercel) y solo se publican cuando se aprueba el merge.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { marked } from 'marked';

const BASE = (process.env.BUNZY_BLOG_API_URL || 'https://app.bunzy.io').replace(/\/$/, '') + '/api/v1';
const KEY = process.env.BUNZY_BLOG_API_KEY;
const SITE = 'https://www.nookinmalaga.com';
if (!KEY) { console.error('Falta BUNZY_BLOG_API_KEY'); process.exit(1); }

async function api(path) {
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${KEY}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Bunzy API ${res.status} en ${path}: ${await res.text()}`);
  return res.json();
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const real = u => /\/media\/business\//.test(String(u || ''));
const clean = html => html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '')
  // Solo se conservan las fotos reales de Nook; las generadas por IA se quitan.
  .replace(/<p>\s*(<img[^>]*>)\s*<\/p>/gi, '$1').replace(/<img[^>]*src="([^"]*)"[^>]*>/gi, (m, u) => real(u) ? m.replace('<img', '<img loading="lazy"') : '');
const fecha = (iso, lang) => { try { return new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };

const CSS = `
:root{--cream:#ECEAE3;--cream-mid:#E0DDD4;--ink:#2E2C2B;--gray:#83807B;--text-mid:rgba(46,44,43,.72);--text-muted:rgba(96,92,85,.6);}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Poppins',sans-serif;background:var(--cream);color:var(--ink);line-height:1.7}
header{display:flex;justify-content:space-between;align-items:center;padding:16px 24px;border-bottom:1px solid rgba(96,92,85,.12)}
header img{height:34px;width:auto;display:block}
header a.back{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink);text-decoration:none}
main{max-width:720px;margin:0 auto;padding:48px 24px 72px}
.eyebrow{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--gray);margin-bottom:14px}
h1{font-family:'Cormorant Garamond',serif;font-weight:300;font-size:40px;line-height:1.15;margin-bottom:18px}
.meta{font-size:12px;color:var(--text-muted);margin-bottom:32px}
.cover{width:100%;height:auto;margin:0 0 32px;display:block}
.prose{font-size:15px;color:var(--text-mid)}
.prose h2{font-family:'Cormorant Garamond',serif;font-weight:400;font-size:28px;color:var(--ink);margin:40px 0 14px;line-height:1.2}
.prose h3{font-family:'Cormorant Garamond',serif;font-weight:400;font-size:22px;color:var(--ink);margin:28px 0 10px}
.prose p,.prose ul,.prose ol{margin-bottom:18px}.prose ul,.prose ol{padding-left:22px}
.prose a{color:var(--ink)}.prose img{max-width:100%;height:auto}
.prose blockquote{border-left:2px solid var(--gray);padding-left:18px;font-family:'Cormorant Garamond',serif;font-style:italic;font-size:20px}
.prose table{border-collapse:collapse;width:100%;margin-bottom:18px;font-size:14px}.prose td,.prose th{border-bottom:1px solid rgba(96,92,85,.2);padding:8px;text-align:left}
.box{background:var(--cream-mid);padding:24px 22px;margin:32px 0}.box h2{margin-top:0}
.cta{margin-top:48px;padding-top:32px;border-top:1px solid rgba(96,92,85,.15);text-align:center}
.btn{display:inline-block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--cream);background:var(--ink);padding:14px 28px;text-decoration:none}
.list a{display:block;text-decoration:none;color:inherit;padding:28px 0;border-bottom:1px solid rgba(96,92,85,.15)}
.list h2{font-family:'Cormorant Garamond',serif;font-weight:400;font-size:26px;line-height:1.2;margin-bottom:8px}
.list p{font-size:14px;color:var(--text-mid)}
footer{text-align:center;font-size:12px;color:var(--text-muted);padding:32px 24px;border-top:1px solid rgba(96,92,85,.12)}
footer a{color:inherit}
@media(min-width:769px){h1{font-size:50px}}`;

function page({ lang, title, description, canonical, ogImage, jsonLd, body }) {
  const en = lang === 'en';
  return `<!DOCTYPE html>
<html lang="${esc(lang)}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="NOOK by Emi Schobert">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage || SITE + '/og-nook.jpg')}">
<meta name="twitter:card" content="summary_large_image">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;1,400&family=Poppins:wght@300;400&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<header><a href="${en ? '/en/' : '/'}"><img src="/img/logo-nook.png" alt="NOOK by Emi Schobert" width="600" height="300"></a><a class="back" href="/blog/">Blog</a></header>
<main>
${body}
</main>
<footer>NOOK by Emi Schobert · Calle Strachan 11, Málaga · <a href="${en ? '/en/' : '/'}">nookinmalaga.com</a></footer>
</body>
</html>
`;
}

async function main() {
  const posts = [];
  for (let p = 1; p < 50; p++) {
    const r = await api(`/posts?page=${p}&limit=50`);
    const items = r?.data || [];
    posts.push(...items);
    const pg = r?.pagination || {};
    if (!items.length || (pg.totalPages && p >= pg.totalPages) || pg.hasNext === false || items.length < 50) break;
  }
  console.log(`Artículos publicados en Bunzy: ${posts.length}`);
  posts.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));

  const urls = [];
  for (const s of posts) {
    const post = await api(`/posts/${encodeURIComponent(s.slug)}`);
    if (!post) continue;
    const lang = (post.language || 'es').slice(0, 2);
    const en = lang === 'en';
    const canonical = `${SITE}/blog/${post.slug}/`;
    const seo = post.seo || {};
    let body = `<p class="eyebrow">${en ? 'Blog · NOOK' : 'Blog · NOOK'}</p>
<h1>${esc(post.title)}</h1>
<p class="meta">${esc(fecha(post.publishedAt, lang))}${post.readingMinutes ? ` · ${post.readingMinutes} min` : ''}</p>
${real(post.thumbnailUrl) ? `<img class="cover" src="${esc(post.thumbnailUrl)}" alt="${esc(post.title)}" loading="eager">` : ''}`;
    if (post.keyTakeaways?.length) body += `<div class="box prose"><h2>${en ? 'Key points' : 'En resumen'}</h2><ul>${post.keyTakeaways.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>`;
    body += `<div class="prose">${clean(marked.parse(post.markdown || ''))}</div>`;
    if (post.faq?.length) body += `<div class="box prose"><h2>${en ? 'FAQ' : 'Preguntas frecuentes'}</h2>${post.faq.map(f => `<h3>${esc(f.question)}</h3><p>${esc(f.answer)}</p>`).join('')}</div>`;
    body += `<div class="cta"><a class="btn" href="${en ? '/en/#reservas' : '/#reservas'}">${en ? 'Book a table' : 'Reserva tu mesa'}</a></div>`;
    await mkdir(`blog/${post.slug}`, { recursive: true });
    await writeFile(`blog/${post.slug}/index.html`, page({
      lang, title: seo.metaTitle || `${post.title} | NOOK by Emi Schobert`,
      description: seo.metaDescription || post.excerpt || '', canonical,
      ogImage: real(seo.ogImage) ? seo.ogImage : (real(post.thumbnailUrl) ? post.thumbnailUrl : undefined), jsonLd: seo.jsonLd ? JSON.parse(JSON.stringify(seo.jsonLd).replace(/https:\/\/cdn\.bunzy\.io\/media\/inline\/[^"]*/g, SITE + '/og-nook.jpg')) : undefined, body,
    }));
    urls.push({ loc: canonical, lastmod: String(post.updatedAt || post.publishedAt || '').slice(0, 10) });
  }

  if (posts.length) {
    const list = posts.map(p => `<a href="/blog/${esc(p.slug)}/"><h2>${esc(p.title)}</h2><p>${esc(p.excerpt)}</p></a>`).join('\n');
    await mkdir('blog', { recursive: true });
    await writeFile('blog/index.html', page({
      lang: 'es', title: 'Blog | NOOK by Emi Schobert', canonical: `${SITE}/blog/`,
      description: 'Historias, cocina y Málaga desde NOOK by Emi Schobert, en el centro histórico.',
      body: `<p class="eyebrow">NOOK by Emi Schobert</p><h1>Blog</h1><div class="list">${list}</div>`,
    }));
    urls.unshift({ loc: `${SITE}/blog/`, lastmod: urls[0]?.lastmod || '' });
  }

  // Sitemap: conserva las dos portadas y suma el blog.
  let sm = await readFile('sitemap.xml', 'utf8');
  sm = sm.replace(/\s*<!-- blog -->[\s\S]*<!-- \/blog -->/, '');
  if (urls.length) {
    const block = urls.map(u => `  <url>\n    <loc>${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}\n  </url>`).join('\n');
    sm = sm.replace('</urlset>', `  <!-- blog -->\n${block}\n  <!-- /blog -->\n</urlset>`);
  }
  await writeFile('sitemap.xml', sm);
}

main().catch(e => { console.error(e); process.exit(1); });
