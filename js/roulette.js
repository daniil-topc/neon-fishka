// Рулетка: ставки и выплаты. В комнате крутит создатель, остальные получают то же число.
import { $, S, RM, fmt, short, rand, save, change, settle, toast, sfx, wait } from './core.js';
import { buildWheel } from './3d/wheel.js';
import { flatWheel } from './3d/flat.js';
import { room } from './room.js';

const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const colorOf = n => n === 0 ? 'green' : REDS.has(n) ? 'red' : 'black';
const CNAME = { red: 'красное', black: 'чёрное', green: 'зеро' };
const CHIPS = [10, 50, 100, 500, 1000, 5000];
const DOZ = [['d1', '1–12'], ['d2', '13–24'], ['d3', '25–36']];
const OUT = [['low', '1–18'], ['even', 'Чёт'], ['red', 'Красное'], ['black', 'Чёрное'], ['odd', 'Нечет'], ['high', '19–36']];
const RULE = { // на что ставим: выиграло ли число n
  red: n => REDS.has(n), black: n => !REDS.has(n), even: n => n % 2 === 0, odd: n => n % 2 === 1, low: n => n <= 18, high: n => n > 18,
  d1: n => n <= 12, d2: n => n > 12 && n <= 24, d3: n => n > 24
};
const wins = (k, n) => k[0] === 'n' ? +k.slice(1) === n : n > 0 && RULE[k](n);
const payMult = k => k[0] === 'n' ? 36 : k[0] === 'd' ? 3 : 2; // возврат вместе со ставкой
export const validBet = k => /^n([0-9]|[12][0-9]|3[0-6])$/.test(k) || Object.hasOwn(RULE, k);
export const rouletteTheory = 36 / 37 * 100;

let wheel, stage, chip = 100, bets = {}, undo = [], prev = {}, busy = false, fresh = null, ready = false, chain = Promise.resolve();
const sum = b => Object.values(b).reduce((a, v) => a + v, 0);
const say = t => $('msg-roulette').textContent = t;
const sync = () => { if (room.on) room.send({ t: 'bets', bets, ready }); };

function buildBoard() {
  const cell = (k, cls, d, mob, label, aria) => `<button type="button" class="cell ${cls}" data-k="${k}" style="--dc:${d[0]};--dr:${d[1]};--mc:${mob[0]};--mr:${mob[1]}"${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`;
  let h = cell('n0', 'green', ['1', '1/4'], ['1/4', '1'], 0, 'Ставка на 0');
  for (let n = 1; n <= 36; n++) { const c = Math.ceil(n / 3); h += cell('n' + n, colorOf(n), [c + 1, 3 - (n - 1) % 3], [(n - 1) % 3 + 1, c + 1], n, `Ставка на ${n}, ${CNAME[colorOf(n)]}`); }
  DOZ.forEach(([k, l], i) => h += cell(k, 'o', [`${2 + i * 4}/${6 + i * 4}`, 4], [i + 1, 14], l));
  OUT.forEach(([k, l], i) => h += cell(k, 'o ' + (k === 'red' || k === 'black' ? k : ''), [`${2 + i * 2}/${4 + i * 2}`, 5], [i % 3 + 1, 15 + Math.floor(i / 3)], l));
  $('board').innerHTML = h;
  $('chips').innerHTML = CHIPS.map(v => `<button type="button" class="chipb c${v}" data-v="${v}" aria-pressed="${v === chip}" aria-label="Фишка ${v}">${short(v)}</button>`).join('');
}
export function renderTable() {
  const others = room.on ? room.players.filter(p => p.id !== room.me && room.table.bets[p.id]) : [];
  $('board').querySelectorAll('.cell').forEach(c => {
    const k = c.dataset.k; c.querySelectorAll('span').forEach(x => x.remove());
    if (bets[k]) c.insertAdjacentHTML('beforeend', `<span class="chip${k === fresh ? ' new' : ''}">${short(bets[k])}</span>`);
    const o = others.filter(p => room.table.bets[p.id][k]).map(p => `<i style="background:${p.color}"></i>`).join('');
    if (o) c.insertAdjacentHTML('beforeend', `<span class="others">${o}</span>`);
    c.disabled = busy;
  });
  const tot = sum(bets), repeat = !tot && sum(prev) > 0;
  $('rlTotal').textContent = fmt(tot);
  $('rlUndo').disabled = busy || !undo.length; $('rlDbl').disabled = busy || !tot;
  $('rlClear').textContent = repeat ? 'Повторить' : 'Очистить'; $('rlClear').disabled = busy || (!tot && !repeat);
  const left = room.on && room.table.ends ? Math.max(0, Math.ceil((room.table.ends - Date.now()) / 1000)) : 0;
  $('rlSpin').textContent = !room.on ? 'Крутить' : (ready ? 'Ждём остальных' : 'Готов') + (left ? `, ${left}` : '');
  $('rlSpin').disabled = busy || (room.on ? ready || !(tot || left) : !tot);
}
const renderLast = () => $('last').innerHTML = S.rlLast.length ? S.rlLast.map(n => `<span class="${colorOf(n)}">${n}</span>`).join('') : '<em>Здесь появятся выпавшие числа</em>';

