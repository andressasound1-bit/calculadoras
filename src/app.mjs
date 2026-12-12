// Liga os formulários das calculadoras ao motor de cálculo (roda no navegador).
import { CALCS, brl } from './calculadoras.mjs';

const T = JSON.parse(document.getElementById('tabelas').textContent);
const SITE = document.querySelector('meta[property="og:site_name"]')?.content || '';
const WA_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.6-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2z"/></svg>';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const lerMoeda = s => {
  s = String(s || '').replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return Math.max(0, parseFloat(s) || 0);
};
const fmtMoeda = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function render(res, nome) {
  if (res.erro) return `<div class="res-erro">${esc(res.erro)}</div>`;
  const dest = res.destaque.map((d, i) => `<div class="res-destaque${i ? ' res-sec' : ''}"><span>${esc(d.label)}</span><strong>${esc(d.valor)}</strong></div>`).join('');
  const linhas = res.linhas.filter(l => l.tipo === '=' || l.tipo === 'info' || Number(l.valor) > 0)
    .map(l => `<tr class="t-${l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : l.tipo === '=' ? 'total' : 'info'}"><td>${esc(l.label)}</td><td>${l.tipo === '-' ? '− ' : ''}${brl(l.valor)}</td></tr>`).join('');
  const notas = (res.notas || []).filter(Boolean).map(n => `<li>${esc(n)}</li>`).join('');
  const d = res.destaque[0];
  const msg = `💰 Fiz a conta no ${SITE}: ${nome} — ${d.label}: ${d.valor}.\nFaça a sua conta grátis 👉 ${location.origin}${location.pathname}`;
  const wa = `<a class="btn-wa" href="https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${WA_ICON} Compartilhar no WhatsApp</a>`;
  return `<div class="res-destaques">${dest}</div><table class="res-tabela"><tbody>${linhas}</tbody></table>${notas ? `<ul class="res-notas">${notas}</ul>` : ''}${wa}`;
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
  const calcular = () => { try { out.innerHTML = render(def.run(valores(), T), def.nome); } catch (e) { out.innerHTML = '<div class="res-erro">Confira os valores informados.</div>'; console.error(e); } };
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
