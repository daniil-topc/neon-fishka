// Комната для игры с друзьями. Своего сервера нет: браузеры соединяются напрямую (WebRTC, библиотека PeerJS).
// Создатель комнаты = «крупье»: к нему подключены все, он хранит общий стол и выбирает числа.
// Остальные шлют ему сообщения { t: 'тип', ... }, он проверяет их и рассылает всем.
import { $, S, fmt, rand, save, change, toast, sfx, hooks, use } from './core.js';

const PREFIX = 'neonfishka-2-', MAX = 8, BET_MS = 20000, SPIN_MS = 9800, DUEL_MS = 15000;
const COLORS = ['#f0b84a', '#4fb3ff', '#ff6b5e', '#58d68d', '#d48cff', '#ff9f43', '#5ce1e6', '#ff8fb8'];
const SITE = 'https://daniil-topc.github.io/neon-fishka/';
const blocked = !!window.claude || !window.RTCPeerConnection; // внутри claude.ai сеть закрыта

const subs = {};
export const room = {
  on: false, host: false, code: '', me: '', players: [], table: { bets: {}, ends: 0 }, duel: null,
  listen: (t, f) => (subs[t] ||= []).push(f),
  send: m => { if (!room.on) return; if (m.t === 'duel' || m.t === 'join') asked = true; room.host ? hostGot(room.me, m) : link?.open && link.send(m); }
};
const emit = (t, m) => subs[t]?.forEach(f => f(m));

let peer = null, link = null, tries = 0, leaving = false;
const conns = new Map();          // только у создателя: id игрока -> соединение
let deck = null;                  // только у создателя: состояние стола

/* ---------- сторона создателя ---------- */
const cast = m => { conns.forEach(c => c.open && c.send(m)); got(m); };
const castState = () => cast({ t: 'state', players: [...deck.players.values()], code: room.code });
const castTable = () => cast({ t: 'table', bets: deck.bets, left: deck.ends ? deck.ends - Date.now() : 0 });
const castDuel = () => cast({ t: 'duel', duel: deck.duel && { ante: deck.duel.ante, by: deck.duel.by, in: [...deck.duel.in], left: deck.duel.ends - Date.now() } });
const line = (text, from) => cast({ t: 'line', text, from });
const gameOf = m => ['slots', 'roulette', 'dice'].includes(m.game) ? m.game : 'slots';
const int = (v, max = 1e9) => Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;

