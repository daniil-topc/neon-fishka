// Кости: две десятигранные дают число 1–100. В комнате можно сыграть на банк.
import { $, S, fmt, rand, save, change, settle, toast, sfx, wait } from './core.js';
import { buildDice } from './3d/dice.js';
import { flatDice } from './3d/flat.js';
import { room } from './room.js';

let dice, stage, busy = false;
const multOf = c => Math.floor(9900 / c) / 100; // 99 / шанс: 1% остаётся казино
export const diceTheory = 99;
const say = (t, cls = '') => { const m = $('msg-dice'); m.textContent = t; m.className = 'msg ' + cls; };
const betOf = () => Math.floor(+$('dBet').value || 0);

function render() {
  const c = S.dChance, under = S.dMode === 'under', m = multOf(c);
  $('dChance').value = c; $('dChanceV').textContent = c + '%'; $('dMult').textContent = '×' + m.toFixed(2).replace('.', ',');
  $('dCond').textContent = under ? `от 1 до ${c}` : `от ${101 - c} до 100`;
  $('dPay').textContent = fmt(betOf() * m);
  $('dMode').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === S.dMode));
  $('scale').style.setProperty('--a', (under ? 0 : 100 - c) + '%'); $('scale').style.setProperty('--b', (under ? c : 100) + '%');
}
function lock(b) { busy = b; document.querySelectorAll('#p-dice button, #p-dice input').forEach(x => x.disabled = b); }
const mark = n => { const m = $('mark'); m.hidden = false; m.style.left = (n - .5) + '%'; m.textContent = n; };

export async function diceGo() {
  if (busy) return;
  const bet = betOf();
  if (bet < 10) return toast('Минимальная ставка: 10', 'err');
  if (bet > S.balance) return toast('Ставка больше баланса', 'err');
  S.dBet = bet; lock(true); change(-bet); say(''); $('mark').hidden = true;
  const c = S.dChance, under = S.dMode === 'under', n = 1 + Math.floor(rand() * 100), won = under ? n <= c : n > 100 - c, win = won ? Math.floor(bet * multOf(c)) : 0;
  await dice.roll(n);
  mark(n); say(won ? `Выпало ${n}. Выигрыш ${fmt(win)}` : `Выпало ${n}. Мимо`, won ? 'w' : 'l');
  if (won) stage?.burst(dice.mouth, Math.max(10, win / bet * 8));
  settle('Кости', bet, win, `Выпало ${n}, шанс ${c}%`);
  lock(false);
}
// бросок на банк: число каждому назначил создатель комнаты
async function duelRoll(m, goTab) {
  const mine = m.rolls[room.me], list = Object.entries(m.rolls).sort((a, b) => b[1] - a[1]), best = list[0][0], bank = m.ante * list.length;
  if (mine === undefined) return;
  goTab('dice'); while (busy) await wait(200);
  lock(true); say(`Банк ${fmt(bank)}. Бросаем…`); $('mark').hidden = true;
  await dice.roll(mine); mark(mine);
  const won = best === room.me, name = id => room.players.find(p => p.id === id)?.name || 'Игрок';
  say(won ? `У тебя ${mine}, больше всех. Банк ${fmt(bank)} твой` : `У тебя ${mine}, у игрока ${name(best)} ${list[0][1]}`, won ? 'w' : 'l');
  if (won) stage?.burst(dice.mouth, 60);
  settle('Кости', m.ante, won ? bank : 0, `На банк: ${mine}${won ? '' : ' против ' + list[0][1]}`, false);
  lock(false);
}

export function initDice(st, goTab) {
  stage = st; dice = st ? buildDice(st) : flatDice();
  $('dBet').value = S.dBet >= 10 ? S.dBet : 100; render();
  $('dChance').oninput = e => { S.dChance = +e.target.value; save(); render(); };
  $('dBet').oninput = render;
  $('dMode').onclick = e => { const b = e.target.closest('button'); if (b) { S.dMode = b.dataset.m; save(); render(); sfx.chip(); } };
  document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const cur = betOf() || 10, v = { half: Math.floor(cur / 2), dbl: cur * 2, max: S.balance }[b.dataset.q];
    $('dBet').value = Math.max(10, Math.min(v, S.balance)); render(); sfx.chip();
  });
  $('dRoll').onclick = diceGo;
  $('dDuel').onclick = () => {
    const ante = betOf();
    if (ante < 10 || ante > S.balance) return toast('Взнос от 10 и не больше баланса', 'err');
    room.send({ t: 'duel', ante });
  };
  room.listen('duel-go', m => duelRoll(m, goTab));
  room.listen('status', () => $('dDuel').hidden = !room.on);
}
