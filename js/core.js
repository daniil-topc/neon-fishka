// Общее для всех игр: состояние, баланс, звук, история, статистика, уведомления.
import SND from './sounds-data.js';

export const $ = id => document.getElementById(id);
export const fmt = n => Math.round(n).toLocaleString('ru-RU');
export const short = v => v >= 1000 ? +(v / 1000).toFixed(1) + 'K' : String(v);
export const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = ms => new Promise(r => setTimeout(r, ms));
// честный генератор: crypto, если доступен, иначе Math.random
export const rand = () => { try { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; } catch { return Math.random(); } };
export const use = (id, vb = '0 0 64 64') => `<svg viewBox="${vb}" aria-hidden="true"><use href="#${id}"/></svg>`;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// подписки: комната узнаёт отсюда о балансе и выигрышах
export const hooks = { balance: [], settled: [] };

/* ---------- состояние ---------- */
const KEY = 'neonfishka.v1'; // ключ прежний: старые балансы не теряются
const DEF = { balance: 10000, history: [], sound: true, slotBet: 100, rlLast: [], dChance: 50, dMode: 'under', dBet: 100, stats: {} };
export const S = { ...DEF };
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* хранилище закрыто: играем без сохранения */ } };
export function load(extra) {
  let t = null;
  try { t = JSON.parse(localStorage.getItem(KEY)); } catch { /* пусто или сломано */ }
  Object.assign(S, t || (extra && typeof extra.balance === 'number' ? extra : {}));
  if (!Number.isFinite(S.balance) || S.balance < 0) S.balance = DEF.balance;
  for (const k of ['history', 'rlLast']) if (!Array.isArray(S[k])) S[k] = [];
  if (!S.stats || typeof S.stats !== 'object') S.stats = {};
  S.dChance = Math.min(95, Math.max(5, Math.round(+S.dChance) || 50));
  if (S.dMode !== 'over') S.dMode = 'under';
  shown = S.balance;
}

/* ---------- звук ---------- */
let ac = null, loading = null;
const BUF = {};
function audio() {
  if (!S.sound) return null;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    // base64 -> байты -> decodeAudioData, один раз
    loading ||= Object.entries(SND).map(async ([k, list]) => {
      const all = await Promise.all(list.map(b => ac.decodeAudioData(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer).catch(() => null)));
      BUF[k] = all.filter(Boolean);
    });
    return ac;
  } catch { return null; }
}
function tone(f, d = .12, type = 'sine', v = .15, delay = 0, to = 0) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + .008);
  g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + .03);
}
// случайный вариант записи; false, если записи нет (тогда играет синтез)
function sample(k, v = .7, delay = 0) {
  const c = audio(); if (!c) return true;
  const list = BUF[k]; if (!list?.length) return false;
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = list[Math.floor(Math.random() * list.length)];
  src.playbackRate.value = .95 + Math.random() * .1;
  g.gain.value = v; src.connect(g).connect(c.destination); src.start(c.currentTime + delay);
  return true;
}
const arp = (...fs) => fs.forEach((f, i) => tone(f, .2, 'triangle', .12, i * .08));
export const sfx = {
  tick: (v = .03) => tone(1500, .025, 'square', v),
  knock: (v = .1) => tone(900, .03, 'triangle', v, 0, 500),
  chip: () => sample('collide', .45) || tone(2200, .04, 'triangle', .08),
  bet: () => sample('lay', .8) || tone(2200, .04, 'triangle', .08),
  lever: () => { tone(140, .16, 'triangle', .2, 0, 70); tone(1200, .03, 'square', .03, .1); },
  stop: () => { tone(190, .13, 'triangle', .24, 0, 80); tone(1900, .02, 'square', .025); },
  shake: () => sample('shake', .7),
  roll: () => sample('throw', .9),
  win: () => { if (sample('jingleWin', .5)) sample('stack', .75, .3); else arp(523, 659, 784, 1047); },
  big: () => { if (sample('jingleBig', .55)) sample('handle', .85, .45); else arp(523, 659, 784, 1047, 1319, 1568); },
  lose: () => sample('slide', .3),
  refill: () => sample('handle', .9) || arp(523, 784)
};
export function renderSound() {
  const b = $('snd');
  b.innerHTML = use(S.sound ? 'i-snd-on' : 'i-snd-off', '0 0 24 24');
  b.setAttribute('aria-pressed', S.sound); b.title = S.sound ? 'Выключить звук' : 'Включить звук';
}

