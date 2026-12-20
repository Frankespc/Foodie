// Deslizar una fila a la izquierda para borrarla, como en las apps del iPhone:
// a medias deja ver el botón «Borrar»; hasta el final, borra directamente.
// Cada fila es un .swipe-row con un .swipe-delete detrás y un .swipe-card
// encima, que es lo que se mueve. touch-action: pan-y (en el CSS) deja el
// desplazamiento vertical al navegador y el horizontal a este código.

const BUTTON_WIDTH = 88;    // lo que queda abierto: el ancho del botón
const DECIDE_PX = 8;        // movimiento para saber si es horizontal o vertical
const FULL_SWIPE = 0.55;    // fracción del ancho que borra sin tocar el botón

let openRow = null;

function setOffset(row, x, animate) {
  const card = row.querySelector('.swipe-card');
  card.style.transition = animate ? 'transform 0.22s ease' : 'none';
  card.style.transform = x ? `translateX(${x}px)` : '';
  row.classList.toggle('swipe-open', x < 0);
}

// Cierra la fila abierta; dice si había una (ese toque solo la cierra).
export function closeOpenRow() {
  const was = Boolean(openRow);
  if (openRow) setOffset(openRow, 0, true);
  openRow = null;
  return was;
}

// La fila se encoge y desaparece antes de borrarla de verdad.
export function collapseRow(row, done) {
  const card = row.querySelector('.swipe-card');
  card.style.transition = 'transform 0.2s ease';
  card.style.transform = 'translateX(-100%)';
  row.style.height = `${row.offsetHeight}px`;
  requestAnimationFrame(() => {
    row.classList.add('swipe-collapsing');
    row.style.height = '0px';
  });
  setTimeout(done, 240);
}

export function enableSwipeToDelete(container, onDelete, isDisabled = () => false) {
  let row = null;
  let startX = 0;
  let startY = 0;
  let base = 0;
  let x = 0;
  let mode = null; // null: sin decidir, 'h': deslizando, 'v': desplazando
  let justSwiped = false;

  container.addEventListener('pointerdown', (e) => {
    const r = e.target.closest('.swipe-row');
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (openRow && openRow !== r) closeOpenRow();
    if (!r || isDisabled() || e.target.closest('.swipe-delete, .pantry-minus')) return;
    row = r;
    startX = e.clientX;
    startY = e.clientY;
    base = row === openRow ? -BUTTON_WIDTH : 0;
    x = base;
    mode = null;
  });

  container.addEventListener('pointermove', (e) => {
    if (!row) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!mode) {
      if (Math.abs(dy) > DECIDE_PX && Math.abs(dy) > Math.abs(dx)) { mode = 'v'; row = null; return; }
      if (Math.abs(dx) > DECIDE_PX && Math.abs(dx) > Math.abs(dy)) {
        mode = 'h';
        try { row.setPointerCapture(e.pointerId); } catch { /* sin captura también funciona */ }
      } else return;
    }
    // Hacia la derecha, más allá del cierre, se frena.
    x = Math.min(base + dx, 0);
    setOffset(row, x, false);
  });

  const finish = () => {
    if (!row) return;
    const r = row;
    row = null;
    if (mode !== 'h') return;
    justSwiped = true;
    setTimeout(() => { justSwiped = false; }, 50);
    if (x < -r.offsetWidth * FULL_SWIPE) {
      openRow = null;
      collapseRow(r, () => onDelete(r));
    } else if (x < -BUTTON_WIDTH / 2) {
      setOffset(r, -BUTTON_WIDTH, true);
      openRow = r;
    } else {
      setOffset(r, 0, true);
      if (openRow === r) openRow = null;
    }
  };
  container.addEventListener('pointerup', finish);
  container.addEventListener('pointercancel', () => {
    if (row) setOffset(row, base, true);
    row = null;
  });

  // Un toque justo después de deslizar no cuenta como toque.
  container.addEventListener('click', (e) => {
    if (justSwiped) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}
