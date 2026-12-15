import { state } from './state.js';
import { applyTranslations, t } from './i18n.js';

let beforeLeaveViewHook = null;

export function registerBeforeLeaveHook(fn) {
  beforeLeaveViewHook = fn;
}

export function getPreviousView() {
  return state.viewStack.length > 1 ? state.viewStack[state.viewStack.length - 2] : 'home';
}

export function updateCatalogCountPill(countOverride = null) {
  const pill = document.getElementById('header-count-pill');
  if (!pill) return;

  if (state.currentView === 'cocinar') {
    const count = countOverride !== null ? countOverride : Number(pill.dataset.recCount || 0);
    pill.textContent = t('pill_recipes', count);
    pill.classList.remove('hidden');
  } else if (state.currentView === 'despensa') {
    pill.textContent = t('pill_groceries', state.pantry.length);
    pill.classList.remove('hidden');
  } else {
    pill.classList.add('hidden');
  }
}

export function updateHeaderForView(tab) {
  const backBtn = document.getElementById('back-btn');
  const subtitle = document.getElementById('top-subtitle');
  const isCatalog = tab === 'cocinar' || tab === 'despensa';

  document.body.classList.toggle('viewing-recipe-poster', tab === 'receta');
  document.body.classList.toggle('viewing-catalog', isCatalog);

  if (tab === 'home') {
    backBtn?.classList.add('hidden');
    subtitle?.classList.remove('hidden');
  } else {
    backBtn?.classList.remove('hidden');
    subtitle?.classList.add('hidden');
  }

  updateCatalogCountPill();
}

function cleanupTransitionClasses(el) {
  if (!el) return;
  el.classList.remove('view-transitioning', 'view-underlay', 'ios-ease', 'dragging');
  el.style.transform = '';
  el.style.opacity = '';
  el.style.removeProperty('--underlay-dim');
}

export function switchTab(tab, direction = 'forward') {
  if (tab === state.currentView || state.isAnimatingTransition) return;

  beforeLeaveViewHook?.(state.currentView, tab);

  const fromView = state.currentView;
  const fromEl = document.getElementById('view-' + fromView);
  const toEl = document.getElementById('view-' + tab);
  if (!fromEl || !toEl) return;

  state.scrollPositions[fromView] = window.scrollY;

  if (direction === 'back') {
    if (state.viewStack.length > 1) state.viewStack.pop();
  } else {
    if (tab === 'home') {
      state.viewStack.length = 0;
      state.viewStack.push('home');
    } else if (state.viewStack[state.viewStack.length - 1] !== tab) {
      state.viewStack.push(tab);
    }
  }

  state.isAnimatingTransition = true;
  state.currentView = tab;
  applyTranslations();
  updateHeaderForView(tab);

  const targetScroll = direction === 'back' ? (state.scrollPositions[tab] || 0) : 0;

  if (direction === 'forward') {
    fromEl.classList.add('view-underlay');
    fromEl.style.transform = 'translate3d(0, 0, 0)';
    fromEl.style.setProperty('--underlay-dim', '0');

    toEl.classList.remove('hidden');
    toEl.classList.add('view-transitioning');
    toEl.style.transform = 'translate3d(100%, 0, 0)';

    toEl.getBoundingClientRect();

    requestAnimationFrame(() => {
      fromEl.classList.add('ios-ease');
      toEl.classList.add('ios-ease');
      fromEl.style.transform = 'translate3d(-28%, 0, 0)';
      fromEl.style.setProperty('--underlay-dim', '0.18');
      toEl.style.transform = 'translate3d(0, 0, 0)';
    });
  } else {
    toEl.classList.remove('hidden');
    toEl.classList.add('view-underlay');
    toEl.style.transform = 'translate3d(-28%, 0, 0)';
    toEl.style.setProperty('--underlay-dim', '0.18');

    fromEl.classList.add('view-transitioning');
    fromEl.style.transform = 'translate3d(0, 0, 0)';

    fromEl.getBoundingClientRect();

    requestAnimationFrame(() => {
      fromEl.classList.add('ios-ease');
      toEl.classList.add('ios-ease');
      fromEl.style.transform = 'translate3d(100%, 0, 0)';
      toEl.style.transform = 'translate3d(0, 0, 0)';
      toEl.style.setProperty('--underlay-dim', '0');
    });
  }

  setTimeout(() => {
    fromEl.classList.add('hidden');
    cleanupTransitionClasses(fromEl);
    cleanupTransitionClasses(toEl);
    window.scrollTo({ top: targetScroll, behavior: 'instant' });
    state.isAnimatingTransition = false;
  }, 390);
}

