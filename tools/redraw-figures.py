import sys; sys.path.insert(0, __import__('os').path.dirname(__file__))
# Redraws simple question figures as SVG (img/figures/). Needs ims.json: the bank's image list in order
# (question-bank.normalized.json images flattened). Each @fig(n) draws image n in its original pixel space.
from figkit import Fig, smooth
import json
ims = json.load(open('/home/user/work/ims.json'))
def F(n, lw=1.4):
    im = ims[n]; fg = Fig(im['width'], im['height'], lw); fg.name = im['svg'].split('/')[-1][:-4]; return fg
DONE = {}
def fig(n):
    def deco(fn): DONE[n] = fn; return fn
    return deco

@fig(0)
def _(g):
    g.arrow(60.5, 162.5, 60.5, 8, 10); g.arrow(60.5, 162.5, 318, 162.5, 10)
    g.path('M60.5 162.5L113 162.5C135 162.5 140 140 150 110C160 75 172 40 208 38.5C235 38 250 44 258 56C266 68 268.5 90 268.5 115L268.5 162.5')
    g.line(113, 158, 113, 167); g.line(208, 34, 208, 43); g.line(264, 115, 273, 115)
    g.text(7, 56, 'speed', 16); g.text(43, 170, '0', 16); g.text(56, 187, '0', 16); g.text(238, 188, 'time', 16)
    g.text(81, 160, 'P', 16); g.text(140, 91, 'Q', 16); g.text(262, 59, 'R', 16); g.text(273, 147, 'S', 16)

@fig(16)
def _(g):
    x0, y0, dy, dx = 101, 247.5, 19.58, 5.4875
    g.line(x0, y0, x0, 12.5); g.line(x0, y0, x0 + 40 * dx, y0)
    for i in range(13):
        y = y0 - i * dy; g.line(x0 - 5, y, x0, y); g.text(x0 - 6, y + 5.3, str(i * 10), 16, 'end')
    for i in range(5):
        x = x0 + i * 10 * dx; g.line(x, y0, x, y0 + 5); g.text(x, y0 + 18, str(i * 10), 16, 'middle')
    g.line(x0, 12.5, x0 + 40 * dx, 12.5, lw=0.8, dash='4 3'); g.line(x0 + 40 * dx, 12.5, x0 + 40 * dx, y0, lw=0.8, dash='4 3')
    g.line(x0, y0 - 2 * dy, x0 + 40 * dx, 12.5, lw=1.6)
    g.text(32, 68, 'velocity', 15, 'middle'); g.line(7, 72, 58, 72, lw=1); g.text(32, 86, 'm / s', 15, 'middle')
    g.text(268, 292, 'time / s', 15.5, 'middle')

@fig(2)
def _(g):
    for lab, x in (('A', 37), ('B', 172), ('C', 308), ('D', 443)): g.text(x, 18, lab, 14, 'middle', bold=True)
    g.arrow(6, 70, 67.5, 51, 10); g.arrow(162.5, 91, 182.5, 30, 10); g.arrow(340, 70.5, 277.5, 51, 10); g.arrow(454, 91, 434, 30, 10)

@fig(7)
def _(g):
    g.circle(96, 96, 43, fill='#231f20')
    for a, b, c, d in ((96, 8, 96, 46), (96, 146, 96, 184), (8, 96, 46, 96), (146, 96, 184, 96)):
        g.arrow(a, b, c, d, 9, both=True)

@fig(11)
def _(g):
    y0, yt, yb, yr = 11, 67.5, 168.5, 147.5
    g.poly([(149.5, y0), (8, y0), (8, 117.5), (73, 117.5)])
    g.poly([(194.5, y0), (337, y0), (337, yr), (198, yr)])
    g.circle(153, y0, 3.5, fill='#fff'); g.circle(191, y0, 3.5, fill='#fff')
    g.poly([(198, 85), (198, yt), (73, yt), (73, yb), (198, yb), (198, 126)])
    g.line(198, 85, 213, 125)
    g.resistor(103, yt, 167, yt, thick=15); g.resistor(103, yb, 167, yb, thick=15); g.resistor(245, yr, 309, yr, thick=15)
    g.dot(73, 117.5, 3.2); g.dot(198, yr, 3.2)
    g.text(126, 50, 'R_{1}', 16); g.text(126, 153, 'R_{2}', 16); g.text(268, 133, 'R_{3}', 16); g.text(217, 116, 'S', 16)

