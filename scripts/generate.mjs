// Escreve 1 artigo sobre direitos trabalhistas.
// 1º tenta uma notícia trabalhista recente (Agência Brasil, Agência Câmara).
// Se não houver, escreve um guia a partir dos textos e das tabelas oficiais do próprio site.
// Uso: node scripts/generate.mjs          (publica 1 artigo)
//      node scripts/generate.mjs --dry    (só mostra a pauta escolhida)
//      node scripts/generate.mjs --guia   (pula as notícias e escreve um guia)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config, slugify, serializeFrontmatter, parseFrontmatter, readPosts, brazilNowIso } from './lib.mjs';
import { CALCS } from '../src/calculadoras.mjs';
import { T, fill } from './preencher.mjs';
import { askAI, parseJson } from './ia.mjs';

const DRY = process.argv.includes('--dry');
const POSTS_DIR = path.join(ROOT, 'content', 'posts');
const STATE_FILE = path.join(ROOT, 'data', 'state.json');
const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
state.used ||= []; state.recentes ||= []; state.guias ||= [];

// ---------- leitura dos feeds ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#'
    ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))
    : ENT[e] ?? m);
const tag = (item, name) => { const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]).trim() : ''; };
const htmlToText = h => decode(h.replace(/<(script|style|figure)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|h\d|li|tr|div)>|<br\s*\/?>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' '))
  .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');

async function readFeed(src) {
  const r = await fetch(src.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; FazAContaBot/1.0)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const xml = await r.text();
  return xml.split(/<item[\s>]/).slice(1).map(it => ({
    title: tag(it, 'title'), link: tag(it, 'link'), date: new Date(tag(it, 'pubDate')),
    text: htmlToText(tag(it, 'content:encoded') || tag(it, 'description')), source: src.name,
  }));
}

// ---------- pauta: notícia trabalhista ----------
const TRABALHO = /trabalhador|trabalhista|\bCLT\b|carteira assinada|sal[aá]rio m[ií]nimo|FGTS|seguro-desemprego|abono salarial|PIS\b|13º|d[eé]cimo terceiro|f[eé]rias|jornada|escala 6x1|6x1|hora extra|demiss|rescis|aviso pr[eé]vio|INSS|aposentadoria|imposto de renda|isen[cç][aã]o do IR|Minist[eé]rio do Trabalho|Justi[cç]a do Trabalho|TST\b|emprego formal|Caged|desemprego|licen[cç]a-(maternidade|paternidade)|vale-(transporte|refei[cç][aã]o|alimenta[cç][aã]o)|piso salarial|reajuste salarial|sindica/i;
const NAO = /futebol|novela|BBB|loteria|mega-sena|bolsa de valores|d[oó]lar fecha|Ibovespa|\bEUA\b|Estados Unidos|american[oa]|Trump|Europa|europe|China|chin[eê]s|Argentina|green card|Reino Unido|Jap[aã]o/i;
// Assuntos que o trabalhador mais pesquisa (cada um soma pontos na nota da notícia).
const QUENTE = [
  [/sal[aá]rio m[ií]nimo/i, 5], [/13º|d[eé]cimo terceiro/i, 5], [/FGTS|saque-anivers/i, 5], [/6x1|5x2|fim da escala|redu[cç][aã]o da jornada/i, 5],
  [/isen[cç][aã]o|imposto de renda|\bIR\b|restitui/i, 4], [/INSS|aposentad|benef[ií]cio/i, 4], [/abono salarial|PIS\b|PIS\/Pasep/i, 5],
  [/seguro-desemprego/i, 4], [/f[eé]rias/i, 3], [/demiss|demitid|rescis|justa causa/i, 3], [/CLT|carteira assinada/i, 3],
  [/reajuste|aumento|piso/i, 3], [/calend[aá]rio|quando (cai|sai|recebe)|come[cç]a|liberad|prazo|pagamento|deposit/i, 3],
  [/novas? regras?|muda|mudan[cç]a|aprovad|sancion|vale a partir|entra em vigor/i, 3], [/R\$ ?\d/i, 2], [/INPC|infla[cç][aã]o|corre[cç][aã]o (do|dos) sal/i, 2],
];
const STOP = new Set('para pelo pela pelos pelas como mais menos sobre entre após antes desde quando onde quem qual quais será serão está estão foram pode podem deve devem diz afirma governo brasil anos novo nova novos novas'.split(' '));
const palavras = t => new Set(slugify(t).split('-').filter(w => w.length > 3 && !STOP.has(w)));
const parecido = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };
const recentes = () => (state.recentes || []).filter(r => Date.now() - new Date(r.data) < 3 * 86400e3).map(r => palavras(r.titulo));

