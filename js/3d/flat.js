// Запасной вид без 3D (если браузер не умеет WebGL): те же методы, простая картинка.
import { use, wait } from '../core.js';
const show = html => document.getElementById('view').innerHTML = html;
export const flatMachine = () => {
  const draw = res => show(`<div class="flat">${[0, 1, 2].map(r => res.map(c => use('s-' + c[r])).join('')).join('')}</div>`);
  return { spin: async res => { await wait(900); draw(res); }, showWins() {}, clear() {}, display() {}, lever: [] };
};
export const flatWheel = () => ({ spin: async n => { show('<b class="flatn">…</b>'); await wait(1200); show(`<b class="flatn">${n}</b>`); } });
export const flatDice = () => ({ roll: async n => { show('<b class="flatn">…</b>'); await wait(900); show(`<b class="flatn">${n}</b>`); } });