@fig(15)
def _(g):
    g.line(211, 9, 211, 145); g.line(211, 26, 239, 13, lw=0.8); g.text(241, 21, 'gold foil', 15)
    g.text(7, 61, 'beam of', 15); g.text(7, 81, 'alpha particles', 15)
    g.arrow(117, 77.5, 205, 77.5, 10)
    g.arrow(215, 77.5, 302, 77.5, 10); g.arrow(215, 79, 290, 122, 10); g.arrow(214, 81, 266, 143, 10); g.arrow(206, 80, 129, 120, 10)
    g.text(306, 83, 'A', 15, bold=True); g.text(293, 133, 'B', 15, bold=True); g.text(264, 161, 'C', 15, bold=True); g.text(111, 129, 'D', 15, bold=True)

@fig(22)
def _(g):
    import math
    g.arrow(93, 152, 93, 6, 9); g.line(88, 83.5, 93, 83.5); g.arrow(93, 83.5, 345, 83.5, 9)
    pts = ' '.join(f'{93 + i * 0.5:.1f} {83.5 - 57.5 * math.sin(2 * math.pi * i * 0.5 / 114):.1f}' for i in range(0, 457))
    g.path('M' + pts.replace(' ', ',', 1).replace(',', ' ', 1).replace('  ', ' ') if False else 'M' + 'L'.join(f'{93 + i * 0.5:.1f} {83.5 - 57.5 * math.sin(2 * math.pi * i * 0.5 / 114):.1f}' for i in range(0, 457)))
    g.line(166, 25, 236, 25, lw=0.8, dash='3 3')
    g.arrow(178.5, 25, 178.5, 140, 8, both=True); g.arrow(236, 25, 236, 83.5, 8, both=True)
    for x in (264, 321): g.line(x, 61, x, 83, lw=0.8, dash='3 3')
    for x in (178.5, 293): g.line(x, 140, x, 160, lw=0.8, dash='3 3')
    g.arrow(264, 72, 321, 72, 8, both=True); g.arrow(178.5, 151, 293, 151, 8, both=True)
    g.text(162, 79, 'A', 13, bold=True); g.text(225, 64, 'B', 13, bold=True); g.text(288, 70, 'C', 13, bold=True); g.text(231, 148, 'D', 13, bold=True)
    g.text(4, 40, 'displacement', 13); g.text(78, 89, '0', 13); g.text(89, 102, '0', 13); g.text(327, 106, 'distance', 13)

@fig(23)
def _(g):
    import math
    cx, cy = 150, 82.5
    g.line(32, cy, 267, cy); g.line(cx, 37.5, cx, 126.5, lw=0.9, dash='5 4')
    g.line(100, 22.5, cx, cy); g.midhead(100, 22.5, cx, cy, 0.45, 10)
    g.line(cx, cy, 183, 151.5); g.midhead(cx, cy, 183, 151.5, 0.8, 10)
    g.path('M128 82.5A22 22 0 0 1 135.9 65.6', lw=0.9); g.path('M172 82.5A22 22 0 0 1 159.5 102.3', lw=0.9)
    g.text(101, 77, '50°', 16); g.text(174, 106, '64°', 16); g.text(36, 76, 'air', 16); g.text(36, 101, 'glass', 16)
    g.text(7, 20, 'incident ray', 16); g.text(181, 168, 'refracted ray', 16)

@fig(25)
def _(g):
    g.poly([(115, 39), (10, 39), (10, 143), (229, 143), (229, 39), (124, 39)])
    g.line(115, 9, 115, 68); g.line(124, 22, 124, 51.5, lw=1.8)
    g.meter(56, 143, 20, 'V', 22); g.lamp(120, 143, 20); g.meter(184, 143, 20, 'A', 22)

@fig(26)
def _(g):
    g.poly([(204.5, 12), (33, 12), (33, 82)]); g.poly([(33, 138), (33, 208), (204.5, 208)]); g.line(121, 110, 204.5, 110)
    g.line(8, 82, 58, 82); g.line(21, 90, 45, 90); g.line(33, 92, 33, 128, dash='5 4'); g.line(8, 129, 58, 129); g.line(21, 138, 45, 138)
    g.line(121, 12, 121, 208); g.rect(112, 27, 18, 68, fill='#fff'); g.rect(112, 125, 18, 68, fill='#fff')
    for y in (12, 110, 208): g.dot(121, y, 3.3); g.circle(208, y, 3.5, fill='#fff')
    g.arrow(208, 17, 208, 105, 11, both=True); g.arrow(208, 115, 208, 203, 11, both=True)
    g.text(136, 70, '*R*_{1}', 18); g.text(136, 168, '*R*_{2}', 18); g.text(215, 70, '*V*_{1}', 18); g.text(215, 168, '*V*_{2}', 18)

