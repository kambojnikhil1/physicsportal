"""Tiny SVG builder for redrawing exam figures in their original pixel space."""
import math, re, os
INK = '#231f20'
def f(v):
    s = f'{v:.1f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s

class Fig:
    def __init__(s, w, h, lw=1.3):
        s.w, s.h, s.lw = w, h, lw
        s.el = []
    # ---- primitives
    def _st(s, lw=None, dash=None, fill=None, op=None):
        a = ''
        if lw is not None and lw != s.lw: a += f' stroke-width="{f(lw)}"'
        if dash: a += f' stroke-dasharray="{dash}"'
        if fill: a += f' fill="{fill}"'
        if op: a += f' opacity="{op}"'
        return a
    def line(s, x1, y1, x2, y2, lw=None, dash=None):
        s.el.append(f'<path d="M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}"{s._st(lw, dash)}/>')
    def poly(s, pts, closed=False, lw=None, dash=None, fill=None):
        d = 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in pts) + ('Z' if closed else '')
        s.el.append(f'<path d="{d}"{s._st(lw, dash, fill)}/>')
    def path(s, d, lw=None, dash=None, fill=None):
        s.el.append(f'<path d="{d}"{s._st(lw, dash, fill)}/>')
    def rect(s, x, y, w, h, lw=None, fill=None, dash=None):
        s.el.append(f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}"{s._st(lw, dash, fill)}/>')
    def circle(s, x, y, r, lw=None, fill=None, dash=None):
        s.el.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}"{s._st(lw, dash, fill)}/>')
    def ellipse(s, x, y, rx, ry, lw=None, fill=None, dash=None):
        s.el.append(f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="{f(rx)}" ry="{f(ry)}"{s._st(lw, dash, fill)}/>')
    def dot(s, x, y, r=2.2):
        s.el.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{INK}" stroke="none"/>')
    def head(s, x, y, ang, size=8, open_=False, width=None):
        """arrowhead with tip at (x,y) pointing along ang (radians)."""
        w = width if width is not None else size * 0.42
        bx, by = x - size * math.cos(ang), y - size * math.sin(ang)
        px, py = -math.sin(ang) * w, math.cos(ang) * w
        pts = [(bx + px, by + py), (x, y), (bx - px, by - py)]
        if open_:
            s.poly(pts)
        else:
            s.el.append(f'<path d="M{f(pts[0][0])} {f(pts[0][1])}L{f(x)} {f(y)}L{f(pts[2][0])} {f(pts[2][1])}Z" fill="{INK}" stroke="none"/>')
    def arrow(s, x1, y1, x2, y2, size=8, lw=None, both=False, dash=None, open_=False):
        a = math.atan2(y2 - y1, x2 - x1)
        if open_:
            s.line(x1, y1, x2, y2, lw, dash)
        else:
            s.line(x1, y1, x2 - math.cos(a) * size * .6, y2 - math.sin(a) * size * .6, lw, dash)
        s.head(x2, y2, a, size, open_)
        if both: s.head(x1, y1, a + math.pi, size, open_); 
    def midhead(s, x1, y1, x2, y2, t=0.5, size=8, open_=True):
        """arrowhead on a ray at fraction t, pointing from 1 to 2"""
        a = math.atan2(y2 - y1, x2 - x1)
        x, y = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
        s.head(x + math.cos(a) * size / 2, y + math.sin(a) * size / 2, a, size, open_)
    def text(s, x, y, t, size=13, anchor='start', bold=False, italic=False, fill=None):
        a = f' font-size="{f(size)}"' if size != 13 else ''
        if anchor != 'start': a += f' text-anchor="{anchor}"'
        if bold: a += ' font-weight="bold"'
        if italic: a += ' font-style="italic"'
        s.el.append(f'<text x="{f(x)}" y="{f(y)}"{a}{" fill=%s" % chr(34)+fill+chr(34) if fill else ""}>{markup(t)}</text>')
    # ---- composite symbols
    def resistor(s, x1, y1, x2, y2, length=None, thick=9, wire=True):
        """resistor box centred on the wire from (x1,y1) to (x2,y2)"""
        L = math.hypot(x2 - x1, y2 - y1); a = math.atan2(y2 - y1, x2 - x1)
        ln = length or L
        cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
        s.el.append(f'<rect x="{f(cx - ln/2)}" y="{f(cy - thick/2)}" width="{f(ln)}" height="{f(thick)}" fill="#fff" transform="rotate({f(math.degrees(a))} {f(cx)} {f(cy)})"/>' if abs(a) > 1e-6 else
                    f'<rect x="{f(cx - ln/2)}" y="{f(cy - thick/2)}" width="{f(ln)}" height="{f(thick)}" fill="#fff"/>')
    def meter(s, x, y, r, label, size=None):
        s.circle(x, y, r, fill='#fff')
        s.text(x, y + (size or r * 1.1) * 0.36, label, size=size or r * 1.1, anchor='middle')
    def lamp(s, x, y, r):
        s.circle(x, y, r, fill='#fff'); k = r * 0.7071
        s.line(x - k, y - k, x + k, y + k); s.line(x - k, y + k, x + k, y - k)
    def cell(s, x, y, gap=6, long=22, short=11, vertical=False, thick=None):
        """single cell centred at x,y; long plate on the left/top"""
        if vertical:
            s.line(x - long/2, y - gap/2, x + long/2, y - gap/2); s.line(x - short/2, y + gap/2, x + short/2, y + gap/2, lw=thick or s.lw * 2.2)
        else:
            s.line(x - gap/2, y - long/2, x - gap/2, y + long/2); s.line(x + gap/2, y - short/2, x + gap/2, y + short/2, lw=thick or s.lw * 2.2)
    def svg(s):
        body = ''.join(s.el)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {s.w} {s.h}" width="{s.w}" height="{s.h}">'
                f'<g fill="none" stroke="{INK}" stroke-width="{f(s.lw)}" stroke-linecap="round" stroke-linejoin="round" '
                f'font-family="Arial,Helvetica,sans-serif" font-size="13">'
                + re.sub(r'<text', f'<text fill="{INK}" stroke="none"', body) + '</g></svg>')
    def save(s, name):
        os.makedirs('/home/user/work/figs', exist_ok=True)
        open(f'/home/user/work/figs/{name}.svg', 'w').write(s.svg())

def markup(t):
    """*x* italic, _{x} subscript, ^{x} superscript, plain otherwise. Escapes <&>."""
    t = t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    t = re.sub(r'\*([^*]+)\*', r'<tspan font-style="italic">\1</tspan>', t)
    t = re.sub(r'_\{([^}]*)\}', r'<tspan font-size=".7em" dy=".35em">\1</tspan><tspan dy="-.35em">​</tspan>', t)
    t = re.sub(r'\^\{([^}]*)\}', r'<tspan font-size=".7em" dy="-.55em">\1</tspan><tspan dy=".55em">​</tspan>', t)
    return t

def smooth(pts, t=0.5):
    """Catmull-Rom through points -> SVG path d"""
    d = f'M{f(pts[0][0])} {f(pts[0][1])}'
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i else pts[i]; p1, p2 = pts[i], pts[i + 1]; p3 = pts[i + 2] if i + 2 < len(pts) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) * t / 3, p1[1] + (p2[1] - p0[1]) * t / 3)
        c2 = (p2[0] - (p3[0] - p1[0]) * t / 3, p2[1] - (p3[1] - p1[1]) * t / 3)
        d += f'C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}'
    return d
