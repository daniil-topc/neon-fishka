// Две десятигранные кости: одна показывает десятки (00–90), другая единицы (0–9).
import { T, mesh, canvasTex, gold, coinGold } from './stage.js';
import { RM, sfx } from '../core.js';

const UP = new T.Vector3(0, 1, 0), SIZE = 1.28;
function d10(label, bg, ink) {
  const c36 = Math.cos(Math.PI / 5), c = (1 - c36) / (1 + c36), pole = s => new T.Vector3(0, s, 0);
  const e = i => new T.Vector3(Math.cos(i * Math.PI / 5), i % 2 ? c : -c, Math.sin(i * Math.PI / 5)); // зубчатый «экватор»
  const pos = [], uv = [], faces = [];
  for (let f = 0; f < 10; f++) { // грань: полюс и три точки экватора
    const up = f % 2 === 0, P = pole(up ? 1 : -1), A = e(f + 9), M = e(f), B = e(f + 1), n = new T.Vector3().crossVectors(A.clone().sub(P), B.clone().sub(P)).normalize();
    const flip = n.dot(M) < 0; if (flip) n.negate();
    const yAxis = P.clone().sub(M).normalize(), xAxis = new T.Vector3().crossVectors(yAxis, n), ctr = P.clone().add(M).multiplyScalar(.5).addScaledVector(yAxis, -.12);
    const q = v => { const d = v.clone().sub(ctr); uv.push((f % 5 + .5 + d.dot(xAxis) * .36) / 5, 1 - (Math.floor(f / 5) + .5 - d.dot(yAxis) * .36) / 2); pos.push(v.x, v.y, v.z); };
    for (const v of flip ? [P, M, A, P, B, M] : [P, A, M, P, M, B]) q(v);
    faces.push({ n, yAxis });
  }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.scale(SIZE, SIZE, SIZE); geo.computeVertexNormals();
  // противоположные грани дают в сумме 9: грань f напротив (f + 5) % 10
  const val = f => f < 5 ? f : 9 - (f - 5), map = canvasTex(1280, 512, c => {
    c.fillStyle = bg; c.fillRect(0, 0, 1280, 512); c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${label(0).length > 1 ? 58 : 76}px Onest, sans-serif`;
    for (let f = 0; f < 10; f++) { const x = (f % 5 + .5) * 256, y = (Math.floor(f / 5) + .5) * 256, t = label(val(f)); c.fillText(t, x, y); if (t === '6' || t === '9') c.fillRect(x - 20, y + 34, 40, 6); }
  });
  const m = mesh(geo, new T.MeshPhysicalMaterial({ map, roughness: .22, clearcoat: 1, clearcoatRoughness: .05, flatShading: true }));
  m.add(new T.LineSegments(new T.EdgesGeometry(geo), new T.LineBasicMaterial({ color: 0xe2b256 })));
  const verts = [...Array(pos.length / 3)].map((_, i) => new T.Vector3().fromBufferAttribute(geo.attributes.position, i));
  return {
    m, ground(h = 0) { let lo = 9; for (const v of verts) lo = Math.min(lo, UP.dot(v.clone().applyQuaternion(m.quaternion))); m.position.y = h - lo + .06; }, // нижняя точка всегда касается стола
    face(v, twist) { // поворот, при котором цифра v сверху и читается с места игрока
      const { n, yAxis } = faces[v < 5 ? v : 14 - v], q = new T.Quaternion().setFromUnitVectors(n, UP), y = yAxis.clone().applyQuaternion(q);
      return new T.Quaternion().setFromAxisAngle(UP, Math.atan2(y.x, y.z) * -1 + Math.PI + twist).multiply(q);
    }
  };
}

export function buildDice(stage) {
  const g = new T.Group(), A = d10(v => v + '0', '#8e0f1a', '#ffe9bf'), B = d10(String, '#efe4cb', '#2a1408');
  const leather = new T.MeshPhysicalMaterial({ color: 0x3a190d, roughness: .5, clearcoat: .35, side: T.DoubleSide }), V = (...p) => p.map(([x, y]) => new T.Vector2(x, y));
  g.add(mesh(new T.LatheGeometry(V([3.95, 0], [4.0, .5], [4.1, .72], [4.3, .78], [4.5, .7], [4.6, .45], [4.6, 0]), 120), leather));
  for (const [r, y] of [[4.3, .8], [4.62, .1]]) { const m = mesh(new T.TorusGeometry(r, .035, 12, 140), gold, 0, y); m.rotation.x = Math.PI / 2; g.add(m); }
  const inlay = mesh(new T.RingGeometry(3.3, 3.34, 120), coinGold, 0, .012); inlay.rotation.x = -Math.PI / 2; inlay.castShadow = false; g.add(inlay);
  const dice = [[A, -1.5, .1], [B, 1.5, .3]]; g.add(A.m, B.m);
  const rest = (d, v, x, z, tw) => { d.m.quaternion.copy(d.face(v, tw)); d.m.position.set(x, 0, z); d.ground(); };
  rest(A, 7, -1.5, .1, .12); rest(B, 7, 1.5, .3, -.16);

  async function roll(n) { // n: 1..100
    const v = [Math.floor(n % 100 / 10), n % 10], t = RM ? 200 : 1750;
    if (!RM) sfx.shake();
    await Promise.all(dice.map(([d, x, z], i) => {
      const goal = d.face(v[i], (Math.random() - .5) * .5), ax = new T.Vector3(-1, (Math.random() - .5) * .7, (Math.random() - .5) * .9).normalize(), q = new T.Quaternion(), spin = 17 + Math.random() * 5;
      const gx = x + (Math.random() - .5) * .5, gz = z + (Math.random() - .5) * .8, sx = gx * .4 + (Math.random() - .5), B = [0, .3, .56, .76, .9]; let hit = 0;
      return stage.run(t + i * 160, k => {
        const e = 1 - (1 - k) ** 2.1;
        d.m.quaternion.copy(q.setFromAxisAngle(ax, -spin * (1 - e))).multiply(goal);
        d.m.position.x = sx + (gx - sx) * e; d.m.position.z = 7.5 + (gz - 7.5) * e;
        let h = 0; for (let b = 0; b < 4; b++) if (k >= B[b] && k < B[b + 1]) { const u = (k - B[b]) / (B[b + 1] - B[b]); h = b ? 4 * u * (1 - u) * [0, .95, .38, .1][b] : 2.6 * (1 - u * u); if (b > hit) { hit = b; if (!RM) { if (b === 1) sfx.roll(); else sfx.knock(.12 / b); } } }
        d.ground(h);
      });
    }));
  }
  stage.register('dice', g, 0x08256e, { x: 0, y: .3, z: .15, pitch: .86, yaw: 0, w: 10, h: 8.5 });
  return { roll, mouth: new T.Vector3(0, .8, -1) };
}
