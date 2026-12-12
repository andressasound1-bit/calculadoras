// Testes do motor de cálculo. Rode com: node --test "tests/*.test.mjs"
// Os testes de fórmula usam a cópia fixa das tabelas de 2026 (tests/fixtures/tabelas-2026.json),
// com resultados conferidos à mão. Os testes de sanidade conferem a tabela em uso no site (data/tabelas.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../src/calc.mjs';

const T26 = JSON.parse(fs.readFileSync(new URL('./fixtures/tabelas-2026.json', import.meta.url)));
const T = JSON.parse(fs.readFileSync(new URL('../data/tabelas.json', import.meta.url)));
const eq = (a, b, msg) => assert.equal(Math.round(a * 100) / 100, b, msg);

test('INSS 2026: tabela progressiva', () => {
  eq(C.inss(3000, T26).valor, 248.60, 'salário de R$ 3.000');
  eq(C.inss(4000, T26).valor, 368.60, 'salário de R$ 4.000');
  eq(C.inss(5000, T26).valor, 501.51, 'salário de R$ 5.000');
  eq(C.inss(8475.55, T26).valor, 988.09, 'no teto: contribuição máxima oficial R$ 988,09');
  eq(C.inss(20000, T26).valor, 988.09, 'acima do teto não passa de R$ 988,09');
  eq(C.inss(0, T26).valor, 0, 'zero');
});

test('IRRF 2026 com redução da Lei 15.270/2025', () => {
  const ir = (sal, dep = 0) => C.irrf({ rendimento: sal, inss: C.inss(sal, T26).valor, dependentes: dep }, T26);
  eq(ir(2000).valor, 0, 'até a faixa de isenção');
  eq(ir(4000).valor, 0, 'R$ 4.000: zerado pela redução');
  eq(ir(5000).valor, 0, 'R$ 5.000: zerado pela redução (redução máxima R$ 312,89)');
  eq(ir(5000).impostoTabela, 312.89, 'R$ 5.000: imposto pela tabela antes da redução');
  eq(ir(6000).impostoTabela, 564.85, 'R$ 6.000: imposto pela tabela');
  eq(ir(6000).reducao, 179.75, 'R$ 6.000: redução 978,62 − 0,133145 × 6.000');
  eq(ir(6000).valor, 385.10, 'R$ 6.000: imposto final');
  eq(ir(8000).valor, 1037.85, 'R$ 8.000: acima de R$ 7.350 não há redução');
  eq(ir(7350).reducao, 0, 'redução zera em R$ 7.350');
});

test('Salário líquido', () => {
  eq(C.salarioLiquido({ salario: 6000 }, T26).liquido, 4973.39, 'R$ 6.000 → líquido');
  eq(C.salarioLiquido({ salario: 3000 }, T26).liquido, 2751.40, 'R$ 3.000 → líquido (sem IR)');
  eq(C.salarioLiquido({ salario: 3000, valeTransporte: true }, T26).valeTransporte, 180, 'VT: 6% do salário');
});

test('Férias', () => {
  const f = C.ferias({ salario: 3000 }, T26);
  eq(f.valorFerias, 3000); eq(f.terco, 1000); eq(f.inss.valor, 368.60); eq(f.irrf.valor, 0); eq(f.liquido, 3631.40);
  const a = C.ferias({ salario: 3000, abono: true }, T26);
  assert.equal(a.diasGozo, 20); assert.equal(a.diasAbono, 10);
  eq(a.valorAbono, 1000, 'abono de 10 dias'); eq(a.tercoAbono, 333.33, '1/3 do abono');
});

test('13º salário', () => {
  const d = C.decimoTerceiro({ salario: 3000, meses: 12 }, T26);
  eq(d.primeira, 1500); eq(d.inss.valor, 248.60); eq(d.irrf.valor, 0); eq(d.segunda, 1251.40);
  const p = C.decimoTerceiro({ salario: 3000, meses: 6 }, T26);
  eq(p.bruto, 1500, '6/12 avos');
});

test('Contagem de avos (13º e férias)', () => {
  const d = C.parseData;
  assert.equal(C.meses13(d('2026-03-10'), d('2026-12-12')), 9, 'março (22 dias) conta; dezembro (12 dias) não');
  assert.equal(C.meses13(d('2020-01-01'), d('2026-06-15')), 6, 'junho com 15 dias conta');
  assert.equal(C.anosCompletos(d('2024-03-10'), d('2026-12-12')), 2);
  assert.equal(C.mesesFerias(d('2024-03-10'), d('2026-12-12')), 9);
});

test('Rescisão sem justa causa', () => {
  const r = C.rescisao({ salario: 3000, admissao: '2024-03-10', desligamento: '2026-10-20', motivo: 'sem_justa_causa', aviso: 'indenizado', saldoFGTS: 5000 }, T26);
  assert.equal(r.diasAviso, 36, 'aviso proporcional: 30 + 3 por ano completo');
  eq(r.verbas.find(v => v.label.startsWith('Saldo')).valor, 2000, '20 dias de saldo');
  eq(r.verbas.find(v => v.label.startsWith('Aviso')).valor, 3600, '36 dias de aviso');
  assert.ok(r.verbas.find(v => v.label.startsWith('13º')).label.includes('11/12'), 'projeção até 25/11 dá 11/12');
  assert.equal(r.fgts.percentualMulta, 0.4);
  assert.ok(r.liquido > 0);
});

