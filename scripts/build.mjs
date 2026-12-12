// Gera o site estático em dist/.
// PREVIEW_ADS=1 node scripts/build.mjs  -> mostra caixas no lugar dos anúncios (só para testar o visual)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config, esc, slugify, markdown, readPosts, parseFrontmatter } from './lib.mjs';
import { CALCS, brl } from '../src/calculadoras.mjs';
import { T, atualizado, fill } from './preencher.mjs';

const DIST = path.join(ROOT, 'dist');
const site = new URL(config.siteUrl.replace(/\/?$/, '/'));
const BASE = site.pathname.replace(/\/$/, '');
const url = p => `${BASE}${p}`;
const abs = p => `${site.origin}${BASE}${p}`;
const PREVIEW_ADS = process.env.PREVIEW_ADS === '1';
const ORDEM = config.ordemCalculadoras.filter(s => CALCS[s]);
const tz = { timeZone: 'America/Sao_Paulo' };
const fmtDate = d => new Intl.DateTimeFormat('pt-BR', { ...tz, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
function write(rel, content) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// ---------- ícones (traço simples) ----------
const ICONS = {
  wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3h-4a2 2 0 0 0 0 4h4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"/>',
  door: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l4-4-4-4M14 12H3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  piggy: '<path d="M19 9c1.5 0 2 1 2 2.5S20 14 19 14l-1 3h-3v-2h-4v2H8l-1-3c-2-1-3-2.5-3-4.5C4 7 7 5 11 5c2 0 3.5.5 4.5 1.5L18 5v4z"/><circle cx="15" cy="10" r=".6"/>',
  umbrella: '<path d="M22 12a10 10 0 0 0-20 0h20zM12 12v7a2 2 0 0 0 4 0M12 2v1"/>',
  receipt: '<path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2zM8 9h8M8 13h8M8 17h5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
};
const icon = (n, size = 22) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

// ---------- anúncios (espaço reservado evita que a página "pule") ----------
function ad(pos) {
  const slot = config.adSlots?.[pos];
  if (PREVIEW_ADS) return `<div class="ad ad-${pos}"><span class="ad-label">Publicidade</span><div class="ad-fake">Anúncio · ${pos}</div></div>`;
  if (!config.adsenseClient || !slot) return '';
  return `<div class="ad ad-${pos}"><span class="ad-label">Publicidade</span><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(config.adsenseClient)}" data-ad-slot="${esc(slot)}" data-ad-format="${pos === 'lateral' ? 'vertical' : 'auto'}" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
}

const publisher = { '@type': 'Organization', name: config.siteName, url: abs('/'), logo: { '@type': 'ImageObject', url: abs('/logo.png'), width: 512, height: 512 } };
const wordmark = (() => { const w = esc(config.siteName).split(' '); return w.length > 1 ? `${w.slice(0, -1).join(' ')} <em>${w.at(-1)}</em>` : w[0]; })();

const posts = readPosts();
const postUrl = p => `/artigos/${p.slug}/`;
const capa = p => fs.existsSync(path.join(ROOT, 'content', 'capas', `${p.slug}.png`)) ? `/capas/${p.slug}.png` : null;
const shareBox = (link, texto) => { const u = encodeURIComponent(link), t = encodeURIComponent(texto); return `<div class="share"><span>Compartilhe:</span><a class="s-wa" href="https://api.whatsapp.com/send?text=${t}%20${u}" target="_blank" rel="noopener">WhatsApp</a><a class="s-tg" href="https://t.me/share/url?url=${u}&text=${t}" target="_blank" rel="noopener">Telegram</a><a class="s-fb" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener">Facebook</a></div>`; };
const catUrl = c => `/artigos/categoria/${slugify(c)}/`;
const catOf = p => config.categories.includes(p.category) ? p.category : 'Notícias';
const activeCats = config.categories.filter(c => posts.some(p => catOf(p) === c));

const PAGE_ORDER = ['sobre', 'politica-editorial', 'contato', 'politica-de-privacidade', 'termos-de-uso'];
const PAGES = fs.readdirSync(path.join(ROOT, 'content', 'pages')).filter(f => f.endsWith('.md')).map(f => {
  const { data } = parseFrontmatter(fs.readFileSync(path.join(ROOT, 'content', 'pages', f), 'utf8'));
  return { slug: f.replace(/\.md$/, ''), menu: data.menu || data.title };
}).sort((a, b) => (PAGE_ORDER.indexOf(a.slug) + 1 || 99) - (PAGE_ORDER.indexOf(b.slug) + 1 || 99));

const CALC_PAGES = Object.fromEntries(ORDEM.map(slug => {
  const file = path.join(ROOT, 'content', 'calculadoras', `${slug}.md`);
  const { data, body } = fs.existsSync(file) ? parseFrontmatter(fs.readFileSync(file, 'utf8')) : { data: {}, body: '' };
  return [slug, { slug, ...data, body, def: CALCS[slug] }];
}));
const calcTitle = s => CALC_PAGES[s].menu || CALCS[s].nome;

function layout({ title, description, canonical, body, jsonld = [], ogType = 'website', robots = 'index,follow,max-image-preview:large', extraHead = '', current = '', scripts = '', ogImage = null }) {
  const img = ogImage ? { src: ogImage, w: 1200, h: 675 } : { src: '/og-image.png', w: 1200, h: 630 };
  const fullTitle = title.includes(config.siteName) ? title : `${title} | ${config.siteName}`;
  const nav = [['/', 'Início', 'home'], ...ORDEM.slice(0, 5).map(s => [`/${s}/`, calcTitle(s), s]), ['/tabelas/', 'Tabelas', 'tabelas'], ['/artigos/', 'Artigos', 'artigos']];
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots}">
<meta name="theme-color" content="#064e3b">
${config.googleVerification ? `<meta name="google-site-verification" content="${esc(config.googleVerification)}">\n` : ''}<link rel="canonical" href="${abs(canonical)}">
<meta property="og:locale" content="pt_BR">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(config.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(canonical)}">
<meta property="og:image" content="${abs(img.src)}">
<meta property="og:image:width" content="${img.w}">
<meta property="og:image:height" content="${img.h}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${url('/favicon.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${url('/logo.png')}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.siteName)}" href="${url('/rss.xml')}">
<link rel="stylesheet" href="${url('/style.css')}">
${config.adsenseClient ? `<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(config.adsenseClient)}" crossorigin="anonymous"></script>\n` : ''}${extraHead}${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...j })}</script>`).join('\n')}
</head>
<body>
<header class="site-header"><div class="wrap header-row">
<a class="logo" href="${url('/')}"><img class="logo-mark" src="${url('/logo.svg')}" width="40" height="40" alt=""><span><strong>${wordmark}</strong><small>Calculadoras trabalhistas</small></span></a>
<span class="header-badge">${icon('shield', 16)} Tabelas oficiais ${T.ano}</span>
</div>
<nav class="topnav" aria-label="Menu"><div class="wrap">${nav.map(([h, n, k]) => `<a href="${url(h)}"${current === k ? ' aria-current="page"' : ''}>${esc(n)}</a>`).join('')}</div></nav>
</header>
${ad('topo')}
<main class="wrap">${body}</main>
<footer class="site-footer"><div class="wrap footer-grid">
<div><a class="logo logo-light" href="${url('/')}"><img class="logo-mark" src="${url('/logo.svg')}" width="40" height="40" alt=""><span><strong>${wordmark}</strong><small>Calculadoras trabalhistas</small></span></a>
<p>${esc(config.tagline)}.</p><p class="muted-f">Tabelas oficiais de ${T.ano}, atualizadas em ${atualizado}.</p></div>
<div><h2>Calculadoras</h2>${ORDEM.map(s => `<a href="${url(`/${s}/`)}">${esc(calcTitle(s))}</a>`).join('')}</div>
<div><h2>Institucional</h2>${PAGES.map(p => `<a href="${url(`/${p.slug}/`)}">${esc(p.menu)}</a>`).join('')}<a href="${url('/tabelas/')}">Tabelas ${T.ano}</a><a href="${url('/artigos/')}">Artigos</a></div>
</div>
<div class="wrap footer-bottom"><p>Os resultados são simulações com base na legislação e nas tabelas oficiais vigentes. Não substituem o cálculo do empregador, de um contador ou de um advogado.</p><p>© ${new Date().getFullYear()} ${esc(config.siteName)}</p></div>
</footer>
<div class="cookie" id="cookie" hidden><p>Usamos cookies para exibir anúncios e entender a audiência do site. Saiba mais na <a href="${url('/politica-de-privacidade/')}">Política de Privacidade</a>.</p><button type="button" onclick="localStorage.setItem('cookies-ok','1');this.parentNode.hidden=true">Entendi</button></div>
<script>if(!localStorage.getItem('cookies-ok'))document.getElementById('cookie').hidden=false</script>
${scripts}
</body>
</html>`;
}

