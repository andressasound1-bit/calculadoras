// Conversa com o Gemini (chave grátis no segredo GEMINI_API_KEY).
// Descobre sozinho quais modelos "flash" a chave pode usar e tenta o próximo se um falhar.
import { config } from './lib.mjs';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const headers = () => ({ 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY });

async function geminiModels() {
  const r = await fetch(`${GEMINI}/models?pageSize=200`, { headers: headers() });
  if (!r.ok) return [];
  const ver = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  return ((await r.json()).models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(n => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|thinking|exp/.test(n))
    .sort((a, b) => (/lite/.test(a) - /lite/.test(b)) || (/preview/.test(a) - /preview/.test(b)) || ver(b) - ver(a));
}

export async function askAI(system, user, { temperature = 0.4 } = {}) {
  if (!process.env.GEMINI_API_KEY) throw new Error('Falta o segredo GEMINI_API_KEY.');
  const preferred = process.env.AI_MODEL || config.ai.geminiModel;
  const models = [...new Set([preferred, ...(await geminiModels())].filter(Boolean))].slice(0, 6);
  const errors = [];
  for (const model of models) {
    const r = await fetch(`${GEMINI}/models/${model}:generateContent`, {
      method: 'POST', headers: headers(), signal: AbortSignal.timeout(180000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature, responseMimeType: 'application/json' },
      }),
    });
    const text = await r.text();
    if (r.ok) {
      const parts = JSON.parse(text).candidates?.[0]?.content?.parts || [];
      const out = parts.filter(p => !p.thought).map(p => p.text || '').join('');
      if (out) { console.log(`IA usada: Gemini ${model}`); return out; }
    }
    errors.push(`${model} -> HTTP ${r.status}: ${text.slice(0, 300)}`);
    console.warn(`Gemini ${model} falhou (HTTP ${r.status}); tentando outro modelo.`);
  }
  throw new Error(`Nenhum modelo Gemini funcionou:\n${errors.join('\n')}`);
}

export function parseJson(s) {
  const m = String(s).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('A IA não devolveu JSON.');
  return JSON.parse(m[0]);
}
