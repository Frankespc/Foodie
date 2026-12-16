import { state } from './state.js?v=58';
import { applyTranslations, t } from './i18n.js?v=58';

let beforeLeaveViewHook = null;

export function registerBeforeLeaveHook(fn) {
  beforeLeaveViewHook = fn;
}

export function getPreviousView() {
  return state.viewStack.length > 1 ? state.viewStack[state.viewStack.length - 2] : 'home';
}

export function updateCatalogCountPill(countOverride = null) {
  const recPill = document.getElementById('rec-count-pill');
  if (recPill) {
    const count = countOverride !== null ? countOverride : Number(recPill.dataset.recCount || 0);
    recPill.textContent = t('pill_recipes', count);
  }

  const pantryPill = document.getElementById('pantry-count-pill');
  if (pantryPill) {
    pantryPill.textContent = t('pill_groceries', state.pantry.length);
  }
}

export function updateHeaderForView() {
  updateCatalogCountPill();
}

function cleanupTransitionClasses(el) {
  if (!el) return;
  el.classList.remove('view-transitioning', 'view-underlay', 'ios-ease', 'dragging');
  el.style.transform = '';
  el.style.opacity = '';
  el.style.removeProperty('--underlay-dim');
  el.scrollTop = 0;
}

export function switchTab(tab, direction = 'forward') {
  if (tab === state.currentView || state.isAnimatingTransition) return;

  beforeLeaveViewHook?.(state.currentView, tab);

  const fromView = state.currentView;
  const fromEl = document.getElementById('view-' + fromView);
  const toEl = document.getElementById('view-' + tab);
  if (!fromEl || !toEl) return;

  const currentScroll = window.scrollY;
  state.scrollPositions[fromView] = currentScroll;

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
  document.documentElement.dataset.view = tab;
  applyTranslations();
  updateHeaderForView(tab);

  const targetScroll = direction === 'back' ? (state.scrollPositions[tab] || 0) : 0;

  if (direction === 'forward') {
    fromEl.classList.add('view-underlay');
    fromEl.scrollTop = currentScroll;
    fromEl.style.transform = 'translate3d(0, 0, 0)';
    fromEl.style.setProperty('--underlay-dim', '0');

    toEl.classList.remove('hidden');
    toEl.classList.add('view-transitioning');
    toEl.scrollTop = 0;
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
    toEl.scrollTop = targetScroll;
    toEl.style.transform = 'translate3d(-28%, 0, 0)';
    toEl.style.setProperty('--underlay-dim', '0.18');

    fromEl.classList.add('view-transitioning');
    fromEl.scrollTop = currentScroll;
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
  }, 400);
}

export function goBack() {
  if (state.currentView === 'home') return;
  const target = getPreviousView();
  switchTab(target, 'back');
}

export function initEdgeSwipe() {
  const EDGE_ZONE_PX = 48;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchLastX = 0;
  let touchStartTime = 0;
  let activeStartScroll = 0;
  let isEdgeSwiping = false;
  let swipeRejected = false;

  document.addEventListener('touchstart', (e) => {
    // Con el modo cocina abierto no se vuelve atrás deslizando desde el borde.
    if (state.isAnimatingTransition || state.currentView === 'home' || state.isCookingMode) return;
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchLastX = touchStartX;
    touchStartTime = performance.now();
    activeStartScroll = window.scrollY;
    isEdgeSwiping = false;
    swipeRejected = touchStartX > EDGE_ZONE_PX;
    // Solo un toque que empieza en el borde escucha el movimiento. El resto del
    // scroll no tiene que esperar a este listener no pasivo.
    if (!swipeRejected) document.addEventListener('touchmove', onTouchMove, { passive: false });
  }, { passive: true });

  function onTouchMove(e) {
    if (state.isAnimatingTransition || state.currentView === 'home' || swipeRejected) return;
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;

    if (!isEdgeSwiping) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        swipeRejected = true;
        document.removeEventListener('touchmove', onTouchMove);
        return;
      }
      if (dx > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        isEdgeSwiping = true;
        const prevTab = getPreviousView();
        const activeEl = document.getElementById('view-' + state.currentView);
        const prevEl = document.getElementById('view-' + prevTab);

        prevEl.classList.remove('hidden');
        prevEl.classList.add('view-underlay', 'dragging');
        prevEl.scrollTop = state.scrollPositions[prevTab] || 0;

        activeEl.classList.add('view-transitioning', 'dragging');
        activeEl.scrollTop = activeStartScroll;
      } else {
        return;
      }
    }

    if (e.cancelable) e.preventDefault();

    touchLastX = touch.clientX;
    const prevTab = getPreviousView();
    const activeEl = document.getElementById('view-' + state.currentView);
    const prevEl = document.getElementById('view-' + prevTab);
    const width = activeEl.offsetWidth || window.innerWidth;
    const clampedDx = Math.max(0, dx);
    const progress = Math.min(1, clampedDx / width);

    activeEl.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
    prevEl.style.transform = `translate3d(${-28 * (1 - progress)}%, 0, 0)`;
    prevEl.style.setProperty('--underlay-dim', `${0.18 * (1 - progress)}`);
  }

  const finishSwipe = () => {
    if (!isEdgeSwiping) return;
    isEdgeSwiping = false;

    const prevTab = getPreviousView();
    const activeEl = document.getElementById('view-' + state.currentView);
    const prevEl = document.getElementById('view-' + prevTab);
    const width = activeEl.offsetWidth || window.innerWidth;

    const dx = touchLastX - touchStartX;
    const elapsed = Math.max(1, performance.now() - touchStartTime);
    const velocity = dx / elapsed;
    const shouldComplete = dx > width * 0.32 || velocity > 0.42;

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
      document.documentElement.dataset.view = prevTab;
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
      }, 400);
    } else {
      activeEl.style.transform = 'translate3d(0, 0, 0)';
      prevEl.style.transform = 'translate3d(-28%, 0, 0)';
      prevEl.style.setProperty('--underlay-dim', '0.18');

      setTimeout(() => {
        prevEl.classList.add('hidden');
        cleanupTransitionClasses(activeEl);
        cleanupTransitionClasses(prevEl);
        window.scrollTo({ top: activeStartScroll, behavior: 'instant' });
        state.isAnimatingTransition = false;
      }, 400);
    }
  };

  const endTouch = () => {
    document.removeEventListener('touchmove', onTouchMove);
    finishSwipe();
  };

  document.addEventListener('touchend', endTouch, { passive: true });
  document.addEventListener('touchcancel', endTouch, { passive: true });
}
