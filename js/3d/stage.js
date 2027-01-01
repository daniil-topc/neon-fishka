// Общая 3D-сцена: один холст на все игры. Свет, стол, камера, монеты и цикл отрисовки.
import * as T from '../vendor/three.js';
import { RM } from '../core.js';

export { T };
export const canvasTex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
};
export const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m;
};
// общие материалы
export const gold = new T.MeshStandardMaterial({ color: 0xe0aa4c, metalness: 1, roughness: .24 });
export const coinGold = new T.MeshStandardMaterial({ color: 0xf2b948, metalness: .7, roughness: .34, emissive: 0x8a5410, emissiveIntensity: .55 }); // светлее: лежащая монета не чернеет
export const darkGold = new T.MeshStandardMaterial({ color: 0x9a6a24, metalness: 1, roughness: .4 });

export const ease = { out: k => 1 - (1 - k) ** 3, inOut: k => k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2 };

export class Stage {
  constructor(canvas, view) {
    this.canvas = canvas; this.view = view;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    const s = this.scene = new T.Scene(); s.background = new T.Color(0x070506); s.fog = new T.Fog(0x070506, 26, 60);
    this.cam = new T.PerspectiveCamera(32, 1, .1, 120);
    this.environment(); this.lights(); this.table(); this.coins();
    this.games = {}; this.ticks = new Set(); this.pose = null; this.mx = this.my = this.px = this.py = 0;
    this.frame = this.frame.bind(this); this.queued = false; this.last = 0;
    new ResizeObserver(() => this.dirty()).observe(canvas);
    new ResizeObserver(() => this.dirty()).observe(view);
    // камера чуть следует за мышью: сцена ощущается объёмной
    if (!RM && matchMedia('(hover:hover) and (pointer:fine)').matches) addEventListener('pointermove', e => {
      this.mx = e.clientX / innerWidth - .5; this.my = e.clientY / innerHeight - .5; this.dirty();
    }, { passive: true });
  }
  // «комната» из светящихся панелей: её отражают золото и лак
  environment() {
    const room = new T.Scene(), box = new T.BoxGeometry();
    room.add(new T.Mesh(new T.SphereGeometry(20), new T.MeshBasicMaterial({ color: 0x0d0907, side: T.BackSide })));
    for (const [c, i, x, y, z, w, h, d] of [
      [0xffe2b0, 14, 0, 9, 2, 8, .2, 3], [0xffc98a, 8, -9, 4, 3, .2, 5, 2], [0xffd9a8, 7, 9, 3, 4, .2, 6, 1.4],
      [0xff6a4a, 3, 0, 2, -9, 9, 1, .2], [0xfff0d8, 5, 3, 6, 9, 5, .6, .2], [0xffe6c0, 4, -5, 1, 9, .5, 5, .2]]) {
      const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) }));
      m.position.set(x, y, z); m.scale.set(w, h, d); room.add(m);
    }
    const p = new T.PMREMGenerator(this.r); this.scene.environment = p.fromScene(room, .03).texture; this.scene.environmentIntensity = .75; p.dispose();
  }
  lights() {
    const k = this.key = new T.SpotLight(0xffe0b0, 900, 60, .62, .75, 2);
    k.position.set(-4, 15, 9); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.radius = 5; k.shadow.bias = -.0004; k.shadow.normalBias = .03;
    k.shadow.camera.near = 4; k.shadow.camera.far = 32;
    const rim = new T.PointLight(0xff8a50, 60, 30); rim.position.set(7, 6, -6);
    this.scene.add(k, k.target, rim);
  }
  table() {
    const tex = canvasTex(512, 512, (g, w, h) => {
      const d = g.createImageData(w, h);
      for (let i = 0; i < d.data.length; i += 4) { const v = 178 + Math.random() * 77; d.data.set([v, v, v, 255], i); }
      g.putImageData(d, 0, 0);
      g.globalAlpha = .18; g.lineWidth = 1;
      for (let i = 0; i < 2600; i++) { // ворсинки
        g.strokeStyle = i % 2 ? '#fff' : '#555'; const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 7;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); g.stroke();
      }
    });
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(16, 16);
    this.felt = new T.MeshStandardMaterial({ color: 0x0b3d28, map: tex, bumpMap: tex, bumpScale: .6, roughness: 1, envMapIntensity: .25 });
    const t = mesh(new T.PlaneGeometry(90, 90), this.felt); t.rotation.x = -Math.PI / 2; t.castShadow = false; this.scene.add(t);
  }
  /* ----- монеты: летят по дуге, отскакивают от стола ----- */
  coins() {
    const N = 140, m = this.coinMesh = new T.InstancedMesh(new T.CylinderGeometry(.2, .2, .05, 24), coinGold, N);
    m.castShadow = true; m.frustumCulled = false; m.count = 0; this.scene.add(m); this.coinList = [];
  }
  burst(from, n) {
    if (RM) return;
    const o = new T.Object3D(), G = -15;
    this.coinList = Array.from({ length: Math.min(140, n) }, () => ({
      p: from.clone().add(new T.Vector3((Math.random() - .5) * 2.4, 0, 0)), t: -Math.random() * .7,
      v: new T.Vector3((Math.random() - .5) * 7, 4 + Math.random() * 6, 3 + Math.random() * 5), a: Math.random() * 6, b: Math.random() * 6, w: 6 + Math.random() * 12
    }));
    const t0 = performance.now(); this.coinMesh.count = this.coinList.length;
    const tick = (now, dt) => {
      const age = (now - t0) / 1000, out = Math.min(1, Math.max(0, (4.6 - age) / .5));
      this.coinList.forEach((c, i) => {
        c.t += dt;
        if (c.t > 0) {
          c.v.y += G * dt; c.p.addScaledVector(c.v, dt); c.a += c.w * dt;
          if (c.p.y < .04) { c.p.y = .04; if (c.v.y < -1.2) { c.v.y *= -.34; c.v.x *= .6; c.v.z *= .6; c.w *= .5; } else { c.v.set(0, 0, 0); c.w = 0; c.a = Math.round(c.a / Math.PI) * Math.PI; } }
        }
        o.position.copy(c.p); o.rotation.set(c.a, c.b, 0); o.scale.setScalar(c.t > 0 ? out : 0); o.updateMatrix(); this.coinMesh.setMatrixAt(i, o.matrix);
      });
      this.coinMesh.instanceMatrix.needsUpdate = true;
      if (out <= 0) { this.coinMesh.count = 0; this.ticks.delete(tick); }
    };
    if (this.burstTick) this.ticks.delete(this.burstTick);
    this.burstTick = tick; this.add(tick);
  }
  /* ----- игры и камера ----- */
  register(id, group, felt, shot) { group.visible = false; this.scene.add(group); this.games[id] = { group, felt: new T.Color(felt), shot }; }
  show(id) {
    for (const k in this.games) this.games[k].group.visible = k === id;
    this.cur = this.games[id]; this.felt.color.copy(this.cur.felt); this.coinMesh.count = 0; this.coinList = [];
    if (this.burstTick) this.ticks.delete(this.burstTick);
    this.full = 0; this.pose = { ...this.cur.shot }; this.dirty();
  }
  // перелёт камеры: shot = { x,y,z (куда смотрим), pitch, w, h (что должно влезть), full (0: в окне, 1: во весь экран) }
  fly(shot, ms = 900) {
    const a = { ...this.pose }, b = { full: 0, ...this.cur.shot, ...shot };
    if (RM) { this.pose = b; this.dirty(); return Promise.resolve(); }
    const id = this.flyId = {};
    return this.run(ms, k => { if (this.flyId !== id) return; for (const p in b) this.pose[p] = (a[p] ?? 0) + (b[p] - (a[p] ?? 0)) * ease.inOut(k); });
  }
  frameCamera() {
    const c = this.canvas, W = c.clientWidth, H = c.clientHeight; if (!W || !H) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.W !== W || this.H !== H || this.dpr !== dpr) { this.W = W; this.H = H; this.dpr = dpr; this.r.setPixelRatio(dpr); this.r.setSize(W, H, false); }
    const cr = c.getBoundingClientRect(), vr = this.view.getBoundingClientRect(), gr = this.view.parentElement.getBoundingClientRect(), s = this.pose, f = s.full || 0, mix = (a, b) => a + (b - a) * f;
    // прямоугольник, где должен поместиться предмет
    const w = mix(vr.width, gr.width), h = mix(vr.height, H), cx = mix(vr.left - cr.left + vr.width / 2, gr.left - cr.left + gr.width / 2), cy = mix(vr.top - cr.top + vr.height / 2, H / 2);
    const tan = Math.tan(this.cam.fov * Math.PI / 360), d = Math.max(s.h / (2 * tan) * H / Math.max(80, h), s.w / (2 * tan) * H / Math.max(80, w));
    this.px += (this.mx - this.px) * .08; this.py += (this.my - this.py) * .08;
    const yaw = (s.yaw || 0) + this.px * .22, pitch = s.pitch + this.py * .08;
    this.cam.aspect = W / H;
    this.cam.position.set(s.x + d * Math.cos(pitch) * Math.sin(yaw), s.y + d * Math.sin(pitch), s.z + d * Math.cos(pitch) * Math.cos(yaw));
    this.cam.lookAt(s.x, s.y, s.z);
    this.cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    this.scene.fog.near = d + 8; this.scene.fog.far = d + 34;
  }
  /* ----- цикл: рисуем, только когда что-то движется ----- */
  add(tick) { this.ticks.add(tick); this.dirty(); }
  dirty() { if (!this.queued) { this.queued = true; requestAnimationFrame(this.frame); } }
  frame(now) {
    this.queued = false;
    const dt = Math.min(.05, (now - this.last) / 1000 || .016); this.last = now;
    for (const t of [...this.ticks]) t(now, dt);
    if (this.cur) { this.frameCamera(); this.r.render(this.scene, this.cam); }
    if (this.ticks.size || Math.abs(this.mx - this.px) + Math.abs(this.my - this.py) > .002) this.dirty();
  }
  // анимация на ms миллисекунд: cb получает долю 0..1
  run(ms, cb) {
    return new Promise(res => {
      let t0 = 0;
      const tick = now => { t0 ||= now; const k = ms ? Math.min(1, (now - t0) / ms) : 1; cb(k, now - t0); if (k >= 1) { this.ticks.delete(tick); res(); } };
      this.add(tick);
    });
  }
  hit(e, objs) { // по какому предмету кликнули
    const r = this.canvas.getBoundingClientRect(), ray = this.ray ||= new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam);
    return ray.intersectObjects(objs, true)[0];
  }
}
