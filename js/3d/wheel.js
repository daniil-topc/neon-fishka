// Колесо рулетки: деревянная чаша, вращающийся ротор с лунками и шарик.
import { T, mesh, canvasTex, gold, ease } from './stage.js';
import { RM, sfx } from '../core.js';

export function buildWheel(stage, order, colorOf) {
  const g = new T.Group(), SEG = Math.PI * 2 / 37, V = (...p) => p.map(([x, y]) => new T.Vector2(x, y));
  const wood = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#4a2110'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) { c.strokeStyle = `rgba(${i % 2 ? '20,6,2' : '150,75,35'},${Math.random() * .22})`; c.lineWidth = 1 + Math.random() * 3; const y = Math.random() * h; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * .3, y + 14, w * .6, y - 14, w, y); c.stroke(); }
  }); wood.wrapS = wood.wrapT = T.RepeatWrapping; wood.repeat.set(4, 1);
  const woodM = new T.MeshPhysicalMaterial({ map: wood, roughness: .5, clearcoat: .7, clearcoatRoughness: .22, side: T.DoubleSide });
  g.add(mesh(new T.LatheGeometry(V([3.25, 0], [3.42, .2], [3.45, .78], [3.38, .9], [3.2, .92], [3.1, .82], [2.9, .74], [2.45, .44], [2.24, .38], [2.24, .1]), 128), woodM));
  const hoop = (r, t, y) => { const m = mesh(new T.TorusGeometry(r, t, 14, 140), gold, 0, y); m.rotation.x = Math.PI / 2; g.add(m); };
  hoop(3.3, .05, .93); hoop(3.46, .035, .3); hoop(2.24, .03, .4);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .2, m = mesh(new T.OctahedronGeometry(.1), gold, Math.cos(a) * 2.66, .62, Math.sin(a) * 2.66); m.scale.set(i % 2 ? 2 : .8, .7, i % 2 ? .8 : 2); m.rotation.y = -a; g.add(m); }

  /* ротор: кольцо чисел и лунки рисуем одной текстурой «вид сверху» */
  const rotor = new T.Group(); g.add(rotor);
  const RT = 2.2, S = 2048, k = S / 2 / RT, COL = { red: '#b3141f', black: '#0d0c0d', green: '#0c7a45' };
  const face = canvasTex(S, S, c => {
    c.translate(S / 2, S / 2); c.textAlign = 'center'; c.textBaseline = 'middle';
    order.forEach((n, i) => {
      const a = i * SEG; c.fillStyle = COL[colorOf(n)]; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, S / 2, a - SEG / 2, a + SEG / 2); c.fill();
      c.strokeStyle = '#d9a94e'; c.lineWidth = 4; c.stroke();
      c.save(); c.rotate(a + Math.PI / 2); c.fillStyle = '#fff8ea'; c.font = '700 84px Onest, sans-serif'; c.fillText(n, 0, -1.97 * k); c.restore();
    });
    for (const r of [1.77]) { c.strokeStyle = '#d9a94e'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, r * k, 0, 7); c.stroke(); }
  });
  const top = new T.LatheGeometry(V([1.33, .34], [1.36, .2], [1.72, .2], [1.77, .35], [2.2, .39]), 222), p = top.attributes.position;
  for (let i = 0; i < p.count; i++) top.attributes.uv.setXY(i, .5 + p.getX(i) / RT / 2, .5 - p.getZ(i) / RT / 2);
  rotor.add(mesh(top, new T.MeshPhysicalMaterial({ map: face, roughness: .35, clearcoat: .8, clearcoatRoughness: .12, side: T.DoubleSide })));
  const fret = new T.InstancedMesh(new T.BoxGeometry(.4, .17, .022), gold, 37), o = new T.Object3D(); fret.castShadow = true;
  for (let i = 0; i < 37; i++) { const a = (i + .5) * SEG; o.position.set(Math.cos(a) * 1.55, .27, Math.sin(a) * 1.55); o.rotation.y = -a; o.updateMatrix(); fret.setMatrixAt(i, o.matrix); } rotor.add(fret);
  rotor.add(mesh(new T.LatheGeometry(V([1.35, .34], [1.1, .4], [.5, .62], [0, .68]), 96), woodM));
  rotor.add(mesh(new T.LatheGeometry(V([.5, .6], [.46, .7], [.24, .76], [.16, .95], [.24, 1.06], [.2, 1.18], [.09, 1.24], [.13, 1.36], [0, 1.46]), 48), gold));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, arm = mesh(new T.CylinderGeometry(.04, .055, .66, 14), gold, Math.cos(a) * .42, 1.06, Math.sin(a) * .42); arm.rotation.set(0, -a, Math.PI / 2, 'YXZ'); rotor.add(arm, mesh(new T.SphereGeometry(.09, 20, 14), gold, Math.cos(a) * .76, 1.06, Math.sin(a) * .76)); }

  const ball = mesh(new T.SphereGeometry(.105, 28, 20), new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .15, clearcoat: 1 })); g.add(ball);
  const surf = r => r > 2.9 ? .74 + (r - 2.9) * .4 : r > 2.24 ? .4 + (r - 2.24) * .51 : r > 1.77 ? .36 : .2;
  const place = (a, r, hop = 0) => ball.position.set(Math.cos(a) * r, surf(r) + .1 + hop, Math.sin(a) * r);
  let phi = -Math.PI / 2; rotor.rotation.y = -phi; place(phi, 1.55);

  let coast = 0;
  async function spin(n) {
    const pa = order.indexOf(n) * SEG, T0 = RM ? 300 : 6200, turns = RM ? 0 : 1.9, TR = 3.0;
    stage.ticks.delete(coast);
    const start = phi, track = .66, drop = .78; let lastK = 0, clack = 0, near = null;
    // ротор по часовой; шарик против часовой относительно ротора и в конце совпадает с лункой
    await stage.run(T0, q => {
      phi = start + Math.PI * 2 * turns * (1 - (1 - q) ** 1.6);
      const rel = -Math.PI * 2 * 11 * (1 - q) ** 2.3, a = phi + pa + rel;
      let r, hop = 0;
      if (q < track) r = TR; else if (q < drop) { const u = (q - track) / (drop - track); r = TR + (1.62 - TR) * u * u; hop = Math.abs(Math.sin(u * Math.PI * 2)) * .1 * u; }
      else { const u = (q - drop) / (1 - drop); r = 1.55 + .2 * (1 - u) ** 2 * Math.sin(u * 14); hop = Math.abs(Math.sin(u * Math.PI * 4.5)) * .42 * (1 - u) ** 2; }
      if (q >= 1) { r = 1.55; hop = 0; }
      place(a, r, hop); rotor.rotation.y = -phi;
      // щелчки: на треке редко и глуше, в лунках звонко
      if (!RM) { const pk = Math.floor(rel / SEG); clack += q - lastK; if (q < drop ? clack > .016 : pk !== near) { near = pk; clack = 0; if (q < .97) sfx.knock(q < drop ? .03 : .11); } } lastK = q;
    });
    // ротор плавно докатывается вместе с шариком
    let w = RM ? 0 : .5; coast = (_, dt) => { w *= 1 - dt * .9; phi += w * dt; rotor.rotation.y = -phi; place(phi + pa, 1.55); if (w < .01) stage.ticks.delete(coast); }; stage.add(coast);
  }
  stage.register('roulette', g, 0x034a34, { x: 0, y: .35, z: 0, pitch: .78, yaw: 0, w: 7.1, h: 6.3 });
  return { spin, close: { pitch: 1.02, w: 6.2, h: 6.2, full: 1 }, mouth: new T.Vector3(0, 1.2, 1.5) };
}