@fig(27)
def _(g):
    g.poly([(95, 33.5), (13, 33.5), (13, 222.5), (188, 222.5), (188, 33.5), (105, 33.5)])
    g.line(95, 16, 95, 62); g.line(105, 22.5, 105, 45, lw=1.8)
    g.line(13, 128.5, 188, 128.5); g.dot(13, 128.5, 4); g.dot(188, 128.5, 4)
    g.rect(63, 118.5, 79, 20, fill='#fff'); g.rect(83, 212.5, 79, 20, fill='#fff')
    g.head(52, 222.5, 0, 9, open_=True)
    g.text(102, 118, '2.0 Ω', 18, 'middle'); g.text(122, 213, '4.0 Ω', 18, 'middle'); g.text(25, 256, '1.0 A', 18)
    g.el = ['<g transform="translate(0 4)">'] + g.el + ['</g>']

@fig(35)
def _(g):
    import math
    g.arrow(115, 146.5, 115, 7, 9); g.line(110, 80.5, 115, 80.5); g.arrow(115, 80.5, 397, 80.5, 9)
    g.path('M' + 'L'.join(f'{115 + i * 0.5:.1f} {80.5 - 55.5 * math.sin(2 * math.pi * i * 0.5 / 118):.1f}' for i in range(0, 541)))
    for x, y in ((144.5, 25), (174, 80.5), (203.5, 136), (233, 80.5)): g.dot(x, y, 2.4)
    g.text(140, 21, 'A', 12, bold=True); g.text(177, 78, 'B', 12, bold=True); g.text(198, 153, 'C', 12, bold=True); g.text(235, 100, 'D', 12, bold=True)
    g.text(6, 37, 'output e.m.f.', 12); g.text(6, 55, 'between P and Q', 12); g.text(99, 86, '0', 12); g.text(111, 99, '0', 12); g.text(364, 103, 'time', 12)

@fig(42)
def _(g):
    g.line(8, 99.5, 242, 99.5); g.line(125, 6, 125, 193.5, lw=0.9, dash='5 4')
    g.line(54, 18.5, 125, 99.5); g.midhead(54, 18.5, 125, 99.5, 0.35, 10)
    g.line(125, 99.5, 168, 193.5); g.midhead(125, 99.5, 168, 193.5, 0.83, 10)
    g.path('M125 59.5A40 40 0 0 0 98.6 69.4', lw=0.9); g.path('M125 154.5A55 55 0 0 0 147.9 149.5', lw=0.9)
    g.text(94, 61, '40°', 17); g.text(127, 175, '25°', 17); g.text(13, 92, 'vacuum', 16); g.text(13, 121, 'liquid', 16)

@fig(45)
def _(g):
    y, yb, yv = 47.5, 143.5, 202.5
    g.poly([(51, y), (9, y), (9, yb), (241, yb), (241, y), (190.5, y)]); g.line(52, 63.5, 97, y); g.line(97, y, 139.5, y)
    g.circle(144, y, 4.5, fill='#fff'); g.circle(186, y, 4.5, fill='#fff')
    g.rect(27, yb - 8.5, 70, 17, fill='#fff'); g.rect(135, yb - 8.5, 70, 17, fill='#fff')
    g.poly([(115, yb), (115, yv), (225.5, yv), (225.5, yb)]); g.meter(170, yv, 18, 'V', 20)
    g.dot(115, yb, 3.5); g.dot(225.5, yb, 3.5)
    g.text(142, 22, '12.0 V', 17); g.text(143, 38, '+', 15, 'middle'); g.text(186, 38, '–', 15, 'middle')
    g.text(68, 39, 'S', 17); g.text(62, 128, '6.0 Ω', 17, 'middle'); g.text(170, 128, 'R', 17, 'middle')

@fig(57)
def _(g):
    g.line(8, 71, 50, 71); g.line(159, 71, 202, 71); g.rect(50, 37.5, 109, 67.5); g.dot(50, 71, 3.5); g.dot(159, 71, 3.5)
    g.rect(71, 29, 67, 17, fill='#fff'); g.rect(71, 96.5, 67, 17, fill='#fff')
    g.text(96, 22, '*R*_{Z}', 17); g.text(96, 135, '*R*_{Y}', 17)

@fig(77)
def _(g):
    g.rect(100, 63, 105, 41); g.arrow(152.5, 63, 152.5, 25, 11); g.arrow(100, 83, 48, 83, 11); g.arrow(205, 83, 257, 83, 11)
    g.text(152.5, 20, '6.0 N', 17, 'middle'); g.text(6, 89, '1.0 N', 17); g.text(262, 89, '9.0 N', 17)

