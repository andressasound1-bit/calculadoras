// Preenche os marcadores {{...}} dos textos com os valores de data/tabelas.json.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config } from './lib.mjs';
import { brl } from '../src/calculadoras.mjs';

export const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'tabelas.json'), 'utf8'));
export const atualizado = T.atualizadoEm.split('-').reverse().join('/');
const site = new URL(config.siteUrl.replace(/\/?$/, '/'));
const abs = p => `${site.origin}${site.pathname.replace(/\/$/, '')}${p}`;
const pct = v => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;

export const fill = s => String(s)
  .replaceAll('{{siteName}}', config.siteName).replaceAll('{{contactEmail}}', config.contactEmail)
  .replaceAll('{{responsavel}}', config.owner || `a equipe do ${config.siteName}`).replaceAll('{{siteUrl}}', abs('/'))
  .replaceAll('{{ano}}', String(T.ano)).replaceAll('{{atualizado}}', atualizado)
  .replaceAll('{{salario-minimo}}', brl(T.salarioMinimo)).replaceAll('{{teto-inss}}', brl(T.inss.faixas.at(-1).ate))
  .replaceAll('{{dependente}}', brl(T.irrf.dependente)).replaceAll('{{simplificado}}', brl(T.irrf.simplificado))
  .replaceAll('{{teto-seguro}}', brl(T.seguroDesemprego.teto))
  .replaceAll('{{inss-maximo}}', brl(T.inss.faixas.reduce((s, f, i, a) => s + (f.ate - (i ? a[i - 1].ate : 0)) * f.aliquota, 0)))
  .replaceAll('{{tabela-inss}}', tabelaInss()).replaceAll('{{tabela-irrf}}', tabelaIrrf())
  .replaceAll('{{tabela-reducao}}', tabelaReducao()).replaceAll('{{tabela-seguro}}', tabelaSeguro())
  .replaceAll('{{tabela-saque}}', tabelaSaque());

// ---------- tabelas em Markdown, geradas a partir de data/tabelas.json ----------
function tabelaInss() {
  const f = T.inss.faixas;
  return ['| Salário de contribuição | Alíquota |', '|---|---|',
    ...f.map((x, i) => `| ${i ? `De ${brl(f[i - 1].ate + 0.01)} até ${brl(x.ate)}` : `Até ${brl(x.ate)}`} | ${pct(x.aliquota)} |`)].join('\n');
}
function tabelaIrrf() {
  const f = T.irrf.faixas;
  return ['| Base de cálculo | Alíquota | Parcela a deduzir |', '|---|---|---|',
    ...f.map((x, i) => `| ${i === 0 ? `Até ${brl(x.ate)}` : x.ate === null ? `Acima de ${brl(f[i - 1].ate)}` : `De ${brl(f[i - 1].ate + 0.01)} até ${brl(x.ate)}`} | ${x.aliquota ? pct(x.aliquota) : 'Isento'} | ${x.deducao ? brl(x.deducao) : '–'} |`)].join('\n');
}
function tabelaReducao() {
  const R = T.irrf.reducao;
  return ['| Rendimento tributável no mês | Redução do imposto |', '|---|---|',
    `| Até ${brl(R.limiteIsencao)} | Até ${brl(R.maximo)}, de modo que o imposto fica zerado |`,
    `| De ${brl(R.limiteIsencao + 0.01)} até ${brl(R.limiteFinal)} | ${brl(R.a)} − (${String(R.b).replace('.', ',')} × rendimento) |`,
    `| Acima de ${brl(R.limiteFinal)} | Sem redução |`].join('\n');
}
function tabelaSeguro() {
  const S = T.seguroDesemprego;
  return ['| Média salarial | Valor da parcela |', '|---|---|',
    `| Até ${brl(S.faixa1Ate)} | ${pct(S.faixa1Percentual)} da média (mínimo de ${brl(T.salarioMinimo)}) |`,
    `| De ${brl(S.faixa1Ate + 0.01)} até ${brl(S.faixa2Ate)} | ${brl(S.faixa2Base)} + ${pct(S.faixa2Percentual)} do que passar de ${brl(S.faixa1Ate)} |`,
    `| Acima de ${brl(S.faixa2Ate)} | ${brl(S.teto)} (teto) |`].join('\n');
}
function tabelaSaque() {
  const f = T.fgts.saqueAniversario;
  return ['| Saldo do FGTS | Alíquota | Parcela adicional |', '|---|---|---|',
    ...f.map((x, i) => `| ${i === 0 ? `Até ${brl(x.ate)}` : x.ate === null ? `Acima de ${brl(f[i - 1].ate)}` : `De ${brl(f[i - 1].ate + 0.01)} até ${brl(x.ate)}`} | ${pct(x.aliquota)} | ${x.adicional ? brl(x.adicional) : '–'} |`)].join('\n');
}

