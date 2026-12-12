// Liga os formulários das calculadoras ao motor de cálculo (roda no navegador).
import { CALCS, brl } from './calculadoras.mjs';

const T = JSON.parse(document.getElementById('tabelas').textContent);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const lerMoeda = s => {
  s = String(s || '').replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return Math.max(0, parseFloat(s) || 0);
};
const fmtMoeda = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function render(res) {
  if (res.erro) return `<div class="res-erro">${esc(res.erro)}</div>`;
  const dest = res.destaque.map((d, i) => `<div class="res-destaque${i ? ' res-sec' : ''}"><span>${esc(d.label)}</span><strong>${esc(d.valor)}</strong></div>`).join('');
  const linhas = res.linhas.filter(l => l.tipo === '=' || l.tipo === 'info' || Number(l.valor) > 0)
    .map(l => `<tr class="t-${l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : l.tipo === '=' ? 'total' : 'info'}"><td>${esc(l.label)}</td><td>${l.tipo === '-' ? '− ' : ''}${brl(l.valor)}</td></tr>`).join('');
  const notas = (res.notas || []).filter(Boolean).map(n => `<li>${esc(n)}</li>`).join('');
  return `<div class="res-destaques">${dest}</div><table class="res-tabela"><tbody>${linhas}</tbody></table>${notas ? `<ul class="res-notas">${notas}</ul>` : ''}`;
}

for (const box of document.querySelectorAll('[data-calc]')) {
  const def = CALCS[box.dataset.calc];
  const form = box.querySelector('form');
  const out = box.querySelector('.resultado-corpo');
  const valores = () => Object.fromEntries(def.campos.map(c => {
    const el = form.elements[c.id];
    if (c.tipo === 'check') return [c.id, el.checked];
    if (c.tipo === 'moeda') return [c.id, lerMoeda(el.value)];
    if (c.tipo === 'numero') return [c.id, Math.max(0, Number(String(el.value).replace(',', '.')) || 0)];
    return [c.id, el.value];
  }));
  const calcular = () => { try { out.innerHTML = render(def.run(valores(), T)); } catch (e) { out.innerHTML = '<div class="res-erro">Confira os valores informados.</div>'; console.error(e); } };
  form.addEventListener('input', calcular);
  form.addEventListener('change', calcular);
  form.addEventListener('submit', e => { e.preventDefault(); calcular(); box.querySelector('.resultado').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  for (const el of form.querySelectorAll('input[data-moeda]')) {
    el.addEventListener('blur', () => { el.value = fmtMoeda(lerMoeda(el.value)); });
    el.addEventListener('focus', () => el.select());
  }
  for (const el of form.querySelectorAll('input[data-hoje]')) if (!el.value) el.value = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  calcular();
}
