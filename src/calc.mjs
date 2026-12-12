// Motor de cálculo trabalhista. Funções puras: recebem os valores e as tabelas (T = data/tabelas.json).
// Usado no navegador (calculadoras) e no Node (testes automáticos).

export const r2 = x => Math.round((x + Math.sign(x) * 1e-9) * 100) / 100;
const pos = x => Math.max(0, Number(x) || 0);

// ---------- INSS (empregado, doméstico, avulso): tabela progressiva ----------
export function inss(base, T) {
  const faixas = T.inss.faixas;
  const teto = faixas[faixas.length - 1].ate;
  const b = Math.min(pos(base), teto);
  let total = 0, anterior = 0;
  const detalhe = [];
  for (const { ate, aliquota } of faixas) {
    if (b <= anterior) break;
    const parte = Math.min(b, ate) - anterior;
    total += parte * aliquota;
    detalhe.push({ de: anterior, ate: Math.min(b, ate), aliquota, valor: r2(parte * aliquota) });
    anterior = ate;
  }
  const valor = r2(total);
  return { valor, detalhe, teto, aliquotaEfetiva: b ? valor / pos(base) : 0 };
}

// ---------- IRRF mensal ----------
export function irTabela(base, T) {
  for (const f of T.irrf.faixas) {
    if (f.ate === null || base <= f.ate) return { imposto: Math.max(0, base * f.aliquota - f.deducao), aliquota: f.aliquota };
  }
}

export function reducaoIR(rendimento, imposto, T) {
  const R = T.irrf.reducao;
  if (rendimento <= R.limiteIsencao) return Math.min(imposto, R.maximo);
  if (rendimento <= R.limiteFinal) return Math.min(imposto, Math.max(0, R.a - R.b * rendimento));
  return 0;
}

// rendimento: rendimentos tributáveis do mês. Deduções legais: INSS, dependentes, pensão, previdência privada.
// Usa o desconto simplificado quando ele for mais vantajoso (se permitido).
export function irrf({ rendimento, inss: inssValor = 0, dependentes = 0, pensao = 0, outras = 0, permitirSimplificado = true }, T) {
  const rend = pos(rendimento);
  const deducoes = pos(inssValor) + pos(dependentes) * T.irrf.dependente + pos(pensao) + pos(outras);
  const baseLegal = Math.max(0, rend - deducoes);
  let { imposto, aliquota } = irTabela(baseLegal, T);
  let base = baseLegal, metodo = 'deduções legais';
  if (permitirSimplificado) {
    const baseS = Math.max(0, rend - T.irrf.simplificado);
    const s = irTabela(baseS, T);
    if (s.imposto < imposto) { imposto = s.imposto; aliquota = s.aliquota; base = baseS; metodo = 'desconto simplificado'; }
  }
  imposto = r2(imposto);
  const reducao = r2(reducaoIR(rend, imposto, T));
  return { valor: r2(imposto - reducao), base: r2(base), impostoTabela: imposto, reducao, aliquota, metodo };
}

// ---------- Salário líquido ----------
export function salarioLiquido({ salario, adicionais = 0, dependentes = 0, pensao = 0, outrosDescontos = 0, valeTransporte = false }, T) {
  const bruto = pos(salario) + pos(adicionais);
  const i = inss(bruto, T);
  const ir = irrf({ rendimento: bruto, inss: i.valor, dependentes, pensao }, T);
  const vt = valeTransporte ? r2(pos(salario) * 0.06) : 0;
  const liquido = r2(bruto - i.valor - ir.valor - vt - pos(pensao) - pos(outrosDescontos));
  return { bruto: r2(bruto), inss: i, irrf: ir, valeTransporte: vt, pensao: r2(pos(pensao)), outros: r2(pos(outrosDescontos)), liquido };
}

// ---------- Férias ----------
export function ferias({ salario, mediaVariaveis = 0, dias = 30, abono = false, dependentes = 0, adiantar13 = false }, T) {
  const rem = pos(salario) + pos(mediaVariaveis);
  const diasAbono = abono ? Math.floor(pos(dias) / 3) : 0;
  const diasGozo = pos(dias) - diasAbono;
  const valorFerias = r2(rem / 30 * diasGozo);
  const terco = r2(valorFerias / 3);
  const valorAbono = r2(rem / 30 * diasAbono);
  const tercoAbono = r2(valorAbono / 3);
  const tributavel = valorFerias + terco;
  const i = inss(tributavel, T);
  const ir = irrf({ rendimento: tributavel, inss: i.valor, dependentes }, T);
  const adiantamento13 = adiantar13 ? r2(pos(salario) / 2) : 0;
  const bruto = r2(valorFerias + terco + valorAbono + tercoAbono + adiantamento13);
  return { diasGozo, diasAbono, valorFerias, terco, valorAbono, tercoAbono, adiantamento13, inss: i, irrf: ir, bruto, liquido: r2(bruto - i.valor - ir.valor) };
}

