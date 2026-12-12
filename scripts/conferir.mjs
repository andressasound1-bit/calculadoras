// Conferência semanal: compara data/tabelas.json com as páginas oficiais do governo.
// Resultado (em conferencia/resultado.json e nas saídas do GitHub Actions):
//   ok        -> tudo igual, nada a fazer
//   atualizar -> o governo mudou algo; data/tabelas.json foi atualizado para revisão (vira um pull request)
//   avisar    -> é preciso olhar manualmente (página fora do ar, lembrete de início de ano...)
// Uso: node scripts/conferir.mjs           (confere e, se preciso, prepara a atualização com IA)
//      node scripts/conferir.mjs --so-ver  (só confere, não chama a IA nem altera arquivos)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { askAI, parseJson } from './ia.mjs';

const SO_VER = process.argv.includes('--so-ver');
const FILE = path.join(ROOT, 'data', 'tabelas.json');
const T = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const OUT_DIR = path.join(ROOT, 'conferencia');
const agora = new Date(Date.now() - 3 * 3600e3);
const anoAtual = agora.getUTCFullYear();

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#'
  ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
const toText = h => decode(h.replace(/<(script|style|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|h\d|li|tr|div|table)>|<br\s*\/?>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' '))
  .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
const norm = s => s.replace(/\s+/g, ' ').toUpperCase();

async function baixar(url) {
  let erro;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; FazAContaConferencia/1.0)', 'accept-language': 'pt-BR' }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
      if (r.status === 404) return { status: 404, texto: '' };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { status: r.status, texto: toText(await r.text()) };
    } catch (e) { erro = e; await new Promise(ok => setTimeout(ok, 5000)); }
  }
  throw erro;
}

const relatorio = [];
const avisos = [];
const mudancas = [];
const paginas = {};