export function goBack() {
  const target = getPreviousView();
  switchTab(target, 'back');
}

export function initEdgeSwipe() {
  let touchStartX = 0;
  let touchStartY = 0;
  let touchLastX = 0;
  let touchStartTime = 0;
  let isEdgeSwiping = false;

  document.addEventListener('touchstart', (e) => {
    if (state.isAnimatingTransition || state.currentView === 'home') return;
    const touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchLastX = touchStartX;
    touchStartTime = performance.now();
    isEdgeSwiping = false;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (state.isAnimatingTransition || state.currentView === 'home') return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;

    if (!isEdgeSwiping) {
      if (touchStartX <= 48 && dx > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        isEdgeSwiping = true;
        const prevTab = getPreviousView();
        const activeEl = document.getElementById('view-' + state.currentView);
        const prevEl = document.getElementById('view-' + prevTab);

        prevEl.classList.remove('hidden');
        prevEl.classList.add('view-underlay', 'dragging');
        activeEl.classList.add('view-transitioning', 'dragging');
      } else {
        return;
      }
    }

    touchLastX = touch.clientX;
    const progress = Math.min(1, Math.max(0, dx / window.innerWidth));
    const prevTab = getPreviousView();
    const activeEl = document.getElementById('view-' + state.currentView);
    const prevEl = document.getElementById('view-' + prevTab);

    activeEl.style.transform = `translate3d(${Math.max(0, dx)}px, 0, 0)`;
    prevEl.style.transform = `translate3d(${-28 * (1 - progress)}%, 0, 0)`;
    prevEl.style.setProperty('--underlay-dim', `${0.18 * (1 - progress)}`);
  }, { passive: true });

  document.addEventListener('touchend', () => {
    if (!isEdgeSwiping) return;
    isEdgeSwiping = false;

    const dx = touchLastX - touchStartX;
    const elapsed = Math.max(1, performance.now() - touchStartTime);
    const velocity = dx / elapsed;
    const shouldComplete = dx > window.innerWidth * 0.35 || velocity > 0.45;

    const prevTab = getPreviousView();
    const activeEl = document.getElementById('view-' + state.currentView);
    const prevEl = document.getElementById('view-' + prevTab);

    state.isAnimatingTransition = true;
    activeEl.classList.remove('dragging');
    prevEl.classList.remove('dragging');
    activeEl.classList.add('ios-ease');
    prevEl.classList.add('ios-ease');

    if (shouldComplete) {
      beforeLeaveViewHook?.(state.currentView, prevTab);
      if (state.viewStack.length > 1) state.viewStack.pop();
      const targetScroll = state.scrollPositions[prevTab] || 0;

      state.currentView = prevTab;
      applyTranslations();
      updateHeaderForView(prevTab);

      activeEl.style.transform = 'translate3d(100%, 0, 0)';
      prevEl.style.transform = 'translate3d(0, 0, 0)';
      prevEl.style.setProperty('--underlay-dim', '0');

      setTimeout(() => {
        activeEl.classList.add('hidden');
        cleanupTransitionClasses(activeEl);
        cleanupTransitionClasses(prevEl);
        window.scrollTo({ top: targetScroll, behavior: 'instant' });
        state.isAnimatingTransition = false;
      }, 390);
    } else {
      activeEl.style.transform = 'translate3d(0, 0, 0)';
      prevEl.style.transform = 'translate3d(-28%, 0, 0)';
      prevEl.style.setProperty('--underlay-dim', '0.18');

      setTimeout(() => {
        prevEl.classList.add('hidden');
        cleanupTransitionClasses(activeEl);
        cleanupTransitionClasses(prevEl);
        state.isAnimatingTransition = false;
      }, 390);
    }
  }, { passive: true });
}
