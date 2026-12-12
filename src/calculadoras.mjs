// Definição de cada calculadora: campos do formulário e como mostrar o resultado.
// Usado pelo build (para gerar o HTML do formulário) e pelo navegador (para calcular).
import * as C from './calc.mjs';

export const brl = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = v => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const data = s => s ? s.split('-').reverse().join('/') : '';

const L = (label, valor, tipo = '+', obs = '') => ({ label, valor, tipo, obs });
const dep = { id: 'dependentes', label: 'Dependentes para IR', tipo: 'numero', padrao: 0, min: 0, max: 20, ajuda: 'Filhos e outros dependentes declarados ao RH.' };

const notaIR = ir => ir.reducao > 0
  ? `O IR foi reduzido em ${brl(ir.reducao)} pela nova regra de isenção até R$ 5 mil (Lei 15.270/2025).`
  : null;

export const CALCS = {
  'salario-liquido': {
    nome: 'Salário líquido', curto: 'Descubra quanto cai na conta depois do INSS e do IR.', icone: 'wallet',
    campos: [
      { id: 'salario', label: 'Salário bruto', tipo: 'moeda', padrao: 3000 },
      { id: 'adicionais', label: 'Horas extras, comissões e adicionais', tipo: 'moeda', padrao: 0 },
      dep,
      { id: 'pensao', label: 'Pensão alimentícia', tipo: 'moeda', padrao: 0 },
      { id: 'outrosDescontos', label: 'Outros descontos', tipo: 'moeda', padrao: 0, ajuda: 'Plano de saúde, empréstimo consignado etc.' },
      { id: 'valeTransporte', label: 'Desconta vale-transporte (6%)', tipo: 'check', padrao: false },
    ],
    run(v, T) {
      const r = C.salarioLiquido(v, T);
      return {
        destaque: [{ label: 'Salário líquido', valor: brl(r.liquido) }],
        linhas: [
          L('Salário bruto', r.bruto),
          L(`INSS (alíquota efetiva ${pct(r.inss.aliquotaEfetiva)})`, r.inss.valor, '-'),
          L(`Imposto de Renda (${r.irrf.metodo})`, r.irrf.valor, '-'),
          L('Vale-transporte', r.valeTransporte, '-'),
          L('Pensão alimentícia', r.pensao, '-'),
          L('Outros descontos', r.outros, '-'),
          L('Salário líquido', r.liquido, '='),
        ],
        notas: [notaIR(r.irrf)],
      };
    },
  },

  rescisao: {
    nome: 'Rescisão trabalhista', curto: 'Calcule todas as verbas da demissão, do aviso prévio ao FGTS.', icone: 'door',
    campos: [
      { id: 'salario', label: 'Último salário bruto', tipo: 'moeda', padrao: 3000 },
      { id: 'admissao', label: 'Data de admissão', tipo: 'data', padrao: '2023-03-01' },
      { id: 'desligamento', label: 'Último dia trabalhado', tipo: 'data', padrao: hoje },
      { id: 'motivo', label: 'Motivo da saída', tipo: 'select', padrao: 'sem_justa_causa', opcoes: Object.entries(C.MOTIVOS) },
      { id: 'aviso', label: 'Aviso prévio', tipo: 'select', padrao: 'indenizado', opcoes: [
        ['indenizado', 'Indenizado (não trabalhado, pago pela empresa)'],
        ['trabalhado', 'Trabalhado'],
        ['nao_cumprido', 'Pedi demissão e não cumpri o aviso'],
        ['dispensado', 'Pedi demissão e fui dispensado do aviso'],
      ] },
      { id: 'feriasVencidas', label: 'Férias vencidas não tiradas', tipo: 'select', padrao: '0', opcoes: [['0', 'Nenhuma'], ['1', '1 período'], ['2', '2 períodos']] },
      { id: 'saldoFGTS', label: 'Saldo atual do FGTS', tipo: 'moeda', padrao: 0, ajuda: 'Veja no app FGTS. Usado para calcular a multa.' },
      { id: 'adiantamento13', label: '1ª parcela do 13º já recebida', tipo: 'moeda', padrao: 0 },
      dep,
    ],
    run(v, T) {
      const r = C.rescisao(v, T);
      if (r.erro) return { erro: r.erro };
      return {
        destaque: [
          { label: 'Total líquido da rescisão', valor: brl(r.liquido) },
          { label: `Multa do FGTS (${pct(r.fgts.percentualMulta)})`, valor: brl(r.fgts.multa) },
        ],
        linhas: [...r.verbas.map(x => L(x.label, x.valor, x.tipo)), L('Total líquido', r.liquido, '=')],
        notas: [
          r.diasAviso ? `Aviso prévio proporcional de ${r.diasAviso} dias (${r.anos} ano${r.anos === 1 ? '' : 's'} completo${r.anos === 1 ? '' : 's'}). A data de saída projetada é ${data(r.dataProjetada)}.` : null,
          r.fgts.percentualSaque ? `Você pode sacar ${pct(r.fgts.percentualSaque)} do FGTS: cerca de ${brl(r.fgts.saque)}, somando o saldo informado e os depósitos da rescisão.` : 'Neste tipo de saída não é possível sacar o FGTS.',
          r.seguroDesemprego ? 'Você pode ter direito ao seguro-desemprego. Use a calculadora de seguro-desemprego.' : null,
          'A empresa tem até 10 dias após o fim do contrato para pagar a rescisão (art. 477 da CLT).',
        ],
      };
    },
  },

  ferias: {
    nome: 'Férias', curto: 'Valor das férias com 1/3, abono pecuniário e descontos.', icone: 'sun',
    campos: [
      { id: 'salario', label: 'Salário bruto', tipo: 'moeda', padrao: 3000 },
      { id: 'mediaVariaveis', label: 'Média de horas extras e adicionais', tipo: 'moeda', padrao: 0 },
      { id: 'dias', label: 'Dias de férias', tipo: 'select', padrao: '30', opcoes: [['30', '30 dias (até 5 faltas no ano)'], ['24', '24 dias (6 a 14 faltas)'], ['18', '18 dias (15 a 23 faltas)'], ['12', '12 dias (24 a 32 faltas)']] },
      { id: 'abono', label: 'Vender 1/3 das férias (abono pecuniário)', tipo: 'check', padrao: false },
      { id: 'adiantar13', label: 'Adiantar a 1ª parcela do 13º', tipo: 'check', padrao: false },
      dep,
    ],
    run(v, T) {
      const r = C.ferias({ ...v, dias: Number(v.dias) }, T);
      return {
        destaque: [{ label: 'Valor líquido das férias', valor: brl(r.liquido) }],
        linhas: [
          L(`Férias (${r.diasGozo} dias)`, r.valorFerias),
          L('1/3 constitucional', r.terco),
          L(`Abono pecuniário (${r.diasAbono} dias)`, r.valorAbono),
          L('1/3 sobre o abono', r.tercoAbono),
          L('Adiantamento do 13º', r.adiantamento13),
          L('INSS', r.inss.valor, '-'),
          L('Imposto de Renda', r.irrf.valor, '-'),
          L('Total líquido', r.liquido, '='),
        ],
        notas: [
          notaIR(r.irrf),
          r.diasAbono ? 'O abono pecuniário e o seu 1/3 não têm desconto de INSS nem de IR.' : null,
          'As férias devem ser pagas até 2 dias antes do início do descanso (art. 145 da CLT).',
        ],
      };
    },
  },

  'decimo-terceiro': {
    nome: '13º salário', curto: 'Primeira e segunda parcela, com os descontos de INSS e IR.', icone: 'gift',
    campos: [
      { id: 'salario', label: 'Salário bruto', tipo: 'moeda', padrao: 3000 },
      { id: 'meses', label: 'Meses trabalhados no ano', tipo: 'select', padrao: '12', opcoes: Array.from({ length: 12 }, (_, i) => [String(12 - i), `${12 - i} ${12 - i === 1 ? 'mês' : 'meses'}`]), ajuda: 'Conta o mês em que você trabalhou 15 dias ou mais.' },
      { id: 'mediaVariaveis', label: 'Média de horas extras e adicionais', tipo: 'moeda', padrao: 0 },
      dep,
    ],
    run(v, T) {
      const r = C.decimoTerceiro(v, T);
      return {
        destaque: [
          { label: '1ª parcela (até 30/11)', valor: brl(r.primeira) },
          { label: '2ª parcela (até 20/12)', valor: brl(r.segunda) },
        ],
        linhas: [
          L(`13º bruto (${r.meses}/12)`, r.bruto),
          L('1ª parcela (sem descontos)', r.primeira, 'info'),
          L('INSS (descontado na 2ª parcela)', r.inss.valor, '-'),
          L('Imposto de Renda (descontado na 2ª parcela)', r.irrf.valor, '-'),
          L('Total líquido do 13º', r.liquido, '='),
        ],
        notas: [notaIR(r.irrf), 'O IR do 13º é calculado separado do salário do mês.'],
      };
    },
  },

  'horas-extras': {
    nome: 'Horas extras e adicional noturno', curto: 'Valor das horas extras a 50% e 100%, adicional noturno e DSR.', icone: 'clock',
    campos: [
      { id: 'salario', label: 'Salário bruto', tipo: 'moeda', padrao: 2200 },
      { id: 'jornada', label: 'Jornada mensal', tipo: 'select', padrao: '220', opcoes: [['220', '220 horas (44h semanais)'], ['200', '200 horas (40h semanais)'], ['180', '180 horas (36h semanais)'], ['150', '150 horas (30h semanais)']] },
      { id: 'he50', label: 'Horas extras a 50% no mês', tipo: 'numero', padrao: 10, min: 0 },
      { id: 'he100', label: 'Horas extras a 100% (domingos e feriados)', tipo: 'numero', padrao: 0, min: 0 },
      { id: 'noturnas', label: 'Horas noturnas (22h às 5h)', tipo: 'numero', padrao: 0, min: 0, ajuda: 'Horas de relógio. A hora noturna tem 52min30s.' },
      { id: 'diasUteis', label: 'Dias úteis no mês', tipo: 'numero', padrao: 25, min: 1, max: 31 },
      { id: 'domingosFeriados', label: 'Domingos e feriados no mês', tipo: 'numero', padrao: 5, min: 0, max: 15 },
    ],
    run(v, T) {
      const r = C.horasExtras({ ...v, jornada: Number(v.jornada) }, T);
      return {
        destaque: [{ label: 'Total a receber a mais', valor: brl(r.total) }],
        linhas: [
          L('Valor da sua hora normal', r.valorHora, 'info'),
          L('Horas extras a 50%', r.v50),
          L('Horas extras a 100%', r.v100),
          L(`Adicional noturno de 20% (${String(r.horasReduzidas).replace('.', ',')} horas noturnas)`, r.noturno),
          L('Reflexo no DSR (descanso semanal remunerado)', r.dsr),
          L('Total bruto', r.total, '='),
        ],
        notas: ['Os valores são brutos: sobre eles também incidem INSS e IR, junto com o salário.', 'Convenções coletivas podem prever percentuais maiores.'],
      };
    },
  },

  fgts: {
    nome: 'FGTS', curto: 'Depósitos mensais, saldo previsto, multa de 40% e saque-aniversário.', icone: 'piggy',
    campos: [
      { id: 'salario', label: 'Salário bruto', tipo: 'moeda', padrao: 3000 },
      { id: 'meses', label: 'Meses de depósitos a simular', tipo: 'numero', padrao: 12, min: 0, max: 600 },
      { id: 'saldoAtual', label: 'Saldo atual do FGTS', tipo: 'moeda', padrao: 0 },
    ],
    run(v, T) {
      const r = C.fgts(v, T);
      return {
        destaque: [{ label: 'Saldo previsto', valor: brl(r.saldoPrevisto) }, { label: 'Multa de 40% (demissão sem justa causa)', valor: brl(r.multa40) }],
        linhas: [
          L('Depósito mensal (8% do salário)', r.deposito, 'info'),
          L(`Total de depósitos em ${v.meses} meses`, r.totalDepositos),
          L('Saldo atual informado', v.saldoAtual),
          L('Saldo previsto', r.saldoPrevisto, '='),
          L('Multa de 20% (acordo entre as partes)', r.multa20, 'info'),
          L(`Saque-aniversário (${pct(r.saqueAniversario.aliquota)} + ${brl(r.saqueAniversario.adicional)})`, r.saqueAniversario.valor, 'info'),
        ],
        notas: ['A simulação não inclui a correção do FGTS (TR + 3% ao ano + distribuição de lucros).', 'Quem adere ao saque-aniversário não saca o saldo ao ser demitido, apenas a multa.'],
      };
    },
  },

  'seguro-desemprego': {
    nome: 'Seguro-desemprego', curto: 'Valor e número de parcelas pela tabela oficial.', icone: 'umbrella',
    campos: [
      { id: 'salario1', label: 'Último salário', tipo: 'moeda', padrao: 2400 },
      { id: 'salario2', label: 'Penúltimo salário', tipo: 'moeda', padrao: 2400 },
      { id: 'salario3', label: 'Antepenúltimo salário', tipo: 'moeda', padrao: 2400 },
      { id: 'mesesTrabalhados', label: 'Meses trabalhados nos últimos 36 meses', tipo: 'numero', padrao: 24, min: 0, max: 36 },
      { id: 'solicitacao', label: 'Qual solicitação é esta?', tipo: 'select', padrao: '1', opcoes: [['1', 'Primeira vez'], ['2', 'Segunda vez'], ['3', 'Terceira vez ou mais']] },
    ],
    run(v, T) {
      const r = C.seguroDesemprego(v, T);
      if (!r.temDireito) return {
        destaque: [{ label: 'Resultado', valor: 'Sem direito' }],
        linhas: [L('Média salarial', r.media, 'info')],
        notas: [`Nesta solicitação é preciso ter trabalhado pelo menos ${r.minimoMeses} meses nos últimos 36 meses.`],
      };
      return {
        destaque: [{ label: 'Valor de cada parcela', valor: brl(r.valor) }, { label: 'Número de parcelas', valor: String(r.parcelas) }],
        linhas: [L('Média dos últimos salários', r.media, 'info'), L('Valor da parcela', r.valor), L(`Total (${r.parcelas} parcelas)`, r.total, '=')],
        notas: ['O seguro deve ser pedido entre 7 e 120 dias após a demissão, pelo app Carteira de Trabalho Digital ou pelo gov.br.', 'Só tem direito quem foi demitido sem justa causa.'],
      };
    },
  },

  'imposto-de-renda': {
    nome: 'Imposto de Renda (IRRF)', curto: 'Quanto de IR é descontado no salário, já com a isenção até R$ 5 mil.', icone: 'receipt',
    campos: [
      { id: 'rendimento', label: 'Salário bruto (rendimento tributável)', tipo: 'moeda', padrao: 6000 },
      { id: 'descontarINSS', label: 'Descontar o INSS (empregado CLT)', tipo: 'check', padrao: true },
      dep,
      { id: 'pensao', label: 'Pensão alimentícia', tipo: 'moeda', padrao: 0 },
      { id: 'outras', label: 'Previdência privada (PGBL/Funpresp)', tipo: 'moeda', padrao: 0 },
    ],
    run(v, T) {
      const inssV = v.descontarINSS ? C.inss(v.rendimento, T).valor : 0;
      const r = C.irrf({ rendimento: v.rendimento, inss: inssV, dependentes: v.dependentes, pensao: v.pensao, outras: v.outras }, T);
      return {
        destaque: [{ label: 'Imposto de Renda a pagar', valor: brl(r.valor) }],
        linhas: [
          L('Rendimento tributável', v.rendimento, 'info'),
          L('INSS deduzido', inssV, 'info'),
          L(`Base de cálculo (${r.metodo})`, r.base, 'info'),
          L(`Imposto pela tabela (alíquota ${pct(r.aliquota)})`, r.impostoTabela),
          L('Redução da Lei 15.270/2025', r.reducao, '-'),
          L('Imposto a pagar', r.valor, '='),
        ],
        notas: [
          `Alíquota efetiva sobre o salário: ${pct(v.rendimento ? r.valor / v.rendimento : 0)}.`,
          'A calculadora escolhe automaticamente o mais vantajoso entre as deduções legais e o desconto simplificado.',
        ],
      };
    },
  },

  inss: {
    nome: 'INSS', curto: 'Desconto do INSS faixa por faixa, pela tabela progressiva.', icone: 'shield',
    campos: [{ id: 'salario', label: 'Salário bruto', tipo: 'moeda', padrao: 3000 }],
    run(v, T) {
      const r = C.inss(v.salario, T);
      return {
        destaque: [{ label: 'Desconto do INSS', valor: brl(r.valor) }, { label: 'Alíquota efetiva', valor: pct(r.aliquotaEfetiva) }],
        linhas: [
          ...r.detalhe.map(f => L(`${pct(f.aliquota)} sobre a parte de ${brl(f.de)} a ${brl(f.ate)}`, f.valor)),
          L('Total do INSS', r.valor, '='),
        ],
        notas: [v.salario > r.teto ? `Seu salário passa do teto de ${brl(r.teto)}: o desconto fica limitado ao valor máximo.` : null],
      };
    },
  },
};