// Nota de "hype": assunto quente + quantas fontes falam do mesmo tema + quão recente é.
function nota(it, todas) {
  let s = QUENTE.reduce((acc, [re, p]) => acc + (re.test(it.title) ? p : 0), 0);
  const w = palavras(it.title);
  const repercussao = todas.filter(o => o !== it && parecido(w, palavras(o.title)) >= 0.4).length;
  s += Math.min(repercussao, 4) * 3;
  s -= (Date.now() - it.date) / 3600e3 / 6; // perde 1 ponto a cada 6 horas
  return s;
}

async function pickNoticia() {
  const all = [];
  for (const src of config.sources || []) {
    try { all.push(...await readFeed(src)); } catch (e) { console.warn(`Fonte ${src.name} falhou: ${e.message}`); }
  }
  const seen = new Set();
  const count = (s, re) => (s.match(re) || []).length;
  const pool = all.filter(it => it.link && !seen.has(it.link) && seen.add(it.link))
    .filter(it => it.title && !isNaN(it.date) && Date.now() - it.date < 2 * 86400e3);
  const jaFeitas = recentes();
  return pool
    .filter(it => !state.used.includes(it.link) && !jaFeitas.some(r => parecido(palavras(it.title), r) >= 0.5))
    .filter(it => it.text.length > 800 && !NAO.test(it.title))
    .filter(it => TRABALHO.test(it.title) || count(it.text, new RegExp(TRABALHO.source, 'gi')) >= 4)
    .map(it => ({ ...it, nota: nota(it, pool) }))
    .filter(it => it.nota > -3)
    .sort((a, b) => b.nota - a.nota);
}

// ---------- pauta reserva: guias (fonte = textos e tabelas do próprio site) ----------
const GUIAS = [
  { id: 'holerite', tema: 'Como ler o holerite: o que é cada desconto do contracheque', calc: ['salario-liquido', 'inss', 'imposto-de-renda'] },
  { id: 'isencao-ir-5-mil', tema: `Isenção do Imposto de Renda até R$ 5 mil em ${T.ano}: quem tem direito e quanto sobra no salário`, calc: ['imposto-de-renda', 'salario-liquido'] },
  { id: 'aviso-previo', tema: 'Aviso prévio proporcional: como contar os dias e quanto você recebe', calc: ['rescisao'] },
  { id: 'acordo', tema: 'Demissão por acordo: o que o trabalhador recebe e o que perde', calc: ['rescisao', 'fgts'] },
  { id: 'pedido-demissao', tema: 'Pedi demissão: quais são meus direitos?', calc: ['rescisao'] },
  { id: 'justa-causa', tema: 'Demissão por justa causa: o que o trabalhador ainda recebe', calc: ['rescisao'] },
  { id: 'vender-ferias', tema: 'Vale a pena vender 10 dias de férias? Veja a conta do abono pecuniário', calc: ['ferias'] },
  { id: 'faltas-ferias', tema: 'Faltas diminuem as férias? Veja a tabela de dias por faltas', calc: ['ferias'] },
  { id: 'ferias-pagamento', tema: 'Quando as férias devem ser pagas e como dividir em três períodos', calc: ['ferias'] },
  { id: '13-parcelas', tema: 'Por que a segunda parcela do 13º é menor que a primeira', calc: ['decimo-terceiro'] },
  { id: '13-proporcional', tema: '13º proporcional: como calcular para quem não trabalhou o ano todo', calc: ['decimo-terceiro', 'rescisao'] },
  { id: 'hora-extra', tema: 'Como calcular hora extra a 50% e a 100%', calc: ['horas-extras', 'salario-liquido'] },
  { id: 'adicional-noturno', tema: 'Adicional noturno e hora reduzida: como funciona', calc: ['horas-extras'] },
  { id: 'dsr', tema: 'Reflexo das horas extras no DSR: o que é e como calcular', calc: ['horas-extras'] },
  { id: 'saque-aniversario', tema: 'Saque-aniversário do FGTS: quanto dá para sacar e quais os riscos', calc: ['fgts'] },
  { id: 'multa-fgts', tema: 'Multa de 40% do FGTS: como é calculada e quem tem direito', calc: ['fgts', 'rescisao'] },
  { id: 'deposito-fgts', tema: 'Quanto a empresa deposita de FGTS por mês e como conferir', calc: ['fgts'] },
  { id: 'seguro-direito', tema: `Seguro-desemprego ${T.ano}: quem tem direito e quantas parcelas`, calc: ['seguro-desemprego'] },
  { id: 'seguro-valor', tema: `Valor do seguro-desemprego ${T.ano}: como é calculado e qual o teto`, calc: ['seguro-desemprego'] },
  { id: 'inss-progressivo', tema: `Tabela do INSS ${T.ano}: como funciona o desconto progressivo`, calc: ['inss', 'salario-liquido'] },
  { id: 'teto-inss', tema: `Teto do INSS ${T.ano}: quanto paga quem ganha mais`, calc: ['inss'] },
  { id: 'dependentes-ir', tema: 'Dependentes no Imposto de Renda: quanto cada um reduz no salário', calc: ['imposto-de-renda'] },
  { id: 'simplificado', tema: 'Desconto simplificado do IR na folha: quando compensa', calc: ['imposto-de-renda'] },
  { id: 'vale-transporte', tema: 'Desconto do vale-transporte: o limite de 6% do salário', calc: ['salario-liquido'] },
];
function pickGuia() {
  const g = GUIAS.find(x => !state.guias.includes(x.id));
  if (!g) return null;
  const textos = g.calc.map(s => {
    const f = path.join(ROOT, 'content', 'calculadoras', `${s}.md`);
    const { data, body } = parseFrontmatter(fs.readFileSync(f, 'utf8'));
    return `### Página "${fill(data.h1)}" (${'/' + s + '/'})\n${fill(body)}\n\nPerguntas frequentes:\n${(data.faq || []).map(q => `- ${fill(q.q)} ${fill(q.a)}`).join('\n')}`;
  }).join('\n\n');
  return { kind: 'guia', id: g.id, title: g.tema, calc: g.calc, text: textos, source: config.siteName, link: '' };
}

