import { state } from './state.js?v=168';
import { applyTranslations, t } from './i18n.js?v=168';

let beforeLeaveViewHook = null;

export function registerBeforeLeaveHook(fn) {
  beforeLeaveViewHook = fn;
}

// Las secciones de la barra de pestañas. Ir a una de ellas empieza de
// nuevo su pila (no se apila sobre la anterior) y no tiene «volver».
export const ROOT_TABS = ['home', 'cocinar', 'despensa', 'ajustes'];

export function updateTabBar() {
  const bar = document.getElementById('tab-bar');
  const i = ROOT_TABS.indexOf(state.currentView);
  if (bar && i >= 0) {
    // Al volver a mostrarse la barra (desde una receta) la cápsula no viaja
    if (getComputedStyle(bar).display === 'none') {
      bar.classList.add('no-anim');
      requestAnimationFrame(() => requestAnimationFrame(() => bar.classList.remove('no-anim')));
    }
    bar.style.setProperty('--tab-i', String(i));
  }
  document.querySelectorAll('#tab-bar [data-root-tab]').forEach((btn) => {
    const active = btn.dataset.rootTab === state.currentView;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

// Cambio de pestaña: sin deslizar (como en el iPhone), cada sección vuelve a
// donde la dejaste. Tocar la pestaña en la que ya estás sube al principio.
function switchRootTab(tab) {
  if (tab === state.currentView) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  beforeLeaveViewHook?.(state.currentView, tab);
  const fromEl = document.getElementById('view-' + state.currentView);
  const toEl = document.getElementById('view-' + tab);
  if (!fromEl || !toEl) return;
  state.scrollPositions[state.currentView] = window.scrollY;
  state.viewStack.length = 0;
  state.viewStack.push(tab);
  state.currentView = tab;
  document.documentElement.dataset.view = tab;
  applyTranslations();
  updateHeaderForView(tab);
  fromEl.classList.add('hidden');
  toEl.classList.remove('hidden');
  toEl.classList.remove('tab-fade-in');
  void toEl.offsetWidth;
  toEl.classList.add('tab-fade-in');
  window.scrollTo({ top: state.scrollPositions[tab] || 0, behavior: 'instant' });
  updateNavBar(toEl);
  updateTabBar();
}

export function initTabBar() {
  document.querySelectorAll('#tab-bar [data-root-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isAnimatingTransition) return;
      switchRootTab(btn.dataset.rootTab);
    });
  });
  updateTabBar();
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

// Barra de navegación: con la clase .nav-scrolled en la vista, la barra se
// vuelve translúcida y muestra el título pequeño. Ocurre cuando el título
// grande (o, en la receta, el título sobre la foto) pasa por debajo de ella.
// Se mide con posiciones en pantalla, así sirve tanto con el scroll de la
// página como durante las animaciones, cuando la vista tiene scroll propio.
export function updateNavBar(viewEl = document.getElementById('view-' + state.currentView)) {
  if (!viewEl || viewEl.classList.contains('hidden')) return;
  const bar = viewEl.querySelector(':scope > .nav-bar');
  if (!bar) return;
  const barBottom = bar.getBoundingClientRect().bottom;
  let under;
  let scrolled;
  if (viewEl.classList.contains('recipe-poster-page')) {
    // Receta: en cuanto el título de la foto llega a la barra, la barra toma
    // su fondo y muestra el nombre (si no, se superpondrían).
    const title = viewEl.querySelector('.poster-title');
    if (!title) return;
    under = scrolled = title.getBoundingClientRect().top < barBottom;
  } else {
    // Resto: fondo en cuanto algo pasa por debajo; título pequeño cuando el
    // grande ya quedó tapado.
    const block = viewEl.querySelector(':scope > .large-title');
    const h1 = block?.querySelector('h1');
    if (!h1) return;
    under = block.getBoundingClientRect().top < barBottom - 1;
    scrolled = h1.getBoundingClientRect().bottom <= barBottom + 1;
  }
  viewEl.classList.toggle('nav-under', under);
  viewEl.classList.toggle('nav-scrolled', scrolled);
  // Buscador fuera de la vista (ya pasó por debajo de la barra): en Groceries
  // aparece la lupa de la barra para volver a él.
  const search = viewEl.querySelector(':scope > .catalog-search-box');
  if (search) viewEl.classList.toggle('search-out', search.getBoundingClientRect().bottom <= barBottom);
}

let navBarFrame = 0;
export function initNavBars() {
  const onScroll = (e) => {
    const target = e.target;
    const viewEl = target === document || target === document.documentElement
      ? undefined
      : target.classList?.contains('app-view') ? target : null;
    if (viewEl === null) return;
    cancelAnimationFrame(navBarFrame);
    navBarFrame = requestAnimationFrame(() => updateNavBar(viewEl));
  };
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('resize', () => updateNavBar(), { passive: true });
  updateNavBar();
}

// =========================================================
// Transición de zoom: al abrir una receta desde su tarjeta, la receta crece
// desde la tarjeta hasta llenar la pantalla (y al volver con «‹» se encoge
// de nuevo en ella), como en el iPhone. El resto de pantallas se desliza.
// =========================================================
let zoomOrigin = null;
const zoomBack = {}; // vista abierta con zoom → id de la receta de su tarjeta

// La tarjeta de esa receta en la pantalla de destino (la lista puede haberse
// vuelto a dibujar): la primera visible; en el mazo de Home, la de delante.
function findZoomCard(viewEl, id) {
  if (id == null) return null;
  const sel = `[data-recipe-id="${CSS.escape(String(id))}"]`;
  return [...viewEl.querySelectorAll(sel)].find((el) =>
    el.getAttribute('aria-hidden') !== 'true' && !el.closest('[aria-hidden="true"]')
  ) || null;
}

export function setZoomOrigin(el) {
  zoomOrigin = el || null;
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Transform que deja la vista del ancho de la tarjeta y en su sitio. Solo
// se anima transform y opacidad: el iPhone lo hace con la tarjeta gráfica,
// sin volver a pintar la página en cada fotograma (con clip-path se trababa).
function zoomTransform(r, viewEl) {
  const v = viewEl.getBoundingClientRect();
  const scale = Math.max(0.3, r.width / v.width);
  const x = r.left - v.left;
  const y = r.top - v.top;
  return `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
}

const ZOOM_MS = 480;
const ZOOM_EASE = 'cubic-bezier(0.25, 0.8, 0.25, 1)';

function cleanupTransitionClasses(el) {
  if (!el) return;
  el.getAnimations?.().forEach((a) => a.cancel());
  el.classList.remove('view-transitioning', 'view-underlay', 'ios-ease', 'dragging', 'zoom-view', 'zoom-ease', 'zoom-under');
  el.style.clipPath = '';
  el.style.transform = '';
  el.style.opacity = '';
  el.style.removeProperty('--underlay-dim');
  el.scrollTop = 0;
}

export function switchTab(tab, direction = 'forward') {
  if (tab === state.currentView || state.isAnimatingTransition) return;
  if (direction === 'forward' && ROOT_TABS.includes(tab)) {
    switchRootTab(tab);
    return;
  }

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

  // ¿Zoom? Hacia delante, si se tocó una tarjeta de la pantalla actual;
  // hacia atrás, si la vista se abrió con zoom y su tarjeta sigue ahí.
  const origin = zoomOrigin;
  zoomOrigin = null;
  let zoomEl = null;
  if (!prefersReducedMotion()) {
    if (direction === 'forward' && origin?.isConnected && fromEl.contains(origin)) zoomEl = origin;
    if (direction === 'back') zoomEl = findZoomCard(toEl, zoomBack[fromView]);
  }
  if (direction === 'forward') {
    if (zoomEl) zoomBack[tab] = zoomEl.dataset.recipeId;
    else delete zoomBack[tab];
  }

  if (zoomEl && direction === 'forward') {
    const rect = zoomEl.getBoundingClientRect();
    fromEl.classList.add('view-underlay', 'zoom-under');
    fromEl.scrollTop = currentScroll;
    fromEl.style.setProperty('--underlay-dim', '0');

    toEl.classList.remove('hidden');
    toEl.classList.add('view-transitioning', 'zoom-view');
    toEl.scrollTop = 0;
    toEl.style.opacity = '0'; // hasta que empiece la animación
    updateNavBar(toEl);
    const from = zoomTransform(rect, toEl);

    // Se espera a que la receta esté pintada: así el primer fotograma no se pierde
    requestAnimationFrame(() => requestAnimationFrame(() => {
      toEl.style.opacity = '';
      toEl.animate(
        [
          { transform: from, opacity: 0 },
          { opacity: 1, offset: 0.35 },
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
        ],
        { duration: ZOOM_MS, easing: ZOOM_EASE, fill: 'both' }
      );
      fromEl.classList.add('zoom-ease');
      fromEl.style.transform = 'scale(0.94)';
      fromEl.style.setProperty('--underlay-dim', '0.25');
    }));
  } else if (zoomEl) {
    toEl.classList.remove('hidden');
    toEl.classList.add('view-underlay', 'zoom-under');
    toEl.scrollTop = targetScroll;
    updateNavBar(toEl);
    // La tarjeta se mide antes de alejar la pantalla de detrás
    const rect = zoomEl.getBoundingClientRect();
    toEl.style.transform = 'scale(0.94)';
    toEl.style.setProperty('--underlay-dim', '0.25');

    fromEl.classList.add('view-transitioning', 'zoom-view');
    fromEl.scrollTop = currentScroll;
    const to = zoomTransform(rect, fromEl);
    toEl.getBoundingClientRect();

    requestAnimationFrame(() => {
      fromEl.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
          { opacity: 1, offset: 0.3 },
          { transform: to, opacity: 0 }
        ],
        { duration: ZOOM_MS, easing: ZOOM_EASE, fill: 'both' }
      );
      toEl.classList.add('zoom-ease');
      toEl.style.transform = 'scale(1)';
      toEl.style.setProperty('--underlay-dim', '0');
    });
  } else if (direction === 'forward') {
    fromEl.classList.add('view-underlay');
    fromEl.scrollTop = currentScroll;
    fromEl.style.transform = 'translate3d(0, 0, 0)';
    fromEl.style.setProperty('--underlay-dim', '0');

    toEl.classList.remove('hidden');
    toEl.classList.add('view-transitioning');
    toEl.scrollTop = 0;
    toEl.style.transform = 'translate3d(100%, 0, 0)';
    updateNavBar(toEl);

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
    updateNavBar(toEl);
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
    updateNavBar(toEl);
  }, zoomEl ? 520 : 400);
  updateTabBar();
}

export function goBack() {
  if (state.viewStack.length <= 1) return;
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
    if (state.isAnimatingTransition || state.viewStack.length <= 1 || state.isCookingMode) return;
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
    if (state.isAnimatingTransition || state.viewStack.length <= 1 || swipeRejected) return;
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
        updateNavBar(prevEl);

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
      updateTabBar();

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
