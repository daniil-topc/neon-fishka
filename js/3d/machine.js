// Игровой автомат: пять настоящих цилиндров с нарисованными символами, рычаг, лампочки, неон.
import { T, mesh, canvasTex, gold, darkGold, ease } from './stage.js';
import { RM, sfx } from '../core.js';

const N = 12, TH = Math.PI * 2 / N, R = N / (Math.PI * 2), CW = 1.2, GAP = .07, PX = 256, WY = 3.05; // N ячеек по окружности
const mod = m => ((m % N) + N) % N;

// прямоугольник со скруглёнными углами (форма или отверстие)
function rr(w, h, r, P = T.Shape) {
  const s = new P(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
const slab = (shape, depth, bevel, mat) => mesh(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 20 }), mat);
const ring = (w, h, r, t, depth, mat = gold) => { const s = rr(w, h, r); s.holes.push(rr(w - t * 2, h - t * 2, Math.max(.02, r - t), T.Path)); return slab(s, depth, .035, mat); };

// символы из SVG-спрайта превращаем в картинки, чтобы нарисовать на барабанах
async function symbols(names) {
  const defs = document.querySelector('.sprite defs').innerHTML, out = {};
  await Promise.all(names.map(async n => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${PX}" height="${PX}"><defs>${defs}</defs>${document.getElementById('s-' + n).innerHTML}</svg>`;
    const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await im.decode(); out[n] = im;
  }));
  return out;
}

