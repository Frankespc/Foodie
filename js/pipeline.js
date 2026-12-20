// Lo que le pasa a una receta que llega de fuera (TheMealDB, Wikilibros, un
// enlace importado) antes de mostrarse, en orden:
//
//   1. Organizador (organizer.js): qué es cada línea de la receta entera
//      (título de sección, utensilio, ingrediente, un paso colado).
//   2. Limpiador (cleaner.js): cada línea de ingredientes, limpia en su idioma.
//   3. Traductor (translator.js): solo si la receta está en otro idioma que
//      la app.
//   4. Conversor (converter.js): las medidas en el sistema del ajuste
//      «Medidas» (métricas, imperiales o como vengan).
//
// La gramática (grammar.js) no es un paso: es la herramienta con la que el
// limpiador, el traductor y el conversor escriben.
// El original se guarda en ingredientesOriginal («Ver original»).

import { organizeRecipe, ORGANIZER_VERSION } from './organizer.js?v=139';
import { cleanLine, detectLanguage, CLEANER_VERSION } from './cleaner.js?v=139';
import { translateLine, TRANSLATOR_VERSION } from './translator.js?v=139';
import { convertLine, DEFAULT_UNITS, CONVERTER_VERSION } from './converter.js?v=139';

// Una línea en el idioma de la app: limpia, traducida si hace falta y con
// las medidas del sistema elegido.
export function processLine(line, from, to, units = DEFAULT_UNITS) {
  const r = from === to ? cleanLine(line, from) : translateLine(line, from, to);
  if (r.kind !== 'ingredient' && r.kind !== 'other') return r;
  const text = convertLine(r.text, to, units);
  return text === r.text ? r : { ...r, text };
}

// La receta organizada, con sus ingredientes limpios en el idioma de la app.
// Guarda el original (la primera vez) y un resumen: cuántas líneas se
// reconocieron, cuántas cambiaron y la confianza media (qué parte de sus
// palabras se entendió).
export function prepareRecipe(rec, to = 'es', units = DEFAULT_UNITS) {
  if (!rec) return rec;
  rec = organizeRecipe(rec);
  const original = rec.ingredientesOriginal || rec.ingredientes || [];
  // Lo que dejó el organizador (sin títulos de lista, pasos ni repetidas).
  const source = rec.ingredientesOrganizados || original;
  const from = rec.idioma || detectLanguage(source);
  const lines = source.map((l) => processLine(l, from, to, units));
  const ingredientes = lines.map((l) => l.text);
  const counted = lines.filter((l) => l.kind === 'ingredient' || l.kind === 'other');
  return {
    ...rec,
    idioma: from,
    ingredientes,
    ingredientesOriginal: original,
    limpieza: {
      version: CLEANER_VERSION,
      traductor: TRANSLATOR_VERSION,
      lang: to,
      medidas: units,
      conversor: CONVERTER_VERSION,
      total: counted.length,
      reconocidas: lines.filter((l) => l.kind === 'ingredient').length,
      cambiadas: ingredientes.filter((l, i) => l !== String(source[i] ?? '').replace(/\s+/g, ' ').trim()).length,
      confianza: counted.length ? Math.round(100 * counted.reduce((n, l) => n + l.confidence, 0) / counted.length) / 100 : 1
    }
  };
}

// ¿Hay que volver a prepararla? Si se preparó en otro idioma de la app, con
// otras medidas o con otra versión de alguno de los pasos: se rehace desde el
// original.
export function needsPreparing(rec, lang, units = DEFAULT_UNITS) {
  if (!rec?.limpieza) return false;
  return rec.limpieza.lang !== lang
    || (rec.limpieza.medidas ?? 'metric') !== units
    || rec.limpieza.version !== CLEANER_VERSION
    || (rec.limpieza.traductor ?? 1) !== TRANSLATOR_VERSION
    || rec.limpieza.conversor !== CONVERTER_VERSION
    || rec.organizacion?.version !== ORGANIZER_VERSION;
}