// ---------- IA ----------
const CALC_LIST = Object.entries(CALCS).map(([s, d]) => `  • ${s}: ${d.nome} (link /${s}/)`).join('\n');
const COMUM = `SEO:
- "title": até 65 caracteres, com a palavra-chave no início. Deve ser CHAMATIVO e gerar vontade de clicar: destaque o que o trabalhador ganha, perde ou precisa fazer, com números concretos, datas ou "o que muda" (ex.: "13º salário: quem recebe a 2ª parcela até sexta e quanto cai na conta"). Mas tem que ser 100% fiel ao texto: nada de prometer o que a matéria não entrega, nem tratar proposta como se já valesse.
- "description": 140 a 160 caracteres, com a palavra-chave.
- "keyword": palavra-chave principal (ex.: "aviso prévio proporcional").
- "slug": curto, sem acentos, separado por hífens.
- "category": exatamente UMA destas: ${config.categories.join(', ')}.
- "calculadoras": 1 a 3 identificadores das calculadoras do site mais úteis para o leitor, desta lista:
${CALC_LIST}
- "faq": 3 ou 4 perguntas que trabalhadores pesquisam no Google, com respostas curtas baseadas só no texto-fonte.

LINKS: no corpo, inclua 1 ou 2 links Markdown para as calculadoras escolhidas, no formato [calculadora de férias](/ferias/). Não crie nenhum outro link.

Responda APENAS com um objeto JSON: {"title","description","keyword","slug","category","calculadoras":[],"body","faq":[{"q","a"}]}`;

const SYSTEM_NOTICIA = `Você é editor de um site brasileiro de calculadoras e direitos trabalhistas. Escreve em português do Brasil, com linguagem simples, para trabalhadores com carteira assinada.

Sua tarefa: transformar uma notícia em uma matéria que explica o que ela significa para o TRABALHADOR.

REGRAS OBRIGATÓRIAS:
1. Use SOMENTE fatos presentes no texto-fonte. Nunca invente números, datas, valores, nomes, votações, regras ou declarações.
2. Seja NEUTRO e APARTIDÁRIO: não opine, não elogie nem critique políticos, partidos ou governos. Atribua declarações a quem as fez.
3. Se a fonte não disser como o tema afeta o trabalhador, NÃO invente efeitos. Propostas em tramitação NÃO estão valendo: deixe isso claro.
4. Texto 100% original, sem copiar frases da fonte.
5. Tom jornalístico, direto e envolvente, frases curtas. Comece pelo que mais interessa ao bolso do trabalhador. Sem sensacionalismo nem alarmismo.

ESTRUTURA (campo "body", Markdown, sem título H1):
- 1º parágrafo: o que aconteceu e por que importa para o trabalhador.
- "## Entenda": contexto, só com dados da fonte.
- "## O que muda para o trabalhador" (ou "O que ainda não mudou", se for só proposta).
- "## Próximos passos", se a fonte informar.
- 500 a 800 palavras. **Negrito** em números e datas importantes.

${COMUM}`;