export async function buildMachine(stage, names, lines) {
  const img = await symbols(names);
  await document.fonts.load('100px Prata', 'НеонФишка').catch(() => {});
  const g = new T.Group(), body = new T.MeshPhysicalMaterial({ color: 0x4a0a10, metalness: .15, roughness: .38, clearcoat: 1, clearcoatRoughness: .08 });
  const black = new T.MeshStandardMaterial({ color: 0x050404, roughness: .9 });
  const winW = CW * 5 + GAP * 4 + .16, winH = 2.74;

  /* корпус */
  const shell = rr(8, 4.9, .55); const hole = rr(winW, winH, .16, T.Path);
  hole.curves.forEach(c => { for (const k of ['v1', 'v2']) if (c[k]) c[k].y += WY - 2.95; if (c.aY !== undefined) c.aY += WY - 2.95; }); hole.currentPoint.y += WY - 2.95;
  shell.holes.push(hole);
  const b = slab(shell, 3.4, .08, body); b.position.set(0, 2.95, -3.5); g.add(b);
  const add = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };
  add(ring(8.1, 5, .6, .13, .12), 0, 2.95, -.1);
  add(ring(winW + .5, winH + .5, .32, .24, .2), 0, WY, -.06);
  add(slab(rr(8.9, .5, .12), 3.9, .05, new T.MeshStandardMaterial({ color: 0x24060a, roughness: .7 })), 0, .28, -3.75); add(ring(8.95, .54, .14, .07, .06), 0, .28, .17);
  add(mesh(new T.PlaneGeometry(8, 5), black), 0, 3, -3.4);

  /* вывеска: неоновая надпись */
  const arch = (w, h) => { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h * .42); s.bezierCurveTo(w / 2 * .7, h * .55, w / 4, h, 0, h); s.bezierCurveTo(-w / 4, h, -w / 2 * .7, h * .55, -w / 2, h * .42); return s; };
  const top = slab(arch(6.6, 1.55), .9, .05, new T.MeshStandardMaterial({ color: 0x45090f, roughness: .85 })); add(top, 0, 5.42, -1.1);
  const trim = arch(6.7, 1.62), inner = arch(6.4, 1.42); trim.holes.push(new T.Path(inner.getPoints(20).map(p => new T.Vector2(p.x, p.y + .09)))); add(slab(trim, .1, .03, gold), 0, 5.4, -.2);
  const neon = (txt, col) => canvasTex(1536, 384, (c, w, h) => {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '190px Prata, serif'; c.lineJoin = 'round';
    for (const [b, a, lw] of [[70, .8, 16], [34, .9, 10], [14, 1, 7]]) { c.shadowBlur = b; c.shadowColor = c.strokeStyle = col; c.globalAlpha = a; c.lineWidth = lw; c.strokeText(txt, w / 2, h / 2); }
    c.shadowBlur = 0; c.globalAlpha = 1; c.strokeStyle = '#fff3e6'; c.lineWidth = 3.5; c.strokeText(txt, w / 2, h / 2);
  });
  const sign = mesh(new T.PlaneGeometry(5.4, 1.35), new T.MeshBasicMaterial({ map: neon('НеонФишка', '#ff5a36'), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
  sign.castShadow = sign.receiveShadow = false; add(sign, 0, 6.02, -.06);
  [-1.9, 1.9].map(x => add(new T.PointLight(0xff5a36, 4.5, 8), x, 6, 1.7));

  /* лампочки по контуру */
  const pts = rr(7.55, 4.5, .42).getSpacedPoints(44).slice(0, 44), bulbs = new T.InstancedMesh(new T.SphereGeometry(.07, 12, 8), new T.MeshBasicMaterial({ toneMapped: false }), 44), o = new T.Object3D();
  pts.forEach((p, i) => { o.position.set(p.x, p.y + 2.95, .03); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); }); g.add(bulbs);
  const halo = canvasTex(64, 64, c => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(.3, 'rgba(255,255,255,.25)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); });
  const hg = new T.BufferGeometry().setFromPoints(pts.map(p => new T.Vector3(p.x, p.y + 2.95, .12))); hg.setAttribute('color', new T.BufferAttribute(new Float32Array(132), 3));
  g.add(new T.Points(hg, new T.PointsMaterial({ size: .62, map: halo, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })));
  const on = new T.Color(0xffc766), off = new T.Color(0x5a3208), tmp = new T.Color();
  const light = fn => { for (let i = 0; i < 44; i++) { const v = fn(i); bulbs.setColorAt(i, tmp.copy(off).lerp(on, v)); hg.attributes.color.setXYZ(i, v, v * .62, v * .25); } bulbs.instanceColor.needsUpdate = hg.attributes.color.needsUpdate = true; };
  light(i => i % 2 ? .75 : .3);

  /* табло под барабанами */
  const scr = document.createElement('canvas'); scr.width = 1024; scr.height = 128; const sc = scr.getContext('2d'), st = new T.CanvasTexture(scr); st.colorSpace = T.SRGBColorSpace;
  const panel = mesh(new T.PlaneGeometry(4.8, .6), new T.MeshBasicMaterial({ map: st, toneMapped: false })); panel.castShadow = false; add(panel, 0, 1.13, .0); add(ring(4.95, .74, .1, .08, .08), 0, 1.13, -.02);
  function display(txt, hot) {
    sc.fillStyle = '#0c0503'; sc.fillRect(0, 0, 1024, 128); sc.font = '600 66px Onest, sans-serif'; sc.textAlign = 'center'; sc.textBaseline = 'middle';
    sc.fillStyle = sc.shadowColor = hot ? '#ffd27a' : '#e08a3c'; sc.shadowBlur = 22; sc.fillText(txt, 512, 68); sc.shadowBlur = 0; st.needsUpdate = true; stage.dirty();
  }

  /* рычаг */
  const lever = new T.Group(), red = new T.MeshPhysicalMaterial({ color: 0xc01420, roughness: .2, clearcoat: 1 });
  const rod = mesh(new T.CylinderGeometry(.075, .1, 2.1, 20), gold, .3, 1.05, 0), ball = mesh(new T.SphereGeometry(.3, 32, 24), red, .3, 2.25, 0);
  lever.add(rod, ball); lever.position.set(4.35, 2.5, -1.3); g.add(lever);
  const hub = mesh(new T.CylinderGeometry(.42, .5, .55, 32), darkGold, 4.3, 2.5, -1.3); hub.rotation.z = -Math.PI / 2; g.add(hub);

  /* барабаны */
  const drumGeo = (() => { // своя труба: угол 0 смотрит на игрока, текстура идёт по окружности
    const seg = 96, pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i <= seg; i++) for (const x of [0, 1]) { const a = i / seg * Math.PI * 2; pos.push((x - .5) * CW, R * Math.sin(a), R * Math.cos(a)); nor.push(0, Math.sin(a), Math.cos(a)); uv.push(x, i / seg); }
    for (let i = 0; i < seg; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); b.setIndex(idx); return b;
  })();
  const cellH = PX, cellW = Math.round(PX * CW);
  function cell(c, i, s, dim) {
    const y = i * cellH, q = c.createLinearGradient(0, 0, cellW, 0);
    q.addColorStop(0, '#d8cbb0'); q.addColorStop(.5, '#fffaf0'); q.addColorStop(1, '#d8cbb0'); c.fillStyle = q; c.fillRect(0, y, cellW, cellH);
    c.fillStyle = 'rgba(120,80,20,.28)'; c.fillRect(0, y, cellW, 2);
    const z = PX * .8; c.drawImage(img[s], (cellW - z) / 2, y + (cellH - z) / 2, z, z);
    if (dim) { c.fillStyle = 'rgba(20,8,4,.66)'; c.fillRect(0, y, cellW, cellH); }
  }
  const any = () => names[Math.floor(Math.random() * names.length)];
  // смазанная лента: её показываем на большой скорости
  const blur = canvasTex(cellW, cellH * N, c => { for (let i = 0; i < N; i++) cell(c, i, names[i % names.length]); const src = document.createElement('canvas'); src.width = cellW; src.height = cellH * N; src.getContext('2d').drawImage(c.canvas, 0, 0); for (let k = -9; k <= 9; k++) { c.globalAlpha = .16; c.drawImage(src, 0, k * 17); } });
  const drums = Array.from({ length: 5 }, (_, i) => {
    const tex = canvasTex(cellW, cellH * N, () => {}), mat = new T.MeshPhysicalMaterial({ map: tex, roughness: .42, clearcoat: .5, clearcoatRoughness: .25, envMapIntensity: .5 });
    const m = mesh(drumGeo, mat, (i - 2) * (CW + GAP), WY, -R - .22); m.castShadow = false; g.add(m);
    const d = { m, tex, c: tex.image.getContext('2d'), syms: Array.from({ length: N }, any), pos: 0 };
    d.paint = dim => { d.syms.forEach((s, k) => cell(d.c, k, s, dim?.(k))); tex.needsUpdate = true; };
    d.set = p => { d.pos = p; m.rotation.x = -(p + .5) * TH; };
    d.set(0); return d;
  });
  // тень сверху и снизу окна: барабан уходит в глубину
  const shade = mesh(new T.PlaneGeometry(winW, winH), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(4, 256, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(.26, 'rgba(0,0,0,0)'); q.addColorStop(.74, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.8)'); c.fillStyle = q; c.fillRect(0, 0, w, h); }) })); shade.castShadow = shade.receiveShadow = false; add(shade, 0, WY, -.12);

  /* выигрышные линии */
  const lineG = new T.Group(); g.add(lineG);
  const rowY = [1, 0, -1].map(r => WY + r * .93), colX = i => (i - 2) * (CW + GAP);
  function clear() { lineG.clear(); drums.forEach(d => d.dimmed && (d.dimmed = false, d.paint())); }
  function showWins(hits) { // hits: [{ line, n }]
    const keep = drums.map(() => new Set());
    hits.forEach(h => { for (let c = 0; c < h.n; c++) keep[c].add(mod(drums[c].pos + lines[h.line][c] - 1)); });
    drums.forEach((d, i) => { d.dimmed = true; d.paint(k => !keep[i].has(k)); });
    const tubes = hits.map(h => {
      const p = lines[h.line].map((r, c) => new T.Vector3(colX(c), rowY[r], .02)); p.unshift(new T.Vector3(-winW / 2, p[0].y, .02)); p.push(new T.Vector3(winW / 2, p[5].y, .02));
      const path = new T.CurvePath(); for (let i = 1; i < p.length; i++) path.add(new T.LineCurve3(p[i - 1], p[i]));
      const geo = new T.TubeGeometry(path, 120, .035, 8), m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xffb833, toneMapped: false })); geo.setDrawRange(0, 0); lineG.add(m); return geo;
    });
    stage.run(RM ? 0 : 520, k => tubes.forEach(t => t.setDrawRange(0, Math.floor(t.index.count * ease.inOut(k) / 3) * 3)));
    const t0 = performance.now(); if (!RM) stage.run(1800, () => light(i => .5 + .5 * Math.sin((performance.now() - t0) / 90 + i * Math.PI))).then(() => light(i => i % 2 ? .75 : .3));
  }

  // запуск: res[барабан][ряд]; slow = с какого барабана крутить дольше
  async function spin(res, slow, onStop) {
    clear();
    if (!RM) { sfx.lever(); stage.run(620, k => { lever.rotation.x = 1.15 * Math.sin(Math.min(1, k * 1.15) * Math.PI) ** .8 || 0; }).then(() => { lever.rotation.x = 0; }); }
    let live = true; const t0 = performance.now();
    if (!RM) { const chase = now => { light(i => ((i + Math.floor((now - t0) / 70)) % 4 === 0 ? 1 : .15)); if (!live) { stage.ticks.delete(chase); light(i => i % 2 ? .75 : .3); } }; stage.add(chase); }
    let lastTick = 0;
    await Promise.all(drums.map((d, i) => {
      const from = mod(d.pos), dur = RM ? 250 : 1050 + i * 330 + (i >= slow ? (i - slow + 1) * 650 : 0), cells = RM ? 6 : 6 + 12 * (2 + i + (i >= slow ? i - slow + 1 : 0));
      // результат рисуем на задней стороне, пока её не видно
      const to = mod(from - cells); for (let r = 0; r < 3; r++) d.syms[mod(to + r - 1)] = res[i][r];
      for (let k = 2; k < 5; k++) { d.syms[mod(to - k)] = any(); }
      d.paint();
      // разгон, ровный ход, посадка с лёгким перелётом
      const A = .16, B = Math.min(.45, 430 / dur), c1 = 1.15, c3 = c1 + 1, v = 1 / (A / 2 + (1 - A - B) + B / (c1 + 3));
      const at = k => { if (k < A) return v * k * k / (2 * A); const u = v * (A / 2 + Math.min(k, 1 - B) - A); if (k <= 1 - B) return u; const q = (k - 1 + B) / B; return u + v * B / (c1 + 3) * (1 + c3 * (q - 1) ** 3 + c1 * (q - 1) ** 2); };
      return stage.run(dur, k => {
        d.set(from - cells * at(k));
        const fast = !RM && k > A * .8 && k < 1 - B; const map = fast ? blur : d.tex; if (d.m.material.map !== map) d.m.material.map = map;
        const t = performance.now(); if (fast && t - lastTick > 75) { lastTick = t; sfx.tick(.02); }
      }).then(() => { d.set(to); d.m.material.map = d.tex; sfx.stop(); onStop?.(i); });
    }));
    live = false; stage.dirty();
  }
  drums.forEach(d => d.paint()); display('СТАВКА И РЫЧАГ');
  stage.register('slots', g, 0x3a060c, { x: .25, y: 3.45, z: -.4, pitch: .07, yaw: 0, w: 9.6, h: 7.3 });
  return { spin, showWins, clear, display, lever: [ball, rod], mouth: new T.Vector3(0, 1.4, .6) };
}
