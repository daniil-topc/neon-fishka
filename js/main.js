// Точка входа: поднимает 3D, игры и комнату, переключает вкладки.
import { $, S, RM, load, save, change, toast, sfx, renderBalance, renderSound, renderHistory, renderStats, setTheory, closeBig, bigOpen } from './core.js';
import { Stage } from './3d/stage.js';
import { initSlots, slotsGo, slotsTheory, stopAuto } from './slots.js';
import { initRoulette, rouletteGo, rouletteTheory } from './roulette.js';
import { initDice, diceGo, diceTheory } from './dice.js';
import { initRoom, tabChanged, openRoom } from './room.js';

const GO = { slots: slotsGo, roulette: rouletteGo, dice: diceGo };
let stage = null;

function showTab(id) {
  if (!GO[id]) id = GO[S.tab] ? S.tab : 'slots';
  if (S.tab !== id || !stage?.cur) { S.tab = id; $('game').classList.remove('rolling', 'called'); if (!stage) $('view').innerHTML = ''; }
  document.body.dataset.game = id;
  document.querySelectorAll('[data-tab]').forEach(b => b.dataset.tab === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  for (const g in GO) document.querySelectorAll(`[data-for="${g}"]`).forEach(e => e.hidden = g !== id);
  if (id !== 'slots') stopAuto(); // автоспин не крутится «за кадром»
  stage?.show(id); tabChanged();
}
function goTab(id) { if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id); if (S.tab !== id) showTab(id); }

async function start(extra) {
  load(extra); delete S.tab;
  setTheory({ 'Слоты': slotsTheory, 'Рулетка': rouletteTheory, 'Кости': diceTheory });
  renderBalance(true); renderSound(); renderHistory(); renderStats();
  try { stage = new Stage($('gl'), $('view')); } catch (e) { console.warn('3D недоступно, включаю простой вид', e); document.body.classList.add('no3d'); }
  await document.fonts.load('700 84px Onest', '0123456789').catch(() => {});
  initRoulette(stage); initDice(stage, goTab); await initSlots(stage); initRoom(() => S.tab);
  showTab(location.hash.slice(1)); document.body.classList.add('ready');

  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { goTab(b.dataset.tab); scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); });
  addEventListener('hashchange', () => showTab(location.hash.slice(1)));
  addEventListener('scroll', () => stage?.dirty(), { passive: true });
  $('snd').onclick = () => { S.sound = !S.sound; save(); renderSound(); sfx.chip(); };
  $('refill').onclick = () => { change(5000); sfx.refill(); toast('+5 000 фишек', 'win'); };
  $('bigwin').onclick = closeBig;
  addEventListener('keydown', e => {
    if (e.key === 'Escape') return bigOpen() ? closeBig() : openRoom(false);
    // пробел = главная кнопка игры, если фокус не на кнопке и не в поле
    if (e.code !== 'Space' || e.repeat || bigOpen() || e.target.closest('button, input, select, textarea, a')) return;
    e.preventDefault(); GO[S.tab]();
  });
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
hot?.snapshot?.(() => S);
