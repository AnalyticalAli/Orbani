import { createAIOrb } from './AIOrb.js';

const $ = (id) => document.getElementById(id);
const orbs = [
  createAIOrb($('hero')),
  createAIOrb($('chat'), { size: 120 }),
  createAIOrb($('s150'), { size: 150 }),
  createAIOrb($('s80'), { size: 80 }),
];

let playing = true;
$('toggle').addEventListener('click', () => {
  playing = !playing;
  orbs.forEach((o) => (playing ? o.play() : o.pause()));
  $('toggle').textContent = playing ? 'Pause' : 'Play';
});
for (const input of document.querySelectorAll('[data-param]')) {
  input.addEventListener('input', () => orbs.forEach((o) => o.set({ [input.dataset.param]: Number(input.value) })));
}
window.__orbs = orbs; // for inspection and screenshot tests
