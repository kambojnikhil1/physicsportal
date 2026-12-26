/* Blocks2D: a small rigid-body engine in the x-y plane (convex shapes, friction, stacking)
 * for the simulator games. Units: metres, kilograms, seconds.
 * var w = new Blocks2D(9.8); w.box(x, y, wide, high, mass); w.round(x, y, r, mass); w.step(1/120)
 * Bodies sleep (hold still) until something touches them. body.hit = biggest knock so far (m/s).
 */
(function () {
  'use strict';
  function World(g) { this.g = g; this.bodies = []; this.add([[-500, -20], [500, -20], [500, 0], [-500, 0]], 0, 0, 0, 0); }
  World.prototype.add = function (pts, x, y, m, I) { var r = 0; pts.forEach(function (p) { r = Math.max(r, Math.hypot(p[0], p[1])); }); var b = { p: pts, x: x, y: y, a: 0, vx: 0, vy: 0, w: 0, im: m ? 1 / m : 0, ii: I ? 1 / I : 0, m: m, r: r, e: 0.1, f: 0.55, asleep: !!m, hit: 0, solid: true }; this.bodies.push(b); return b; };
  World.prototype.box = function (x, y, w, h, m) { return this.add([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], x, y, m, m * (w * w + h * h) / 12); };
  World.prototype.round = function (x, y, r, m) { var p = []; for (var i = 0; i < 14; i++) p.push([r * Math.cos(i / 14 * 2 * Math.PI), r * Math.sin(i / 14 * 2 * Math.PI)]); return this.add(p, x, y, m, 0.4 * m * r * r); };
  World.prototype.remove = function (b) { var i = this.bodies.indexOf(b); if (i > 0) this.bodies.splice(i, 1); this.bodies.forEach(function (o) { if (o.m) o.asleep = false; }); };
  function verts(b) { var c = Math.cos(b.a), s = Math.sin(b.a); return b.p.map(function (q) { return [b.x + c * q[0] - s * q[1], b.y + s * q[0] + c * q[1]]; }); }
  function best(A, B) { var bs = -1e9, bi = 0, bn; for (var i = 0; i < A.length; i++) { var p = A[i], q = A[(i + 1) % A.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny); nx /= l; ny /= l; var mn = 1e9; for (var j = 0; j < B.length; j++) mn = Math.min(mn, (B[j][0] - p[0]) * nx + (B[j][1] - p[1]) * ny); if (mn > bs) { bs = mn; bi = i; bn = [nx, ny]; } } return { s: bs, i: bi, n: bn }; }
  function clip(P, n, c) { var out = [], d0 = P[0][0] * n[0] + P[0][1] * n[1] - c, d1 = P[1][0] * n[0] + P[1][1] * n[1] - c; if (d0 <= 0) out.push(P[0]); if (d1 <= 0) out.push(P[1]); if (d0 * d1 < 0) { var t = d0 / (d0 - d1); out.push([P[0][0] + t * (P[1][0] - P[0][0]), P[0][1] + t * (P[1][1] - P[0][1])]); } return out; }
  function touch(a, b) {
    var A = verts(a), B = verts(b), q = best(A, B); if (q.s > 0) return []; var u = best(B, A); if (u.s > 0) return []; var flip = u.s > q.s + 0.002, R = flip ? B : A, I = flip ? A : B, f = flip ? u : q, n = f.n, k = 0, mn = 1e9;
    for (var i = 0; i < I.length; i++) { var p = I[i], o = I[(i + 1) % I.length], l = Math.hypot(o[0] - p[0], o[1] - p[1]), d = ((o[1] - p[1]) * n[0] + (p[0] - o[0]) * n[1]) / l; if (d < mn) { mn = d; k = i; } }
    var P = [I[k], I[(k + 1) % I.length]], r0 = R[f.i], r1 = R[(f.i + 1) % R.length], L = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]), t = [(r1[0] - r0[0]) / L, (r1[1] - r0[1]) / L]; P = clip(P, [-t[0], -t[1]], -(r0[0] * t[0] + r0[1] * t[1])); if (P.length < 2) return []; P = clip(P, t, r1[0] * t[0] + r1[1] * t[1]);
    var s = flip ? -1 : 1; return P.map(function (p) { return { p: p, d: -((p[0] - r0[0]) * n[0] + (p[1] - r0[1]) * n[1]), n: [n[0] * s, n[1] * s] }; }).filter(function (c) { return c.d >= 0; });
  }
  World.prototype.step = function (dt) {
    var W = this, bs = W.bodies, C = [], g = W.g; bs.forEach(function (b) { if (b.im && !b.asleep) { b.vy -= g * dt; } });
    for (var i = 0; i < bs.length; i++) for (var j = i + 1; j < bs.length; j++) { var a = bs[i], b = bs[j]; if (!a.im && !b.im) continue; if ((a.asleep || !a.im) && (b.asleep || !b.im)) continue; if (i && Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue; var m = touch(a, b); if (!m.length) continue; if (a.im && b.im && (a.asleep || b.asleep)) { bs.forEach(function (o) { if (o.asleep) { o.asleep = false; } }); }
      m.forEach(function (c) { c.a = a; c.b = b; c.ra = [c.p[0] - a.x, c.p[1] - a.y]; c.rb = [c.p[0] - b.x, c.p[1] - b.y]; c.pn = c.pt = 0; var n = c.n, ta = c.ra[0] * n[1] - c.ra[1] * n[0], tb = c.rb[0] * n[1] - c.rb[1] * n[0]; c.mn = 1 / (a.im + b.im + ta * ta * a.ii + tb * tb * b.ii); var x = -n[1], y = n[0], ua = c.ra[0] * y - c.ra[1] * x, ub = c.rb[0] * y - c.rb[1] * x; c.mt = 1 / (a.im + b.im + ua * ua * a.ii + ub * ub * b.ii); c.f = Math.sqrt(a.f * b.f); var v = rel(c), vn = v[0] * n[0] + v[1] * n[1]; c.bias = Math.min(3, 0.18 / dt * Math.max(0, c.d - 0.008)); c.res = vn < -1 ? -vn * Math.max(a.e, b.e) : 0; C.push(c); }); }
    function rel(c) { var a = c.a, b = c.b; return [b.vx - b.w * c.rb[1] - a.vx + a.w * c.ra[1], b.vy + b.w * c.rb[0] - a.vy - a.w * c.ra[0]]; }
    function push(c, x, y) { var a = c.a, b = c.b; a.vx -= x * a.im; a.vy -= y * a.im; a.w -= (c.ra[0] * y - c.ra[1] * x) * a.ii; b.vx += x * b.im; b.vy += y * b.im; b.w += (c.rb[0] * y - c.rb[1] * x) * b.ii; }
    for (var k = 0; k < 14; k++) C.forEach(function (c) { var n = c.n, v = rel(c), p = (Math.max(c.bias, c.res) - (v[0] * n[0] + v[1] * n[1])) * c.mn, o = c.pn; c.pn = Math.max(0, o + p); p = c.pn - o; push(c, n[0] * p, n[1] * p); v = rel(c); var t = (v[0] * n[1] - v[1] * n[0]) * c.mt, q = c.pt, lim = c.f * c.pn; c.pt = Math.max(-lim, Math.min(lim, q + t)); t = c.pt - q; push(c, -n[1] * t, n[0] * t); });
    C.forEach(function (c) { c.a.hit = Math.max(c.a.hit, c.pn * c.a.im); c.b.hit = Math.max(c.b.hit, c.pn * c.b.im); c.a.touched = c.b.touched = true; });
    bs.forEach(function (b) { if (!b.im || b.asleep) return; b.x += b.vx * dt; b.y += b.vy * dt + 0.5 * g * dt * dt; b.a += b.w * dt; b.w *= 0.998; if (Math.hypot(b.vx, b.vy) < 0.03 && Math.abs(b.w) < 0.05) { b.vx *= 0.9; b.vy *= 0.9; b.w *= 0.8; } });
    return C.length;
  };
  World.prototype.moving = function () { return this.bodies.some(function (b) { return b.im && !b.asleep && (Math.hypot(b.vx, b.vy) > 0.25 || Math.abs(b.w) > 0.4); }); };
  window.Blocks2D = World;
})();
