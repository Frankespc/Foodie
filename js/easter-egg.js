import { iconHtml } from './icons.js?v=273';

// =========================================================
// EASTER EGG: tocar 7 veces seguidas el título «Foodie» de Inicio hace
// llover comida durante un par de segundos. Solo adorno: no toca nada más.
// =========================================================
const TAPS_NEEDED = 7;
const TAP_GAP_MS = 1500; // si pasa más tiempo entre toques, se empieza de cero
const PIECES = 28;
const FOODS = ['🍕', '🍔', '🍟', '🥑', '🍓', '🍪', '🧀', '🥐', '🍅', '🍝', '🥕', '🍉', '🧁', '🍋'];

let taps = 0;
let lastTap = 0;
let raining = false;

function makeItRain() {
  if (raining) return;
  raining = true;
  navigator.vibrate?.(30); // donde se pueda (el iPhone no lo permite en web)
  const layer = document.createElement('div');
  layer.className = 'food-rain';
  layer.setAttribute('aria-hidden', 'true');
  let longest = 0;
  for (let i = 0; i < PIECES; i++) {
    const piece = document.createElement('span');
    piece.className = 'food-rain-piece';
    piece.innerHTML = iconHtml(FOODS[Math.floor(Math.random() * FOODS.length)]);
    const delay = Math.random() * 0.9;
    const duration = 1.6 + Math.random() * 1.1;
    longest = Math.max(longest, delay + duration);
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.fontSize = `${28 + Math.random() * 22}px`;
    piece.style.animationDelay = `${delay}s`;
    piece.style.animationDuration = `${duration}s`;
    piece.style.setProperty('--spin', `${(Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 270)}deg`);
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => {
    layer.remove();
    raining = false;
  }, longest * 1000 + 100);
}

export function initEasterEgg() {
  const title = document.querySelector('#view-home > .large-title h1');
  if (!title) return;
  title.addEventListener('click', () => {
    const now = Date.now();
    taps = now - lastTap > TAP_GAP_MS ? 1 : taps + 1;
    lastTap = now;
    if (taps >= TAPS_NEEDED) {
      taps = 0;
      makeItRain();
    }
  });
}