// добавить ставки одним действием: фишка, ×2 или «Повторить»
function addBets(list, why) {
  if (busy) return;
  const add = list.reduce((a, [, v]) => a + v, 0);
  if (sum(bets) + add > S.balance) return toast(`Не хватает фишек, чтобы ${why}`, 'err');
  list.forEach(([k, v]) => bets[k] = (bets[k] || 0) + v);
  undo.push(list); ready = false; sfx.bet(); fresh = list.length === 1 ? list[0][0] : null; renderTable(); fresh = null; sync();
}
export function rouletteGo() {
  if (busy) return;
  if (room.on) { if ($('rlSpin').disabled) return; ready = true; sfx.chip(); renderTable(); return sync(); }
  const tot = sum(bets);
  if (!tot) return toast('Сначала поставь фишки на стол', 'err');
  if (tot > S.balance) return toast('На столе больше фишек, чем на балансе', 'err');
  play(Math.floor(rand() * 37), bets, false);
}
async function play(n, my, shared) {
  let tot = sum(my);
  if (tot > S.balance) { toast('Твои ставки сняты: не хватило фишек', 'err'); my = {}; tot = 0; }
  if (tot) { prev = { ...my }; change(-tot); }
  busy = true; renderTable(); say('Ставки сделаны');
  $('board').querySelectorAll('.win').forEach(c => c.classList.remove('win'));
  const seen = () => S.tab === 'roulette' && !document.hidden, game = $('game');
  if (seen()) {
    game.classList.add('rolling'); if (scrollY > 0) scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
    stage?.fly(wheel.close, 1100);
    await wheel.spin(n);
  } else await wait(6200); // ушёл на другую игру: ставка всё равно сыграет
  const col = colorOf(n), win = Object.entries(my).reduce((a, [k, v]) => a + (wins(k, n) ? v * payMult(k) : 0), 0);
  S.rlLast.unshift(n); S.rlLast.length = Math.min(S.rlLast.length, 14); save(); renderLast();
  $('callN').textContent = n; $('callN').className = col; $('callT').textContent = win ? `+${fmt(win)}` : CNAME[col];
  if (seen()) game.classList.add('called');
  if (win && seen()) stage?.burst(wheel.mouth, Math.max(10, win / tot * 8));
  say(`${n}, ${CNAME[col]}. ` + (win ? `Выплата ${fmt(win)}` : tot ? 'Ставки не сыграли' : ''));
  if (tot) settle('Рулетка', tot, win, `Выпало ${n}, ${CNAME[col]}`);
  if (seen()) await wait(RM ? 900 : 1900);
  game.classList.remove('rolling', 'called'); if (S.tab === 'roulette') stage?.fly({}, 900);
  $('board').querySelectorAll('.cell').forEach(c => c.classList.toggle('win', wins(c.dataset.k, n)));
  busy = ready = false; if (shared) { bets = {}; undo = []; } renderTable();
}

export function initRoulette(st) {
  stage = st; wheel = st ? buildWheel(st, ORDER, colorOf) : flatWheel();
  buildBoard(); renderLast(); renderTable();
  $('board').onclick = e => { const c = e.target.closest('.cell'); if (c) addBets([[c.dataset.k, chip]], 'поставить эту фишку'); };
  $('chips').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    chip = +b.dataset.v; sfx.chip(); $('chips').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  };
  $('rlUndo').onclick = () => { const u = undo.pop(); if (!u) return; u.forEach(([k, v]) => { if ((bets[k] -= v) <= 0) delete bets[k]; }); ready = false; sfx.chip(); renderTable(); sync(); };
  $('rlClear').onclick = () => { if (!sum(bets)) return addBets(Object.entries(prev), 'повторить ставки'); bets = {}; undo = []; ready = false; sfx.chip(); renderTable(); sync(); };
  $('rlDbl').onclick = () => addBets(Object.entries(bets), 'удвоить ставки');
  $('rlSpin').onclick = rouletteGo;
  room.listen('spin', msg => chain = chain.then(() => play(msg.n, Object.fromEntries(Object.entries(msg.bets[room.me] || {}).filter(([k, v]) => validBet(k) && v > 0)), true)).catch(console.error));
  room.listen('table', renderTable);
  room.listen('status', () => { ready = false; if (!busy) renderTable(); if (room.on) sync(); });
  setInterval(() => room.on && room.table.ends && !busy && renderCount(), 250);
}
const renderCount = () => { if (S.tab === 'roulette') renderTable(); };