// ---------- 13º salário ----------
export function decimoTerceiro({ salario, meses = 12, mediaVariaveis = 0, dependentes = 0 }, T) {
  const m = Math.min(12, Math.max(0, Math.floor(Number(meses) || 0)));
  const bruto = r2((pos(salario) + pos(mediaVariaveis)) * m / 12);
  const primeira = r2(bruto / 2);
  const i = inss(bruto, T);
  // 13º: tributação exclusiva na fonte, com deduções legais e redução da Lei 15.270/2025.
  const ir = irrf({ rendimento: bruto, inss: i.valor, dependentes, permitirSimplificado: false }, T);
  const segunda = r2(bruto - primeira - i.valor - ir.valor);
  return { meses: m, bruto, primeira, segunda, inss: i, irrf: ir, liquido: r2(primeira + segunda) };
}

// ---------- Datas ----------
export const parseData = s => { if (!s) return null; const [y, m, d] = String(s).split('-').map(Number); return y && m && d ? new Date(Date.UTC(y, m - 1, d)) : null; };
const diasNoMes = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const addDias = (d, n) => new Date(d.getTime() + n * 86400e3);
const addMeses = (d, n) => {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, dia = d.getUTCDate();
  const ultimo = diasNoMes(y + Math.floor(m / 12), ((m % 12) + 12) % 12);
  return new Date(Date.UTC(y, m, Math.min(dia, ultimo)));
};
const diffDias = (a, b) => Math.round((b - a) / 86400e3);

export function anosCompletos(inicio, fim) {
  let anos = fim.getUTCFullYear() - inicio.getUTCFullYear();
  if (addMeses(inicio, anos * 12) > fim) anos--;
  return Math.max(0, anos);
}

// Meses para o 13º no ano da data final: conta o mês em que trabalhou 15 dias ou mais.
export function meses13(inicio, fim) {
  const ano = fim.getUTCFullYear();
  const ini = inicio > new Date(Date.UTC(ano, 0, 1)) ? inicio : new Date(Date.UTC(ano, 0, 1));
  if (ini > fim) return 0;
  let n = 0;
  for (let m = ini.getUTCMonth(); m <= fim.getUTCMonth(); m++) {
    const a = m === ini.getUTCMonth() ? ini.getUTCDate() : 1;
    const b = m === fim.getUTCMonth() ? fim.getUTCDate() : diasNoMes(ano, m);
    if (b - a + 1 >= 15) n++;
  }
  return n;
}

// Avos de férias proporcionais no período aquisitivo em curso (fração de 15 dias ou mais conta como mês).
export function avosEntre(inicio, fim, limite = 24) {
  let n = 0;
  while (n < limite) {
    const prox = addMeses(inicio, 1);
    if (addDias(prox, -1) <= fim) { n++; inicio = prox; } else break;
  }
  if (n < limite && diffDias(inicio, fim) + 1 >= 15) n++;
  return n;
}
export function mesesFerias(admissao, fim) {
  return avosEntre(addMeses(admissao, anosCompletos(admissao, fim) * 12), fim, 12);
}

// ---------- Rescisão ----------
export const MOTIVOS = {
  sem_justa_causa: 'Demissão sem justa causa',
  pedido_demissao: 'Pedido de demissão',
  acordo: 'Acordo entre as partes (art. 484-A)',
  justa_causa: 'Demissão por justa causa',
  fim_experiencia: 'Fim do contrato de experiência',
};