async function hostGot(id, m) {
  if (!m || typeof m !== 'object') return;
  const p = deck.players.get(id);
  if (m.t === 'hello') {
    const used = [...deck.players.values()].map(x => x.color);
    deck.players.set(id, { id, name: cleanName(m.name), bal: int(m.bal), game: gameOf(m), color: p?.color || COLORS.find(c => !used.includes(c)) || COLORS[0] });
    castState(); castTable(); castDuel(); if (!p) line(`${cleanName(m.name)} за столом`); return;
  }
  if (!p) return;
  switch (m.t) {
    case 'me': p.bal = int(m.bal); p.game = gameOf(m); castState(); break;
    case 'chat': { const t = String(m.text || '').trim().slice(0, 200), now = Date.now(); if (t && now - (p.said || 0) > 400) { p.said = now; line(t, id); } break; }
    case 'win': line(`${p.name}: +${fmt(int(m.win))}, ${['Слоты', 'Рулетка', 'Кости'].includes(m.g) ? m.g.toLowerCase() : 'игра'}`); break;
    case 'bets': {
      if (deck.spinning) return;
      const { validBet } = await import('./roulette.js'), ok = {};
      for (const [k, v] of Object.entries(m.bets || {}).slice(0, 60)) if (validBet(k) && int(v)) ok[k] = int(v);
      if (Object.keys(ok).length) deck.bets[id] = ok; else delete deck.bets[id];
      m.ready ? deck.ready.add(id) : deck.ready.delete(id);
      const any = Object.keys(deck.bets).length;
      if (any && !deck.ends) { deck.ends = Date.now() + BET_MS; deck.timer = setTimeout(hostSpin, BET_MS); } // первая ставка запускает отсчёт
      if (!any) { clearTimeout(deck.timer); deck.ends = 0; }
      castTable();
      // все, кто сейчас у рулетки, нажали «Готов»: крутим раньше
      if (any && [...deck.players.values()].filter(x => x.game === 'roulette').every(x => deck.ready.has(x.id)) && deck.ready.size) hostSpin();
      break;
    }
    case 'duel': {
      const ante = int(m.ante); if (deck.duel || ante < 10) return;
      deck.duel = { ante, by: id, in: new Set([id]), ends: Date.now() + DUEL_MS, timer: setTimeout(hostDuel, DUEL_MS) };
      if (deck.players.size < 2) { clearTimeout(deck.duel.timer); deck.duel = null; return line('Для игры на банк нужен хотя бы ещё один человек'); }
      castDuel(); break;
    }
    case 'join': if (deck.duel) { deck.duel.in.add(id); castDuel(); if (deck.duel.in.size === deck.players.size) hostDuel(); } break;
  }
}
function hostSpin() {
  if (deck.spinning || !Object.keys(deck.bets).length) return;
  clearTimeout(deck.timer); deck.spinning = true;
  const bets = deck.bets; deck.bets = {}; deck.ready.clear(); deck.ends = 0;
  cast({ t: 'spin', n: Math.floor(rand() * 37), bets });
  setTimeout(() => { deck.spinning = false; castTable(); }, SPIN_MS);
}
function hostDuel() {
  const d = deck.duel; if (!d) return; clearTimeout(d.timer); deck.duel = null;
  const ids = [...d.in].filter(id => deck.players.has(id));
  if (ids.length < 2) { cast({ t: 'duel', duel: null, off: true }); return line('Банк не собрался: никто не вошёл'); }
  let rolls, top; // при ничьей за первое место перебрасываем
  do { rolls = Object.fromEntries(ids.map(id => [id, 1 + Math.floor(rand() * 100)])); top = Math.max(...Object.values(rolls)); } while (Object.values(rolls).filter(v => v === top).length > 1);
  cast({ t: 'duel', duel: null }); cast({ t: 'duel-go', ante: d.ante, rolls });
  setTimeout(() => line(`Банк ${fmt(d.ante * ids.length)}: ${ids.sort((a, b) => rolls[b] - rolls[a]).map(id => `${deck.players.get(id)?.name || 'Игрок'} ${rolls[id]}`).join(', ')}`), 2600);
}
function dropped(id) {
  conns.delete(id); const p = deck?.players.get(id); if (!p) return;
  deck.players.delete(id); delete deck.bets[id]; deck.ready.delete(id); castState(); castTable(); line(`${p.name} вышел из комнаты`);
}

/* ---------- сторона любого игрока: пришло сообщение от крупье ---------- */
// создатель тоже просто чей-то браузер, поэтому его данные проверяем перед показом
let staked = 0, asked = false; // сколько уже внесено в банк; просился ли игрок в него сам
function got(m) {
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'state':
      room.players = (Array.isArray(m.players) ? m.players : []).slice(0, MAX).map(p => ({ id: String(p.id), name: cleanName(p.name), bal: int(p.bal), game: gameOf(p), color: COLORS.includes(p.color) ? p.color : COLORS[0] }));
      renderPlayers(); emit('table'); break;
    case 'table': room.table = { bets: m.bets || {}, ends: m.left > 0 ? Date.now() + m.left : 0 }; emit('table'); break;
    case 'duel': {
      room.duel = m.duel ? { ante: int(m.duel.ante), by: m.duel.by, in: Array.isArray(m.duel.in) ? m.duel.in : [] } : null;
      if (asked && !staked && room.duel?.in.includes(room.me)) { staked = room.duel.ante; change(-staked); sfx.bet(); }
      if (!m.duel) { asked = false; if (m.off && staked) { change(staked); staked = 0; } } // банк не собрался: вернуть взнос
      renderDuel(); break;
    }
    case 'duel-go': {
      const rolls = Object.fromEntries(Object.entries(m.rolls || {}).slice(0, MAX).map(([id, v]) => [id, Math.max(1, int(v, 100))])), ante = staked;
      staked = 0; if (ante && rolls[room.me]) emit('duel-go', { ante, rolls }); break;
    }
    case 'spin': if (Number.isInteger(m.n) && m.n >= 0 && m.n <= 36) emit('spin', { n: m.n, bets: m.bets || {} }); break;
    case 'line': addLine(m.text, m.from); break;
    case 'bye': leave('Создатель закрыл комнату'); break;
    case 'full': leave('В комнате уже восемь игроков'); break;
  }
}

/* ---------- соединение ---------- */
const cleanName = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Игрок';
const newCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 31)]).join('');
const loadPeer = () => window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/vendor/peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
const status = t => $('roomStatus').textContent = t;
const remember = () => { try { room.on ? sessionStorage.setItem('nf-room', JSON.stringify({ code: room.code, host: room.host })) : sessionStorage.removeItem('nf-room'); } catch { /* не страшно */ } };