const SYSTEM_GUIA = `Você é editor de um site brasileiro de calculadoras e direitos trabalhistas. Escreve em português do Brasil, com linguagem simples, para trabalhadores com carteira assinada.

Sua tarefa: escrever um GUIA prático sobre o tema pedido, usando como fonte os textos oficiais do próprio site (que já trazem as regras da CLT e as tabelas de ${T.ano}).

REGRAS OBRIGATÓRIAS:
1. Use SOMENTE regras, valores, percentuais, prazos e artigos de lei presentes no texto-fonte. Nunca invente números, exceções ou regras que não estejam lá.
2. Se precisar de um exemplo numérico, use os exemplos que já estão no texto-fonte, sem alterar os valores.
3. Texto 100% original: não copie frases do texto-fonte, reescreva com outras palavras e outra organização.
4. Foque no tema pedido; não tente cobrir tudo do texto-fonte.
5. Tom didático e acolhedor, frases curtas.

ESTRUTURA (campo "body", Markdown, sem título H1):
- 1º parágrafo: responda logo a dúvida principal do tema.
- 3 a 5 seções "##" com subtítulos que contenham a palavra-chave ou variações dela.
- Use listas numeradas para passo a passo e uma tabela Markdown se ajudar.
- Termine com "## Faça a conta", com um parágrafo curto convidando a usar a calculadora (com o link).
- 600 a 900 palavras. **Negrito** em números e prazos importantes.

${COMUM}`;

// ---------- principal ----------
let candidates = process.argv.includes('--guia') ? [] : await pickNoticia();
let it = candidates[0];
if (!it) {
  console.log('Nenhuma notícia trabalhista nova; escrevendo um guia.');
  it = pickGuia();
}
if (!it) { console.log('Nada novo para publicar agora.'); process.exit(0); }
console.log(`Pauta escolhida${it.nota !== undefined ? ` [nota ${it.nota.toFixed(1)}]` : ''}: ${it.title}${it.link ? `\n  ${it.link} (${it.source})` : ' (guia)'}`);
if (DRY) {
  if (candidates.length > 1) console.log(`\nOutras ${candidates.length - 1} candidatas:\n` + candidates.slice(1, 8).map(c => `  - [nota ${c.nota.toFixed(1)}] ${c.title}`).join('\n'));
  process.exit(0);
}

const today = brazilNowIso();
const guia = it.kind === 'guia';
const user = guia
  ? `Data de hoje: ${today.slice(0, 10)}.\n\nTEMA DO GUIA: ${it.title}\n\nTEXTO-FONTE (páginas do site):\n${it.text.slice(0, 16000)}`
  : `Data de hoje: ${today.slice(0, 10)}.\n\nTÍTULO DA FONTE: ${it.title}\nDATA DA FONTE: ${it.date.toISOString()}\n\nTEXTO-FONTE:\n${it.text.slice(0, 12000)}`;
const a = parseJson(await askAI(guia ? SYSTEM_GUIA : SYSTEM_NOTICIA, user));
if (!a.title || !a.body || a.body.length < 1500) throw new Error('Artigo gerado incompleto; nada publicado.');

// Remove links que não sejam para as calculadoras do site.
const body = a.body.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, u) => /^\/[a-z0-9-]+\/$/.test(u) && CALCS[u.slice(1, -1)] ? m : t);
const existing = new Set(readPosts().map(p => p.slug));
let slug = slugify(a.slug || a.title);
if (existing.has(slug)) slug = `${slug}-${today.slice(0, 10)}`;
const calcs = [...new Set([...(a.calculadoras || []), ...(it.calc || [])])].filter(s => CALCS[s]).slice(0, 3);
const data = {
  title: a.title.trim(), description: String(a.description || '').trim(), date: today, slug,
  category: config.categories.includes(a.category) ? a.category : guia ? 'Direitos do Trabalhador' : 'Notícias',
  keyword: a.keyword || '', calculadoras: calcs,
  faq: (a.faq || []).filter(f => f.q && f.a).slice(0, 4),
  ...(guia ? {} : { sourceName: it.source, sourceUrl: it.link }),
};
fs.mkdirSync(POSTS_DIR, { recursive: true });
const file = path.join(POSTS_DIR, `${today.slice(0, 10)}-${slug.slice(0, 50).replace(/-+$/, '')}.md`);
fs.writeFileSync(file, serializeFrontmatter(data, body));

if (guia) state.guias.push(it.id);
else {
  state.used = [it.link, ...state.used].slice(0, 1000);
  state.recentes = [{ titulo: it.title, data: today }, ...state.recentes].slice(0, 60);
}
delete state.topics;
fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
console.log(`Artigo salvo: ${path.relative(ROOT, file)}`);
