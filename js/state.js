function loadSavedPantry() {
  try {
    const parsed = JSON.parse(localStorage.getItem('my_pantry'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function detectInitialLanguage() {
  const saved = localStorage.getItem('foodie_lang');
  if (saved === 'es' || saved === 'en') return saved;
  const sysLang = (navigator.language || navigator.userLanguage || 'es').toLowerCase();
  return sysLang.startsWith('en') ? 'en' : 'es';
}

export const state = {
  pantry: loadSavedPantry(),
  currentFilter: 'todas',
  currentView: 'home',
  currentDetailRecipe: null,
  isCookingMode: false,
  webSearchResults: [],
  webSearchQuery: '',
  isSearchingWeb: false,
  currentLang: detectInitialLanguage(),
  homeProactiveWebIdea: null,
  viewStack: ['home'],
  scrollPositions: {},
  isAnimatingTransition: false
};