// 1) Cada página oficial ainda mostra os mesmos valores?
for (const fonte of T.conferencia) {
  try {
    const { status, texto } = await baixar(fonte.url);
    if (status === 404) { avisos.push(`A página oficial **${fonte.nome}** não existe mais (erro 404): ${fonte.url}`); continue; }
    paginas[fonte.nome] = texto;
    const faltando = fonte.deveConter.filter(m => !norm(texto).includes(norm(m)));
    if (faltando.length) {
      mudancas.push(fonte.nome);
      relatorio.push(`- **${fonte.nome}**: a página oficial não mostra mais ${faltando.map(m => `\`${m}\``).join(', ')}. Fonte: ${fonte.url}`);
    } else relatorio.push(`- ${fonte.nome}: igual ao site ✔`);
  } catch (e) {
    avisos.push(`Não foi possível abrir a página **${fonte.nome}** (${e.message}). A conferência dela ficou para a próxima semana: ${fonte.url}`);
  }
}

// 2) A Receita já publicou a tabela do ano seguinte?
const fonteIR = T.conferencia.find(f => /tabelas\/\d{4}/.test(f.url));
if (fonteIR) {
  const proximoAno = T.ano + 1;
  const urlNova = fonteIR.url.replace(/tabelas\/\d{4}/, `tabelas/${proximoAno}`);
  try {
    const { status, texto } = await baixar(urlNova);
    if (status !== 404 && /\d{1,3}(\.\d{3})*,\d{2}/.test(texto) && texto.includes(String(proximoAno))) {
      mudancas.push(`Tabela do IR ${proximoAno}`);
      paginas[`Tabela do IR ${proximoAno} (página nova da Receita)`] = texto;
      relatorio.push(`- **A Receita publicou a página de tabelas de ${proximoAno}**: ${urlNova}`);
    }
  } catch { /* página do ano seguinte ainda não existe */ }
}

// 3) Lembrete do início do ano: salário mínimo e seguro-desemprego mudam todo janeiro.
if (T.ano < anoAtual) {
  avisos.push(`Estamos em ${anoAtual}, mas as tabelas do site são de ${T.ano}. Confira o **salário mínimo** e a **tabela do seguro-desemprego** de ${anoAtual} (o governo costuma divulgar em janeiro).`);
}

// 4) Se mudou, a IA lê as páginas oficiais e prepara a tabela nova para revisão.
let status = mudancas.length ? 'atualizar' : avisos.length ? 'avisar' : 'ok';
let resumo = [];
if (status === 'atualizar' && !SO_VER) {
  try {
    const atual = { ...T }; delete atual.conferencia;
    const resp = parseJson(await askAI(
      `Você atualiza tabelas trabalhistas brasileiras a partir de páginas oficiais do governo. Seja extremamente cuidadoso: um número errado prejudica trabalhadores.
REGRAS:
1. Altere SOMENTE valores que as páginas oficiais mostram claramente. Não invente nem estime nada.
2. Mantenha exatamente a mesma estrutura JSON (mesmas chaves). Números com ponto decimal (ex.: 1621.00 vira 1621).
3. Alíquotas em fração (7,5% = 0.075). Em "irrf.faixas" a última faixa tem "ate": null.
4. Se a página traz a tabela de um novo ano, atualize "ano" e os textos de "vigencia" e "fonte" de acordo com a página.
5. "salarioMinimo" é igual ao limite da 1ª faixa do INSS quando a página do INSS mostra o novo salário mínimo.
6. Não altere "seguroDesemprego" nem "fgts" a não ser que alguma página mostre os valores novos.
Responda APENAS com JSON: {"tabelas": <objeto completo atualizado>, "resumo": ["frase curta para cada valor alterado: antes → depois"]}`,
      `TABELAS ATUAIS DO SITE:\n${JSON.stringify(atual, null, 1)}\n\n${Object.entries(paginas).map(([n, t]) => `=== PÁGINA OFICIAL: ${n} ===\n${t.slice(0, 15000)}`).join('\n\n')}`,
      { temperature: 0 },
    ));
    const novo = resp.tabelas;
    if (!novo?.inss?.faixas || !novo?.irrf?.faixas) throw new Error('a IA não devolveu as tabelas completas');
    resumo = resp.resumo || [];
    novo.atualizadoEm = agora.toISOString().slice(0, 10);
    // Marcadores da próxima conferência, gerados a partir dos valores novos.
    const br = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    novo.conferencia = T.conferencia.map(f => {
      if (/inss/i.test(f.url)) return { ...f, deveConter: [...novo.inss.faixas.map(x => br(x.ate)), ...f.deveConter.filter(m => /[A-Z]{4}/.test(m)).map(m => m.replace(String(T.ano), String(novo.ano)))] };
      if (/receitafederal/i.test(f.url)) {
        const R = novo.irrf.reducao;
        return { ...f, url: f.url.replace(/tabelas\/\d{4}/, `tabelas/${novo.ano}`), deveConter: [
          ...novo.irrf.faixas.filter(x => x.ate).map(x => br(x.ate)), ...novo.irrf.faixas.filter(x => x.deducao).map(x => br(x.deducao)),
          br(novo.irrf.dependente), br(novo.irrf.simplificado), ...(R ? [br(R.maximo), br(R.a), String(R.b).replace('.', ',')] : []),
        ] };
      }
      return f;
    });
    fs.writeFileSync(FILE, JSON.stringify(novo, null, 2) + '\n');
  } catch (e) {
    avisos.push(`O robô detectou mudança mas não conseguiu preparar a atualização sozinho (${e.message}). É preciso atualizar data/tabelas.json manualmente.`);
    status = 'avisar';
  }
}

// 5) Relatório
const md = [
  status === 'atualizar' ? `O robô encontrou mudanças nas tabelas oficiais e preparou a atualização abaixo.\n\n**Antes de aprovar, confira cada valor nas páginas oficiais.**` : '',
  resumo.length ? `### O que mudou\n${resumo.map(r => `- ${r}`).join('\n')}` : '',
  `### Conferência das páginas oficiais\n${relatorio.join('\n') || '- nenhuma página conferida'}`,
  avisos.length ? `### Atenção\n${avisos.map(a => `- ${a}`).join('\n')}` : '',
  `_Conferência automática de ${agora.toISOString().slice(0, 10)}._`,
].filter(Boolean).join('\n\n');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'relatorio.md'), md + '\n');
fs.writeFileSync(path.join(OUT_DIR, 'resultado.json'), JSON.stringify({ status, mudancas, avisos }, null, 2));
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `status=${status}\n`);
console.log(`Resultado: ${status}\n\n${md}`);