function entered() { room.on = true; tries = 0; remember(); status(''); renderRoom(); emit('status'); }
async function begin(text) {
  S.name = cleanName($('roomName').value || S.name); $('roomName').value = S.name; save();
  leaving = false; status(text); busyUI(true);
  try { await loadPeer(); } catch { busyUI(false); status('Не загрузилась библиотека связи. Проверь интернет.'); return false; }
  return true;
}
const busyUI = b => ['roomCreate', 'roomJoin'].forEach(i => $(i).disabled = b);

export async function create(code = newCode(), attempt = 0) {
  if (!await begin('Открываю комнату…')) return;
  peer?.destroy(); const p = peer = new window.Peer(PREFIX + code);
  p.on('open', () => {
    busyUI(false); room.host = true; room.code = code; room.me = 'host';
    deck ||= { players: new Map(), bets: {}, ready: new Set(), ends: 0, timer: 0, duel: null, spinning: false };
    entered(); hostGot('host', { t: 'hello', name: S.name, bal: S.balance, game: S.tab });
  });
  p.on('connection', c => c.on('open', () => {
    if (deck.players.size >= MAX) { c.send({ t: 'full' }); return setTimeout(() => c.close(), 500); }
    conns.set(c.peer, c);
    c.on('data', m => hostGot(c.peer, m)); c.on('close', () => dropped(c.peer)); c.on('error', () => dropped(c.peer));
    c.peerConnection?.addEventListener('iceconnectionstatechange', () => { if (c.peerConnection?.iceConnectionState === 'failed') dropped(c.peer); });
  }));
  p.on('disconnected', () => { if (!leaving && !p.destroyed) setTimeout(() => !p.destroyed && p.disconnected && p.reconnect(), 1500); });
  p.on('error', e => {
    if (e.type === 'unavailable-id' && attempt < 6) { status('Возвращаю комнату…'); return setTimeout(() => create(code, attempt + 1), 2500); } // после перезагрузки имя ещё занято
    if (!room.on) { busyUI(false); status('Нет связи с сервером знакомств. Попробуй ещё раз.'); }
  });
}
export async function join(code) {
  code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 5) return status('В коде пять букв и цифр');
  if (!await begin('Захожу в комнату…')) return;
  peer?.destroy(); const p = peer = new window.Peer();
  const fail = t => { if (p !== peer || leaving) return; if (room.code && tries++ < 8) { if (room.on) pause(); status('Связь пропала, подключаюсь…'); setTimeout(() => p === peer && !leaving && join(code), 2500); } else { leave(t); } };
  p.on('open', id => {
    const c = link = p.connect(PREFIX + code, { reliable: true }), slow = setTimeout(() => !c.open && fail('Комната не отвечает. Проверь код.'), 15000);
    c.on('open', () => { clearTimeout(slow); busyUI(false); room.host = false; room.code = code; room.me = id; entered(); c.send({ t: 'hello', name: S.name, bal: S.balance, game: S.tab }); });
    c.on('data', got); c.on('close', () => fail('Создатель закрыл комнату'));
  });
  p.on('error', e => fail(e.type === 'peer-unavailable' ? 'Такой комнаты нет. Проверь код.' : 'Не получилось соединиться. Попробуй ещё раз.'));
}
// связь пропала: возвращаем игрока за свой стол, пока идёт переподключение
function pause() {
  if (staked) { change(staked); staked = 0; }
  Object.assign(room, { on: false, players: [], table: { bets: {}, ends: 0 }, duel: null });
  renderRoom(); renderDuel(); emit('status');
}
export function leave(why = '') {
  if (room.host && room.on) conns.forEach(c => c.open && c.send({ t: 'bye' }));
  leaving = true; clearTimeout(deck?.timer); clearTimeout(deck?.duel?.timer);
  const old = peer; setTimeout(() => old?.destroy(), 300); // даём прощанию дойти
  peer = link = deck = null; conns.clear(); tries = 0; Object.assign(room, { host: false, code: '' });
  pause(); remember(); busyUI(false); status(why); if (why) toast(why, 'err');
}

