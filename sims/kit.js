/* SimKit: the shared engine for portal simulators.
 * A classic script (not a module) so it also loads inside sandboxed frames.
 *
 * Talking to the portal (window.parent), all messages carry `ppsim`:
 *   sim  -> host  {ppsim:'ready', sim}
 *   host -> sim   {ppsim:'init', preset, missions:[ids]|null, done:[ids], saving, theme:{dark, accent}}
 *   host -> sim   {ppsim:'theme', theme}
 *   host -> sim   {ppsim:'fs', on}            full screen on/off
 *   sim  -> host  {ppsim:'pref', sound}       remember the sound switch (init carries it back as `sound`)
 *   sim  -> host  {ppsim:'height', h}
 *   sim  -> host  {ppsim:'mission', id, mission, score}
 *   host -> sim   {ppsim:'saved', id, ok, points, error}
 * Opened on its own (no portal), a sim runs with defaults and ?key=value presets.
 */
(function () {
  'use strict';
  var SK = {};
  var root = document.documentElement;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  SK.reduced = reduced;

  // ---------- DOM helper ----------
  SK.el = function (tag, attrs) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) e.append(x); });
      else e.append(c.nodeType ? c : String(c));
    }
    return e;
  };
  var el = SK.el;

  // ---------- Theme ----------
  function applyTheme(t) {
    if (!t) return;
    root.classList.toggle('light', !t.dark);
    if (t.accent) root.style.setProperty('--acc', t.accent);
    document.dispatchEvent(new CustomEvent('sk-theme'));
  }
  SK.color = function (name) { return getComputedStyle(root).getPropertyValue(name).trim() || '#888'; };

  // ---------- Host connection ----------
  var host = { standalone: true, saving: false, preset: {}, missions: null, done: {}, pending: {}, seq: 0 };
  SK.host = host;
  function post(m) { if (window.parent !== window) window.parent.postMessage(m, '*'); }
  host.connect = function (simId) {
    host.sim = simId;
    // Presets from the address (?a=1.5&v0=2) for standalone use.
    try {
      new URLSearchParams(location.search).forEach(function (v, k) { host.preset[k] = isNaN(+v) || v === '' ? v : +v; });
    } catch (e) { /* ignore */ }
    try { var saved = JSON.parse(localStorage.getItem('sk-done:' + simId) || '{}'); host.done = saved; } catch (e) { /* sandboxed */ }
    return new Promise(function (resolve) {
      var finished = false;
      function finish() { if (!finished) { finished = true; resolve(host); } }
      window.addEventListener('message', function (e) {
        var d = e.data;
        if (e.source !== window.parent || !d || typeof d !== 'object' || !d.ppsim) return;
        if (d.ppsim === 'init') {
          host.standalone = false;
          root.classList.add('embedded');
          host.saving = !!d.saving;
          host.guest = !!d.guest;
          host.preset = Object.assign(host.preset, d.preset || {});
          host.missions = Array.isArray(d.missions) && d.missions.length ? d.missions : null;
          host.done = {};
          (d.done || []).forEach(function (m) { host.done[m] = true; });
          applyTheme(d.theme);
          if (typeof d.sound === 'boolean') snd.on = d.sound;
          finish();
        } else if (d.ppsim === 'theme') applyTheme(d.theme);
        else if (d.ppsim === 'fs') { root.classList.toggle('fs', !!d.on); window.dispatchEvent(new Event('resize')); }
        else if (d.ppsim === 'saved' && host.pending[d.id]) { host.pending[d.id](d); delete host.pending[d.id]; }
      });
      if (window.parent === window) finish();
      else { post({ ppsim: 'ready', sim: simId }); setTimeout(finish, 1500); }
    });
  };
  host.report = function (mission, score) {
    host.done[mission] = true;
    try { localStorage.setItem('sk-done:' + host.sim, JSON.stringify(host.done)); } catch (e) { /* sandboxed */ }
    if (host.standalone) return Promise.resolve({ ok: false, local: true });
    var id = ++host.seq;
    return new Promise(function (resolve) {
      host.pending[id] = resolve;
      post({ ppsim: 'mission', id: id, mission: mission, score: Math.round(score || 100) });
      setTimeout(function () { if (host.pending[id]) { delete host.pending[id]; resolve({ ok: false, error: 'No reply from the portal' }); } }, 8000);
    });
  };
  // Tell the portal how tall we are, so the frame fits without scrollbars.
  // (body height, not scrollHeight: scrollHeight never shrinks below the frame's own height)
  function sendHeight() { if (document.body) post({ ppsim: 'height', h: Math.ceil(document.body.getBoundingClientRect().height) + 2 }); }
  if (window.ResizeObserver) new ResizeObserver(sendHeight).observe(document.body || document.documentElement);
  window.addEventListener('load', sendHeight);

  // ---------- Loop: fixed physics steps, smooth drawing ----------
  SK.loop = function (step, draw, opts) {
    opts = opts || {};
    var dt = opts.dt || 1 / 120, acc = 0, last = 0, ctl = { running: false, speed: 1 };
    function frame(ts) {
      if (!ctl.running) return;
      var real = Math.min(0.1, (ts - (last || ts)) / 1000); last = ts;
      acc += real * ctl.speed;
      while (acc >= dt) { if (step(dt) === false) { ctl.running = false; acc = 0; break; } acc -= dt; }
      draw();
      if (ctl.running) requestAnimationFrame(frame);
      if (ctl.onchange && !ctl.running) ctl.onchange(false);
    }
    ctl.start = function () { if (ctl.running) return; ctl.running = true; last = 0; acc = 0; if (ctl.onchange) ctl.onchange(true); requestAnimationFrame(frame); };
    ctl.stop = function () { if (!ctl.running) return; ctl.running = false; if (ctl.onchange) ctl.onchange(false); };
    ctl.toggle = function () { ctl.running ? ctl.stop() : ctl.start(); };
    ctl.stepOnce = function (n) { for (var i = 0; i < (n || 1); i++) step(dt); draw(); };
    return ctl;
  };

  // ---------- Canvas sizing for sharp drawing ----------
  SK.fit = function (canvas, cssHeight) {
    var r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    var w = Math.max(1, r.width), hgt = cssHeight || r.height || 200;
    if (cssHeight) canvas.style.height = cssHeight + 'px';
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(hgt * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(hgt * d); }
    var ctx = canvas.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0);
    return { ctx: ctx, w: w, h: hgt };
  };

  // ---------- Controls ----------
  var uid = 0;
  SK.slider = function (o) {
    var id = 'sk-s' + (++uid);
    var fmt = o.format || function (v) { return (+v).toFixed(o.decimals === undefined ? 1 : o.decimals) + (o.unit ? ' ' + o.unit : ''); };
    var input = el('input', { type: 'range', id: id, min: o.min, max: o.max, step: o.step || 0.1, value: o.value });
    var out = el('output', { for: id }, fmt(o.value));
    var wrap = el('div', { class: 'sk-slider' }, el('label', { for: id }, o.label), input, out);
    input.addEventListener('input', function () { out.textContent = fmt(input.value); if (o.onInput) o.onInput(+input.value); });
    wrap.get = function () { return +input.value; };
    wrap.set = function (v) { input.value = v; out.textContent = fmt(input.value); };
    wrap.disable = function (b) { input.disabled = !!b; };
    wrap.input = input;
    return wrap;
  };
  SK.button = function (label, onclick, cls) { return el('button', { type: 'button', class: 'sk-btn ' + (cls || ''), onclick: onclick }, label); };
  // A button you press and hold (mouse, touch or keyboard).
  SK.hold = function (label, onDown, onUp, title) {
    var b = el('button', { type: 'button', class: 'sk-btn sk-hold', title: title || label, 'aria-label': title || label }, label);
    var on = false;
    function down(e) { if (e) e.preventDefault(); if (on) return; on = true; b.classList.add('on'); onDown(); }
    function up() { if (!on) return; on = false; b.classList.remove('on'); onUp(); }
    b.addEventListener('pointerdown', function (e) { b.setPointerCapture && b.setPointerCapture(e.pointerId); down(e); });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') down(e); });
    b.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') up(); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    return b;
  };
  SK.tabs = function (items, value, onPick) {
    var wrap = el('div', { class: 'sk-tabs', role: 'tablist' });
    function draw() {
      wrap.replaceChildren.apply(wrap, items.map(function (it) {
        return el('button', { type: 'button', role: 'tab', 'aria-selected': String(it.value === value), class: 'sk-tab' + (it.value === value ? ' on' : ''), onclick: function () { value = it.value; draw(); onPick(value); } }, it.label);
      }));
    }
    draw();
    wrap.set = function (v) { value = v; draw(); };
    return wrap;
  };

  // ---------- Page layout: the experiment and its toolbox side by side ----------
  // o: {top, main: [nodes], side: [nodes], foot: [nodes]}. On wide screens the
  // toolbox sits to the right of the experiment (and scrolls on its own if long);
  // on phones it drops below. Use: app.append.apply(app, SK.layout({...})).
  SK.layout = function (o) {
    var side = el('aside', { class: 'sk-side', 'aria-label': 'Toolbox' },
      el('div', { class: 'sk-side-in' }, el('div', { class: 'sk-side-h' }, '🧰 Toolbox'), o.side));
    return [o.top, el('div', { class: 'sk-lab' }, el('div', { class: 'sk-main' }, o.main), side)].concat(o.foot || []).filter(Boolean);
  };

  // ---------- Drag and drop on a canvas ----------
  // o: {hit(x, y) -> item|null, start(item, x, y), move(item, x, y), drop(item, x, y), tap(item, x, y)}
  // A press that does not move counts as a tap. Coordinates are CSS pixels in the canvas.
  SK.drag = function (canvas, o) {
    var cur = null;
    function pos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    canvas.addEventListener('pointerdown', function (e) {
      var p = pos(e), it = o.hit(p.x, p.y);
      if (!it) return;
      e.preventDefault();
      cur = { item: it, x0: p.x, y0: p.y, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      canvas.style.cursor = 'grabbing';
      if (o.start) o.start(it, p.x, p.y);
    });
    canvas.addEventListener('pointermove', function (e) {
      var p = pos(e);
      if (cur) {
        if (!cur.moved && Math.abs(p.x - cur.x0) + Math.abs(p.y - cur.y0) > 4) cur.moved = true;
        if (cur.moved && o.move) o.move(cur.item, p.x, p.y);
      } else canvas.style.cursor = o.hit(p.x, p.y) ? 'grab' : '';
    });
    function end(e, cancel) {
      if (!cur) return;
      var p = pos(e), c = cur; cur = null; canvas.style.cursor = '';
      if (cancel) { if (o.drop) o.drop(c.item, NaN, NaN); return; }
      if (c.moved) { if (o.drop) o.drop(c.item, p.x, p.y); }
      else if (o.tap) o.tap(c.item, p.x, p.y);
      else if (o.drop) o.drop(c.item, NaN, NaN);
    }
    canvas.addEventListener('pointerup', function (e) { end(e); });
    canvas.addEventListener('pointercancel', function (e) { end(e, true); });
    return { item: function () { return cur && cur.moved ? cur.item : null; } };
  };

  // ---------- Drawing helpers for a realistic look ----------
  // shade('#336699', 0.2) lightens, -0.2 darkens.
  SK.shade = function (hex, amt) {
    var m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
    if (!m) return hex;
    var c = [1, 2, 3].map(function (i) { var v = parseInt(m[i], 16); return Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)); });
    return 'rgb(' + c.join(',') + ')';
  };
  // A rounded metal or plastic bar, lit from the top-left. vertical: the bar runs up and down.
  SK.metal = function (ctx, x, y, w, h, base, vertical, r) {
    var g = vertical ? ctx.createLinearGradient(x, 0, x + w, 0) : ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, SK.shade(base, -0.25)); g.addColorStop(0.3, SK.shade(base, 0.45)); g.addColorStop(0.55, base); g.addColorStop(1, SK.shade(base, -0.45));
    ctx.fillStyle = g; ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r === undefined ? 2 : r); else ctx.rect(x, y, w, h);
    ctx.fill();
  };
  // A wooden lab bench: top surface from y down to the floor (h), with grain.
  SK.bench = function (ctx, x, y, w, h) {
    var top = Math.min(14, h * 0.4);
    var g = ctx.createLinearGradient(0, y, 0, y + top);
    g.addColorStop(0, '#c08a55'); g.addColorStop(1, '#9a6a3c');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, top);
    ctx.strokeStyle = 'rgba(80,45,15,.25)'; ctx.lineWidth = 1;
    for (var i = 0; i < 4; i++) { var yy = y + 2 + i * top / 4; ctx.beginPath(); ctx.moveTo(x, yy); for (var xx = x; xx <= x + w; xx += 40) ctx.lineTo(xx, yy + Math.sin(xx * 0.03 + i * 2) * 1.2); ctx.stroke(); }
    var f = ctx.createLinearGradient(0, y + top, 0, y + h);
    f.addColorStop(0, '#6b4423'); f.addColorStop(1, '#4a2f18');
    ctx.fillStyle = f; ctx.fillRect(x, y + top, w, h - top);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y, w, 1.5);
  };
  // Glass: a faint tint with bright edges and a highlight strip.
  SK.glass = function (ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(200,225,255,.07)'; ctx.fillRect(x, y, w, h);
    var g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(0.12, 'rgba(255,255,255,.04)'); g.addColorStop(0.75, 'rgba(255,255,255,0)'); g.addColorStop(0.9, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,.05)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(210,230,255,.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y); ctx.stroke();
  };
  // A soft shadow on the bench under an object.
  SK.shadow = function (ctx, x, y, rx) {
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y, rx, Math.max(2, rx * 0.16), 0, 0, 7); ctx.fill();
  };

  var toastEl;
  SK.toast = function (msg, ms) {
    if (!toastEl) { toastEl = el('div', { class: 'sk-toast', role: 'status', 'aria-live': 'polite' }); document.body.append(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastEl._t); toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 2600);
  };

  SK.confetti = function (x, y) {
    if (reduced) return;
    var colors = [SK.color('--c1'), SK.color('--c2'), SK.color('--c3'), SK.color('--c4')];
    for (var i = 0; i < 30; i++) {
      var p = document.createElement('span');
      var a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 100;
      p.style.cssText = 'position:fixed;z-index:20;pointer-events:none;width:7px;height:7px;border-radius:2px;left:' + x + 'px;top:' + y + 'px;background:' + colors[i % 4] + ';transition:transform .9s cubic-bezier(.2,.8,.3,1),opacity .8s .2s';
      document.body.appendChild(p);
      (function (p, a, d) {
        requestAnimationFrame(function () { p.style.transform = 'translate(' + Math.cos(a) * d + 'px,' + (Math.sin(a) * d + 50) + 'px) rotate(' + Math.random() * 540 + 'deg)'; p.style.opacity = '0'; });
        setTimeout(function () { p.remove(); }, 1200);
      })(p, a, d);
    }
  };

  // ---------- Sound (Web Audio, made in code: no sound files) ----------
  // Starts after the first tap or key press inside the sim (browsers require it).
  var snd = { on: true, ctx: null, master: null, engine: null };
  SK.sound = snd;
  function audio() {
    if (!snd.on) return null;
    if (!snd.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      try { snd.ctx = new AC(); snd.master = snd.ctx.createGain(); snd.master.gain.value = 0.7; snd.master.connect(snd.ctx.destination); } catch (e) { return null; }
    }
    if (snd.ctx.state === 'suspended') snd.ctx.resume();
    return snd.ctx;
  }
  ['pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { audio(); }, true); });
  // A short tone: freq (Hz), dur (s), type, volume, optional slide to freq2.
  snd.tone = function (freq, dur, type, vol, freq2, delay) {
    var c = audio(); if (!c) return;
    var t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(snd.master); o.start(t); o.stop(t + dur + 0.05);
  };
  snd.click = function () { snd.tone(900, 0.05, 'square', 0.06); };
  snd.beep = function (hi) { snd.tone(hi ? 880 : 520, hi ? 0.35 : 0.16, 'triangle', 0.25); };
  snd.chime = function () { [523, 659, 784, 1047].forEach(function (f, i) { snd.tone(f, 0.35, 'triangle', 0.18, null, i * 0.09); }); };
  snd.fanfare = function () { [523, 659, 784, 659, 784, 1047].forEach(function (f, i) { snd.tone(f, i === 5 ? 0.6 : 0.18, 'square', 0.08, null, i * 0.1); }); };
  snd.buzz = function () { snd.tone(220, 0.35, 'sawtooth', 0.08, 140); };
  // Engine hum: call engine(speed 0..1+, accel) every frame while running; engine(null) to stop.
  snd.engine = function (level, accel) {
    var c = snd.on ? audio() : null;
    if (level === null || !c) {
      if (snd.eng) { var e = snd.eng; snd.eng = null; var now = e.ctx.currentTime; e.g.gain.cancelScheduledValues(now); e.g.gain.setTargetAtTime(0.0001, now, 0.08); setTimeout(function () { try { e.o1.stop(); e.o2.stop(); } catch (x) { /* stopped */ } }, 500); }
      return;
    }
    if (!snd.eng) {
      var o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0.0001;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(snd.master); o1.start(); o2.start();
      snd.eng = { ctx: c, o1: o1, o2: o2, f: f, g: g };
    }
    var n = c.currentTime, lv = Math.max(0, Math.min(1.5, level)), push = Math.max(0, accel || 0);
    snd.eng.o1.frequency.setTargetAtTime(48 + lv * 110 + push * 12, n, 0.08);
    snd.eng.o2.frequency.setTargetAtTime(24 + lv * 55 + push * 6, n, 0.08);
    snd.eng.f.frequency.setTargetAtTime(380 + lv * 900 + push * 150, n, 0.1);
    snd.eng.g.gain.setTargetAtTime(lv < 0.01 && !push ? 0.025 : 0.05 + lv * 0.05 + push * 0.012, n, 0.1);
  };
  // A steady tone (e.g. a signal generator): hum(freq, volume 0..1) every change; hum(null) to stop.
  snd.hum = function (freq, vol) {
    var c = snd.on ? audio() : null;
    if (freq === null || !c) {
      if (snd.hm) { var e = snd.hm; snd.hm = null; e.g.gain.setTargetAtTime(0.0001, e.ctx.currentTime, 0.05); setTimeout(function () { try { e.o.stop(); } catch (x) { /* stopped */ } }, 300); }
      return;
    }
    if (!snd.hm) { var o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; g.gain.value = 0.0001; o.connect(g); g.connect(snd.master); o.start(); snd.hm = { ctx: c, o: o, g: g }; }
    var n = c.currentTime; snd.hm.o.frequency.setTargetAtTime(freq, n, 0.02); snd.hm.g.gain.setTargetAtTime(0.02 + 0.25 * Math.max(0, Math.min(1, vol === undefined ? 0.5 : vol)), n, 0.04);
  };
  snd.set = function (on) {
    snd.on = !!on; if (!on) { snd.engine(null); snd.hum(null); }
    if (snd.btn) { snd.btn.textContent = on ? '🔊' : '🔇'; snd.btn.setAttribute('aria-pressed', String(on)); snd.btn.title = on ? 'Sound on' : 'Sound off'; }
    try { localStorage.setItem('sk-sound', on ? '1' : '0'); } catch (e) { /* sandboxed */ }
    post({ ppsim: 'pref', sound: snd.on });
  };
  // The sound on/off button for a sim's top bar.
  snd.button = function () {
    snd.btn = el('button', { type: 'button', class: 'sk-btn sk-sound', 'aria-label': 'Sound', onclick: function () { snd.set(!snd.on); if (snd.on) snd.click(); } });
    snd.set(snd.on);
    return snd.btn;
  };
  try { if (localStorage.getItem('sk-sound') === '0') snd.on = false; } catch (e) { /* sandboxed */ }

  // ---------- Number helpers ----------
  SK.niceStep = function (range, target) {
    var raw = range / (target || 5), mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  };
  SK.niceCeil = function (v) { if (!(v > 0)) return 1; var st = SK.niceStep(v, 4); return Math.ceil(v / st - 1e-9) * st; };
  SK.fmt = function (v, d) { var s = (+v).toFixed(d === undefined ? 1 : d); return s === '-0.0' || s === '-0' ? s.slice(1) : s; };
  // Is `answer` within `tol` (fraction) of `truth`?
  SK.close = function (answer, truth, tol) { return isFinite(answer) && Math.abs(answer - truth) <= Math.abs(truth) * (tol || 0.05) + 1e-9; };
  SK.parse = function (s) { return parseFloat(String(s).replace(',', '.').replace(/[^\d.eE+-]/g, '')); };

  function dps(st) { return Math.max(0, -Math.floor(Math.log10(st) + 1e-9)); }   // decimals needed for a tick step

  // ---------- Graph: axes, live data, target line, gradient and area tools ----------
  // o: {xLabel, yLabel, xMax, yMin, yMax, color, title}
  function Graph(o) {
    this.o = o;
    this.canvas = el('canvas', { role: 'img', 'aria-label': o.title || (o.yLabel + ' against ' + o.xLabel) });
    this.wrap = el('div', { class: 'sk-graph' }, this.canvas);
    this.live = []; this.target = null; this.tool = null; this.marks = null; this.hover = null; this.drag = null;
    this.yMin = o.yMin || 0; this.yMax = o.yMax; this.xMax = o.xMax;
    var g = this;
    function pos(e) { var r = g.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    this.canvas.addEventListener('pointermove', function (e) {
      var p = pos(e); g.hover = p;
      if (g.drag) g.drag.x2 = g.toX(p.x);
      g.draw();
    });
    this.canvas.addEventListener('pointerleave', function () { g.hover = null; g.draw(); });
    this.canvas.addEventListener('pointerdown', function (e) {
      if (!g.tool || g.live.length < 3) return;
      g.canvas.setPointerCapture && g.canvas.setPointerCapture(e.pointerId);
      var x = g.toX(pos(e).x);
      if (g.tool === 'gradient') g.measureGradient(x);
      else if (g.tool === 'area') { g.drag = { x1: x, x2: x }; g.marks = null; g.draw(); }
    });
    this.canvas.addEventListener('pointerup', function () {
      if (g.drag) { var d = g.drag; g.drag = null; g.measureArea(Math.min(d.x1, d.x2), Math.max(d.x1, d.x2)); }
    });
    document.addEventListener('sk-theme', function () { g.draw(); });
  }
  Graph.prototype.box = function () { var w = this.w, hgt = this.h; return { l: 50, r: w - 12, t: 26, b: hgt - 32 }; };
  Graph.prototype.toPx = function (x, y) {
    var b = this.box();
    return [b.l + (x / this.xMax) * (b.r - b.l), b.b - ((y - this.yMin) / (this.yMax - this.yMin)) * (b.b - b.t)];
  };
  Graph.prototype.toX = function (px) { var b = this.box(); return Math.max(0, Math.min(this.xMax, ((px - b.l) / (b.r - b.l)) * this.xMax)); };
  Graph.prototype.toY = function (py) { var b = this.box(); return this.yMin + ((b.b - py) / (b.b - b.t)) * (this.yMax - this.yMin); };
  Graph.prototype.clear = function () { this.live = []; this.extra = null; this.marks = null; this.draw(); };
  // Add a point. Axes grow to keep the whole line in view (autoX for runs with no end).
  Graph.prototype.add = function (x, y) {
    this.live.push([x, y]);
    if (this.o.autoY !== false && y > this.yMax) this.yMax = SK.niceCeil(y * 1.3);
    if (this.o.autoY !== false && y < this.yMin) this.yMin = -SK.niceCeil(-y * 1.3);
    if (this.o.autoX && x > this.xMax) this.xMax = SK.niceCeil(x * 1.5);
    // Long runs: keep at most ~2400 points by dropping every other one.
    if (this.live.length > 2400) this.live = this.live.filter(function (p, i, a) { return i % 2 === 0 || i === a.length - 1; });
  };
  Graph.prototype.addSeries = function (i, x, y) {
    this.extra = this.extra || this.o.series.map(function () { return []; });
    this.extra[i].push([x, y]);
    if (this.o.autoY !== false && y > this.yMax) this.yMax = SK.niceCeil(y * 1.3);
    if (this.o.autoX && x > this.xMax) this.xMax = SK.niceCeil(x * 1.5);
    if (this.extra[i].length > 2400) this.extra[i] = this.extra[i].filter(function (p, j, a) { return j % 2 === 0 || j === a.length - 1; });
  };
  Graph.prototype.resetScale = function () { this.yMin = this.o.yMin || 0; this.yMax = this.o.yMax; this.xMax = this.o.xMax; };
  Graph.prototype.valueAt = function (x) {
    var p = this.live; if (!p.length) return null;
    for (var i = 1; i < p.length; i++) if (p[i][0] >= x) { var a = p[i - 1], b = p[i], f = (x - a[0]) / ((b[0] - a[0]) || 1); return a[1] + f * (b[1] - a[1]); }
    return p[p.length - 1][1];
  };
  Graph.prototype.measureGradient = function (x) {
    var lastX = this.live[this.live.length - 1][0];
    x = Math.min(x, lastX);
    var h = Math.max(0.15, this.xMax / 80);
    var x1 = Math.max(0, x - h), x2 = Math.min(lastX, x + h);
    var m = (this.valueAt(x2) - this.valueAt(x1)) / ((x2 - x1) || 1);
    this.marks = { type: 'gradient', x: x, y: this.valueAt(x), m: m };
    this.draw();
    if (this.onMeasure) this.onMeasure('gradient', m, x);
  };
  Graph.prototype.measureArea = function (x1, x2) {
    var lastX = this.live[this.live.length - 1][0];
    x2 = Math.min(x2, lastX);
    if (x2 - x1 < 0.05) { this.marks = null; this.draw(); return; }
    var n = 200, s = 0, dx = (x2 - x1) / n;
    for (var i = 0; i < n; i++) s += (this.valueAt(x1 + i * dx) + this.valueAt(x1 + (i + 1) * dx)) / 2 * dx;
    this.marks = { type: 'area', x1: x1, x2: x2, a: s };
    this.draw();
    if (this.onMeasure) this.onMeasure('area', s, x1, x2);
  };
  Graph.prototype.draw = function () {
    var f = SK.fit(this.canvas); if (!f.w) return;
    var ctx = f.ctx; this.w = f.w; this.h = f.h;
    var b = this.box(), ink = SK.color('--ink'), dim = SK.color('--dim'), line = SK.color('--line'), col = SK.color(this.o.color || '--c1');
    ctx.clearRect(0, 0, f.w, f.h);
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    // Grid and ticks
    var xs = SK.niceStep(this.xMax, f.w < 340 ? 4 : 8), ys = SK.niceStep(this.yMax - this.yMin, 5);
    ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.fillStyle = dim; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (var x = 0; x <= this.xMax + 1e-9; x += xs) { var px = this.toPx(x, 0)[0]; ctx.beginPath(); ctx.moveTo(px, b.t); ctx.lineTo(px, b.b); ctx.stroke(); ctx.fillText(SK.fmt(x, dps(xs)), px, b.b + 4); }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (var y = Math.ceil(this.yMin / ys) * ys; y <= this.yMax + 1e-9; y += ys) { var py = this.toPx(0, y)[1]; ctx.beginPath(); ctx.moveTo(b.l, py); ctx.lineTo(b.r, py); ctx.stroke(); ctx.fillText(SK.fmt(y, dps(ys)), b.l - 6, py); }
    // Axes
    ctx.strokeStyle = dim; ctx.lineWidth = 1.5; ctx.beginPath();
    var zero = this.toPx(0, Math.max(this.yMin, Math.min(this.yMax, 0)))[1];
    ctx.moveTo(b.l, b.t); ctx.lineTo(b.l, b.b); ctx.moveTo(b.l, zero); ctx.lineTo(b.r, zero); ctx.stroke();
    ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '700 12px Inter, system-ui, sans-serif';
    ctx.fillText(this.o.yLabel, 8, 6);
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(this.o.xLabel, b.r, b.b - 4);
    var g = this;
    function path(pts) { ctx.beginPath(); pts.forEach(function (p, i) { var q = g.toPx(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); }
    ctx.save(); ctx.beginPath(); ctx.rect(b.l, b.t - 2, b.r - b.l, b.b - b.t + 4); ctx.clip();
    // Area shading
    var m = this.marks, d = this.drag;
    var ar = d ? { x1: Math.min(d.x1, d.x2), x2: Math.max(d.x1, d.x2) } : m && m.type === 'area' ? m : null;
    if (ar && this.live.length) {
      ctx.fillStyle = col; ctx.globalAlpha = 0.28; ctx.beginPath();
      var p0 = this.toPx(ar.x1, 0); ctx.moveTo(p0[0], zero);
      for (var i = 0; i <= 60; i++) { var xx = ar.x1 + (ar.x2 - ar.x1) * i / 60, q = this.toPx(xx, this.valueAt(xx)); ctx.lineTo(q[0], q[1]); }
      ctx.lineTo(this.toPx(ar.x2, 0)[0], zero); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    }
    // Target (dashed) and live line
    if (this.target) { ctx.setLineDash([8, 6]); ctx.lineWidth = 3; ctx.strokeStyle = SK.color('--c3'); path(this.target); ctx.setLineDash([]); }
    // Extra lines (o.series: [{label, color}]) share the axes: addSeries(i, x, y)
    (this.extra || []).forEach(function (pts, i) { if (pts.length) { ctx.lineWidth = 2.5; ctx.strokeStyle = SK.color(g.o.series[i].color); ctx.lineJoin = 'round'; path(pts); } });
    if (this.live.length && this.o.dots !== 'only') { ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.lineJoin = 'round'; path(this.live); }
    if (this.o.dots) {   // plotted points, as on a results graph
      ctx.strokeStyle = col; ctx.lineWidth = 2.2;
      this.live.forEach(function (p) { var q = g.toPx(p[0], p[1]); ctx.beginPath(); ctx.moveTo(q[0] - 5, q[1] - 5); ctx.lineTo(q[0] + 5, q[1] + 5); ctx.moveTo(q[0] - 5, q[1] + 5); ctx.lineTo(q[0] + 5, q[1] - 5); ctx.stroke(); });
    }
    // Tangent
    if (m && m.type === 'gradient') {
      var span = this.xMax / 5; ctx.strokeStyle = SK.color('--c2'); ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      path([[m.x - span, m.y - m.m * span], [m.x + span, m.y + m.m * span]]); ctx.setLineDash([]);
      var c = this.toPx(m.x, m.y); ctx.fillStyle = SK.color('--c2'); ctx.beginPath(); ctx.arc(c[0], c[1], 5, 0, 7); ctx.fill();
    }
    ctx.restore();
    if (this.o.series) {   // legend
      var lx = b.l + 8; ctx.font = '700 12px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      [{ label: this.o.liveLabel, color: this.o.color || '--c1' }].concat(this.o.series).forEach(function (s) {
        if (!s.label) return; ctx.fillStyle = SK.color(s.color); ctx.fillRect(lx, b.t + 6, 14, 4); ctx.fillStyle = ink; ctx.fillText(s.label, lx + 18, b.t + 8); lx += ctx.measureText(s.label).width + 34;
      });
    }
    // Labels for measurements
    var label = null;
    if (m && m.type === 'gradient') label = 'gradient at t = ' + SK.fmt(m.x, 1) + ' s: ' + SK.fmt(m.m, 2) + (this.o.gradUnit ? ' ' + this.o.gradUnit : '');
    if (m && m.type === 'area') label = 'area from ' + SK.fmt(m.x1, 1) + ' to ' + SK.fmt(m.x2, 1) + ' s: ' + SK.fmt(m.a, 1) + (this.o.areaUnit ? ' ' + this.o.areaUnit : '');
    if (d) label = 'drag to choose the time interval';
    if (!label && this.tool && this.live.length > 2) label = this.tool === 'gradient' ? 'Tap the line to draw a tangent' : 'Drag along the time axis to shade an area';
    if (label) {
      ctx.font = '700 12px Inter, system-ui, sans-serif'; var tw = ctx.measureText(label).width;
      ctx.fillStyle = SK.color('--panel-2'); ctx.fillRect(b.r - tw - 12, b.t, tw + 10, 20);
      ctx.fillStyle = ink; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(label, b.r - 7, b.t + 10);
    }
    // Hover readout
    if (this.hover && this.hover.x > b.l && this.hover.x < b.r && this.hover.y > b.t && this.hover.y < b.b) {
      var hx = this.toX(this.hover.x), hy = this.toY(this.hover.y);
      ctx.strokeStyle = dim; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath();
      ctx.moveTo(this.hover.x, b.t); ctx.lineTo(this.hover.x, b.b); ctx.moveTo(b.l, this.hover.y); ctx.lineTo(b.r, this.hover.y); ctx.stroke(); ctx.setLineDash([]);
      var txt = '(' + SK.fmt(hx, 1) + ', ' + SK.fmt(hy, 1) + ')';
      ctx.font = '600 12px Inter, system-ui, sans-serif'; ctx.fillStyle = ink; ctx.textAlign = this.hover.x > b.r - 80 ? 'right' : 'left'; ctx.textBaseline = 'bottom';
      ctx.fillText(txt, this.hover.x + (ctx.textAlign === 'left' ? 6 : -6), this.hover.y - 4);
    }
  };
  SK.Graph = Graph;

  // ---------- Missions ----------
  // defs: [{id, title, text, points, answer?: {unit, check(v) -> bool|string}}]
  // Returns {el, complete(id, score), isDone(id), refresh()}.
  SK.missions = function (defs) {
    var list = host.missions ? defs.filter(function (d) { return host.missions.indexOf(d.id) >= 0; }) : defs;
    var note = el('small', null, host.saving ? 'Completed missions earn points' : host.guest ? 'Log in to earn points for missions' : host.standalone ? 'Practice mode: not saved' : 'Preview: progress is not saved');
    var box = el('div', { class: 'sk-mlist' });
    var wrap = el('section', { class: 'sk-missions sk-card', 'aria-label': 'Missions' }, el('h3', null, 'Missions', note), box);
    var api = { el: wrap, list: list };
    function draw() {
      box.replaceChildren.apply(box, list.map(function (d, i) {
        var done = !!host.done[d.id];
        var row = el('div', { class: 'sk-m' + (done ? ' done' : '') + (api.active === d.id ? ' active' : ''), 'data-m': d.id },
          el('span', { class: 'ic', 'aria-hidden': 'true' }, done ? '✓' : String(i + 1)),
          el('div', null, el('div', { class: 't' }, d.title), el('div', { class: 'd' }, d.text), d.answer && !done ? answerBox(d) : null),
          el('span', { class: 'pts' }, done ? 'Done' : (d.points || 10) + ' pts'));
        return row;
      }));
    }
    function answerBox(d) {
      var input = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Your answer for: ' + d.title, placeholder: 'answer' });
      var msg = el('span', { class: 'msg', role: 'status' });
      function check() {
        var v = SK.parse(input.value);
        if (!isFinite(v)) { msg.className = 'msg bad'; msg.textContent = 'Type a number.'; return; }
        var r = d.answer.check(v);
        if (r === true) api.complete(d.id, 100, input);
        else { msg.className = 'msg bad'; msg.textContent = typeof r === 'string' ? r : 'Not quite. Measure again.'; }
      }
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') check(); });
      return el('div', { class: 'sk-answer' }, input, el('span', { class: 'd' }, d.answer.unit || ''), SK.button('Check', check), msg);
    }
    api.isDone = function (id) { return !!host.done[id]; };
    api.has = function (id) { return list.some(function (d) { return d.id === id; }); };
    api.complete = function (id, score, near) {
      if (!api.has(id) || host.done[id]) return;
      var d = list.filter(function (x) { return x.id === id; })[0];
      var r = (near || wrap).getBoundingClientRect();
      SK.confetti(r.left + Math.min(r.width / 2, 120), r.top + 10);
      snd.fanfare();
      host.report(id, score).then(function (res) {
        if (res && res.ok) SK.toast('Mission complete: ' + d.title + (res.points ? ' · +' + res.points + ' points' : ''));
        else if (res && res.error) SK.toast('Mission complete, but not saved: ' + res.error, 4000);
        else SK.toast('Mission complete: ' + d.title);
      });
      draw();
    };
    api.setActive = function (id) { api.active = id; draw(); };
    api.refresh = draw;
    draw();
    return api;
  };

  window.SimKit = SK;
})();