/* ---------- баланс: цифры докручиваются до нового значения ---------- */
let shown = 0, raf = 0;
export function renderBalance(now = false) {
  cancelAnimationFrame(raf);
  const from = shown, to = S.balance, t0 = performance.now(), box = $('balBox');
  box.classList.toggle('up', to > from); box.classList.toggle('down', to < from);
  $('refill').classList.toggle('low', S.balance < 100);
  const step = t => {
    const k = now || RM ? 1 : Math.min(1, Math.max(0, (t - t0) / 700));
    shown = from + (to - from) * (1 - (1 - k) ** 3);
    $('bal').textContent = fmt(shown);
    if (k < 1) raf = requestAnimationFrame(step); else { shown = to; box.classList.remove('up', 'down'); }
  };
  step(t0);
}
export function change(d) { S.balance = Math.max(0, Math.round(S.balance + d)); save(); renderBalance(); hooks.balance.forEach(f => f()); }

/* ---------- уведомления ---------- */
export function toast(text, kind = '') {
  const box = $('toasts'), el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text; box.append(el);
  while (box.children.length > 2) box.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2800);
}

/* ---------- крупный выигрыш: сумма во весь экран ---------- */
let bwT = 0, bwBack = null;
export const bigOpen = () => !$('bigwin').hidden;
function bigWin(amount, x) {
  const el = $('bigwin'), t0 = performance.now();
  bwBack = document.activeElement;
  el.hidden = false; $('bwX').textContent = `×${String(+x.toFixed(x < 100 ? 1 : 0)).replace('.', ',')} к ставке`;
  const step = t => {
    const k = RM ? 1 : Math.min(1, Math.max(0, (t - t0) / 1600));
    $('bwAmt').textContent = '+' + fmt(amount * (1 - (1 - k) ** 3));
    if (k < 1 && !el.hidden) requestAnimationFrame(step);
  };
  step(t0); sfx.big(); $('bwOk').focus();
  clearTimeout(bwT); bwT = setTimeout(closeBig, 5000);
}
export function closeBig() {
  if (!bigOpen()) return;
  clearTimeout(bwT); $('bigwin').hidden = true; bwBack?.focus?.({ preventScroll: true });
}

/* ---------- история и статистика ---------- */
const ICON = { 'Слоты': 'i-slots', 'Рулетка': 'i-roul', 'Кости': 'i-dice' };
const sign = p => (p >= 0 ? '+' : '−') + fmt(Math.abs(p));
export function renderHistory() {
  $('hist').innerHTML = S.history.length ? S.history.map(h => {
    const p = h.win - h.bet, tm = new Date(h.t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return `<li>${use(ICON[h.g] || 'i-slots', '0 0 24 24')}<span class="d">${esc(h.d)}<small>${esc(h.g)}, ${tm}, ставка ${fmt(h.bet)}</small></span><b class="${p >= 0 ? 'plus' : 'minus'}">${sign(p)}</b></li>`;
  }).join('') : '<li class="empty">Сделай первую ставку, и она появится здесь.</li>';
}
let theory = {};
export const setTheory = t => theory = t;
export function renderStats() {
  const rows = Object.keys(ICON).map(g => {
    const s = S.stats[g] || { n: 0, bet: 0, win: 0, max: 0 }, r = s.bet ? s.win / s.bet * 100 : 0;
    return `<tr><th scope="row">${g}</th><td>${fmt(s.n)}</td><td>${s.max ? fmt(s.max) : '0'}</td><td><span class="bar"><i style="width:${Math.min(100, r / 1.5)}%"></i><u style="left:${theory[g] / 1.5}%"></u></span><span class="pc">${s.bet ? r.toFixed(0) + '%' : 'нет'}</span></td><td>${theory[g].toFixed(1).replace('.', ',')}%</td></tr>`;
  });
  $('stats').innerHTML = rows.join('');
}
// финал любой ставки: начислить, записать, показать
// solo: false для игры на банк (в процент возврата казино она не входит)
export function settle(game, bet, win, detail, solo = true) {
  if (win > 0) change(win);
  S.history.unshift({ g: game, d: detail, bet, win, t: Date.now() }); S.history.length = Math.min(S.history.length, 10);
  if (solo) {
    const s = S.stats[game] ||= { n: 0, bet: 0, win: 0, max: 0 };
    s.n++; s.bet += bet; s.win += win; s.max = Math.max(s.max, win);
  }
  save(); renderHistory(); renderStats(); hooks.settled.forEach(f => f(game, bet, win));
  if (win >= bet * 10) bigWin(win, win / bet);
  else if (win > 0) sfx.win(); else sfx.lose();
}