export function rescisao({ salario, admissao, desligamento, motivo = 'sem_justa_causa', aviso = 'indenizado', feriasVencidas = 0, saldoFGTS = 0, dependentes = 0, adiantamento13 = 0 }, T) {
  const adm = parseData(admissao), des = parseData(desligamento);
  if (!adm || !des || des < adm) return { erro: 'Informe datas de admissão e desligamento válidas.' };
  const sal = pos(salario);
  const anos = anosCompletos(adm, des);
  const empregadorDemite = motivo === 'sem_justa_causa' || motivo === 'acordo';
  const diasAviso = Math.min(30 + 3 * anos, 90);
  const avisoIndenizado = empregadorDemite && aviso === 'indenizado';
  const dataProjetada = avisoIndenizado ? addDias(des, diasAviso) : des;

  const verbas = [];
  const add = (label, valor, tipo = '+', obs = '') => { if (valor > 0) verbas.push({ label, valor: r2(valor), tipo, obs }); };

  const diasSaldo = Math.min(des.getUTCDate(), 30);
  const saldoSalario = r2(sal / 30 * diasSaldo);
  add(`Saldo de salário (${diasSaldo} dias)`, saldoSalario);

  let valorAviso = 0;
  if (avisoIndenizado) {
    valorAviso = r2(sal / 30 * diasAviso * (motivo === 'acordo' ? 0.5 : 1));
    add(`Aviso prévio indenizado (${diasAviso} dias${motivo === 'acordo' ? ', pela metade' : ''})`, valorAviso);
  }

  let decimo = 0, feriasProp = 0, m13 = 0, mFer = 0;
  if (motivo !== 'justa_causa') {
    // Se a projeção do aviso passa para o ano seguinte, soma os avos dos dois anos.
    const fimAno = new Date(Date.UTC(des.getUTCFullYear(), 11, 31));
    m13 = meses13(adm, dataProjetada < fimAno ? dataProjetada : fimAno);
    const m13Seguinte = dataProjetada > fimAno ? meses13(new Date(Date.UTC(des.getUTCFullYear() + 1, 0, 1)), dataProjetada) : 0;
    decimo = r2(sal * (m13 + m13Seguinte) / 12);
    add(`13º salário proporcional (${m13}/12${m13Seguinte ? ` + ${m13Seguinte}/12 do ano seguinte pela projeção do aviso` : ''})`, decimo);
    add('Adiantamento do 13º já recebido', pos(adiantamento13), '-');
    // Avos contados do início do período aquisitivo em curso até a data projetada.
    const inicioPeriodo = addMeses(adm, anosCompletos(adm, des) * 12);
    let avos = avosEntre(inicioPeriodo, dataProjetada);
    if (avos >= 12) {
      add('Férias do período completado pela projeção do aviso (12/12)', sal);
      add('1/3 sobre essas férias', sal / 3);
      avos -= 12;
    }
    mFer = avos;
    feriasProp = r2(sal * mFer / 12);
    add(`Férias proporcionais (${mFer}/12)`, feriasProp);
    add('1/3 sobre férias proporcionais', feriasProp / 3);
  }
  const nVencidas = Math.min(2, Math.max(0, Math.floor(Number(feriasVencidas) || 0)));
  const valorVencidas = r2(sal * nVencidas);
  add(`Férias vencidas (${nVencidas} período${nVencidas > 1 ? 's' : ''})`, valorVencidas);
  add('1/3 sobre férias vencidas', valorVencidas / 3);

  // Descontos
  const inssSaldo = inss(saldoSalario, T);
  const irSaldo = irrf({ rendimento: saldoSalario, inss: inssSaldo.valor, dependentes }, T);
  const inss13 = inss(decimo, T);
  const ir13 = irrf({ rendimento: decimo, inss: inss13.valor, dependentes, permitirSimplificado: false }, T);
  add('INSS sobre saldo de salário', inssSaldo.valor, '-');
  add('IRRF sobre saldo de salário', irSaldo.valor, '-');
  add('INSS sobre 13º salário', inss13.valor, '-');
  add('IRRF sobre 13º salário', ir13.valor, '-');
  if (motivo === 'pedido_demissao' && aviso === 'nao_cumprido') add('Desconto do aviso prévio não cumprido (30 dias)', sal, '-');

  const proventos = r2(verbas.filter(v => v.tipo === '+').reduce((s, v) => s + v.valor, 0));
  const descontos = r2(verbas.filter(v => v.tipo === '-').reduce((s, v) => s + v.valor, 0));

  // FGTS
  const depositoRescisao = r2((saldoSalario + valorAviso + decimo) * T.fgts.aliquotaDeposito);
  const baseMulta = pos(saldoFGTS) + depositoRescisao;
  const pctMulta = motivo === 'sem_justa_causa' ? T.fgts.multaSemJustaCausa : motivo === 'acordo' ? T.fgts.multaAcordo : 0;
  const multaFGTS = r2(baseMulta * pctMulta);
  const podeSacar = motivo === 'sem_justa_causa' ? 1 : motivo === 'acordo' ? 0.8 : motivo === 'fim_experiencia' ? 1 : 0;
  const saqueFGTS = r2(baseMulta * podeSacar);

  return {
    motivo: MOTIVOS[motivo], anos, diasAviso: avisoIndenizado ? diasAviso : 0, dataProjetada: dataProjetada.toISOString().slice(0, 10),
    verbas, proventos, descontos, liquido: r2(proventos - descontos),
    fgts: { depositoRescisao, multa: multaFGTS, percentualMulta: pctMulta, saque: saqueFGTS, percentualSaque: podeSacar },
    seguroDesemprego: motivo === 'sem_justa_causa',
  };
}

