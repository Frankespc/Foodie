// Conversor de medidas: el último paso de una receta de fuera (pipeline.js),
// según el ajuste «Medidas»:
//
// - métricas: onzas, libras, pintas… → gramos y mililitros («1 libra de
//   carne molida» → «455 g de carne molida»). Tazas y cucharadas se quedan.
// - imperiales: gramos → onzas o libras, mililitros → tazas o cucharadas
//   («500 g ground beef» → «1 lb ground beef»).
// - como vengan: no cambia nada.
//
// No limpia ni traduce: trabaja sobre la línea ya escrita, cambiando solo la
// cantidad y la medida. Las medidas son las estándar (1 lb = 453,6 g, 1 taza
// = 240 ml). Si la receta ya da la cantidad en el otro sistema entre
// paréntesis («8 ounces (230 grams)»), se usa esa, que es la del autor.

import { normalizeText } from './utils.js?v=173';
import { parseQuantity, getMeasure } from './measures.js?v=173';
import { quantityText, unitName } from './grammar.js?v=173';

export const CONVERTER_VERSION = 1;
export const UNIT_SYSTEMS = ['metric', 'imperial', 'original'];
export const DEFAULT_UNITS = 'metric';

// Medidas de cada sistema (tazas y cucharadas son de los dos: no se tocan).
const METRIC = new Set(['g', 'kg', 'ml', 'cl', 'dl', 'l']);
const IMPERIAL = new Set(['onza', 'libra', 'onza_liquida', 'pinta', 'galon']);
const SHARED = new Set(['taza', 'cucharada', 'cucharadita']);

// Onzas, libras y pintas en gramos y mililitros («metrica» en el diccionario).
export function toMetric(unit, amount, amountMax) {
  const target = getMeasure(unit)?.metrica;
  if (!target || amount === null) return { unit, amount, amountMax };
  const base = getMeasure(unit).base || 1;
  let a = amount * base;
  let b = amountMax !== null ? amountMax * base : null;
  let u = target;
  if ((b ?? a) >= 1000) {
    u = target === 'g' ? 'kg' : 'l';
    a /= 1000;
    if (b !== null) b /= 1000;
  }
  return { unit: u, amount: a, amountMax: b };
}

// Gramos en onzas (o libras desde 1 lb) y mililitros en tazas, cucharadas o
// cucharaditas, como en una receta de EE. UU.
export function toImperial(unit, amount, amountMax) {
  const m = getMeasure(unit);
  if (!METRIC.has(unit) || !m || amount === null) return { unit, amount, amountMax };
  const base = m.base || 1;
  const top = (amountMax ?? amount) * base;
  let target;
  if (m.tipo === 'peso') target = top >= getMeasure('libra').base ? 'libra' : 'onza';
  else target = top >= 60 ? 'taza' : top >= 15 ? 'cucharada' : 'cucharadita';
  const per = getMeasure(target).base;
  // Las onzas, enteras desde 4 (8 oz, no 8 ¾ oz).
  const round = (v) => (target === 'onza' && v >= 4 ? Math.round(v) : v);
  return { unit: target, amount: round((amount * base) / per), amountMax: amountMax !== null ? round((amountMax * base) / per) : null };
}

const CONVERT = { metric: toMetric, imperial: toImperial };
const inSystem = (unit, system) => (system === 'metric' ? METRIC : IMPERIAL).has(unit) || SHARED.has(unit);

// Una cantidad suelta («230 g», «14.5 oz»), o null si lleva algo más.
function amountOnly(text) {
  const q = parseQuantity(text);
  return q.amount !== null && q.unit && !normalizeText(q.rest) ? q : null;
}

function quantityWords(q, lang) {
  const qty = quantityText(q.unit, q.amount, q.amountMax, lang);
  const plural = (q.amountMax ?? q.amount) > 1 && qty !== '1';
  return `${qty} ${unitName(q.unit, lang, plural)}`;
}

// Una línea de ingredientes con sus medidas en el sistema elegido.
export function convertLine(line, lang, system = DEFAULT_UNITS) {
  const convert = CONVERT[system];
  if (!convert || !line) return line;
  const approx = String(line).match(/^(?:aprox\.|about)\s+/i)?.[0] || '';
  let body = String(line).slice(approx.length);
  // Las palabras, en el idioma de la línea: una que se quedó en español
  // («1 libra de carne») sigue en español aunque la app esté en inglés.
  const words = / de /.test(body) ? 'es' : lang;

  // Cantidades entre paréntesis: «(410 g)», «(14.5 oz)».
  const parens = [...body.matchAll(/\s*\(([^()]*)\)/g)].map((m) => ({ all: m[0], q: amountOnly(m[1]) })).filter((x) => x.q);

  const p = parseQuantity(body);
  let head = p.amount !== null && p.unit ? p : null;
  if (head && !inSystem(head.unit, system) && getMeasure(head.unit)?.tipo !== 'unidad') {
    // La del autor, si ya la da en el otro sistema; si no, convertida.
    const own = parens.find((x) => inSystem(x.q.unit, system) && !SHARED.has(x.q.unit) && getMeasure(x.q.unit)?.tipo === getMeasure(head.unit)?.tipo);
    const next = own ? own.q : convert(head.unit, head.amount, head.amountMax);
    const at = body.lastIndexOf(p.rest);
    if (next.unit !== head.unit && at >= 0) {
      const joiner = / de\s*$/.test(body.slice(0, at)) ? ' de ' : ' ';
      const rest = own ? body.slice(at).replace(own.all, '') : body.slice(at);
      body = `${quantityWords(next, words)}${rest ? joiner + rest : ''}`;
      head = next;
    }
  }
  // Los paréntesis que quedan, convertidos; fuera si repiten la cantidad de
  // la línea («455 g de carne molida (1 lb)», «2 tazas de leche (480 ml)» en
  // imperiales, que sería «(2 tazas)»).
  for (const x of parens) {
    if (!body.includes(x.all)) continue;
    const q = inSystem(x.q.unit, system) ? x.q : convert(x.q.unit, x.q.amount, x.q.amountMax);
    const same = head && (q.unit === head.unit
      || ((system === 'metric' ? METRIC : IMPERIAL).has(head.unit) && getMeasure(head.unit)?.tipo === getMeasure(q.unit)?.tipo));
    body = body.replace(x.all, same ? '' : (q === x.q ? x.all : ` (${quantityWords(q, words)})`));
  }
  return approx + body;
}