test('Rescisão: projeção do aviso passa para o ano seguinte', () => {
  const r = C.rescisao({ salario: 3000, admissao: '2024-01-05', desligamento: '2026-12-20', motivo: 'sem_justa_causa', aviso: 'indenizado' }, T26);
  const v13 = r.verbas.find(v => v.label.startsWith('13º'));
  assert.ok(v13.label.includes('12/12') && v13.label.includes('do ano seguinte'), v13.label);
  assert.ok(r.verbas.some(v => v.label.startsWith('Férias do período completado')), 'fecha o período de férias completado');
});

test('Rescisão: justa causa e pedido de demissão', () => {
  const j = C.rescisao({ salario: 3000, admissao: '2024-03-10', desligamento: '2026-10-20', motivo: 'justa_causa', feriasVencidas: 1 }, T26);
  assert.ok(!j.verbas.some(v => v.label.startsWith('13º')), 'justa causa: sem 13º proporcional');
  assert.equal(j.fgts.multa, 0);
  const p = C.rescisao({ salario: 3000, admissao: '2024-03-10', desligamento: '2026-10-20', motivo: 'pedido_demissao', aviso: 'nao_cumprido' }, T26);
  assert.ok(p.verbas.some(v => v.label.startsWith('Desconto do aviso')));
  assert.equal(p.fgts.saque, 0);
});

test('Horas extras e adicional noturno', () => {
  const h = C.horasExtras({ salario: 2200, jornada: 220, he50: 10, he100: 0, noturnas: 7, diasUteis: 25, domingosFeriados: 5 }, T26);
  eq(h.valorHora, 10); eq(h.v50, 150); eq(h.horasReduzidas, 8); eq(h.noturno, 16); eq(h.dsr, 33.2); eq(h.total, 199.2);
});

test('FGTS e saque-aniversário', () => {
  const f = C.fgts({ salario: 3000, meses: 12, saldoAtual: 0 }, T26);
  eq(f.deposito, 240); eq(f.saldoPrevisto, 2880); eq(f.multa40, 1152);
  eq(f.saqueAniversario.valor, 1014, 'R$ 2.880 × 30% + R$ 150');
});

test('Seguro-desemprego 2026', () => {
  const s = m => C.seguroDesemprego({ salario1: m, salario2: m, salario3: m, mesesTrabalhados: 24 }, T26);
  eq(s(2400).valor, 1866.66, 'faixa 2');
  eq(s(1500).valor, 1621, 'nunca abaixo do salário mínimo');
  eq(s(5000).valor, 2518.65, 'teto');
  eq(s(2222.17).valor, 1777.74, 'limite da faixa 1');
  assert.equal(s(3000).parcelas, 5);
  assert.equal(C.seguroDesemprego({ salario1: 3000, mesesTrabalhados: 10, solicitacao: 1 }, T26).temDireito, false, '1ª solicitação exige 12 meses');
  assert.equal(C.seguroDesemprego({ salario1: 3000, mesesTrabalhados: 10, solicitacao: 2 }, T26).parcelas, 3);
});

test('Sanidade da tabela em uso no site', () => {
  const crescente = arr => arr.every((f, i) => i === 0 || f.ate === null || f.ate > arr[i - 1].ate);
  assert.ok(T.salarioMinimo > 1000 && T.salarioMinimo < 5000, 'salário mínimo plausível');
  assert.ok(crescente(T.inss.faixas), 'faixas do INSS em ordem');
  assert.equal(T.inss.faixas[0].ate, T.salarioMinimo, '1ª faixa do INSS = salário mínimo');
  assert.ok(T.inss.faixas.every(f => f.aliquota > 0 && f.aliquota < 0.2), 'alíquotas do INSS plausíveis');
  assert.ok(crescente(T.irrf.faixas), 'faixas do IR em ordem');
  assert.equal(T.irrf.faixas.at(-1).ate, null, 'última faixa do IR sem limite');
  assert.ok(T.irrf.faixas.every(f => f.aliquota >= 0 && f.aliquota <= 0.3), 'alíquotas do IR plausíveis');
  // A tabela do IR deve ser contínua: imposto igual nos dois lados de cada limite.
  for (let i = 1; i < T.irrf.faixas.length; i++) {
    const lim = T.irrf.faixas[i - 1].ate, a = T.irrf.faixas[i - 1], b = T.irrf.faixas[i];
    assert.ok(Math.abs((lim * a.aliquota - a.deducao) - (lim * b.aliquota - b.deducao)) < 0.05, `IR contínuo em R$ ${lim}`);
  }
  const R = T.irrf.reducao;
  assert.ok(Math.abs(R.a - R.b * R.limiteFinal) < 0.05, 'redução do IR zera no limite final');
  const S = T.seguroDesemprego;
  assert.ok(Math.abs(S.faixa1Ate * S.faixa1Percentual - S.faixa2Base) < 0.02, 'seguro: faixas encaixam');
  assert.ok(Math.abs(S.faixa2Base + (S.faixa2Ate - S.faixa1Ate) * S.faixa2Percentual - S.teto) < 0.02, 'seguro: teto encaixa');
  assert.ok(S.teto > T.salarioMinimo, 'teto do seguro acima do mínimo');
});