/* ---------- панель комнаты ---------- */
const GAME = { slots: 'i-slots', roulette: 'i-roul', dice: 'i-dice' };
function renderPlayers() {
  $('players').innerHTML = '';
  for (const p of room.players) { // имена чужие, поэтому только textContent
    const li = document.createElement('li'), n = document.createElement('span'), b = document.createElement('b');
    li.style.setProperty('--c', p.color); li.innerHTML = use(GAME[p.game] || 'i-slots', '0 0 24 24');
    n.textContent = p.name + (p.id === room.me ? ' (ты)' : ''); b.textContent = fmt(p.bal); li.append(n, b); $('players').append(li);
  }
  $('alone').hidden = room.players.length > 1;
  $('roomCount').textContent = room.on ? room.players.length : ''; $('roomCount').hidden = !room.on;
}
function addLine(text, from) {
  const p = room.players.find(x => x.id === from), li = document.createElement('li'), box = $('log');
  if (p) { const b = document.createElement('b'); b.style.color = p.color; b.textContent = p.name; li.append(b, ' '); } else li.className = 'sys';
  li.append(String(text).slice(0, 240)); box.append(li); while (box.children.length > 80) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
  if (p && p.id !== room.me && !document.body.classList.contains('room-open')) toast(`${p.name}: ${String(text).slice(0, 80)}`);
}
function renderRoom() {
  $('roomOut').hidden = room.on; $('roomIn').hidden = !room.on; $('roomBlocked').hidden = !blocked; if (blocked) $('roomOut').hidden = true;
  $('roomCode').textContent = room.code; if (!room.on) $('log').innerHTML = ''; renderPlayers();
}
function renderDuel() {
  const d = room.duel, el = $('duel'); el.hidden = !d; if (!d) return;
  const by = room.players.find(p => p.id === d.by)?.name || 'Игрок', inside = d.in.includes(room.me);
  $('duelT').textContent = `${by}: кости на банк, взнос ${fmt(d.ante)}. В игре ${d.in.length}`;
  $('duelGo').hidden = inside; $('duelGo').textContent = `Войти за ${fmt(d.ante)}`;
}
export function openRoom(open = !document.body.classList.contains('room-open')) {
  document.body.classList.toggle('room-open', open); $('room').inert = !open; $('friends').setAttribute('aria-expanded', open);
  if (open && !room.on && !blocked) $('roomName').focus({ preventScroll: true });
}
export function initRoom(getTab) {
  $('roomName').value = S.name || ''; renderRoom(); $('room').inert = true;
  $('siteLink').href = SITE;
  $('friends').onclick = () => openRoom(); $('roomClose').onclick = () => { openRoom(false); $('friends').focus(); };
  $('roomOut').onsubmit = e => { e.preventDefault(); $('roomCodeIn').value.trim() ? join($('roomCodeIn').value) : create(); };
  $('roomCreate').onclick = () => create();
  $('roomLeave').onclick = () => leave();
  $('roomCopy').onclick = async () => {
    const url = location.origin + location.pathname + '#room-' + room.code;
    try { await navigator.clipboard.writeText(url); toast('Ссылка скопирована, кидай друзьям', 'win'); } catch { status(url); }
  };
  $('chat').onsubmit = e => { e.preventDefault(); const t = $('chatIn').value.trim(); if (t) { room.send({ t: 'chat', text: t }); $('chatIn').value = ''; } };
  $('duelGo').onclick = () => { if (!room.duel) return; if (room.duel.ante > S.balance) return toast('Не хватает фишек на взнос', 'err'); room.send({ t: 'join' }); };
  // рассказываем комнате о своём балансе и выигрышах
  let mt = 0; const me = () => { clearTimeout(mt); mt = setTimeout(() => room.send({ t: 'me', bal: S.balance, game: getTab() }), 250); };
  hooks.balance.push(me); room.listen('tab', me);
  hooks.settled.push((g, bet, win) => { if (room.on && win >= bet * 3 && win > 0) room.send({ t: 'win', g, win }); });
  addEventListener('beforeunload', () => peer?.destroy());
  // пришли по ссылке-приглашению или перезагрузили страницу
  let old = null; try { old = JSON.parse(sessionStorage.getItem('nf-room')); } catch { /* нет */ }
  const inv = location.hash.match(/^#room-([A-Za-z0-9]{5})$/);
  if (blocked) return;
  if (inv && inv[1].toUpperCase() !== old?.code) { $('roomCodeIn').value = inv[1].toUpperCase(); openRoom(true); if (S.name) status('Нажми «Войти», и ты за столом'); }
  else if (old?.code) old.host ? create(old.code) : join(old.code);
}
export const tabChanged = () => emit('tab');
