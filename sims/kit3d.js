/* Lab3D: the 3D bench for portal simulators (three.js scene + apparatus parts).
 * Load after kit.js and vendor/three-*.js, then call Lab3D.run({...}).
 *
 * Lab3D.run({
 *   id, title, tabs: [[value, label]], missions: [...as SimKit...],
 *   setup: function (L, tab) { build the scene, controls, L.step(dt), L.draw(time) },
 *   tile: function (L) { return function (p) {...} }   // p: 0..1, one loop of the moving thumbnail
 * })
 * Theory: sims/theory.js (loaded by the page) gives each sim its formulas, shown in a
 * box under the toolbox, with the student's own numbers put in.
 * Every sim gets, on the scene itself: zoom (buttons, pinch, wheel after a click or
 * with Ctrl), look around (drag), move (right-drag or two fingers), camera views
 * (L.views), labels on/off (L.label and L.note things). Under it: pause (space bar), step,
 * slow motion, and hide the values (to predict first).
 * Scale on the bench: 1 unit = 10 cm unless a sim says otherwise. y = 0 is the bench top.
 * ?tile=1 shows only the scene (used to record the moving tiles in img/sims).
 */
(function () {
  'use strict';
  var SK = window.SimKit, el = SK.el, T = window.THREE, PI = Math.PI;
  var V = function (x, y, z) { return new T.Vector3(x, y, z); };
  var Lab3D = {};

  // ---------- Textures drawn in code ----------
  function canvasTex(w, h, paint, repeat) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  }
  function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
  function woodPaint(base, dark) {
    return function (g, w, h) {
      var r = rnd(7); g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 260; i++) {
        var y = r() * h, a = 0.03 + r() * 0.1, amp = 1 + r() * 5, ph = r() * 6;
        g.strokeStyle = dark; g.globalAlpha = a; g.lineWidth = 0.6 + r() * 2.2; g.beginPath();
        for (var x = 0; x <= w; x += 16) { var yy = y + Math.sin(x / w * PI * 2 + ph) * amp; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
        g.stroke();
      }
      g.globalAlpha = 1;
    };
  }

  // ---------- Materials (one of each, shared) ----------
  var mats = {};
  function std(o) { return new T.MeshStandardMaterial(o); }
  var RECIPES = {
    steel: function () { return std({ color: 0xc9ced6, metalness: 1, roughness: 0.28 }); },
    iron: function () { return std({ color: 0x6d737c, metalness: 0.85, roughness: 0.5 }); },
    dark: function () { return std({ color: 0x23272e, metalness: 0.4, roughness: 0.55 }); },
    brass: function () { return std({ color: 0xd9a441, metalness: 1, roughness: 0.27 }); },
    copper: function () { return std({ color: 0xd27a48, metalness: 1, roughness: 0.3 }); },
    alu: function () { return std({ color: 0xe2e5ea, metalness: 0.95, roughness: 0.4 }); },
    gold: function () { return std({ color: 0xffc64a, metalness: 1, roughness: 0.2 }); },
    plastic: function () { return std({ color: 0x2b3340, roughness: 0.45 }); },
    cream: function () { return std({ color: 0xece7da, roughness: 0.55 }); },
    white: function () { return std({ color: 0xf5f6f8, roughness: 0.6 }); },
    red: function () { return std({ color: 0xd42a35, roughness: 0.35 }); },
    blue: function () { return std({ color: 0x1f5fd0, roughness: 0.35 }); },
    green: function () { return std({ color: 0x1f9d58, roughness: 0.4 }); },
    yellow: function () { return std({ color: 0xf2b705, roughness: 0.4 }); },
    black: function () { return std({ color: 0x0e1013, roughness: 0.6 }); },
    rubber: function () { return std({ color: 0x1a1c20, roughness: 0.92 }); },
    string: function () { return std({ color: 0xe9e2cf, roughness: 0.95 }); },
    wood: function () { return std({ map: canvasTex(1024, 512, woodPaint('#c28d57', '#5c3512')), roughness: 0.55 }); },
    pine: function () { return std({ map: canvasTex(1024, 256, woodPaint('#e3bd84', '#8d5a26')), roughness: 0.6 }); },
    bench: function () { return std({ map: canvasTex(1024, 1024, woodPaint('#8d5f38', '#2e1806'), [3, 2]), roughness: 0.5, metalness: 0.02 }); },
    // Glass: see-through with bright reflections (cheap enough for phones)
    glass: function () { return new T.MeshPhysicalMaterial({ color: 0xdcecff, transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0, clearcoat: 1, envMapIntensity: 1.8, side: T.DoubleSide, depthWrite: false }); },
    water: function () { return new T.MeshPhysicalMaterial({ color: 0x4aa8e8, transparent: true, opacity: 0.45, roughness: 0.08, clearcoat: 1, depthWrite: false }); }
  };
  function mat(m) {
    if (m && m.isMaterial) return m;
    if (typeof m === 'number') return mats[m] || (mats[m] = std({ color: m, roughness: 0.45 }));
    return mats[m] || (mats[m] = (RECIPES[m] || RECIPES.plastic)());
  }
  Lab3D.mat = mat;
  Lab3D.canvasTex = canvasTex;
  Lab3D.glow = function (color, k) { return std({ color: color, emissive: color, emissiveIntensity: k === undefined ? 1.5 : k, roughness: 0.4 }); };
  Lab3D.V = V;

  // ---------- The lab ----------
  Lab3D.run = function (def) {
    var tile = /[?&]tile=1/.test(location.search);
    var stage = el('canvas', { class: 'sk-stage l3-stage', role: 'img', 'aria-label': def.title + ': 3D experiment. Drag to look around.' });
    var app = document.getElementById('app');
    var L = { T: T, V: V, mat: mat, tile: tile, time: 0, stage: stage, SK: SK };
    var renderer;
    document.head.append(el('style', null,
      '.l3-stage{height:440px;cursor:grab}.l3-stage:active{cursor:grabbing}:root.fs .l3-stage{height:62vh;min-height:440px}'
      + '@media(max-width:600px){.l3-stage{height:330px}}'
      + '.l3-wrap{position:relative}.l3-hint{position:absolute;right:10px;bottom:10px;font-size:12px;font-weight:600;padding:3px 10px;border-radius:99px;background:rgba(8,14,32,.55);color:#e8eefc;pointer-events:none}'
      + '.l3-keys{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:5px}.l3-keys button,.l3-views button{border:1px solid rgba(160,185,240,.35);background:rgba(8,14,32,.62);color:#eef3ff;border-radius:9px;font-weight:700;cursor:pointer}.l3-keys button{width:36px;height:36px;font-size:17px;line-height:1;padding:0}.l3-keys button:hover,.l3-views button:hover{background:rgba(40,70,150,.85)}.l3-keys button.on{background:#2f66e0;border-color:#8fb2ff}'
      + '.l3-views{position:absolute;left:8px;top:8px;display:flex;flex-wrap:wrap;gap:5px;max-width:calc(100% - 64px)}.l3-views button{font-size:12px;padding:6px 10px}'
      + '.l3-segw{margin-top:8px;font-weight:600;font-size:14px}.l3-seg{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}.l3-seg .sk-btn{flex:1 1 auto;padding-left:9px;padding-right:9px}.l3-seg .sk-btn.on{background:var(--acc);color:var(--acc-ink);border-color:transparent}.l3-head{margin-top:12px;font-weight:800;font-size:13px;color:var(--dim);text-transform:uppercase;letter-spacing:.04em}'
      + '.l3-play{display:flex;gap:6px;flex-wrap:wrap}.l3-play .sk-btn{padding:6px 11px;min-height:36px;font-size:13.5px}.l3-play .sk-btn.on{background:var(--acc);color:var(--acc-ink);border-color:transparent}.l3-toggles{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}.l3-toggles button{border:1px solid var(--line);background:var(--panel-2);color:var(--dim);border-radius:99px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:650;cursor:pointer}.l3-toggles button.on{color:var(--ink);border-color:var(--acc);box-shadow:inset 0 0 0 1px var(--acc)}.l3-toggles button::before{content:"○ "}.l3-toggles button.on::before{content:"● ";color:var(--acc)}'
      + '.l3-theory{margin-top:14px;border:1px solid var(--line);border-left:4px solid var(--acc);border-radius:12px;padding:8px 12px;background:var(--panel-2)}.l3-theory summary{cursor:pointer;font-weight:800;font-size:14px}.l3-theory dl{margin:6px 0 0}.l3-theory dt{font-size:12.5px;color:var(--dim);font-weight:650;margin-top:8px}.l3-theory dd{margin:1px 0 0;font-family:"Cambria Math",Cambria,Georgia,serif;font-size:17px;line-height:1.45}.l3-theory dd small{display:block;font-family:Inter,system-ui,sans-serif;font-size:12.5px;color:var(--dim)}.l3-theory dd .live{display:block;color:var(--acc);font-weight:700;font-size:15px}.l3-theory .fr{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:center;line-height:1.15;font-size:.92em;margin:0 2px}.l3-theory .fr>:first-child{border-bottom:1.5px solid currentColor;padding:0 3px}.l3-theory .fr>:last-child{padding:0 3px}.l3-theory .sk-btn{margin-top:8px;font-size:13px;padding:5px 10px;min-height:34px}'
      + '.l3-read{margin-top:8px}.l3-read b{font-size:18px}'
      + '.l3-table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;margin-top:8px}.l3-table th,.l3-table td{border:1px solid var(--line);padding:4px 6px;text-align:center}.l3-table th{color:var(--dim)}'
      + '.l3-pick{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:8px;font-weight:600;font-size:14px}label.l3-pick{flex-wrap:nowrap}label.l3-pick input{flex:none;width:18px;height:18px}.l3-pick select{min-height:40px;border-radius:9px;border:1px solid var(--line);background:var(--panel-2);padding:0 8px;max-width:100%}'
      + '.l3-tile,.l3-tile body{padding:0;margin:0;overflow:hidden;background:#0d1733}.l3-tile .l3-stage{position:fixed;inset:0;width:100vw;height:100vh;border-radius:0}'));
    try { renderer = new T.WebGLRenderer({ canvas: stage, antialias: true, alpha: true, preserveDrawingBuffer: tile, powerPreference: 'high-performance' }); } catch (e) { renderer = null; }
    if (!renderer) {
      SK.host.connect(def.id).then(function () { app.append(el('div', { class: 'sk-card' }, el('b', null, 'This simulator needs 3D graphics (WebGL).'), el('p', { class: 'sk-help' }, 'Turn on hardware acceleration in the browser settings, or open the page in an up-to-date Chrome, Edge, Firefox or Safari.'))); });
      return;
    }
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    var maxDpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(maxDpr);
    var scene = new T.Scene(); L.scene = scene;
    var pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55; pm.dispose();
    var camera = new T.PerspectiveCamera(36, 1, 0.1, 400); L.camera = camera;
    var orbit = new T.OrbitControls(camera, stage);
    orbit.enableDamping = true; orbit.dampingFactor = 0.08; orbit.enablePan = true; orbit.maxPolarAngle = PI * 0.52; orbit.enableZoom = false;
    L.orbit = orbit;
    camera.layers.enable(1);   // layer 1: labels and other notes (the 🏷 button hides them)
    // Zoom: buttons, pinch, Ctrl + wheel, or the wheel after a click on the scene (so the page still scrolls).
    var glide = null, home = V(0, 0, 0);
    function zoom(k) { glide = null; var d = camera.position.clone().sub(orbit.target); d.setLength(Math.max(orbit.minDistance || 1, Math.min(L.far || 60, d.length() * k))); camera.position.copy(orbit.target).add(d); }
    function glideTo(pos, target) { glide = { p: pos, t: target, p0: camera.position.clone(), t0: orbit.target.clone(), u: 0 }; }
    var hot = false, fingers = {}, gap = 0;
    stage.addEventListener('pointerdown', function (e) { hot = true; glide = null; fingers[e.pointerId] = [e.clientX, e.clientY]; gap = 0; });
    stage.addEventListener('pointerleave', function () { hot = false; });
    window.addEventListener('pointermove', function (e) {
      if (!fingers[e.pointerId]) return; fingers[e.pointerId] = [e.clientX, e.clientY];
      var k = Object.keys(fingers); if (k.length !== 2) return;
      var a = fingers[k[0]], b = fingers[k[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap && d) zoom(gap / d); gap = d;
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function (e) { delete fingers[e.pointerId]; gap = 0; }); });
    stage.addEventListener('wheel', function (e) { if (!hot && !e.ctrlKey && !e.metaKey && !document.documentElement.classList.contains('fs')) return; e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); }, { passive: false });
    var sun = new T.DirectionalLight(0xfff3e2, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target, new T.HemisphereLight(0xdbe8ff, 0x4a3a2a, 0.35));
    L.sun = sun;
    L.light = function (size, x, y, z) {
      var c = sun.shadow.camera; c.left = -size; c.right = size; c.top = size; c.bottom = -size; c.near = 0.5; c.far = size * 6; c.updateProjectionMatrix();
      sun.position.set(x === undefined ? -size * 0.7 : x, y || size * 1.8, z || size * 1.1);
    };
    var world = null, base = V(0, 0, 0);

    // ---------- Building parts ----------
    function place(m, x, y, z, parent) { m.position.set(x || 0, y || 0, z || 0); (parent || L.root).add(m); return m; }
    function mesh(g, m, x, y, z, parent) { var o = new T.Mesh(g, mat(m)); var clear = o.material.transparent; o.castShadow = !clear; o.receiveShadow = !clear; return place(o, x, y, z, parent); }
    L.mesh = mesh;
    L.group = function (x, y, z, parent) { return place(new T.Group(), x, y, z, parent); };
    L.box = function (w, h, d, m, x, y, z, parent, r) { return mesh(new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r === undefined ? 0.04 : r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z, parent); };
    L.cyl = function (r, h, m, x, y, z, parent, r2, open) { return mesh(new T.CylinderGeometry(r2 === undefined ? r : r2, r, h, 40, 1, !!open), m, x, y, z, parent); };
    L.ball = function (r, m, x, y, z, parent) { return mesh(new T.SphereGeometry(r, 36, 24), m, x, y, z, parent); };
    L.ring = function (R, r, m, x, y, z, parent) { return mesh(new T.TorusGeometry(R, r, 14, 56), m, x, y, z, parent); };
    L.lathe = function (pts, m, x, y, z, parent) { return mesh(new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(p[0], p[1]); }), 48), m, x, y, z, parent); };
    // A rod between two points; L.span(rod, a, b) moves it again.
    L.rod = function (a, b, r, m, parent) { var o = mesh(new T.CylinderGeometry(r, r, 1, 14), m, 0, 0, 0, parent); L.span(o, a, b); return o; };
    var up = V(0, 1, 0);
    L.span = function (o, a, b) { var d = b.clone().sub(a), n = d.length() || 1e-4; o.position.copy(a).addScaledVector(d, 0.5); o.scale.y = n; o.quaternion.setFromUnitVectors(up, d.divideScalar(n)); };
    // A bendy wire through points
    L.wire = function (pts, m, r, parent) { return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(function (p) { return p.isVector3 ? p : V(p[0], p[1], p[2]); })), pts.length * 14, r || 0.035, 8), m || 'red', 0, 0, 0, parent); };
    // A lead that hangs down from a to b and lies near the bench
    L.lead = function (a, b, m) { var low = Math.min(a[1], b[1], 0.35) * 0.3 + 0.05; return L.wire([a, [a[0] * 0.8 + b[0] * 0.2, low + (a[1] - low) * 0.25, a[2] * 0.8 + b[2] * 0.2 + 0.25], [(a[0] + b[0]) / 2, low, (a[2] + b[2]) / 2 + 0.4], [a[0] * 0.2 + b[0] * 0.8, low + (b[1] - low) * 0.25, a[2] * 0.2 + b[2] * 0.8 + 0.25], b], m); };
    // A coil of wire along the x axis (rotate the result for other directions)
    L.coil = function (R, len, turns, r, m, parent) {
      var pts = [], n = Math.max(24, turns * 18);
      for (var i = 0; i <= n; i++) { var a = i / n * turns * 2 * PI; pts.push(V(-len / 2 + len * i / n, Math.cos(a) * R, Math.sin(a) * R)); }
      return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), n, r, 7), m || 'copper', 0, 0, 0, parent);
    };
    // A stretchy spring hanging down from y = 0; call .stretch(length)
    L.spring = function (R, turns, r, m, parent) {
      var g = L.group(0, 0, 0, parent), c = L.coil(R, 1, turns, r, m || 'steel', g); c.rotation.z = -PI / 2; c.position.y = -0.5;
      g.stretch = function (len) { g.scale.y = len; return g; };
      return g;
    };
    // Lab parts
    L.bench = function (w, d) { var b = L.box(w || 30, 0.5, d || 14, 'bench', 0, -0.25, 0, null, 0.05); b.castShadow = false; return b; };
    L.stand = function (x, z, h, armY, reach, parent) {
      var g = L.group(x, 0, z, parent);
      L.box(2, 0.22, 1.4, 'iron', 0, 0.11, 0, g, 0.06); L.cyl(0.075, h, 'steel', 0, h / 2, 0, g);
      if (armY) { L.box(0.34, 0.34, 0.34, 'iron', 0, armY, 0, g, 0.05); var a = L.cyl(0.055, Math.abs(reach), 'steel', reach / 2, armY, 0, g); a.rotation.z = PI / 2; var k = L.cyl(0.09, 0.24, 'dark', 0, armY, 0.26, g); k.rotation.x = PI / 2; }
      return g;
    };
    // A slotted mass, brass, with its value stamped on
    L.mass = function (r, h, x, y, z, parent, m) { return L.lathe([[0.02, 0], [r * 0.94, 0], [r, h * 0.12], [r, h * 0.88], [r * 0.94, h], [0.02, h]], m || 'brass', x, y, z, parent); };
    // A label that always faces the viewer
    L.label = function (text, x, y, z, o) {
      o = o || {};
      var c = document.createElement('canvas'), g = c.getContext('2d'), tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      var s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: o.depth !== false ? false : true, toneMapped: false })); s.renderOrder = 20; s.layers.set(1);
      var old = null;
      s.set = function (t) {
        t = String(t); if (t === old) return s; old = t; s.material.opacity = t ? 1 : 0;
        g.font = '700 44px Inter, system-ui, sans-serif'; var w = Math.ceil(g.measureText(t).width) + 40;
        if (c.width !== w || c.height !== 68) { c.width = w; c.height = 68; tex.dispose(); }
        g.clearRect(0, 0, w, 68); g.font = '700 44px Inter, system-ui, sans-serif';
        if (o.plain) { g.lineWidth = 7; g.strokeStyle = 'rgba(5,10,25,.75)'; g.lineJoin = 'round'; }
        else { g.fillStyle = 'rgba(8,14,32,.72)'; g.beginPath(); g.roundRect ? g.roundRect(0, 0, w, 68, 20) : g.rect(0, 0, w, 68); g.fill(); }
        g.textBaseline = 'middle'; g.textAlign = 'center'; if (o.plain) g.strokeText(t, w / 2, 37);
        g.fillStyle = o.color || '#f3f7ff'; g.fillText(t, w / 2, 37);
        var k = (o.size || 0.42) / 68; s.scale.set(w * k, 68 * k, 1); tex.needsUpdate = true; return s;
      };
      s.set(text); return place(s, x, y, z, o.parent);
    };
    // Anything that explains the scene (normals, angle arcs, distance lines): hidden with the labels
    L.note = function (o) { o.traverse(function (x) { x.layers.set(1); }); return o; };
    // Force/velocity arrow: .set(from, vector)
    L.arrow = function (color, r, parent) {
      var g = new T.Group(), m = std({ color: color, emissive: color, emissiveIntensity: 0.45, roughness: 0.5 }); r = r || 0.06;
      var shaft = new T.Mesh(new T.CylinderGeometry(r, r, 1, 14), m), head = new T.Mesh(new T.ConeGeometry(r * 2.6, r * 6, 20), m); g.add(shaft, head); (parent || L.root).add(g);
      g.set = function (from, v) {
        var n = v.length(); g.visible = n > 0.02; if (!g.visible) return g;
        var hd = Math.min(r * 6, n * 0.6), s = Math.max(0.001, n - hd); shaft.scale.y = s; shaft.position.y = s / 2; head.scale.setScalar(hd / (r * 6)); head.position.y = s + hd / 2;
        g.position.copy(from); g.quaternion.setFromUnitVectors(up, v.clone().divideScalar(n)); return g;
      };
      return g;
    };
    // A digital meter on the bench: .set('1.25 V')
    L.meter = function (name, x, z, o) {
      o = o || {};
      var g = L.group(x, 0, z, o.parent), k = o.scale || 1; g.scale.setScalar(k); g.rotation.y = o.turn || 0;
      L.box(1.9, 1.5, 0.9, o.body || 'yellow', 0, 0.75, 0, g, 0.12); L.box(1.66, 1.26, 0.06, 'plastic', 0, 0.78, 0.45, g, 0.05);
      var c = document.createElement('canvas'); c.width = 256; c.height = 96; var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      var scr = new T.Mesh(new T.PlaneGeometry(1.44, 0.54), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.set(0, 1.04, 0.49); g.add(scr);
      var knob = L.cyl(0.2, 0.14, 'black', 0, 0.42, 0.52, g); knob.rotation.x = PI / 2;
      ['red', 'black'].forEach(function (m, i) { var s = L.cyl(0.075, 0.16, m, i ? 0.55 : -0.55, 0.36, 0.52, g); s.rotation.x = PI / 2; });
      if (name) L.label(name, 0, 1.85, 0, { parent: g, size: 0.36 });
      var old = null, d = c.getContext('2d');
      g.set = function (t) {
        if (t === old) return; old = t; d.fillStyle = '#b8c9a3'; d.fillRect(0, 0, 256, 96); d.fillStyle = 'rgba(0,0,0,.12)'; d.fillRect(0, 0, 256, 6);
        d.fillStyle = '#16210f'; d.font = '700 50px "Courier New", ui-monospace, monospace'; d.textAlign = 'right'; d.textBaseline = 'middle'; d.fillText(t, 244, 52); tex.needsUpdate = true;
      };
      g.set(o.value || '0.00'); g.red = [x - 0.55 * k, 0.36 * k, z + 0.6 * k]; g.black = [x + 0.55 * k, 0.36 * k, z + 0.6 * k];
      return g;
    };
    // A centre-zero galvanometer: .set(-1 .. 1)
    L.galvo = function (x, z, o) {
      o = o || {}; var g = L.group(x, 0, z, o.parent); g.rotation.y = o.turn || 0;
      L.box(2.4, 1.9, 0.9, 'wood', 0, 0.95, 0, g, 0.08);
      var face = canvasTex(384, 256, function (c, w, h) {
        c.fillStyle = '#fbf8ee'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1b1f27'; c.fillStyle = '#1b1f27'; c.textAlign = 'center'; c.font = '700 24px Inter, sans-serif';
        for (var i = -10; i <= 10; i++) { var a = i * 0.09, r1 = 178, r2 = i % 5 ? 192 : 204, cx = w / 2, cy = 236; c.lineWidth = i % 5 ? 2 : 4; c.beginPath(); c.moveTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1); c.lineTo(cx + Math.sin(a) * r2, cy - Math.cos(a) * r2); c.stroke(); if (i % 5 === 0) c.fillText(String(Math.abs(i)), cx + Math.sin(a) * 158, cy - Math.cos(a) * 158 + 8); }
        c.font = '800 34px Inter, sans-serif'; c.fillText(o.unit || 'G', w / 2, 160);
      });
      var p = new T.Mesh(new T.PlaneGeometry(2.04, 1.36), std({ map: face, roughness: 0.6 })); p.position.set(0, 1.06, 0.462); g.add(p);
      var n = L.group(0, 0.46, 0.5, g); L.box(0.035, 1.02, 0.02, 'red', 0, 0.51, 0, n, 0.005); var hub = L.cyl(0.1, 0.06, 'black', 0, 0.46, 0.5, g); hub.rotation.x = PI / 2;
      ['red', 'black'].forEach(function (m, i) { var s = L.cyl(0.08, 0.18, m, i ? 0.8 : -0.8, 0.2, 0.5, g); s.rotation.x = PI / 2; });
      g.set = function (v) { n.rotation.z = -Math.max(-1, Math.min(1, v)) * 0.9; };
      g.set(0); return g;
    };
    // Bar magnet along x: north (red) on the +x end
    L.magnet = function (len, w, x, y, z, parent) {
      var g = L.group(x, y, z, parent); L.box(len / 2, w, w, 'red', len / 4, 0, 0, g, 0.03); L.box(len / 2, w, w, 'blue', -len / 4, 0, 0, g, 0.03);
      ['N', 'S'].forEach(function (s, i) {
        var t = canvasTex(96, 96, function (c) { c.fillStyle = '#fff'; c.font = '800 76px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 48, 52); });
        [[0, 0, w / 2 + 0.006, 0, 0], [0, w / 2 + 0.006, 0, -PI / 2, 0]].forEach(function (q) { var p = new T.Mesh(new T.PlaneGeometry(w * 0.8, w * 0.8), new T.MeshBasicMaterial({ map: t, transparent: true })); p.position.set((i ? -1 : 1) * (len / 2 - w * 0.6), q[1], q[2]); p.rotation.x = q[3]; g.add(p); });
      });
      return g;
    };
    // A dry cell or battery pack lying along x
    L.cell = function (x, z, n, parent) {
      var g = L.group(x, 0, z, parent); n = n || 1; L.box(1.5 * n + 0.3, 0.12, 0.9, 'black', 0, 0.06, 0, g);
      for (var i = 0; i < n; i++) { var cx = (i - (n - 1) / 2) * 1.5; [[0.95, 'dark', -0.2], [0.35, 'copper', 0.45]].forEach(function (q) { var c = L.cyl(0.33, q[0], q[1], cx + q[2], 0.46, 0, g); c.rotation.z = PI / 2; }); var t = L.cyl(0.11, 0.1, 'steel', cx + 0.68, 0.46, 0, g); t.rotation.z = PI / 2; }
      g.minus = [x - n * 0.75 - 0.05, 0.4, z]; g.plus = [x + n * 0.75 + 0.05, 0.4, z];
      return g;
    };
    // A filament lamp: .set(0 .. 1) brightness
    L.lamp = function (x, z, parent, shine) {
      var g = L.group(x, 0, z, parent); L.cyl(0.55, 0.16, 'black', 0, 0.08, 0, g); L.cyl(0.26, 0.42, 'brass', 0, 0.36, 0, g);
      L.lathe([[0.2, 0], [0.24, 0.1], [0.44, 0.4], [0.5, 0.66], [0.42, 0.95], [0.22, 1.12], [0.001, 1.17]], 'glass', 0, 0.55, 0, g);
      var fm = std({ color: 0x553311, emissive: 0xffb347, emissiveIntensity: 0 }); var f = L.coil(0.05, 0.34, 7, 0.013, fm, g); f.position.y = 1.18;
      L.rod(V(-0.17, 0.55, 0), V(-0.17, 1.18, 0), 0.012, 'steel', g); L.rod(V(0.17, 0.55, 0), V(0.17, 1.18, 0), 0.012, 'steel', g);
      var halo = new T.Sprite(new T.SpriteMaterial({ map: haloTex(), color: 0xffc56b, transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0 })); halo.position.y = 1.18; halo.scale.setScalar(3.2); g.add(halo);
      var pl = null; if (shine) { pl = new T.PointLight(0xffc27a, 0, 14, 1.6); pl.position.y = 1.2; g.add(pl); }
      g.set = function (b) { b = Math.max(0, Math.min(1, b)); fm.emissiveIntensity = b * 9; halo.material.opacity = b * 0.95; if (pl) pl.intensity = b * 14; };
      return g;
    };
    var halo_;
    function haloTex() { return halo_ || (halo_ = canvasTex(128, 128, function (c) { var r = c.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 128, 128); })); }
    L.halo = function (color, size, x, y, z, parent) { var s = new T.Sprite(new T.SpriteMaterial({ map: haloTex(), color: color, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return place(s, x, y, z, parent); };
    // A bench power supply with a digital display: .set('6.0 V')
    L.supply = function (x, z, o) {
      o = o || {}; var g = L.group(x, 0, z, o.parent); g.rotation.y = o.turn || 0; L.box(2.8, 1.7, 1.7, 'cream', 0, 0.9, 0, g, 0.08); L.box(2.6, 1.4, 0.05, 'dark', 0, 0.92, 0.85, g, 0.03);
      var c = document.createElement('canvas'); c.width = 256; c.height = 96; var tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; var d = c.getContext('2d'), old;
      var s = new T.Mesh(new T.PlaneGeometry(1.36, 0.5), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); s.position.set(-0.42, 1.24, 0.885); g.add(s);
      var kn = L.cyl(0.23, 0.2, 'alu', 0.85, 1.2, 0.95, g); kn.rotation.x = PI / 2;
      ['red', 'black'].forEach(function (m, i) { var t = L.cyl(0.09, 0.22, m, i ? 0.5 : -0.5, 0.5, 0.93, g); t.rotation.x = PI / 2; });
      g.set = function (t) { if (t === old) return; old = t; d.fillStyle = '#1a0405'; d.fillRect(0, 0, 256, 96); d.fillStyle = '#ff4a3d'; d.font = '700 52px "Courier New", ui-monospace, monospace'; d.textAlign = 'right'; d.textBaseline = 'middle'; d.fillText(t, 244, 52); tex.needsUpdate = true; };
      g.set(o.value || '0.0 V'); g.red = [x - 0.5, 0.5, z + 1.05]; g.black = [x + 0.5, 0.5, z + 1.05]; return g;
    };
    // A ruler lying along x, starting at x = 0. len in units (10 cm each), marked in cm
    L.ruler = function (len, x, y, z, parent) {
      var g = L.group(x, y, z, parent); L.box(len, 0.06, 0.42, 'pine', len / 2, 0, 0, g, 0.01);
      var t = canvasTex(2048, 86, function (c, w, h) { c.fillStyle = '#e9c98f'; c.fillRect(0, 0, w, h); c.fillStyle = '#231404'; c.textAlign = 'center'; c.font = '700 26px Inter, sans-serif'; var n = Math.round(len * 10); for (var i = 0; i <= n; i++) { var px = i / n * (w - 4) + 1; c.fillRect(px, 0, i % 10 ? 1.6 : 3, i % 10 ? (i % 5 ? 20 : 32) : 42); if (i % 10 === 0 && i && i < n) c.fillText(String(i), px, 72); } });
      var p = new T.Mesh(new T.PlaneGeometry(len, 0.42), std({ map: t, roughness: 0.6 })); p.rotation.x = -PI / 2; p.position.set(len / 2, 0.034, 0); p.receiveShadow = true; g.add(p); return g;
    };
    // A line that can be redrawn: .set([V...])
    L.line = function (color, max, o) {
      o = o || {}; var g = new T.BufferGeometry(), a = new Float32Array(max * 3); g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setDrawRange(0, 0);
      var ln = new T.Line(g, new T.LineBasicMaterial({ color: color, transparent: true, opacity: o.opacity || 1, toneMapped: false })); ln.frustumCulled = false; (o.parent || L.root).add(ln);
      ln.set = function (pts) { var n = Math.min(max, pts.length); for (var i = 0; i < n; i++) { a[i * 3] = pts[i].x; a[i * 3 + 1] = pts[i].y; a[i * 3 + 2] = pts[i].z; } g.attributes.position.needsUpdate = true; g.setDrawRange(0, n); return ln; };
      return ln;
    };
    // A rope or hose that can be bent every frame: .set(function (i) -> [x, y, z]), lying mostly in the x-y plane
    L.hose = function (n, r, m, parent) {
      var K = 9, g = new T.BufferGeometry(), a = new Float32Array((n + 1) * K * 3), b = new Float32Array((n + 1) * K * 3), ix = [], i, k;
      for (i = 0; i < n; i++) for (k = 0; k < K - 1; k++) { var q = i * K + k; ix.push(q, q + 1, q + K, q + 1, q + K + 1, q + K); }
      g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setAttribute('normal', new T.BufferAttribute(b, 3)); g.setIndex(ix);
      var o = mesh(g, m || 'string', 0, 0, 0, parent), P = []; o.frustumCulled = false; o.material.side = T.DoubleSide;
      o.set = function (fn) {
        for (i = 0; i <= n; i++) P[i] = fn(i);
        for (i = 0; i <= n; i++) {
          var p0 = P[Math.max(0, i - 1)], p1 = P[Math.min(n, i + 1)], tx = p1[0] - p0[0], ty = p1[1] - p0[1], d = Math.hypot(tx, ty) || 1; tx /= d; ty /= d;
          for (k = 0; k < K; k++) { var w = k / (K - 1) * 2 * PI, c = Math.cos(w), s = Math.sin(w), j = (i * K + k) * 3, nx = -ty * c, ny = tx * c; b[j] = nx; b[j + 1] = ny; b[j + 2] = s; a[j] = P[i][0] + nx * r; a[j + 1] = P[i][1] + ny * r; a[j + 2] = P[i][2] + s * r; }
        }
        g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; return o;
      };
      return o;
    };
    // Many small glowing balls (electrons, photons, gas): .put(i, x, y, z, scale), .done()
    L.swarm = function (n, r, m, parent) {
      var o = new T.InstancedMesh(new T.SphereGeometry(r, 12, 8), mat(m), n), M = new T.Matrix4(); o.frustumCulled = false; (parent || L.root).add(o);
      o.put = function (i, x, y, z, s) { s = s === undefined ? 1 : s; M.makeScale(s, s, s); M.setPosition(x, y, z); o.setMatrixAt(i, M); };
      o.done = function () { o.instanceMatrix.needsUpdate = true; };
      for (var i = 0; i < n; i++) o.put(i, 0, -999, 0, 0); return o;
    };
    // A flat screen you can paint on: .paint(function (ctx, w, h))
    L.screen = function (w, h, pw, ph, x, y, z, parent) {
      var c = document.createElement('canvas'); c.width = pw; c.height = ph; var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
      var p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, toneMapped: false })); p.paint = function (fn) { fn(c.getContext('2d'), pw, ph); t.needsUpdate = true; }; return place(p, x, y, z, parent);
    };

    // ---------- Dragging objects ----------
    // L.grab(object, {move(point), plane: normal vector (default faces the camera), start(), end(), tap(point)})
    var grabs = [], cur = null, moved = 0, tapP = null, ray = new T.Raycaster(), m2 = new T.Vector2(), plane = new T.Plane(), hitP = V(0, 0, 0), off = V(0, 0, 0);
    L.grab = function (o, opt) { grabs.push({ o: o, opt: opt }); };
    var downAt = [0, 0];
    function aim(e) { var r = stage.getBoundingClientRect(); m2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m2, camera); }
    function under() { var best = null, bd = 1e9; grabs.forEach(function (g) { if (!g.o.visible) return; var h = ray.intersectObject(g.o, true)[0]; if (h && h.distance < bd) { bd = h.distance; best = { g: g, p: h.point }; } }); return best; }
    stage.addEventListener('pointerdown', function (e) {
      aim(e); var u = under(); if (!u) return;
      cur = u.g; moved = 0; tapP = u.p.clone(); downAt = [e.clientX, e.clientY]; if (cur.opt.start) cur.opt.start(); if (cur.opt.move) orbit.enabled = false; try { stage.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ }
      plane.setFromNormalAndCoplanarPoint(cur.opt.plane || camera.getWorldDirection(V(0, 0, 0)), u.p); off.copy(cur.o.getWorldPosition(V(0, 0, 0))).sub(u.p); if (hint) hint.remove();
    }, true);
    stage.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' && !cur) return;
      aim(e); if (cur) { moved = Math.max(moved, Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1])); if (cur.opt.move && moved > 4 && ray.ray.intersectPlane(plane, hitP)) cur.opt.move(hitP.clone().add(off)); } else if (!e.buttons) stage.style.cursor = under() ? 'pointer' : '';
    });
    function drop() { if (!cur) return; var c = cur; cur = null; orbit.enabled = true; if (moved <= 6 && c.opt.tap) c.opt.tap(tapP); if (c.opt.end) c.opt.end(); }
    stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);

    // ---------- Panels ----------
    var side = el('div'), under_ = el('div'), read = el('div', { class: 'sk-readout l3-read' }), hint = el('div', { class: 'l3-hint' }, 'Drag to look around · pinch or + − to zoom'), viewBox = el('div', { class: 'l3-views' });
    L.add = function () { for (var i = 0; i < arguments.length; i++) side.append(arguments[i]); };
    L.row = function () { var r = el('div', { class: 'sk-row' }); for (var i = 0; i < arguments.length; i++) r.append(arguments[i]); side.append(r); return r; };
    L.slider = function (label, min, max, step, value, unit, onInput, dp) { var s = SK.slider({ label: label, min: min, max: max, step: step, value: value, unit: unit, decimals: dp === undefined ? (step < 0.1 ? 2 : step < 1 ? 1 : 0) : dp, onInput: onInput }); L.row(s); return s; };
    L.pick = function (label, opts, value, onChange) { var s = el('select', { 'aria-label': label }); opts.forEach(function (o) { s.append(el('option', { value: o[0], selected: String(o[0]) === String(value) }, o[1])); }); s.addEventListener('change', function () { onChange(s.value); }); side.append(el('div', { class: 'l3-pick' }, el('span', null, label), s)); s.pick = s; return s; };
    // Buttons in a row, one of them on: opts [[value, label]]
    L.seg = function (label, opts, value, onChange) {
      var box = el('div', { class: 'l3-seg', role: 'group', 'aria-label': label });
      function draw() { box.replaceChildren.apply(box, opts.map(function (o) { return el('button', { type: 'button', class: 'sk-btn' + (o[0] === value ? ' on' : ''), 'aria-pressed': String(o[0] === value), onclick: function () { if (o[0] === value) return; value = o[0]; draw(); onChange(value); } }, o[1]); })); }
      draw(); side.append(el('div', { class: 'l3-segw' }, el('span', null, label), box)); box.set = function (v) { value = v; draw(); }; return box;
    };
    L.head = function (t) { side.append(el('div', { class: 'l3-head' }, t)); };
    L.check = function (label, value, onChange) { var i = el('input', { type: 'checkbox', checked: !!value }); i.checked = !!value; i.addEventListener('change', function () { onChange(i.checked); }); side.append(el('label', { class: 'l3-pick' }, i, label)); return i; };
    L.help = function (t) { side.append(el('p', { class: 'sk-help' }, t)); };
    L.under = function () { for (var i = 0; i < arguments.length; i++) under_.append(arguments[i]); };
    // Switches for what the scene shows: list [[key, label, on]], kept in L.S.show or the object given
    L.toggles = function (label, list, show, onChange) {
      var box = el('div', { class: 'l3-toggles', role: 'group', 'aria-label': label });
      list.forEach(function (q) { show[q[0]] = !!q[2]; var b = el('button', { type: 'button', 'aria-pressed': String(!!q[2]), class: q[2] ? 'on' : '', onclick: function () { show[q[0]] = !show[q[0]]; b.classList.toggle('on', show[q[0]]); b.setAttribute('aria-pressed', String(show[q[0]])); if (onChange) onChange(q[0]); } }, q[1]); box.append(b); });
      side.append(el('div', { class: 'l3-segw' }, el('span', null, label), box)); return show;
    };
    // Live values under the scene: fn returns [[name, value], ...]
    L.readout = function (fn) { L.readFn = fn; };
    // Results table + plotted graph with a line of best fit.
    // o: {cols: [labels], row: fn -> [numbers], dp: [n], graph: {xLabel, yLabel, xMax, yMax, yMin}, gx, gy: column numbers, fit: 'line' | 'origin' | false, gradUnit, auto: true (plots without a button)}
    L.recorder = function (o) {
      var rows = [], g = new SK.Graph(Object.assign({ dots: 'only', color: '--c1' }, o.graph)), gx = o.gx === undefined ? 0 : o.gx, gy = o.gy === undefined ? o.cols.length - 1 : o.gy;
      var body = el('tbody'), fit = el('p', { class: 'sk-help', role: 'status' });
      function num(v, i) { return (+v).toFixed(o.dp ? o.dp[i] : 2); }
      function draw() {
        body.replaceChildren.apply(body, rows.map(function (r) { return el('tr', null, r.map(function (v, i) { return el('td', null, num(v, i)); })); }));
        g.clear(); g.target = null; rows.forEach(function (r) { g.add(r[gx], r[gy]); });
        fit.textContent = rows.length < 3 && o.fit !== false ? 'Record at least 3 readings to get a line of best fit.' : '';
        if (o.fit !== false && rows.length >= 3) {
          var n = rows.length, sx = 0, sy = 0, sxx = 0, sxy = 0; rows.forEach(function (r) { sx += r[gx]; sy += r[gy]; sxx += r[gx] * r[gx]; sxy += r[gx] * r[gy]; });
          var den = n * sxx - sx * sx, m, c; if (o.fit === 'origin') { m = sxy / sxx; c = 0; } else { m = (n * sxy - sx * sy) / den; c = (sy - m * sx) / n; }
          if (isFinite(m) && isFinite(c) && Math.abs(den) > 1e-12) { g.target = [[0, c], [g.xMax, m * g.xMax + c]]; fit.textContent = 'Best-fit line: gradient = ' + (+m.toPrecision(3)) + (o.gradUnit ? ' ' + o.gradUnit : '') + (o.fit === 'origin' ? '' : ', y-intercept = ' + (+c.toPrecision(3))); }
        }
        g.draw(); if (api.onchange) api.onchange(rows);
      }
      var api = { rows: rows, graph: g, axis: function (i, label) { gx = i; g.o.xLabel = label; g.resetScale(); draw(); }, clear: function () { rows.length = 0; g.resetScale(); draw(); }, add: function (r) { r = r || o.row(); if (!r) return; rows.push(r); rows.sort(function (a, b) { return a[gx] - b[gx]; }); if (rows.length > 14) rows.shift(); draw(); SK.sound.click(); } };
      L.row(SK.button('✎ Record reading', function () { api.add(); }, 'go'), SK.button('Clear', api.clear));
      under_.append(el('div', { class: 'sk-graphs' }, g.wrap, el('div', { class: 'sk-card' }, el('table', { class: 'l3-table' }, el('thead', null, el('tr', null, o.cols.map(function (c) { return el('th', null, c); }))), body), fit)));
      draw(); return api;
    };
    L.graph = function (o) { var g = new SK.Graph(o); under_.append(el('div', { class: 'sk-graphs' }, g.wrap)); requestAnimationFrame(function () { g.draw(); }); return g; };
    // Missions
    L.done = function (id) { if (L.missions && !tile) L.missions.complete(id, 100, stage); };

    // ---------- Camera ----------
    // The view is fitted so that a box of half-width `half` stays in view on narrow screens too.
    L.view = function (pos, target, fov, half) {
      glide = null; home.set(target[0], target[1], target[2]); camera.fov = fov || 36; L.half = half; base.set(pos[0], pos[1], pos[2]); orbit.target.set(target[0], target[1], target[2]); fitCam();
    };
    // Named camera positions: L.views([['Top', [x, y, z], [target]], ...])
    L.views = function (list) {
      if (tile) return;
      viewBox.replaceChildren.apply(viewBox, list.map(function (v) { return el('button', { type: 'button', onclick: function () {
        var t = V(v[2][0], v[2][1], v[2][2]), p = V(v[1][0], v[1][1], v[1][2]), d = p.clone().sub(t), k = 1, half = v[3] || L.half; if (half) k = Math.max(1, half / (Math.tan(camera.fov * PI / 360) * camera.aspect) / d.length()); glideTo(t.clone().addScaledVector(d, k), t);
      } }, v[0]); }));
    };
    function fitCam() {
      glide = null; orbit.target.copy(home); var d = base.clone().sub(orbit.target), a = camera.aspect || 1.6, k = 1;
      if (L.half) { var need = L.half / (Math.tan(camera.fov * PI / 360) * a); k = Math.max(1, need / d.length()); }
      camera.position.copy(orbit.target).addScaledVector(d, k); L.far = d.length() * k * 2.2; orbit.minDistance = d.length() * 0.12; camera.updateProjectionMatrix(); orbit.update();
    }
    var lastW = 0, lastH = 0;
    function size() {
      var r = stage.getBoundingClientRect(); if (!r.width || !r.height) return; if (Math.abs(r.width - lastW) < 1 && Math.abs(r.height - lastH) < 1) return;
      var first = !lastW || Math.abs(r.width / r.height - lastW / lastH) > 0.02; lastW = r.width; lastH = r.height; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); if (first) fitCam();
    }

    // ---------- Tabs, loop ----------
    function dispose(o) { o.traverse(function (x) { if (x.geometry) x.geometry.dispose(); var m = x.material; if (m) { var shared = Object.keys(mats).some(function (k) { return mats[k] === m; }); if (!shared) { if (m.map && m.map !== halo_) m.map.dispose(); m.dispose(); } } }); }
    function open(tab) {
      if (world) { scene.remove(world); dispose(world); }
      world = new T.Group(); scene.add(world); L.root = world; L.tab = tab; L.step = L.draw = L.readFn = null; grabs = []; cur = null; orbit.enabled = true; viewBox.replaceChildren(); L.close = L.close && L.close(); L.time = 0; L.speed = 1; SK.sound.hum(null);
      side.replaceChildren(); under_.replaceChildren(); read.replaceChildren(); sun.intensity = 2.4; scene.environmentIntensity = 0.55; scene.background = null; stage.style.background = '';
      L.light(9); def.setup(L, tab); lastW = 0; size(); theory(tab);
      if (L.missions && def.active) L.missions.setActive(def.active[tab] || null);
    }
    L.open = open;
    // Theory box: window.SimTheory[id][tab or '*'] = [[what, formula html, note, live(S, L) -> text], ...]
    var thOpen = true, thNum = false, thLive = [];
    function theory(tab) {
      thLive = []; var all = (window.SimTheory || {})[def.id]; if (!all || tile) return; var list = (all[tab] || []).concat(all['*'] || []); if (!list.length) return;
      var dl = el('dl'); list.forEach(function (q) { var dd = el('dd'); dd.innerHTML = q[1] + (q[2] ? '<small>' + q[2] + '</small>' : ''); if (q[3]) { var o = el('span', { class: 'live' }); dd.append(o); thLive.push([o, q[3]]); } dl.append(el('dt', null, q[0]), dd); });
      var b = thLive.length ? el('button', { type: 'button', class: 'sk-btn', onclick: function () { thNum = !thNum; b.textContent = thNum ? '🙈 Hide my numbers' : '🔢 Put my numbers in'; nums(); } }, thNum ? '🙈 Hide my numbers' : '🔢 Put my numbers in') : null;
      var d = el('details', { class: 'l3-theory' }, el('summary', null, '📖 Theory'), dl, b); d.open = thOpen; d.addEventListener('toggle', function () { thOpen = d.open; }); var hp = side.lastElementChild; if (hp && hp.classList.contains('sk-help')) side.insertBefore(d, hp); else side.append(d); nums();
    }
    function nums() { thLive.forEach(function (q) { var t = ''; if (thNum && L.values !== false) { try { t = q[1](L.S || {}, L, SK) || ''; } catch (e) { t = ''; } } if (q[0].textContent !== t) q[0].textContent = t; }); }
    var rate = 1, acc = 0, last = 0, DT = 1 / 120, visible = true, slow = 0, readAt = 0;
    function frame(ts) {
      requestAnimationFrame(frame);
      if (!visible) { last = 0; return; }
      var real = Math.min(0.1, (ts - (last || ts)) / 1000); last = ts;
      // Slow device: drop to standard sharpness, then switch shadows off.
      if (real > 0.045) slow++; else if (slow > 0) slow -= 0.5;
      if (slow > 40) { slow = 0; if (renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); lastW = 0; } else if (sun.castShadow) sun.castShadow = false; }
      acc += real * L.speed * rate; while (acc >= DT) { L.time += DT; if (L.step) L.step(DT); acc -= DT; }
      size(); if (L.draw) L.draw(L.time, real * rate);
      if (glide) { glide.u = Math.min(1, glide.u + real / 0.7); var q = glide.u * glide.u * (3 - 2 * glide.u); camera.position.lerpVectors(glide.p0, glide.p, q); orbit.target.lerpVectors(glide.t0, glide.t, q); if (glide.u >= 1) glide = null; }
      orbit.update(); renderer.render(scene, camera);
      if (L.readFn && ts - readAt > 120) { readAt = ts; nums(); read.replaceChildren.apply(read, L.readFn().filter(function (p) { return p[0] || p[1]; }).map(function (p) { return el('span', null, p[0] + ' ', el('b', null, L.values || !p[0] ? p[1] : '• • •')); })); }
    }
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; }).observe(stage);

    if (tile) {
      document.documentElement.classList.add('l3-tile'); app.append(stage); L.missions = null;
      open(def.tileTab || (def.tabs ? def.tabs[0][0] : null)); var fn = def.tile ? def.tile(L) : null, prev = 0; fitCam();
      window.__tile = function (p, sec) { if (fn) fn(p); else { var n = Math.round(sec / DT) - prev; prev += n; while (n-- > 0) { L.time += DT; if (L.step) L.step(DT); } if (L.draw) L.draw(L.time, 1 / 30); } if (fn && L.keepDraw && L.draw) L.draw(L.time, 1 / 30); lastW = 0; size(); renderer.render(scene, camera); };
      return;
    }
    SK.host.connect(def.id).then(function () {
      L.missions = SK.missions(def.missions);
      if (def.preset) def.preset(SK.host.preset);   // older saved settings
      var vals = (def.tabs || []).map(function (t) { return t[0]; }), t0 = vals.indexOf(SK.host.preset.tab) >= 0 ? SK.host.preset.tab : vals[0] || null;
      var tabs = def.tabs && def.tabs.length > 1 ? SK.tabs(def.tabs.map(function (t) { return { value: t[0], label: t[1] }; }), t0, open) : null;
      var play = el('div', { class: 'l3-play', role: 'toolbar', 'aria-label': 'Time' }), tools = el('div', null, el('div', { class: 'sk-row' }, play), read);
      function tkey(txt, title, fn) { var b = el('button', { type: 'button', class: 'sk-btn', title: title, onclick: fn }, txt); play.append(b); return b; }
      function key(txt, title, fn) { return el('button', { type: 'button', title: title, 'aria-label': title, onclick: fn }, txt); }
      function put(b, on, txt) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); if (txt) b.textContent = txt; }
      var tag = key('🏷', 'Show or hide labels', function () { L.labels(!camera.layers.isEnabled(1)); }); tag.classList.add('on');
      L.labels = function (on) { if (on) camera.layers.enable(1); else camera.layers.disable(1); put(tag, on); };
      var slowOn = false, pause = tkey('⏸ Pause', 'Pause or play (space bar)', function () { rate = rate ? 0 : slowOn ? 0.25 : 1; put(pause, !rate, rate ? '⏸ Pause' : '▶ Play'); stepB.style.display = rate ? 'none' : ''; }), stepB = tkey('⏭ Step', 'Move on a little', function () { for (var i = 0; i < 6; i++) { L.time += DT; if (L.step) L.step(DT); } }); stepB.style.display = 'none';
      document.addEventListener('keydown', function (e) { if (e.key === ' ' && !(e.target.closest && e.target.closest('button,input,select,textarea,summary,a'))) { e.preventDefault(); pause.click(); } });
      var slowB = tkey('🐢 Slow motion', 'Four times slower', function () { slowOn = !slowOn; if (rate) rate = slowOn ? 0.25 : 1; put(slowB, slowOn); }); L.values = true; var valB = tkey('👁 Values', 'Show or hide the values: predict first, then check', function () { L.values = !L.values; put(valB, L.values); }); put(valB, true);
      var keys = el('div', { class: 'l3-keys', role: 'toolbar', 'aria-label': 'View' }, key('+', 'Zoom in', function () { zoom(0.82); }), key('−', 'Zoom out', function () { zoom(1.22); }), key('⟲', 'Reset the view', fitCam), tag);
      app.append.apply(app, SK.layout({
        top: el('div', { class: 'sk-top' }, el('div', { class: 'sk-title' }, def.title), tabs, SK.sound.button()),
        main: [el('div', { class: 'sk-card' }, el('div', { class: 'l3-wrap' }, stage, keys, viewBox, hint), tools), under_], side: [side], foot: [L.missions.el] }));
      setTimeout(function () { hint.remove(); }, 6000); stage.addEventListener('pointerdown', function () { hint.remove(); });
      open(t0); requestAnimationFrame(frame); window.__lab = L;
    });
  };
  window.Lab3D = Lab3D;
})();
