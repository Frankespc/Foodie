// «Con lo que tienes» como un mazo de cartas: se ve una carta grande y, detrás,
// asoman las siguientes. Deslizando a la izquierda pasa a la siguiente; a la
// derecha vuelve a la anterior. No tiene final: tras la última vuelve la
// primera, y al revés. Tocar la carta abre la receta (main.js).

const SWIPE_DISTANCE = 70; // px de arrastre para pasar de carta
const DRAG_START = 12; // px de lado antes de empezar a arrastrar (un toque tiembla)
const PEEK = 2; // cartas que asoman detrás

export function initHomeDeck(deck) {
  if (!deck) return;
  const stack = deck.querySelector('.home-deck-stack');
  const cards = [...deck.querySelectorAll('.home-cook-card')];
  const dots = [...deck.querySelectorAll('.home-deck-dot')];
  if (!stack || !cards.length) return;
  let index = 0;

  const n = cards.length;
  // Posición de cada carta respecto a la de delante, dando la vuelta.
  const offset = (i) => ((i - index) % n + n) % n;
  // Con 4 o más, la anterior espera fuera a la izquierda; con menos, todas
  // quedan detrás para que siga asomando alguna.
  const isPrev = (k) => n > PEEK + 1 && k === n - 1;

  // Cada carta en su sitio según lo lejos que está de la de delante.
  function layout(dragX = 0) {
    cards.forEach((card, i) => {
      const k = offset(i);
      let transform;
      let opacity = 1;
      if (isPrev(k)) {
        transform = 'translateX(-115%) rotate(-10deg)';
        opacity = 0;
      } else if (k === 0) {
        transform = `translateX(${dragX}px) rotate(${dragX / 22}deg)`;
      } else {
        // Al arrastrar, la de detrás se va acercando.
        const pull = Math.min(Math.abs(dragX) / 200, 1);
        const depth = Math.min(k, PEEK + 1) - (k === 1 ? pull : 0);
        transform = `translateY(${depth * 14}px) scale(${1 - depth * 0.05})`;
        opacity = k > PEEK ? 0 : 1 - (depth - 1) * 0.25;
      }
      // Al dar la vuelta, la carta que pasa entre «fuera a la izquierda» y el
      // fondo del mazo cambia de sitio sin animarse (no cruza la pantalla).
      const was = card.dataset.k === undefined ? k : Number(card.dataset.k);
      const jump = was !== k && was !== 0 && k !== 0 && (isPrev(was) || isPrev(k));
      card.dataset.k = String(k);
      if (jump) card.style.transition = 'none';
      card.style.transform = transform;
      card.style.opacity = String(opacity);
      if (jump) { void card.offsetWidth; card.style.transition = ''; }
      card.style.zIndex = String(isPrev(k) ? 0 : n - k);
      card.setAttribute('aria-hidden', k === 0 ? 'false' : 'true');
      card.tabIndex = k === 0 ? 0 : -1;
    });
    dots.forEach((dot, i) => dot.classList.toggle('active', i === index));
  }

  function go(to) {
    index = ((to % n) + n) % n;
    layout();
  }

  // Arrastre horizontal: el vertical lo deja al navegador (touch-action: pan-y).
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let tracking = false;
  let dragging = false;
  let justDragged = false;

  stack.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Sobre los botones («Cocinar», el dado) no se arrastra: un toque con el
    // dedo se mueve un poco y no debe tomarse por deslizar la carta.
    if (e.target.closest('button')) { tracking = false; return; }
    tracking = true;
    dragging = false;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
  });
  stack.addEventListener('pointermove', (e) => {
    if (!tracking) return;
    const mx = e.clientX - startX;
    const my = e.clientY - startY;
    if (!dragging) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { tracking = false; return; }
      if (Math.abs(mx) < DRAG_START) return;
      dragging = true;
      deck.classList.add('dragging');
      stack.setPointerCapture?.(e.pointerId);
    }
    // Con una sola carta no hay a dónde ir: cuesta más.
    dx = n === 1 ? mx / 3 : mx;
    layout(dx);
  });
  const end = () => {
    if (!tracking) return;
    tracking = false;
    if (!dragging) return;
    dragging = false;
    deck.classList.remove('dragging');
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 50);
    if (n > 1 && dx < -SWIPE_DISTANCE) go(index + 1);
    else if (n > 1 && dx > SWIPE_DISTANCE) go(index - 1);
    else layout();
  };
  stack.addEventListener('pointerup', end);
  stack.addEventListener('pointercancel', end);
  // Tras arrastrar no cuenta como toque (no abre la receta).
  stack.addEventListener('click', (e) => {
    if (justDragged) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  dots.forEach((dot, i) => dot.addEventListener('click', () => go(i)));
  deck.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') go(index + 1);
    if (e.key === 'ArrowLeft') go(index - 1);
  });

  layout();
}
