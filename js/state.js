function loadSavedPantry() {
  try {
    const parsed = JSON.parse(localStorage.getItem('my_pantry'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Medidas de las recetas de fuera: 'metric', 'imperial' u 'original'.
export function loadUnits() {
  let saved = null;
  try {
    saved = localStorage.getItem('foodie_units');
  } catch {}
  return ['metric', 'imperial', 'original'].includes(saved) ? saved : 'metric';
}

export function detectInitialLanguage() {
  let saved = null;
  try {
    saved = localStorage.getItem('foodie_lang');
  } catch {}
  if (saved === 'es' || saved === 'en') return saved;
  const sysLang = (navigator.language || navigator.userLanguage || 'es').toLowerCase();
  return sysLang.startsWith('en') ? 'en' : 'es';
}

export const state = {
  pantry: loadSavedPantry(),
  currentFilter: 'todas',
  readyOnly: false,
  currentView: 'home',
  currentDetailRecipe: null,
  draftImage: '',
  isCookingMode: false,
  webSearchResults: [],
  webSearchQuery: '',
  // búsqueda para la que se tocó "Más ideas en internet"
  moreIdeasQuery: '',
  isSearchingWeb: false,
  currentLang: detectInitialLanguage(),
  units: loadUnits(),
  viewStack: ['home'],
  scrollPositions: {},
  isAnimatingTransition: false,
  // «Sorpréndeme»: por qué salió la receta; la vista de receta lo enseña
  // una vez al abrirse (js/surprise.js)
  surpriseHint: null
};
