// «Con lo que tienes» como un mazo de cartas: se ve una carta grande y, detrás,
// asoman las siguientes. Deslizando a la izquierda pasa a la siguiente; a la
// derecha vuelve a la anterior. Tocar la carta abre la receta (main.js).

const SWIPE_DISTANCE = 70; // px de arrastre para pasar de carta
const PEEK = 2; // cartas que asoman detrás

export function initHomeDeck(deck) {
  if (!deck) return;
  const stack = deck.querySelector('.home-deck-stack');
  const cards = [...deck.querySelectorAll('.home-cook-card')];
  const dots = [...deck.querySelectorAll('.home-deck-dot')];
  if (!stack || !cards.length) return;
  let index = 0;

  // Cada carta en su sitio según lo lejos que está de la de delante.
  function layout(dragX = 0) {
    cards.forEach((card, i) => {
      const k = i - index;
      let transform;
      let opacity = 1;
      if (k < 0) {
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
      card.style.transform = transform;
      card.style.opacity = String(opacity);
      card.style.zIndex = String(cards.length - Math.abs(k));
      card.setAttribute('aria-hidden', k === 0 ? 'false' : 'true');
      card.tabIndex = k === 0 ? 0 : -1;
    });
    dots.forEach((dot, i) => dot.classList.toggle('active', i === index));
  }

  function go(to) {
    index = Math.max(0, Math.min(cards.length - 1, to));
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
      if (Math.abs(mx) < 8) return;
      dragging = true;
      deck.classList.add('dragging');
      stack.setPointerCapture?.(e.pointerId);
    }
    // En los extremos cuesta más (no hay carta a la que ir).
    const atEdge = (mx > 0 && index === 0) || (mx < 0 && index === cards.length - 1);
    dx = atEdge ? mx / 3 : mx;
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
    if (dx < -SWIPE_DISTANCE && index < cards.length - 1) go(index + 1);
    else if (dx > SWIPE_DISTANCE && index > 0) go(index - 1);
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