const breadcrumbHtml = crumbs => `<nav class="crumbs" aria-label="Navegação">${crumbs.map((c, i) => i < crumbs.length - 1 ? `<a href="${url(c.path)}">${esc(c.name)}</a>` : `<span>${esc(c.name)}</span>`).join('<span class="sep">›</span>')}</nav>`;
const breadcrumbLd = crumbs => ({ '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(c.path) })) });
const faqLd = faq => ({ '@type': 'FAQPage', mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
const faqHtml = faq => faq.length ? `<section class="faq"><h2 id="perguntas-frequentes">Perguntas frequentes</h2>${faq.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>` : '';

const calcCard = s => `<a class="calc-card" href="${url(`/${s}/`)}"><span class="calc-ico">${icon(CALCS[s].icone)}</span><span><strong>${esc(calcTitle(s))}</strong><small>${esc(CALCS[s].curto)}</small></span></a>`;

// ---------- formulário da calculadora ----------
function campo(c) {
  const id = `f-${c.id}`;
  const ajuda = c.ajuda ? `<small class="ajuda">${esc(c.ajuda)}</small>` : '';
  if (c.tipo === 'check') return `<label class="campo campo-check"><input type="checkbox" name="${c.id}" id="${id}"${c.padrao ? ' checked' : ''}><span>${esc(c.label)}</span></label>`;
  let input;
  if (c.tipo === 'moeda') input = `<div class="input-moeda"><span>R$</span><input type="text" inputmode="decimal" autocomplete="off" name="${c.id}" id="${id}" data-moeda value="${(c.padrao || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}"></div>`;
  else if (c.tipo === 'numero') input = `<input type="number" inputmode="numeric" name="${c.id}" id="${id}" value="${c.padrao ?? 0}"${c.min !== undefined ? ` min="${c.min}"` : ''}${c.max !== undefined ? ` max="${c.max}"` : ''}>`;
  else if (c.tipo === 'data') input = `<input type="date" name="${c.id}" id="${id}"${typeof c.padrao === 'function' ? ' data-hoje' : ` value="${c.padrao}"`}>`;
  else input = `<select name="${c.id}" id="${id}">${c.opcoes.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(c.padrao) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  return `<div class="campo"><label for="${id}">${esc(c.label)}</label>${input}${ajuda}</div>`;
}
function calcWidget(slug) {
  const d = CALCS[slug];
  return `<section class="calc" data-calc="${slug}" aria-label="Calculadora de ${esc(d.nome)}">
<div class="calc-form"><form novalidate>${d.campos.map(campo).join('')}<button type="submit" class="btn-calc">Calcular</button></form></div>
<div class="resultado" aria-live="polite"><h2 class="res-titulo">Resultado</h2><div class="resultado-corpo"><p class="muted">Preencha os campos para ver o cálculo.</p></div>
<p class="res-rodape">${icon('shield', 14)} Tabelas oficiais de ${T.ano} · atualizadas em ${atualizado}. Resultado é uma simulação: confira com o RH da empresa.</p></div>
</section>`;
}
const calcScripts = `<script type="application/json" id="tabelas">${JSON.stringify(T)}</script>\n<script type="module" src="${url('/js/app.mjs')}"></script>`;

// ---------- páginas ----------
function sidebar(excluir) {
  return `<aside class="sidebar">
<section class="box"><h2 class="box-title">Outras calculadoras</h2><div class="side-calcs">${ORDEM.filter(s => s !== excluir).map(s => `<a href="${url(`/${s}/`)}">${icon(CALCS[s].icone, 18)}<span>${esc(calcTitle(s))}</span></a>`).join('')}</div></section>
${posts.length ? `<section class="box"><h2 class="box-title">Artigos recentes</h2><ul class="side-posts">${posts.slice(0, 5).map(p => `<li><a href="${url(postUrl(p))}">${esc(p.title)}</a></li>`).join('')}</ul></section>` : ''}
<div class="sticky">${ad('lateral')}</div>
</aside>`;
}

function calcPage(slug) {
  const c = CALC_PAGES[slug];
  const nome = calcTitle(slug);
  const crumbs = [{ name: 'Início', path: '/' }, { name: `Calculadora de ${nome}`, path: `/${slug}/` }];
  const faq = (c.faq || []).map(f => ({ q: fill(f.q), a: fill(f.a) }));
  let html = markdown(fill(c.body || ''), BASE);
  const toc = [...html.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)];
  const tocHtml = toc.length >= 3 ? `<nav class="toc" aria-label="Neste artigo"><strong>Nesta página</strong><ol>${toc.map(m => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join('')}</ol></nav>` : '';
  let count = 0;
  html = html.replace(/<\/p>/g, m => (++count === 3 ? `</p>\n${ad('conteudo')}` : m));
  const body = `${breadcrumbHtml(crumbs)}
<div class="calc-head"><span class="calc-ico calc-ico-lg">${icon(CALCS[slug].icone, 28)}</span><div><h1>${esc(fill(c.h1 || `Calculadora de ${nome} ${T.ano}`))}</h1><p class="lead">${esc(fill(c.intro || CALCS[slug].curto))}</p></div></div>
${calcWidget(slug)}
${ad('resultado')}
<div class="layout"><div class="main-col"><article class="post">${tocHtml}<div class="content">${html}</div>${faqHtml(faq)}
<p class="aviso-legal">${icon('shield', 16)} Cálculo feito com base na CLT e nas tabelas oficiais de ${T.ano} (atualizadas em ${atualizado}). O resultado é uma simulação e pode variar conforme convenção coletiva, médias de adicionais e regras específicas do seu contrato.</p>
</article></div>${sidebar(slug)}</div>`;
  const jsonld = [
    { '@type': 'WebApplication', name: `Calculadora de ${nome}`, url: abs(`/${slug}/`), description: fill(c.description || CALCS[slug].curto), applicationCategory: 'FinanceApplication', operatingSystem: 'Any', inLanguage: 'pt-BR', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' }, dateModified: T.atualizadoEm, publisher },
    breadcrumbLd(crumbs),
  ];
  if (faq.length) jsonld.push(faqLd(faq));
  write(path.join(slug, 'index.html'), layout({
    title: fill(c.title || `Calculadora de ${nome} ${T.ano}`), description: fill(c.description || CALCS[slug].curto),
    canonical: `/${slug}/`, body, jsonld, current: slug, scripts: calcScripts,
  }));
}

function home() {
  const latest = posts.slice(0, 6);
  const body = `<section class="hero">
<p class="hero-kicker">${icon('shield', 16)} Atualizado com as tabelas oficiais de ${T.ano}</p>
<h1>Calculadoras trabalhistas grátis</h1>
<p class="hero-sub">Descubra em segundos quanto você vai receber de salário líquido, rescisão, férias, 13º, FGTS e seguro-desemprego. Cálculos pela CLT, sem cadastro.</p>
<a class="btn-hero" href="${url('/salario-liquido/')}">Calcular meu salário líquido →</a>
</section>
<h2 class="section-title">Escolha a calculadora</h2>
<div class="calc-grid">${ORDEM.map(calcCard).join('')}</div>
${ad('lista')}
<section class="home-tabelas">
<div><h2>${icon('table')} Tabelas de ${T.ano} em vigor</h2>
<ul class="checklist"><li>Salário mínimo: <strong>${brl(T.salarioMinimo)}</strong></li><li>Teto do INSS: <strong>${brl(T.inss.faixas.at(-1).ate)}</strong></li><li>Isenção de IR com redução: rendimentos até <strong>${brl(T.irrf.reducao.limiteIsencao)}</strong></li><li>Teto do seguro-desemprego: <strong>${brl(T.seguroDesemprego.teto)}</strong></li></ul>
<a href="${url('/tabelas/')}">Ver todas as tabelas →</a></div>
<div class="selo"><strong>Conferência semanal</strong><p>Toda semana as tabelas do site são comparadas com as fontes oficiais do governo. Última atualização: ${atualizado}.</p></div>
</section>
${latest.length ? `<h2 class="section-title">Artigos sobre direitos trabalhistas</h2><div class="grid">${latest.map(card).join('')}</div><p class="ver-mais"><a href="${url('/artigos/')}">Ver todos os artigos →</a></p>` : ''}`;
  write('index.html', layout({
    title: `${config.siteName}: calculadoras trabalhistas ${T.ano}`, description: `${config.tagline}. Tabelas oficiais de ${T.ano}, grátis e sem cadastro.`,
    canonical: '/', body, current: 'home',
    jsonld: [{ '@type': 'WebSite', name: config.siteName, url: abs('/'), inLanguage: 'pt-BR', publisher }, publisher],
  }));
}

function tabelasPage() {
  const crumbs = [{ name: 'Início', path: '/' }, { name: `Tabelas trabalhistas ${T.ano}`, path: '/tabelas/' }];
  const md = `Estas são as tabelas oficiais usadas em todas as calculadoras do site, válidas em ${T.ano}. Última atualização: **${atualizado}**.

## Salário mínimo ${T.ano}

O salário mínimo nacional é de **${brl(T.salarioMinimo)}**.

## Tabela do INSS ${T.ano}

${T.inss.vigencia}. Fonte: ${T.inss.fonte}.

{{tabela-inss}}

O desconto é progressivo: cada alíquota incide só sobre a parte do salário dentro da faixa. O desconto máximo é de **{{inss-maximo}}**, para salários a partir do teto de {{teto-inss}}. [Calcular o INSS](/inss/).

## Tabela do Imposto de Renda ${T.ano} (IRRF mensal)

${T.irrf.vigencia}. Fonte: ${T.irrf.fonte}.

{{tabela-irrf}}

Dedução por dependente: **{{dependente}}**. Desconto simplificado mensal: **{{simplificado}}**.

### Redução do IR (isenção até R$ 5 mil)

{{tabela-reducao}}

[Calcular o Imposto de Renda](/imposto-de-renda/).

## Tabela do seguro-desemprego ${T.ano}

${T.seguroDesemprego.vigencia}.

{{tabela-seguro}}

[Calcular o seguro-desemprego](/seguro-desemprego/).

## Tabela do saque-aniversário do FGTS

{{tabela-saque}}

[Calcular o FGTS](/fgts/).

## Como mantemos as tabelas atualizadas

Toda semana, as tabelas do site são comparadas automaticamente com as páginas oficiais do INSS e da Receita Federal. Quando o governo publica uma tabela nova, a atualização é revisada antes de entrar no ar.`;
  const body = `${breadcrumbHtml(crumbs)}<div class="layout"><div class="main-col"><article class="post"><header class="post-head"><h1>Tabelas trabalhistas ${T.ano}: INSS, IR, salário mínimo e seguro-desemprego</h1></header><div class="content">${markdown(fill(md), BASE)}</div></article></div>${sidebar()}</div>`;
  write('tabelas/index.html', layout({
    title: `Tabelas ${T.ano}: INSS, IRRF, salário mínimo e seguro-desemprego`, canonical: '/tabelas/', current: 'tabelas',
    description: `Tabelas oficiais de ${T.ano}: INSS, Imposto de Renda com a isenção até R$ 5 mil, salário mínimo de ${brl(T.salarioMinimo)}, seguro-desemprego e saque-aniversário.`,
    body, jsonld: [breadcrumbLd(crumbs)],
  }));
}

// ---------- artigos ----------
function card(p) {
  const c = capa(p);
  return `<article class="card">${c ? `<a class="card-img" href="${url(postUrl(p))}" tabindex="-1" aria-hidden="true"><img src="${url(c)}" width="1200" height="675" alt="" loading="lazy" decoding="async"></a>` : ''}<a class="badge" href="${url(catUrl(catOf(p)))}">${esc(catOf(p))}</a>
<h3><a href="${url(postUrl(p))}">${esc(p.title)}</a></h3><p>${esc(p.description)}</p><time datetime="${p.date}">${fmtDate(p.date)}</time></article>`;
}
function listaArtigos({ heading, intro, items, basePath, title, description, crumbs, robots }) {
  const per = config.postsPerPage, pages = Math.max(1, Math.ceil(items.length / per));
  for (let n = 1; n <= pages; n++) {
    const slice = items.slice((n - 1) * per, n * per);
    const canonical = n === 1 ? basePath : `${basePath}pagina/${n}/`;
    const pager = pages > 1 ? `<nav class="pager">${n > 1 ? `<a href="${url(n === 2 ? basePath : `${basePath}pagina/${n - 1}/`)}">← Mais recentes</a>` : '<span></span>'}<span>Página ${n} de ${pages}</span>${n < pages ? `<a href="${url(`${basePath}pagina/${n + 1}/`)}">Mais antigos →</a>` : '<span></span>'}</nav>` : '';
    const cats = activeCats.length ? `<div class="chips">${activeCats.map(c => `<a class="chip" href="${url(catUrl(c))}">${esc(c)}</a>`).join('')}</div>` : '';
    const body = `${breadcrumbHtml(crumbs)}<div class="layout"><div class="main-col"><div class="page-head"><h1>${esc(heading)}${n > 1 ? ` <span class="muted">– página ${n}</span>` : ''}</h1><p>${esc(intro)}</p>${cats}</div>
${slice.length ? `<div class="grid">${slice.map(card).join('')}</div>` : '<div class="empty"><p><strong>Os primeiros artigos chegam em breve.</strong></p><p>Enquanto isso, use as <a href="' + url('/') + '">calculadoras</a>.</p></div>'}${pager}</div>${sidebar()}</div>`;
    write(path.join(canonical, 'index.html'), layout({ title: n > 1 ? `${title} – página ${n}` : title, description, canonical, body, current: 'artigos', robots: robots || (items.length ? undefined : 'noindex,follow'), jsonld: [breadcrumbLd(crumbs)] }));
  }
}
function postPage(p) {
  const cat = catOf(p);
  const crumbs = [{ name: 'Início', path: '/' }, { name: 'Artigos', path: '/artigos/' }, { name: p.title, path: postUrl(p) }];
  let html = markdown(p.body, BASE);
  let count = 0;
  html = html.replace(/<\/p>/g, m => (++count === 2 ? `</p>\n${ad('conteudo')}` : m));
  const faq = Array.isArray(p.faq) ? p.faq.filter(f => f.q && f.a) : [];
  const calcs = (p.calculadoras || []).filter(s => CALCS[s]);
  const body = `${breadcrumbHtml(crumbs)}<div class="layout"><div class="main-col"><article class="post">
<header class="post-head"><a class="badge" href="${url(catUrl(cat))}">${esc(cat)}</a><h1>${esc(p.title)}</h1><p class="lead">${esc(p.description)}</p>
<p class="meta"><span>Por <strong>Redação ${esc(config.siteName)}</strong></span><span>Publicado em <time datetime="${p.date}">${fmtDate(p.date)}</time></span></p>
${shareBox(abs(postUrl(p)), p.title)}</header>
${capa(p) ? `<img class="capa" src="${url(capa(p))}" width="1200" height="675" alt="${esc(p.title)}" fetchpriority="high">` : ''}
<div class="content">${html}</div>
${calcs.length ? `<aside class="cta-calc"><strong>Faça a conta:</strong><div class="calc-grid calc-grid-sm">${calcs.map(calcCard).join('')}</div></aside>` : ''}
${faqHtml(faq)}
${shareBox(abs(postUrl(p)), p.title)}
${p.sourceUrl ? `<p class="source">Fonte consultada: <a href="${esc(p.sourceUrl)}" target="_blank" rel="nofollow noopener">${esc(p.sourceName || 'link')}</a></p>` : ''}
</article></div>${sidebar()}</div>`;
  const jsonld = [{ '@type': 'NewsArticle', headline: p.title.slice(0, 110), description: p.description, datePublished: p.date, dateModified: p.updated || p.date, mainEntityOfPage: abs(postUrl(p)), image: [abs(capa(p) || '/og-image.png')], inLanguage: 'pt-BR', articleSection: cat, author: { '@type': 'Organization', name: `Redação ${config.siteName}`, url: abs('/sobre/') }, publisher }, breadcrumbLd(crumbs)];
  if (faq.length) jsonld.push(faqLd(faq));
  write(path.join('artigos', p.slug, 'index.html'), layout({ title: p.title, description: p.description, canonical: postUrl(p), body, jsonld, ogType: 'article', current: 'artigos', ogImage: capa(p), extraHead: `<meta property="article:published_time" content="${p.date}">\n` }));
}

function staticPages() {
  for (const p of PAGES) {
    const { data, body } = parseFrontmatter(fs.readFileSync(path.join(ROOT, 'content', 'pages', `${p.slug}.md`), 'utf8'));
    write(path.join(p.slug, 'index.html'), layout({
      title: fill(data.title), description: fill(data.description || data.title), canonical: `/${p.slug}/`,
      body: `<div class="layout"><div class="main-col"><article class="post"><header class="post-head"><h1>${esc(fill(data.title))}</h1></header><div class="content">${markdown(fill(body), BASE)}</div></article></div>${sidebar()}</div>`,
    }));
  }
}

function feeds() {
  const xmlEsc = s => esc(s).replace(/'/g, '&apos;');
  const urls = [
    { loc: '/', lastmod: T.atualizadoEm }, ...ORDEM.map(s => ({ loc: `/${s}/`, lastmod: T.atualizadoEm })), { loc: '/tabelas/', lastmod: T.atualizadoEm },
    ...(posts.length ? [{ loc: '/artigos/', lastmod: posts[0].date }] : []),
    ...activeCats.map(c => ({ loc: catUrl(c), lastmod: posts.find(p => catOf(p) === c).date })),
    ...posts.map(p => ({ loc: postUrl(p), lastmod: p.updated || p.date })), ...PAGES.map(p => ({ loc: `/${p.slug}/` })),
  ];
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${abs(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>`);
  write('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${xmlEsc(config.siteName)}</title><link>${abs('/')}</link><description>${xmlEsc(config.tagline)}</description><language>pt-BR</language><atom:link href="${abs('/rss.xml')}" rel="self" type="application/rss+xml"/>\n${posts.slice(0, 30).map(p => `<item><title>${xmlEsc(p.title)}</title><link>${abs(postUrl(p))}</link><guid>${abs(postUrl(p))}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${xmlEsc(p.description)}</description></item>`).join('\n')}\n</channel></rss>`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);
  if (config.adsenseClient) write('ads.txt', `google.com, ${config.adsenseClient.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
  if (!site.hostname.endsWith('github.io')) write('CNAME', site.hostname + '\n');
}

// ---------- build ----------
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'js'), { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, 'assets'))) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, f));
const CAPAS = path.join(ROOT, 'content', 'capas');
if (fs.existsSync(CAPAS)) { fs.mkdirSync(path.join(DIST, 'capas'), { recursive: true }); for (const f of fs.readdirSync(CAPAS)) fs.copyFileSync(path.join(CAPAS, f), path.join(DIST, 'capas', f)); }
for (const f of ['calc.mjs', 'calculadoras.mjs', 'app.mjs']) fs.copyFileSync(path.join(ROOT, 'src', f), path.join(DIST, 'js', f));

home();
ORDEM.forEach(calcPage);
tabelasPage();
listaArtigos({ heading: 'Artigos sobre direitos trabalhistas', intro: 'Notícias e explicações sobre salário, rescisão, férias, FGTS, INSS e Imposto de Renda.', items: posts, basePath: '/artigos/', title: 'Artigos sobre direitos trabalhistas', description: 'Notícias e guias sobre direitos trabalhistas: salário, rescisão, férias, 13º, FGTS, INSS e Imposto de Renda.', crumbs: [{ name: 'Início', path: '/' }, { name: 'Artigos', path: '/artigos/' }] });
for (const c of activeCats) listaArtigos({ heading: `Artigos: ${c}`, intro: `Notícias e guias sobre ${c.toLowerCase()}.`, items: posts.filter(p => catOf(p) === c), basePath: catUrl(c), title: `${c}: notícias e direitos trabalhistas`, description: `Notícias e explicações sobre ${c.toLowerCase()} para trabalhadores CLT.`, crumbs: [{ name: 'Início', path: '/' }, { name: 'Artigos', path: '/artigos/' }, { name: c, path: catUrl(c) }] });
posts.forEach(postPage);
staticPages();
feeds();
write('404.html', layout({ title: 'Página não encontrada', description: 'Página não encontrada.', canonical: '/404.html', robots: 'noindex', body: `<div class="empty"><h1>Página não encontrada</h1><p><a href="${url('/')}">Ver todas as calculadoras</a></p></div>` }));
console.log(`Site gerado em dist/: ${ORDEM.length} calculadoras, ${posts.length} artigo(s).${PREVIEW_ADS ? ' (caixas de anúncio de teste)' : ''}`);
