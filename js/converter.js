// Conversor de medidas: cambia las unidades de una cantidad («1 lb» → «455 g»).
// No traduce ni limpia: recibe medida y cantidad y devuelve otras.
//
// Por ahora lo usa el traductor al pasar una receta al español, como antes de
// separarlo; la idea es que dependa de una preferencia en Ajustes (métrico,
// imperial o como venga) y no del idioma.

import { getMeasure } from './measures.js?v=103';

// Onzas, libras y pintas en gramos y mililitros («metrica» en el
// diccionario); tazas y cucharadas se quedan. Las medidas son las estándar
// (1 lb = 453,6 g).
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
