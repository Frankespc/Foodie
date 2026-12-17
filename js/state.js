function loadSavedPantry() {
  try {
    const parsed = JSON.parse(localStorage.getItem('my_pantry'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
  viewStack: ['home'],
  scrollPositions: {},
  isAnimatingTransition: false
};