@fig(78)
def _(g):
    g.arrow(59, 161, 59, 7, 10); g.line(52, 160, 59, 160); g.arrow(59, 160, 327, 160, 10)
    g.poly([(59, 40), (134, 40), (210, 160), (258, 160), (311, 84)], lw=1.6)
    for t, x, y in (('A', 91, 37), ('B', 174, 96), ('C', 230, 156), ('D', 291, 131)): g.text(x, y, t, 17, bold=True)
    g.text(7, 59, 'speed', 16); g.text(40, 166, '0', 16); g.text(54, 188, '0', 16); g.text(240, 186, 'time', 16)

@fig(79)
def _(g):
    import math
    g.arrow(50, 207, 50, 12, 10); g.arrow(50, 207, 298, 207, 10)
    pts = [(50, 207), (58, 178), (66, 156), (80, 127), (100, 102), (121, 84.5), (145, 69.5), (173, 57), (217, 43.5), (254, 32)]
    g.path(smooth(pts))
    for (x, y), (x2, y2) in (((66, 156), (80, 127)), ((121, 84.5), (145, 69.5)), ((173, 57), (195, 50)), ((217, 43.5), (254, 32))):
        a = math.atan2(y2 - y, x2 - x) + math.pi / 2; g.line(x - 4.5 * math.cos(a), y - 4.5 * math.sin(a), x + 4.5 * math.cos(a), y + 4.5 * math.sin(a))
    for t, x, y in (('A', 72, 167), ('B', 124, 104), ('C', 172, 80), ('D', 215, 65)): g.text(x, y, t, 16, bold=True)
    g.text(6, 73, 'load', 16); g.text(194, 232, 'extension', 16)

@fig(89)
def _(g):
    g.arrow(107.5, 192, 107.5, 6, 10); g.line(100, 192, 107.5, 192); g.arrow(107.5, 192, 304, 192, 10)
    g.path(smooth([(107.5, 41), (115, 58), (125, 72), (137, 85), (150, 96), (170, 111), (200, 129), (230, 142), (265, 152)]))
    for i, t in enumerate(('strength of', 'the Earth’s', 'gravitational', 'field')): g.text(7, 42 + i * 18.5, t, 16)
    g.text(88, 198, '0', 16); g.text(103, 218, '0', 16)
    g.text(250, 218, 'distance from the', 16, 'middle'); g.text(250, 236, 'surface of the Earth', 16, 'middle')

@fig(120)
def _(g):
    g.arrow(54, 161, 54, 7, 10); g.line(46, 159.5, 54, 159.5); g.arrow(54, 159.5, 255, 159.5, 10)
    g.line(54, 112, 238, 52); g.line(238, 52, 238, 159.5, lw=0.9, dash='4 3'); g.line(219, 101, 268, 86, lw=0.8)
    g.text(270, 93, 'area under', 15); g.text(270, 110, 'the graph', 15)
    g.text(7, 37, 'speed', 15); g.text(38, 166, '0', 15); g.text(50, 179, '0', 15); g.text(204, 179, 'time', 15)

@fig(199)
def _(g):
    g.lw = 1.8; g.arrow(34.5, 187.5, 34.5, 12.5, 12); g.line(27, 187.5, 34.5, 187.5); g.arrow(34.5, 187.5, 240, 187.5, 12)
    g.line(34.5, 76, 228, 76, lw=1.6)
    g.text(10, 52, '*y*', 20); g.text(12, 193, '0', 20); g.text(29, 214, '0', 20); g.text(172, 214, 'time', 20)
    g.el = ['<g transform="translate(0 -3)">'] + g.el + ['</g>']

@fig(200)
def _(g):
    g.arrow(73, 184, 73, 10, 11); g.line(66, 184, 73, 184); g.arrow(73, 184, 260, 184, 11)
    import math
    g.path('M' + 'L'.join(f'{x:.1f} {184 - 200 * (1 - math.exp(-(x - 73) / 90)):.1f}' for x in [73 + i * 2 for i in range(74)]), lw=1.6)
    g.el = ['<g transform="translate(0 -2)">'] + g.el + ['</g>']
    g.text(7, 53.5, 'speed', 17); g.text(50, 191, '0', 17); g.text(68, 211, '0', 17); g.text(198, 211, 'time', 17)

if __name__ == '__main__':
    ns = [int(a) for a in sys.argv[1:]] or list(DONE)
    for n in ns:
        g = F(n); DONE[n](g); g.save(g.name)
    print('saved', ns)