// ---------- Horas extras e adicional noturno ----------
export function horasExtras({ salario, jornada = 220, he50 = 0, he100 = 0, noturnas = 0, diasUteis = 25, domingosFeriados = 5 }, T) {
  const valorHora = pos(salario) / (pos(jornada) || 220);
  const v50 = r2(valorHora * 1.5 * pos(he50));
  const v100 = r2(valorHora * 2 * pos(he100));
  const horasReduzidas = pos(noturnas) * 60 / 52.5;
  const noturno = r2(valorHora * 0.2 * horasReduzidas);
  const variaveis = v50 + v100 + noturno;
  const dsr = pos(diasUteis) ? r2(variaveis / pos(diasUteis) * pos(domingosFeriados)) : 0;
  return { valorHora: r2(valorHora), v50, v100, horasReduzidas: r2(horasReduzidas), noturno, dsr, total: r2(variaveis + dsr) };
}

// ---------- FGTS ----------
export function saqueAniversario(saldo, T) {
  const s = pos(saldo);
  for (const f of T.fgts.saqueAniversario) {
    if (f.ate === null || s <= f.ate) return { valor: r2(s * f.aliquota + (s > 0 ? f.adicional : 0)), aliquota: f.aliquota, adicional: f.adicional };
  }
}

export function fgts({ salario, meses = 12, saldoAtual = 0 }, T) {
  const deposito = r2(pos(salario) * T.fgts.aliquotaDeposito);
  const totalDepositos = r2(deposito * pos(meses));
  const saldoPrevisto = r2(pos(saldoAtual) + totalDepositos);
  return {
    deposito, totalDepositos, saldoPrevisto,
    multa40: r2(saldoPrevisto * T.fgts.multaSemJustaCausa),
    multa20: r2(saldoPrevisto * T.fgts.multaAcordo),
    saqueAniversario: saqueAniversario(saldoPrevisto, T),
  };
}

// ---------- Seguro-desemprego ----------
export function seguroDesemprego({ salario1, salario2, salario3, mesesTrabalhados = 12, solicitacao = 1 }, T) {
  const S = T.seguroDesemprego;
  const sal = [salario1, salario2, salario3].map(pos).filter(Boolean);
  const media = sal.length ? sal.reduce((a, b) => a + b, 0) / sal.length : 0;
  let valor;
  if (media <= S.faixa1Ate) valor = media * S.faixa1Percentual;
  else if (media <= S.faixa2Ate) valor = S.faixa2Base + (media - S.faixa1Ate) * S.faixa2Percentual;
  else valor = S.teto;
  valor = r2(Math.min(S.teto, Math.max(T.salarioMinimo, valor)));
  const m = pos(mesesTrabalhados), sol = Number(solicitacao) || 1;
  let parcelas = 0;
  if (sol === 1) parcelas = m >= 24 ? 5 : m >= 12 ? 4 : 0;
  else if (sol === 2) parcelas = m >= 24 ? 5 : m >= 12 ? 4 : m >= 9 ? 3 : 0;
  else parcelas = m >= 24 ? 5 : m >= 12 ? 4 : m >= 6 ? 3 : 0;
  const minimo = sol === 1 ? 12 : sol === 2 ? 9 : 6;
  return { media: r2(media), valor: media ? valor : 0, parcelas, total: r2(parcelas * (media ? valor : 0)), temDireito: parcelas > 0 && media > 0, minimoMeses: minimo };
}
