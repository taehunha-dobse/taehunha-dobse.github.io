/* dobse.com — what the page does. The two 3D scenes live in tower.js and city.js, the concrete models in model.js. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => Array.from(r.querySelectorAll(s));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = window.matchMedia('(max-width: 860px)'), upright = window.matchMedia('(max-width: 860px) and (orientation: portrait)');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const r1 = v => Math.round(v * 10) / 10;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svgEl = (tag, attrs, parent, text) => {
    const n = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  };
  const css = (n, k, v) => { if (n['_' + k] !== v) { n['_' + k] = v; n.style[k] = v; } };
  const fillRange = i => i.style.setProperty('--f', (i.value - i.min) / (i.max - i.min) * 100 + '%');

  /* ---------- language ---------- */
  const TITLES = { ko: 'dobse — 초고층 건물 시공 중 변위 관리', en: 'dobse — Construction-stage displacement management for supertall buildings' };
  const hooks = [];
  let lang = 'ko';
  const tr = (ko, en) => (lang === 'ko' ? ko : en), li = () => (lang === 'ko' ? 0 : 1);
  const pickLang = () => {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'ko' || q === 'en') return q;
    try { const s = localStorage.getItem('dobse.lang'); if (s === 'ko' || s === 'en') return s; } catch (e) { /* storage blocked */ }
    return /^ko/i.test(navigator.language || '') ? 'ko' : 'en';
  };
  const setLang = (l, save) => {
    lang = root.dataset.lang = root.lang = l;
    doc.title = TITLES[l];
    const b = $('#lang');
    b.textContent = l === 'ko' ? 'EN' : 'KO';
    b.setAttribute('aria-label', l === 'ko' ? 'View in English' : '한국어로 보기');
    if (save) { try { localStorage.setItem('dobse.lang', l); } catch (e) { /* ignore */ } }
    hooks.forEach(fn => fn());
  };

  /* ---------- top bar ---------- */
  let stageTone = 'dark', retone = () => {};
  function header() {
    const bar = $('#bar'), burger = $('#burger'), secs = $$('main [data-tone]');
    const close = () => { bar.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); };
    retone = () => {
      const y = bar.offsetHeight / 2;
      let t = stageTone;
      for (const s of secs) { const r = s.getBoundingClientRect(); if (r.top <= y && r.bottom > y) { t = s.dataset.tone; break; } }
      if (bar.dataset.tone !== t) bar.dataset.tone = t;
    };
    let due = false;
    const later = () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; retone(); }); } };
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    retone();
    burger.addEventListener('click', () => burger.setAttribute('aria-expanded', String(bar.classList.toggle('open'))));
    doc.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('#lang').addEventListener('click', () => setLang(lang === 'ko' ? 'en' : 'ko', true));
    // sections are far apart: cross-fade to them instead of racing through the whole page
    doc.addEventListener('click', e => {
      const a = e.target.closest('a[href^="#"]'), to = a && doc.getElementById(a.getAttribute('href').slice(1));
      if (!to || a.hasAttribute('data-mail') || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      const go = () => {
        close();
        if (to.id === 'top') window.scrollTo(0, 0); else to.scrollIntoView();
        to.setAttribute('tabindex', '-1'); to.focus({ preventScroll: true });
        retone();
      };
      try { history.pushState(null, '', to.id === 'top' ? location.pathname + location.search : '#' + to.id); } catch (x) { /* opened as a file */ }
      if (doc.startViewTransition && !reduce) doc.startViewTransition(go); else go();
    });
  }

  /* ---------- opening: the scroll position drives one tower through the day ---------- */
  function stage() {
    const sec = $('#top'), view = $('#stage-view'), canvas = $('#tower'), beats = $$('.beat'), ins = beats.map(b => $('.beat__in', b)), texts = beats.map(b => $('.beat__text', b));
    const dim = $('.stage__dim'), dayV = $('.stage__day'), note = $('#stage-note'), replay = $('#replay'), marks = $('#marks');
    const mk = { line: $('#mk-line'), a: $('#mk-a'), b: $('#mk-b'), lean: $('#mk-lean'), drop: $('#mk-drop'), fl: $('#mk-floor') };
    const HOLD = [[0, .08], [.92, 1.1], [1.92, 2.06], [2.9, 3.05]];     // scene position while each text is pinned
    let pts = [], vh = 1;
    const measure = () => {
      pts = [];
      if (upright.matches) {       // phones: the picture stays on top and the words pass below it
        const room = window.innerHeight - view.offsetHeight;
        beats.forEach((b, i) => pts.push([b.offsetTop - (i ? room * .42 : 0), HOLD[i][0]], [b.offsetTop + texts[i].offsetHeight * (i ? .5 : .3), HOLD[i][1]]));
        return;
      }
      vh = ins[0].offsetHeight;
      beats.forEach((b, i) => pts.push([b.offsetTop, HOLD[i][0]], [b.offsetTop + Math.max(1, b.offsetHeight - vh), HOLD[i][1]]));
    };
    const goal = () => {
      const y = window.scrollY - sec.offsetTop;
      if (y <= pts[0][0]) return 0;
      for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) return mix(pts[i - 1][1], pts[i][1], (y - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
      return pts[pts.length - 1][1];
    };
    const fades = () => {
      if (upright.matches) { texts.forEach(t => { css(t, 'opacity', '1'); css(t, 'visibility', 'visible'); }); return; }
      const y = window.scrollY - sec.offsetTop;
      texts.forEach((t, i) => {
        const a = pts[2 * i][0], b = pts[2 * i + 1][0];
        const d = y < a ? (a - y) / vh : y > b && i < texts.length - 1 ? (y - b) / vh : 0;
        css(t, 'opacity', String(r1((1 - ramp(.06, .46, d)) * 100) / 100));
        css(t, 'visibility', d > .5 ? 'hidden' : 'visible');
      });
    };
    let q = 0;
    const veil = () => {
      css(dim, 'opacity', String(1 - ramp(2.2, 2.6, q)));
      css(dayV, 'opacity', String(ramp(2.25, 2.72, q)));
      css(note, 'opacity', String(1 - ramp(2.12, 2.3, q)));
      const t = q > 2.46 ? 'day' : 'dark';
      if (t !== stageTone) { stageTone = t; sec.classList.toggle('is-day', t === 'day'); retone(); }
    };
    measure(); fades();
    if (reduce) replay.hidden = true;

    let T = null;
    const plain = () => {       // no WebGL: a still picture and the same four texts
      root.classList.remove('gl'); root.classList.add('no-gl');
      if ($('.stage__still')) return;
      const im = doc.createElement('img');
      im.className = 'stage__still'; im.alt = ''; im.src = 'assets/stage.jpg';
      view.insertBefore(im, dim);
      replay.hidden = true;
    };
    const RISE0 = .16, SECS = 13;
    let rise = reduce ? 1 : RISE0, on = false, raf = 0, last = 0, clock = 12, px = 0, py = 0, tx = 0, ty = 0, odd = false, n = 0, sum = 0;

    /* what the opening shows while the tower goes up: how far the top leans and how much lower it ends up */
    const steps = (s, v) => mix(mix(mix(v[0], v[1], ramp(19.5, 22, s)), v[2], ramp(36.5, 39, s)), v[3], ramp(49.5, 52, s));
    const drawMarks = st => {
      const k = 1 - ramp(.09, .24, q);
      css(marks, 'opacity', String(r1(k * 100) / 100));
      if (k <= 0) return;
      const s = st.s, z1 = steps(s, [6.2, 6.2, 4.4, 2.8]), D = [6.83, s, z1 - .89], A = T.bend(D, st), d = T.project(D), a = T.project(A), c = T.project([A[0], D[1], D[2]]);
      const w = c[0] - d[0], h = a[1] - c[1], put = (e, x, y, o, how) => { e.style.transform = `translate(${r1(x)}px,${r1(y)}px) ${how}`; css(e, 'opacity', String(r1(o * 100) / 100)); };
      const seen = clamp((w - 7) / 12);
      mk.line.setAttribute('d', `M${r1(d[0])} ${r1(d[1])}H${r1(c[0])}V${r1(a[1])}`);
      mk.a.setAttribute('cx', r1(d[0])); mk.a.setAttribute('cy', r1(d[1])); mk.b.setAttribute('cx', r1(a[0])); mk.b.setAttribute('cy', r1(a[1]));
      css(mk.line.parentNode, 'opacity', String(r1(seen * 100) / 100));
      put(mk.lean, c[0] + 13, c[1], clamp((w - 14) / 12), 'translate(0,-50%)');
      put(mk.drop, c[0] + 13, Math.max((c[1] + a[1]) / 2, c[1] + 24), clamp((h - 22) / 14), 'translate(0,-50%)');
      const xl = steps(s, [-8, -4.8, -2, .9]), z0 = steps(s, [-6.2, -6.2, -5, -5]);
      const L = [[xl, s, z1], [xl, s, z0]].reduce((m, v) => [v, T.bend(v, st)].reduce((k, e) => { const b = T.project(e); return b[0] < k[0] ? b : k; }, m), [1e9, 0]);
      put(mk.fl, L[0] - 14, T.project(T.bend([xl, s, z1], st))[1], clamp((s - 3) / 3) * clamp((59.6 - s) / 2), 'translate(-100%,-50%)');
      const f = tr(Math.floor(s) + '층', 'Floor ' + Math.floor(s));
      if (mk.fl.textContent !== f) mk.fl.textContent = f;
    };

    const tick = now => {
      raf = 0;
      if (!on || doc.hidden || !T) return;
      raf = requestAnimationFrame(tick);
      const gap = now - last; last = now;
      const dt = Math.min(.05, gap / 1000), to = goal();
      if (reduce) q = HOLD.reduce((b, h, i) => (Math.abs(to - i) < Math.abs(to - b) ? i : b), 0);
      else q += (to - q) * (1 - Math.exp(-dt * (upright.matches ? 3.6 : 7)));
      if (Math.abs(to - q) < .0004) q = to;
      px += (tx - px) * (1 - Math.exp(-dt * 4)); py += (ty - py) * (1 - Math.exp(-dt * 4));
      if (!reduce) { clock += dt; if (rise < 1 && q < .5) rise = Math.min(1, rise + dt * (1 - RISE0) / SECS); }
      if (q >= .5) rise = 1;
      css(replay, 'opacity', rise >= 1 && q < .12 ? '1' : '0'); css(replay, 'pointerEvents', rise >= 1 && q < .12 ? 'auto' : 'none');
      fades(); veil();
      // when nothing but traffic and clouds is moving, every second frame is enough
      const calm = q === to && rise >= 1 && Math.abs(tx - px) < .004;
      odd = !odd;
      if (calm && (odd || (reduce && T.done === q + ':' + canvas.clientWidth + ':' + canvas.clientHeight))) return;
      const st = window.DTower.state(q, clock, rise, window.DTower.frame(upright.matches ? 'top' : 'side'));
      st.cam.az += px * .05; st.cam.eye -= py * 1.6;
      T.render(st); drawMarks(st);
      T.done = q + ':' + canvas.clientWidth + ':' + canvas.clientHeight;
      if (!calm && gap < 200) {       // too slow for this machine: draw fewer pixels
        sum += gap; n++;
        if (n === 45) { if (sum / n > 25 && T.quality > .5) T.quality = Math.max(.5, T.quality * .8); n = sum = 0; }
      }
    };
    const wake = () => { if (on && !raf && T && !doc.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const start = () => {
      try { T = window.DTower.create(canvas, { small: narrow.matches }); } catch (e) { console.warn(e); T = null; }
      if (!T) { plain(); window.addEventListener('scroll', () => { q = goal(); fades(); if (stageTone !== 'dark') { stageTone = 'dark'; retone(); } }, { passive: true }); return; }
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); T = null; plain(); css(dayV, 'opacity', '0'); css(dim, 'opacity', '1'); sec.classList.remove('is-day'); stageTone = 'dark'; retone(); });
      q = goal(); if (q > .5) rise = 1;
      const st = window.DTower.state(q, clock, rise, window.DTower.frame(upright.matches ? 'top' : 'side'));
      try { T.render(st); } catch (e) { console.warn(e); T = null; plain(); return; }
      root.classList.add('gl');
      new IntersectionObserver(es => { on = es[es.length - 1].isIntersecting; wake(); }).observe(view);
      doc.addEventListener('visibilitychange', wake);
      if (window.matchMedia('(hover: hover)').matches && !reduce) window.addEventListener('pointermove', e => { tx = e.clientX / window.innerWidth * 2 - 1; ty = e.clientY / window.innerHeight * 2 - 1; }, { passive: true });
    };
    window.addEventListener('resize', () => { measure(); fades(); });
    window.addEventListener('scroll', fades, { passive: true });
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(measure);
    replay.addEventListener('click', () => { rise = RISE0; wake(); });
    requestAnimationFrame(() => setTimeout(start, 20));       // let the words appear first
  }

  /* ---------- example calculation: every line is a floor, its length is how far the floor comes down ---------- */
  function calc() {
    const M = window.DModel, svg = $('#calc'), plot = svg.parentNode, tip = $('#calc-tip'), table = $('#calc-table'), det = table.closest('details');
    const nIn = $('#calc-n'), tIn = $('#calc-t'), nOut = $('#calc-nv'), tOut = $('#calc-tv'), big = $('#calc-mm'), cap = $('#calc-cap');
    const TOP = .5, DONE = .65, FMAX = 100, sum = r => r[0] + r[1] + r[2];
    const years = u => .5 * (Math.pow(61, (u - DONE) / (1 - DONE)) - 1);        // after completion, 0 to 30
    const dayAt = (u, N) => { const a = M.CYC * N, b = a + M.FIT; return u <= TOP ? a * u / TOP : u <= DONE ? mix(a, b, (u - TOP) / (DONE - TOP)) : b + years(u) * 365; };
    const XMAX = Math.ceil(Math.max(...M.shortening(FMAX, dayAt(1, FMAX)).map(sum)) / 10) * 10;
    $('#calc-m').style.left = `calc(13px + ${DONE} * (100% - 26px))`;
    let g = null, rows = [], at = -1, raf = 0, played = false;

    const when = (u, N) => {
      if (u < TOP - .004) return tr(`골조 ${Math.floor(dayAt(u, N) / M.CYC)}층`, `Frame at floor ${Math.floor(dayAt(u, N) / M.CYC)}`);
      if (u < TOP + .006) return tr('골조 완료', 'Frame complete');
      if (u < DONE - .006) return tr('마감 공사', 'Fit-out');
      const y = years(u);
      if (y < .06) return tr('준공', 'Completion');
      if (y < .96) return tr(`준공 ${Math.max(1, Math.round(y * 12))}개월 뒤`, `${Math.max(1, Math.round(y * 12))} months after completion`);
      return tr(`준공 ${Math.round(y)}년 뒤`, `${Math.round(y)} year${Math.round(y) > 1 ? 's' : ''} after completion`);
    };
    const build = () => {
      const W = plot.clientWidth, H = plot.clientHeight;
      if (!W || !H) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.textContent = '';
      const ml = 46, bw = Math.round(clamp(W * .13, 36, 92)), x0 = ml + bw + 5, mt = 20, mb = 32, mr = 50, fh = (H - mt - mb) / FMAX;
      const y = n => H - mb - n * fh, sx = (W - x0 - mr) / XMAX, ax = svgEl('g', null, svg);
      for (let v = 50; v <= XMAX; v += 50) {
        svgEl('line', { x1: x0 + v * sx, x2: x0 + v * sx, y1: mt, y2: H - mb, stroke: '#fff', 'stroke-opacity': .22 }, ax);
        svgEl('text', { x: x0 + v * sx, y: H - 8, 'text-anchor': 'middle' }, ax, v + ' mm');
      }
      for (let n = 20; n <= FMAX; n += 20) svgEl('text', { x: ml - 10, y: y(n) + 5, 'text-anchor': 'end' }, ax, tr(n + '층', n));
      svgEl('line', { x1: ml - 6, x2: W - mr + 6, y1: y(0), y2: y(0), stroke: '#fff', 'stroke-opacity': .7 }, ax);
      g = { W, H, x0, y, sx, fh, ml, bw,
        ghost: svgEl('path', { fill: 'none', stroke: '#fff', 'stroke-opacity': .5, 'stroke-dasharray': '2 4' }, svg), body: svgEl('rect', { fill: '#fff', 'fill-opacity': .13 }, svg), floors: svgEl('path', { fill: 'none', stroke: '#fff', 'stroke-opacity': .62 }, svg),
        s: [1, .62, .34].map(o => svgEl('path', { fill: '#fff', 'fill-opacity': o }, svg)), dot: svgEl('circle', { r: 4, fill: '#fff' }, svg), pk: svgEl('text', { class: 'peak' }, svg), band: svgEl('rect', { fill: 'none', stroke: '#fff', rx: 2, visibility: 'hidden' }, svg) };
      draw();
    };
    const draw = () => {
      const N = +nIn.value, u = tIn.value / 1000;
      fillRange(nIn); fillRange(tIn);
      nOut.textContent = tr(N + '층', N + ' floors'); tOut.textContent = when(u, N);
      tIn.setAttribute('aria-valuetext', tOut.textContent);
      rows = M.shortening(N, dayAt(u, N));
      let pk = 0, up = 0;
      rows.forEach((r, n) => { if (r) { up = n; if (sum(r) > sum(rows[pk])) pk = n; } });
      const mm = sum(rows[pk]);
      big.textContent = mm < 9.95 ? mm.toFixed(1) : Math.round(mm);
      cap.textContent = mm < .05 ? tr('이제 막 짓기 시작했습니다.', 'Work has only just begun.') :
        tr(`${N}층 건물에서 ${pk}층 바닥이 처음 타설한 높이보다 이만큼 내려옵니다.`, `In a ${N}-storey tower, floor ${pk} comes down by this much from the level at which it was cast.`);
      if (g) {
        const { x0, y, sx, fh, ml, bw } = g, h = Math.max(1.6, fh * .68), d = ['', '', ''];
        let f = '';
        for (let n = 1; n <= up; n++) {
          let x = x0;
          const yy = r1(y(n) - h / 2);
          f += `M${ml} ${r1(y(n))}h${bw}`;
          rows[n].forEach((v, i) => { const w = v * sx, gap = w > 3 ? 1 : 0; if (w > .1) d[i] += `M${r1(x)} ${yy}h${(w - gap).toFixed(2)}v${r1(h)}h${(gap - w).toFixed(2)}z`; x += w; });
        }
        g.s.forEach((p, i) => p.setAttribute('d', d[i]));
        g.floors.setAttribute('d', f);
        for (const [k, v] of [['x', ml], ['y', y(up)], ['width', bw], ['height', up * fh]]) g.body.setAttribute(k, v);
        g.ghost.setAttribute('d', up < N ? `M${ml + .5} ${y(up)}V${y(N)}H${ml + bw - .5}V${y(up)}` : '');
        const xe = x0 + mm * sx;
        g.dot.setAttribute('cx', xe + 11); g.dot.setAttribute('cy', y(pk)); g.pk.setAttribute('x', xe + 21); g.pk.setAttribute('y', y(pk) + 5);
        g.pk.textContent = tr(pk + '층', 'Floor ' + pk);
        const vis = pk > 0 && mm > .4 ? 'visible' : 'hidden'; g.dot.setAttribute('visibility', vis); g.pk.setAttribute('visibility', vis);
      }
      if (det.open) numbers();
      if (at > 0) hover(at);
    };
    const numbers = () => {
      const N = +nIn.value, step = N <= 20 ? 2 : N <= 50 ? 5 : 10, c = v => (v < 9.95 ? v.toFixed(1) : Math.round(v)), out = [];
      for (let n = N; n > 0; n -= step) { const r = rows[n]; out.push(`<tr><th scope="row">${tr(n + '층', n)}</th>${r ? r.map(v => `<td>${c(v)}</td>`).join('') + `<td>${c(sum(r))}</td>` : '<td>–</td><td>–</td><td>–</td><td>–</td>'}</tr>`); }
      table.innerHTML = `<thead><tr><th scope="col">${tr('층', 'Floor')}</th><th scope="col">${tr('탄성', 'Elastic')}</th><th scope="col">${tr('크리프', 'Creep')}</th><th scope="col">${tr('건조수축', 'Shrinkage')}</th><th scope="col">${tr('합계 mm', 'Total mm')}</th></tr></thead><tbody>${out.join('')}</tbody>`;
    };
    det.addEventListener('toggle', () => { if (det.open) numbers(); });
    const hover = n => {
      const r = rows[n];
      at = r && n > 0 ? n : -1;
      tip.hidden = at < 0; g.band.setAttribute('visibility', at < 0 ? 'hidden' : 'visible');
      if (at < 0) return;
      const { x0, y, sx, fh, ml, W } = g, c = v => v.toFixed(1), xe = x0 + sum(r) * sx;
      for (const [k, v] of [['x', ml - 2], ['y', y(n) - fh / 2 - 1], ['width', xe - ml + 5], ['height', fh + 2]]) g.band.setAttribute(k, v);
      tip.innerHTML = `<b>${tr(n + '층', 'Floor ' + n)}</b>` + [['탄성', 'Elastic'], ['크리프', 'Creep'], ['건조수축', 'Shrinkage']].map((s, i) => `<div><span>${s[li()]}</span><span>${c(r[i])}</span></div>`).join('') + `<div class="sum"><span>${tr('합계', 'Total')}</span><span>${c(sum(r))} mm</span></div>`;
      const w = tip.offsetWidth, x = Math.min(xe + 18, W - w);
      tip.style.transform = `translate(${Math.round(x)}px,${Math.round(clamp(y(n) - tip.offsetHeight / 2, 0, g.H - tip.offsetHeight))}px)`;
    };
    const over = e => { if (!g) return; const n = Math.round((g.H - 32 - (e.clientY - plot.getBoundingClientRect().top)) / g.fh); if (n < 1 || n > rows.length + 1) hover(-1); else hover(Math.min(n, rows.length - 1)); };
    plot.addEventListener('pointermove', over); plot.addEventListener('pointerdown', over);
    plot.addEventListener('pointerleave', () => { if (g) hover(-1); });
    const stop = () => { cancelAnimationFrame(raf); raf = 0; played = true; };
    const play = () => {
      const t0 = performance.now(), D = 7200; let skip = false;
      const run = now => { const k = clamp((now - t0) / D); raf = k < 1 ? requestAnimationFrame(run) : 0; skip = !skip; if (skip && k < 1) return; tIn.value = Math.round(k * 1000); draw(); };
      raf = requestAnimationFrame(run);
    };
    nIn.addEventListener('input', draw);
    tIn.addEventListener('input', () => { stop(); draw(); });
    tIn.addEventListener('pointerdown', stop);
    if (!reduce && 'IntersectionObserver' in window) {
      tIn.value = 0;
      new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting) && !played) { played = true; io.disconnect(); play(); } }, { threshold: .45 }).observe(plot);
    }
    new ResizeObserver(build).observe(plot);
    hooks.push(build);
    build();
  }

  /* ---------- the same concrete, four predictions ---------- */
  function creep() {
    const M = window.DModel, svg = $('#creep'), plot = svg.parentNode, tip = $('#creep-tip'), t0 = 28, RH = 70, vs = 150, h0 = 300, fcm = 58, LAST = 10950, YM = 3;
    const mc = d => M.mc2010.phi(fcm, t0 + d, t0, h0, RH);
    const S = [
      { nm: ['GL2000', 'GL2000'], end: [['GL2000'], ['GL2000']], c: '#8b9aac', f: d => M.gl2000(d, t0, 7, RH, vs) },
      { nm: ['시험으로 보정한 예측 (예시)', 'Fitted to tests (example)'], end: [['시험으로 보정한', '예측 (예시)'], ['Fitted to tests', '(example)']], c: '#0070c0', us: 1, f: d => 1.25 * mc(d) },
      { nm: ['fib MC2010', 'fib MC2010'], end: [['fib MC2010'], ['fib MC2010']], c: '#8b9aac', f: mc },
      { nm: ['ACI 209R-92', 'ACI 209R-92'], end: [['ACI 209R-92'], ['ACI 209R-92']], c: '#8b9aac', f: d => M.aci209(d, t0, RH, vs) }
    ];
    const TICKS = [[7, '1주', '1 wk'], [30, '1개월', '1 mo'], [90, '3개월', '3 mo'], [365, '1년', '1 yr'], [3650, '10년', '10 yr'], [LAST, '30년', '30 yr']];
    const span = d => (d < 10 ? tr(Math.round(d) + '일', Math.round(d) + ' days') : d < 60 ? tr(Math.round(d / 7) + '주', Math.round(d / 7) + ' weeks') : d < 350 ? tr(Math.round(d / 30.4) + '개월', Math.round(d / 30.4) + ' months') : tr((d < 1000 ? r1(d / 365) : Math.round(d / 365)) + '년', (d < 1000 ? r1(d / 365) : Math.round(d / 365)) + ' years'));
    let g = null;
    const build = () => {
      const W = plot.clientWidth, H = plot.clientHeight;
      if (!W || !H) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.textContent = '';
      const X0 = 30, X1 = W - (W < 480 ? 104 : 116), Y0 = H - 34, Y1 = 14, x = d => X0 + Math.log(d) / Math.log(LAST) * (X1 - X0), y = p => Y0 - p / YM * (Y0 - Y1);
      svgEl('rect', { x: X0, y: Y1, width: x(90) - X0, height: Y0 - Y1, fill: '#f2f6fa' }, svg);
      (W < 480 ? [tr('시험 기간', 'Test period'), tr('약 3개월', '~3 months')] : [tr('시험하는 기간, 약 3개월', 'Test period, about 3 months')]).forEach((w, k) => svgEl('text', { x: X0 + 12, y: Y1 + 24 + k * 20 }, svg, w));
      for (let p = 0; p <= YM; p++) {
        svgEl('line', { x1: X0, x2: X1, y1: y(p), y2: y(p), stroke: p ? '#dbe3eb' : '#8b9aac' }, svg);
        svgEl('text', { x: X0 - 10, y: y(p) + 5, 'text-anchor': 'end' }, svg, p);
      }
      const put = [];          // the marks that matter most get their label first, the rest only where there is room
      [3, 0, 5, 2, 1, 4].forEach(i => {
        const [d, ko, en] = TICKS[i], c = x(d);
        svgEl('line', { x1: c, x2: c, y1: Y0, y2: Y0 + 5, stroke: '#8b9aac' }, svg);
        const t = svgEl('text', { x: c, y: Y0 + 23, 'text-anchor': 'middle' }, svg, tr(ko, en)), w = t.getComputedTextLength() / 2 + 5;
        if (put.some(p => Math.abs(p[0] - c) < p[1] + w)) t.remove(); else put.push([c, w]);
      });
      const days = Array.from({ length: 141 }, (_, i) => Math.pow(LAST, i / 140));
      S.slice().sort((a, b) => (a.us || 0) - (b.us || 0)).forEach(s => {
        const pts = l => l.map(d => r1(x(d)) + ',' + r1(y(s.f(d)))).join(' ');
        if (s.us) { // measured part solid, prediction dashed
          svgEl('polyline', { points: pts([90].concat(days.filter(d => d > 90))), fill: 'none', stroke: s.c, 'stroke-width': 3, 'stroke-dasharray': '1 6.5', 'stroke-linecap': 'round' }, svg);
          svgEl('polyline', { points: pts(days.filter(d => d <= 90).concat([90])), fill: 'none', stroke: s.c, 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
          svgEl('circle', { cx: x(90), cy: y(s.f(90)), r: 5, fill: s.c, stroke: '#fff', 'stroke-width': 2 }, svg);
        } else svgEl('polyline', { points: pts(days), fill: 'none', stroke: s.c, 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
        s.end[li()].forEach((w, k, all) => svgEl('text', { x: X1 + 10, y: y(s.f(LAST)) + 5 + (k - (all.length - 1) / 2) * 18, class: s.us ? 'us' : 'nm' }, svg, w));
      });
      const hair = svgEl('g', { visibility: 'hidden' }, svg);
      g = { W, H, X0, X1, Y0, Y1, x, y, hair, line: svgEl('line', { y1: Y1, y2: Y0, stroke: '#46566a' }, hair), dots: S.map(s => svgEl('circle', { r: 4.5, fill: s.c, stroke: '#fff', 'stroke-width': 2 }, hair)) };
    };
    const off = () => { tip.hidden = true; if (g) g.hair.setAttribute('visibility', 'hidden'); };
    const over = e => {
      if (!g) return;
      const px = clamp(e.clientX - plot.getBoundingClientRect().left, g.X0, g.X1), d = Math.pow(LAST, (px - g.X0) / (g.X1 - g.X0));
      g.hair.setAttribute('visibility', 'visible'); g.line.setAttribute('x1', px); g.line.setAttribute('x2', px);
      S.forEach((s, i) => { g.dots[i].setAttribute('cx', px); g.dots[i].setAttribute('cy', g.y(s.f(d))); });
      tip.hidden = false;
      tip.innerHTML = `<b>${tr('재하 후 ' + span(d), span(d) + ' after loading')}</b>` + S.map(s => `<div><span><i style="background:${s.c}"></i>${esc(s.nm[li()])}</span><span>${s.f(d).toFixed(2)}</span></div>`).join('');
      const w = tip.offsetWidth, x = px + 18 + w > g.W ? px - 18 - w : px + 18;
      tip.style.transform = `translate(${Math.round(clamp(x, 0, g.W - w))}px,${Math.round(g.Y0 - tip.offsetHeight - 16)}px)`;
    };
    plot.addEventListener('pointermove', over); plot.addEventListener('pointerdown', over); plot.addEventListener('pointerleave', off);
    const numbers = () => {
      $('#creep-table').innerHTML = `<thead><tr><th scope="col">${tr('재하 후', 'After loading')}</th>${S.map(s => `<th scope="col">${esc(s.us ? tr('시험 보정 (예시)', 'Tests (example)') : s.nm[0])}</th>`).join('')}</tr></thead><tbody>` +
        TICKS.map(([d, ko, en]) => `<tr><th scope="row">${tr(ko, en)}</th>${S.map(s => `<td>${s.f(d).toFixed(2)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    };
    new ResizeObserver(() => { off(); build(); }).observe(plot);
    hooks.push(() => { off(); build(); numbers(); });
    build(); numbers();
  }

  /* ---------- 45 projects ---------- */
  const P = window.DProjects, L = window.DCountries;
  const place = p => { const c = L[p.c][li()], a = p.at && p.at[li()]; return !a || a === c ? c : lang === 'en' ? a + ', ' + c : p.c === 'kr' ? a : c + ' ' + a; };
  const floors = p => (p.fl ? tr(p.fl + '층', p.fl + ' floors') : '');

  function works() {
    const box = $('#city-box'), canvas = $('#city'), yearsBox = $('#city-years'), tag = $('#city-tag'), pick = $('#pick'), name = $('#card-name'), was = $('#card-was'), spec = $('#card-spec'), note = $('#card-note');
    const tour = P.map((p, i) => (p.star ? i : -1)).filter(i => i >= 0);
    let C = null, sel = tour[0], touched = false, timer = 0, near = false, seen = false, inView = false, raf = 0, last = 0, t0 = 0, baked = false, dirty = true, front = 999;
    const cam = { x: .8, fit: 100, base: .13, eye: 92, az: 0, dim: 0 };
    let goalX = null, goalAz = 0, unit = 8;

    const card = () => {
      const p = P[sel];
      name.textContent = p[lang];
      was.textContent = p.was ? (p.now ? tr('사업명 ', 'Project name: ') : tr('수행 당시 이름 ', 'Then known as ')) + p.was[li()] : '';
      spec.innerHTML = esc(place(p)) + '<br>' + [floors(p), p.h ? p.h + ' m' : '', p.st, p.yr].filter(Boolean).map(esc).join(' · ');
      note.textContent = p.note ? p.note[li()] : '';
      tag.textContent = p.h ? p.h + ' m' : '';
      pick.value = sel; fillRange(pick); pick.setAttribute('aria-valuetext', p[lang]);
    };
    const follow = () => { if (C && narrow.matches) goalX = clamp(C.B.find(b => b.i === sel).cx, C.yearX(2005.6), C.yearX(2023.6)); };
    const select = (i, by) => {
      sel = clamp(i, 0, P.length - 1);
      if (by) { touched = true; clearTimeout(timer); }
      card(); follow(); dirty = true; wake();
    };
    const next = () => { clearTimeout(timer); if (touched || reduce) return; timer = setTimeout(() => { if (touched) return; if (inView && !doc.hidden) select(tour[(tour.indexOf(sel) + 1) % tour.length]); next(); }, 4200); };

    pick.addEventListener('input', () => select(+pick.value, true));
    $('#prev').addEventListener('click', () => select(sel - 1, true));
    $('#next').addEventListener('click', () => select(sel + 1, true));
    hooks.push(() => { card(); dirty = true; wake(); });

    /* no 3D on this machine: the list says it all */
    const flat = () => { touched = true; clearTimeout(timer); box.closest('.works').classList.add('flat'); $('#list').open = true; };

    /* the model */
    const labels = [];
    for (let y = 2004; y <= 2024; y += 2) { const s = doc.createElement('span'); s.textContent = y; yearsBox.appendChild(s); labels.push([y, s]); }
    const put = () => {
      labels.forEach(([y, s]) => { const q = C.project([C.yearX(y), 0, 6.5]); s.style.transform = `translate(${Math.round(q[0])}px,${Math.round(q[1] + 8)}px) translate(-50%,0)`; });
      const b = C.B.find(k => k.i === sel), q = C.project(b.top);
      tag.style.transform = `translate(${Math.round(q[0])}px,${Math.round(q[1] - 10)}px) translate(-50%,-100%)`;
      css(tag, 'opacity', C.grow[sel] > .98 && P[sel].h ? '1' : '0');
    };
    const tick = now => {
      raf = 0;
      if (!C || !(inView || !baked)) return;
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      let busy = false;
      if (!baked) { baked = C.bakeStep(narrow.matches ? 3 : 5); if (!baked) { raf = requestAnimationFrame(tick); return; } dirty = true; }
      if (!inView) return;
      if (seen && t0 !== -1) {
        if (!t0) t0 = now;
        const t = reduce ? 99 : (now - t0) / 1000;
        for (let i = 0; i < P.length; i++) { const k = clamp((t - i * .042) / 1.05); C.grow[i] = k > 0 ? Math.max(.001, 1 - Math.pow(1 - k, 4)) : 0; }
        front = mix(-52, 84, clamp((t - .1) / 2.4)); busy = true;
        if (t > 3) { t0 = -1; front = 999; next(); }
      }
      for (let i = 0; i < P.length; i++) { const to = i === sel && C.grow[i] > .5 ? 1 : 0; if (C.sel[i] !== to) { C.sel[i] = Math.abs(to - C.sel[i]) < .01 || reduce ? to : C.sel[i] + (to - C.sel[i]) * (1 - Math.exp(-dt * 9)); busy = true; } }
      if (narrow.matches) { if (goalX !== null) { if (Math.abs(goalX - cam.x) < .05 || reduce) { cam.x = goalX; goalX = null; } else cam.x += (goalX - cam.x) * (1 - Math.exp(-dt * 5)); busy = true; } }
      else cam.x = .8;
      if (Math.abs(goalAz - cam.az) > .0004) { cam.az += (goalAz - cam.az) * (1 - Math.exp(-dt * 3.5)); busy = true; }
      if (busy || dirty) {
        const w = box.clientWidth, h = box.clientHeight;
        if (narrow.matches) { cam.fit = 86; cam.base = .13; } else { cam.fit = Math.max(100, 198 / (w / h)); cam.base = .12; }
        unit = h / cam.fit; cam.dim = .55;
        C.render(cam, front); put(); dirty = false; box.classList.add('on');
      }
      if (busy) raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (C && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const make = () => {
      if (near) return; near = true;
      try { C = window.DCity.create(canvas, P, { small: narrow.matches }); } catch (e) { console.warn(e); C = null; }
      if (!C) { flat(); return; }
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); C = null; flat(); });
      follow(); if (goalX !== null) { cam.x = goalX; goalX = null; }
      wake();
    };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) make(); }, { rootMargin: '110% 0px' }).observe(box);
      new IntersectionObserver(es => { const e = es[es.length - 1]; inView = e.isIntersecting; if (e.intersectionRatio > .4) seen = true; dirty = true; wake(); }, { threshold: [0, .42] }).observe(box);
    } else { inView = seen = true; make(); }
    new ResizeObserver(() => { follow(); dirty = true; wake(); }).observe(box);

    /* pointing at a building picks it; on phones the model slides sideways */
    let down = null;
    const hit = (e, slack) => { const r = canvas.getBoundingClientRect(); return C ? C.pick(e.clientX - r.left, e.clientY - r.top, slack) : -1; };
    box.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, cam: cam.x, moved: false }; });
    box.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        const r = box.getBoundingClientRect(); goalAz = -((e.clientX - r.left) / r.width - .5) * .16;
        const i = hit(e, .35); box.style.cursor = i >= 0 ? 'pointer' : '';
        if (i >= 0 && i !== sel && t0 === -1) select(i, true); else wake();
      } else if (down && narrow.matches) {
        const dx = e.clientX - down.x;
        if (Math.abs(dx) > 6) { down.moved = true; goalX = null; cam.x = clamp(down.cam - dx / unit, C ? C.yearX(2003.6) : -90, C ? C.yearX(2025.6) : 98); touched = true; dirty = true; wake(); }
      }
    });
    const up = e => { if (down && !down.moved && e.type === 'pointerup') { const i = hit(e, e.pointerType === 'mouse' ? .35 : 1.6); if (i >= 0) select(i, true); } down = null; };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    box.addEventListener('pointerleave', () => { goalAz = 0; wake(); });
    card();
  }

  function projectTable() {
    const t = $('#ptable');
    const draw = () => {
      const head = [['', 'no'], [tr('건물', 'Building'), ''], [tr('위치', 'Location'), ''], [tr('층수', 'Floors'), 'r'], [tr('높이', 'Height'), 'r'], [tr('구조', 'Structure'), ''], [tr('기간', 'Period'), '']];
      t.innerHTML = '<thead><tr>' + head.map(([h, c]) => `<th scope="col"${c ? ` class="${c}"` : ''}>${h}</th>`).join('') + '</tr></thead><tbody>' + P.map((p, i) => {
        const sub = [p.was ? (p.now ? tr('사업명 ', 'project name: ') : tr('수행 당시 이름 ', 'then known as ')) + p.was[li()] : '', p.note ? p.note[li()] : ''].filter(Boolean).map(s => `<small>${esc(s)}</small>`).join('');
        return `<tr><td class="no n">${i + 1}</td><td class="nm">${esc(p[lang])}${sub}</td><td>${esc(place(p))}</td><td class="r n">${floors(p)}</td><td class="r n">${p.h ? p.h + ' m' : ''}</td><td>${p.st}</td><td class="n">${p.yr}</td></tr>`;
      }).join('') + '</tbody>';
    };
    hooks.push(draw);
  }

  /* ---------- small things ---------- */
  function reveal() {
    const items = $$('.rv');
    if (reduce || !('IntersectionObserver' in window)) { items.forEach(n => n.classList.add('in')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .04 });
    items.forEach(n => io.observe(n));
  }
  // the address is put together here to keep it away from address harvesters
  function mail() {
    $$('[data-mail]').forEach(a => { const s = a.dataset.user + '@' + a.dataset.domain; a.href = 'mailto:' + s; $$('.addr', a).forEach(n => { n.textContent = s; }); });
  }

  projectTable();
  [works, calc, creep].forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });
  setLang(pickLang(), false);
  header(); stage(); reveal(); mail();
})();
