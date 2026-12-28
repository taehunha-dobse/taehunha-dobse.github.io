// 공 마흔다섯 개. 서로 밀치고 쌓이고, 바람이 불면 날아다닌다.
const HUE = ['#ffc83d', '#5cc3f5', '#ff8279', '#b9bfcc', '#a8da52'];
export const hue = (n) => HUE[Math.min(4, Math.floor((n - 1) / 10))];
const STEP = 1 / 120;

export class Drum {
  constructor(cv) {
    this.cv = cv; this.cx = cv.getContext('2d');
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.balls = Array.from({ length: 45 }, (_, i) => ({ n: i + 1, a: Math.random() * 6.3 }));
    this.fly = []; this.wind = false; this.roof = 0; this.quiet = 0;
    new ResizeObserver(() => this.size()).observe(cv);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
  }
  size(force) {
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    if (!W || !H || (!force && W === this.W && H === this.H)) return;
    const first = !this.W, dy = H - (this.H || H), sx = W / (this.W || W);
    this.W = W; this.H = H; this.r = Math.max(12, Math.min(28, Math.sqrt(W * (H - (this.roof || 90)) * (this.roof ? .0035 : .0042)))); // 자리가 넓으면 공도 커진다
    const d = this.d = Math.min(3, devicePixelRatio || 1);
    this.cv.width = W * d; this.cv.height = H * d;
    for (const b of this.balls) b.img = this.paint(b.n);
    if (first) this.pour(); else for (const b of this.balls) { b.x *= sx; b.px = b.x; b.y += dy; b.py = b.y; }
    this.still ? this.settle() : this.wake();
  }
  paint(n) {
    const r = this.r, d = this.d, c = document.createElement('canvas'), s = Math.ceil(2 * r * d) + 2, x = c.getContext('2d');
    c.width = c.height = s; x.translate(s / 2, s / 2); x.scale(d, d);
    x.fillStyle = hue(n); x.beginPath(); x.arc(0, 0, r - .4, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, r * .62, 0, 7); x.fill();
    x.fillStyle = '#10202b'; x.font = `700 ${r * .82}px -apple-system, "Segoe UI", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(n, 0, r * .05);
    if (n === 6 || n === 9) x.fillRect(-r * .2, r * .4, r * .4, r * .07); // 거꾸로 굴러도 6과 9를 가린다
    return c;
  }
  pour() { // 위에서 쏟아 붓는다
    const { W, r } = this, col = Math.floor((W - 2 * r) / (2.2 * r)), mix = [...this.balls].sort(() => Math.random() - .5);
    mix.forEach((b, i) => {
      b.out = false; b.x = r + (i % col + .5) * (W - 2 * r) / col + (Math.random() - .5) * r; b.y = -r - Math.floor(i / col) * 2.6 * r - Math.random() * r;
      b.px = b.x; b.py = b.y - 2;
    });
    this.open = true;
  }
  reset() { this.fly = []; const gone = this.balls.filter((b) => b.out); gone.forEach((b, i) => { b.out = false; b.x = b.px = this.r * 2 + Math.random() * (this.W - 4 * this.r); b.y = b.py = -this.r * (1 + 2.4 * i); }); if (gone.length) this.open = true; this.wind = false; this.still ? this.settle() : this.wake(); }
  stir(on) { this.wind = on && !this.still; if (!this.still) this.wake(); }
  poke(x, y, f = 1) {
    if (this.still) return;
    for (const b of this.balls) { const dx = b.x - x, dy = b.y - y, q = Math.max(0, 1 - Math.hypot(dx, dy) / (this.r * 7)); b.px -= dx / this.r * q * .9 * f; b.py += (2.2 + Math.random() * 2.6) * q * f; }
    this.wake();
  }
  jump() { for (let i = 0; i < 5; i++) setTimeout(() => this.poke(this.W * (.1 + .2 * i), this.H, 1.7), i * 90); }
  take(n, tx, ty, tr, done) { // 공 하나를 (tx, ty) 자리로 뽑아 올린다
    const b = this.balls[n - 1];
    if (this.still || !this.W) { b.out = true; this.draw(); done(); return; }
    b.out = true; this.fly.push({ b, x: b.x, y: b.y, a: b.a % 6.283, tx, ty, tr, t: 0, done }); this.wake();
  }
  wake() { this.quiet = 0; if (this.on || !this.W || this.still) return; this.on = true; this.last = performance.now(); requestAnimationFrame((t) => this.frame(t)); }
  settle() { for (let i = 0; i < 700; i++) this.step(); this.draw(); }
  frame(t) {
    if (document.hidden) { this.on = false; return; }
    let dt = Math.min(.034, Math.max(0, (t - this.last) / 1000)); this.last = t; this.acc = (this.acc || 0) + dt;
    let v = 0;
    while (this.acc >= STEP) { v = this.step(); this.acc -= STEP; }
    const land = [];
    for (const f of this.fly) { f.t += dt / .62; if (f.t >= 1) land.push(f); }
    this.fly = this.fly.filter((f) => f.t < 1);
    this.draw();
    for (const f of land) f.done();
    this.quiet = v < .05 && !this.wind && !this.fly.length ? this.quiet + 1 : 0;
    if (this.quiet > 30) { this.on = false; return; }
    requestAnimationFrame((q) => this.frame(q));
  }
  step() {
    const { W, H, r, balls } = this, g = (this.wind ? 700 : 1500) * STEP * STEP, now = performance.now() / 1000;
    let top = 0, above = false;
    for (const b of balls) {
      if (b.out) continue;
      let vx = (b.x - b.px) * .996, vy = (b.y - b.py) * .996;
      if (this.wind) { // 바닥에서 올라오는 바람과 도는 바람
        const k = b.y / H;
        vy -= (k > .55 ? .09 + Math.random() * .12 : 0); vx += Math.sin(now * 1.7 + b.y / 40 + b.n) * .022 + (Math.random() - .5) * .05;
      }
      const s = Math.hypot(vx, vy), m = r * .45; if (s > m) { vx *= m / s; vy *= m / s; }
      b.px = b.x; b.py = b.y; b.x += vx; b.y += vy + g;
    }
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < 45; i++) {
        const p = balls[i]; if (p.out) continue;
        for (let j = i + 1; j < 45; j++) {
          const q = balls[j]; if (q.out) continue;
          const dx = q.x - p.x; if (dx > 2 * r || dx < -2 * r) continue;
          const dy = q.y - p.y, e = dx * dx + dy * dy;
          if (e >= 4 * r * r || e === 0) continue;
          const l = Math.sqrt(e), k = (2 * r - l) / l * .5 * .9; p.x -= dx * k; p.y -= dy * k; q.x += dx * k; q.y += dy * k;
        }
      }
      for (const b of balls) {
        if (b.out) continue;
        if (b.x < r) b.x = r; else if (b.x > W - r) b.x = W - r;
        if (b.y > H - r) { b.y = H - r; b.px += (b.x - b.px) * .02; }
        if (!this.open && b.y < this.roof + r) b.y = this.roof + r;
      }
    }
    for (const b of balls) { if (b.out) continue; if (b.y < this.roof + r) above = true; b.a += (b.x - b.px) / r; top = Math.max(top, Math.abs(b.x - b.px) + Math.abs(b.y - b.py)); }
    if (this.open && !above) this.open = false;
    return top;
  }
  draw() {
    const { cx, d, W, H, r } = this; cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, W, H);
    const put = (b, x, y, a, s) => { const c = Math.cos(a) * s, n = Math.sin(a) * s, q = b.img.width / d; cx.setTransform(c * d, n * d, -n * d, c * d, x * d, y * d); cx.drawImage(b.img, -q / 2, -q / 2, q, q); };
    for (const b of this.balls) if (!b.out) put(b, b.x, b.y, b.a, 1);
    for (const f of this.fly) {
      const t = f.t, e = 1 - (1 - t) ** 3, u = 1 - e, mx = (f.x + f.tx) / 2 + (f.x < W / 2 ? 40 : -40), my = Math.min(f.y, f.ty) - 10;
      put(f.b, u * u * f.x + 2 * u * e * mx + e * e * f.tx, u * u * f.y + 2 * u * e * my + e * e * f.ty, f.a * u, 1 + (f.tr / r - 1) * e);
    }
    cx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
