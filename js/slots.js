// Слоты: правила, автоспин и кнопки. Картинкой занимается 3d/machine.js.
import { $, S, RM, fmt, rand, use, save, change, settle, toast, sfx, closeBig } from './core.js';
import { buildMachine } from './3d/machine.js';
import { flatMachine } from './3d/flat.js';

// w: вес (как часто выпадает), p: выплата за 3/4/5 подряд (× ставку на линию)
const SYM = [
  { s: 'cherry', n: 'Вишня', w: 30, p: [6, 18, 50] },
  { s: 'lemon', n: 'Лимон', w: 26, p: [8, 20, 60] },
  { s: 'bell', n: 'Колокол', w: 18, p: [15, 50, 150] },
  { s: 'clover', n: 'Клевер', w: 14, p: [25, 100, 300] },
  { s: 'seven', n: 'Семёрка', w: 8, p: [80, 300, 1000] },
  { s: 'diamond', n: 'Бриллиант', w: 4, p: [200, 1000, 5000] }
];
const BY = Object.fromEntries(SYM.map(x => [x.s, x])), WSUM = SYM.reduce((a, x) => a + x.w, 0);
const pick = () => { let r = rand() * WSUM; for (const x of SYM) if ((r -= x.w) < 0) return x.s; return SYM[0].s; };
const LINES = [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2]]; // ряд на каждом барабане
const BETS = [100, 500, 1000, 5000];
// сколько в среднем возвращает автомат: вероятность каждой серии × её выплату
export const slotsTheory = SYM.reduce((a, { w, p }) => { const q = w / WSUM; return a + q ** 3 * (1 - q) * p[0] + q ** 4 * (1 - q) * p[1] + q ** 5 * p[2]; }, 0) * 100;

let m, stage, busy = false, auto = 0, autoT = 0, floor = 0;
const say = t => $('msg-slots').textContent = t;

function renderBets() {
  $('slotBets').innerHTML = BETS.map(b => `<button type="button" data-b="${b}" aria-pressed="${S.slotBet === b}">${fmt(b)}</button>`).join('');
  const lb = S.slotBet / 5;
  $('payBody').innerHTML = [...SYM].reverse().map(x => `<tr><th scope="row">${use('s-' + x.s)}<span>${x.n}</span></th>${x.p.map(k => `<td>${fmt(lb * k)}</td>`).join('')}</tr>`).join('');
  $('payNote').textContent = `При ставке ${fmt(S.slotBet)}: по ${fmt(lb)} на каждую из пяти линий.`;
}
function ui() {
  const b = $('spin');
  b.classList.toggle('stop', auto > 0); b.disabled = busy && !auto;
  b.textContent = auto > 0 ? `Стоп, ещё ${auto}` : 'Крутить';
  document.querySelectorAll('#slotBets button, #slotAuto button').forEach(x => x.disabled = busy || auto > 0);
}
function startAuto(n) {
  if (busy || auto) return;
  if (S.slotBet > S.balance) return toast('Не хватает фишек. Уменьши ставку или пополни баланс.', 'err');
  auto = n; floor = S.balance / 2; sfx.chip(); spin(); // страховка: стоп, если баланс упадёт вдвое
}
export function stopAuto(why) {
  if (!auto && !autoT) return;
  auto = 0; clearTimeout(autoT); autoT = 0; ui(); if (why) toast(why);
}
export const slotsGo = () => auto > 0 ? stopAuto() : spin();

async function spin() {
  if (busy) return;
  const bet = S.slotBet;
  if (bet > S.balance) { stopAuto(); return toast('Не хватает фишек. Уменьши ставку или пополни баланс.', 'err'); }
  autoT = 0; if (auto) auto--;
  busy = true; closeBig(); ui(); change(-bet); say(''); m.display('УДАЧИ');
  const res = Array.from({ length: 5 }, () => [pick(), pick(), pick()]);
  const run = ln => { let k = 1; while (k < 5 && res[k][ln[k]] === res[0][ln[0]]) k++; return k; };
  // три подряд уже есть: последние два барабана крутятся дольше
  await m.spin(res, LINES.some(l => run(l) >= 3) ? 3 : 9);
  const hits = LINES.map((l, line) => ({ line, n: run(l), s: res[0][l[0]] })).filter(h => h.n >= 3);
  const win = hits.reduce((a, h) => a + bet / 5 * BY[h.s].p[h.n - 3], 0), txt = hits.map(h => `${BY[h.s].n} ×${h.n}`).join(', ');
  if (win) { m.showWins(hits); stage?.burst(m.mouth, Math.max(10, win / bet * 7)); }
  m.display(win ? 'ВЫИГРЫШ ' + fmt(win) : 'ЕЩЁ РАЗ?', win > 0);
  say(win ? `${txt}: +${fmt(win)}` : S.balance < 100 ? 'Фишки закончились. Возьми ещё 5 000 вверху.' : 'Без совпадений');
  settle('Слоты', bet, win, win ? txt : 'Без совпадений');
  busy = false;
  if (auto > 0) {
    if (win >= bet * 10) stopAuto();
    else if (S.slotBet > S.balance) stopAuto('Автоспин остановлен: не хватает фишек');
    else if (S.balance < floor) stopAuto('Автоспин остановлен: баланс упал вдвое');
    else autoT = setTimeout(spin, win ? 1500 : 450);
  }
  ui();
}

export async function initSlots(st) {
  stage = st;
  if (!BETS.includes(S.slotBet)) S.slotBet = 100;
  m = st ? await buildMachine(st, SYM.map(x => x.s), LINES) : flatMachine();
  $('plines').innerHTML = LINES.map((l, i) => `<figure><div>${[0, 1, 2].map(r => l.map(v => `<i${v === r ? ' class="on"' : ''}></i>`).join('')).join('')}</div><figcaption>${i + 1}</figcaption></figure>`).join('');
  renderBets(); ui();
  $('spin').onclick = slotsGo;
  $('slotAuto').onclick = e => { const b = e.target.closest('button'); if (b) startAuto(+b.dataset.n); };
  $('slotBets').onclick = e => { const b = e.target.closest('button'); if (b && !busy) { S.slotBet = +b.dataset.b; save(); renderBets(); sfx.chip(); } };
  // рычаг можно дёрнуть мышкой или пальцем
  if (st) {
    const on = e => S.tab === 'slots' && st.hit(e, m.lever);
    $('view').addEventListener('click', e => on(e) && slotsGo());
    $('view').addEventListener('pointermove', e => $('view').style.cursor = on(e) ? 'pointer' : '');
  }
}
