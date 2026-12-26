/* Theory boxes: the formulas shown under the toolbox of each simulator (see kit3d.js).
 * SimTheory[sim id][tab id, or '*' for every tab] = [[what it gives, formula (HTML), note, live], ...]
 * live(S, L, SK) returns the formula with the student's own numbers. Never put the answer to a
 * mystery mission in a live line.
 */
(function () {
  'use strict';
  function F(a, b) { return '<span class="fr"><span>' + a + '</span><span>' + b + '</span></span>'; }
  function f(v, d) { return window.SimKit.fmt(v, d === undefined ? 2 : d); }
  var rad = Math.PI / 180, th = '<i>θ</i>', G = 9.81;
  function uy(S) { return S.u * Math.sin(S.a * rad); } function ux(S) { return S.u * Math.cos(S.a * rad); }
  function tof(S) { return (uy(S) + Math.sqrt(uy(S) * uy(S) + 2 * G * S.H)) / G; }
  window.SimTheory = {
    projectile: {
      launch: [
        ['Horizontal part (stays the same)', 'u<sub>x</sub> = u cos ' + th, '', function (S) { return S.u + ' × cos ' + S.a + '° = ' + f(ux(S), 1) + ' m/s'; }],
        ['Vertical part (at the start)', 'u<sub>y</sub> = u sin ' + th, 'later: v<sub>y</sub> = u<sub>y</sub> − g t', function (S) { return S.u + ' × sin ' + S.a + '° = ' + f(uy(S), 1) + ' m/s'; }],
        ['Greatest height above the launch point', 'H = ' + F('u<sub>y</sub>²', '2g'), 'v<sub>y</sub> = 0 at the top', function (S) { return f(uy(S), 1) + '² ÷ 19.62 = ' + f(uy(S) * uy(S) / 2 / G, 1) + ' m (+ 1.6 m for the barrel)'; }],
        ['Time in the air', 't = ' + F('2 u<sub>y</sub>', 'g'), 'if it lands at the height it started from. This barrel is 1.6 m up, so it takes a little longer.', function (S) { return 'from 1.6 m up: ' + f(tof(S)) + ' s'; }],
        ['Range', 'R = u<sub>x</sub> t = ' + F('u² sin 2' + th, 'g'), 'second form: level ground only', function (S) { return f(ux(S), 1) + ' × ' + f(tof(S)) + ' = ' + f(ux(S) * tof(S), 1) + ' m'; }]],
      cliff: [
        ['Time to fall', 'h = ½ g t²  →  t = √' + F('2h', 'g'), 'the launch speed makes no difference', function (S) { return '√(2 × ' + S.H + ' ÷ 9.81) = ' + f(Math.sqrt(2 * S.H / G)) + ' s'; }],
        ['Distance from the cliff', 'R = u t', 'horizontal speed is constant'],
        ['Vertical speed when it lands', 'v<sub>y</sub> = g t', '', function (S) { return '9.81 × ' + f(Math.sqrt(2 * S.H / G)) + ' = ' + f(Math.sqrt(2 * S.H * G), 1) + ' m/s'; }],
        ['Speed when it lands', 'v = √(u² + v<sub>y</sub>²)', '', function (S) { return '√(' + S.u + '² + ' + f(Math.sqrt(2 * S.H * G), 1) + '²) = ' + f(Math.sqrt(S.u * S.u + 2 * S.H * G), 1) + ' m/s'; }]],
      game: [
        ['The two parts of the velocity', 'u<sub>x</sub> = u cos ' + th + ' , u<sub>y</sub> = u sin ' + th, '', function (S) { return f(-S.px * 7, 1) + ' m/s across, ' + f(-S.py * 7, 1) + ' m/s up'; }],
        ['Where it is after a time t', 'x = u<sub>x</sub> t<br>y = h + u<sub>y</sub> t − ½ g t²', 'h = 3.4 m, the height of the sling', function (S) { return 'after 1 s: x = ' + f(-S.px * 7, 1) + ' m, y = ' + f(Math.max(0, 3.4 - S.py * 7 - S.g / 2), 1) + ' m'; }],
        ['Greatest height above the sling', 'H = ' + F('u<sub>y</sub>²', '2g'), '', function (S) { var v = Math.max(0, -S.py * 7); return f(v, 1) + '² ÷ (2 × ' + S.g + ') = ' + f(v * v / 2 / S.g, 1) + ' m'; }],
        ['Energy', 'stretched bands → ½ m v²', 'pull further back: more energy stored, so a faster ball']] },
    'motion-graphs': { '*': [
      ['Average speed', F('distance', 'time'), '', function (S) { return S.t > 0.5 ? f(S.d, 1) + ' ÷ ' + f(S.t, 1) + ' = ' + f(S.d / S.t, 1) + ' m/s' : ''; }],
      ['Speed from a distance–time graph', 'v = gradient = ' + F('Δs', 'Δt'), 'flat line: not moving. Curve: changing speed.'],
      ['Acceleration', 'a = ' + F('Δv', 'Δt'), 'the gradient of a velocity–time graph'],
      ['Distance from a velocity–time graph', 'area under the line', 'triangle: ½ × base × height. Rectangle: base × height.']] },
    forces: {
      spring: [
        ['Hooke’s law', 'F = k x', 'k: spring constant, x: extension'],
        ['Spring constant', 'k = ' + F('F', 'x'), 'change cm to m to get N/m'],
        ['Two springs, both spring constant k', 'series: ' + F('k', '2') + '   parallel: 2k', 'series stretches twice as much'],
        ['Energy stored', 'E = ½ F x = ½ k x²', 'area under the force–extension line, up to the limit']],
      motion: [
        ['Newton’s second law', 'F = m a', 'F is the resultant force', function (S) { return S.myst ? '' : f(S.F + (S.f || 0), 0) + ' = ' + S.m + ' × ' + f(S.a); }],
        ['Resultant force', 'push − friction', '', function (S) { return S.myst ? '' : f(S.F, 0) + ' − ' + f(Math.abs(S.f || 0), 0) + ' = ' + f(S.F + (S.f || 0), 0) + ' N'; }],
        ['Weight', 'W = m g', 'g = 9.8 N/kg', function (S) { return S.myst ? '' : S.m + ' × 9.8 = ' + f(S.m * 9.8, 0) + ' N'; }],
        ['Balanced forces', 'resultant = 0 → a = 0', 'at rest, or a steady speed in a straight line']] },
    collisions: { '*': [
      ['Momentum', 'p = m v', 'in kg m/s. Left is negative.', function (S) { return 'A: ' + f(S.mA, 1) + ' × ' + f(S.vA) + ' = ' + f(S.mA * S.vA); }],
      ['Conservation of momentum', 'm<sub>A</sub>u<sub>A</sub> + m<sub>B</sub>u<sub>B</sub> = m<sub>A</sub>v<sub>A</sub> + m<sub>B</sub>v<sub>B</sub>', 'when no outside force acts'],
      ['Kinetic energy', 'E<sub>k</sub> = ½ m v²', 'the same total only if the collision is elastic'],
      ['Impulse', 'F Δt = Δp', 'a longer collision means a smaller force']],
      elastic: [['Elastic collision', 'u<sub>A</sub> − u<sub>B</sub> = v<sub>B</sub> − v<sub>A</sub>', 'speed of approach = speed of separation']],
      sticky: [['They stick together', 'v = ' + F('m<sub>A</sub>u<sub>A</sub> + m<sub>B</sub>u<sub>B</sub>', 'm<sub>A</sub> + m<sub>B</sub>'), '', function (S) { return '(' + f(S.mA * S.uA) + ' + ' + f(S.mB * S.uB) + ') ÷ ' + f(S.mA + S.mB, 1) + ' = ' + f((S.mA * S.uA + S.mB * S.uB) / (S.mA + S.mB)) + ' m/s'; }]],
      explode: [['From rest', 'm<sub>A</sub>v<sub>A</sub> = m<sub>B</sub>v<sub>B</sub>', 'equal and opposite momenta, so the total stays 0']] },
    energy: { '*': [
      ['Gravitational potential energy', 'E<sub>p</sub> = m g h', 'h is measured from the lowest point'],
      ['Kinetic energy', 'E<sub>k</sub> = ½ m v²', '', function (S) { return '½ × ' + S.m + ' × ' + f(Math.abs(S.v), 1) + '² = ' + f(0.5 * S.m * S.v * S.v, 0) + ' J'; }],
      ['Speed at the bottom (no friction)', '½ m v² = m g h  →  v = √(2 g h)', 'the mass cancels'],
      ['With friction', 'm g h = E<sub>k</sub> + E<sub>p</sub> + thermal', 'the total never changes']] },
    density: {
      density: [['Density', 'ρ = ' + F('m', 'V'), '1 g/cm³ = 1000 kg/m³'], ['Volume by displacement', 'V = new reading − old reading', '1 ml = 1 cm³'], ['Floats if', 'ρ<sub>object</sub> &lt; ρ<sub>liquid</sub>'], ['Upthrust', 'F = ρ g V', 'ρ of the liquid, V of the part under the surface']],
      pressure: [['Pressure in a liquid', 'Δp = ρ g Δh', 'g = 9.8 N/kg'], ['Pressure', 'p = ' + F('F', 'A'), 'in Pa, the same as N/m²'], ['Density from a graph', 'ρ = ' + F('gradient of p–h', 'g'), ''], ['With the atmosphere', 'total = atmospheric + ρ g h', 'atmospheric pressure is about 101 kPa']] },
    particles: {
      gas: [['Constant temperature', 'p V = constant', 'p<sub>1</sub>V<sub>1</sub> = p<sub>2</sub>V<sub>2</sub>'], ['Constant volume', F('p', 'T') + ' = constant', 'T in kelvin'], ['Kelvin', 'T = ' + th + ' + 273', '0 K is absolute zero'], ['Ideal gas (A Level)', 'p V = n R T = N k T', ''], ['Average kinetic energy (A Level)', '½ m⟨c²⟩ = ' + F('3', '2') + ' k T', '']],
      states: [['Solid', 'fixed pattern, vibrating', 'strong forces between particles, close together'], ['Liquid', 'close, but sliding past each other', 'no fixed pattern'], ['Gas', 'far apart, fast and random', 'almost no forces between particles'], ['Kelvin', 'T = ' + th + ' + 273', '']],
      brown: [['Brownian motion', 'random zigzag path', 'light, fast air molecules hit the smoke particle unevenly from all sides'], ['What it shows', 'air is made of moving molecules', 'too small to see, even with the microscope']] },
    thermal: {
      curve: [['Energy supplied', 'E = P t', ''], ['Warming up', 'E = m c Δ' + th, 'water: c = 4200 J/(kg °C)'], ['Changing state', 'E = m L', 'the temperature stays the same'], ['Latent heat from the graph', 'L = ' + F('P t', 'm'), 't is the length of the flat part, in s']],
      shc: [['Specific heat capacity', 'c = ' + F('E', 'm Δ' + th), 'in J/(kg °C)'], ['Energy supplied', 'E = P t', 'or read the joulemeter'], ['Heat lost', 'measured c is too big', 'some energy goes to the room, so insulate the block']] },
    orbits: {
      launch: [['Gravity provides the centripetal force', F('G M m', 'r²') + ' = ' + F('m v²', 'r'), ''], ['Speed for a circular orbit', 'v = √' + F('G M', 'r'), 'r is measured from the centre of the Earth'], ['Escape speed', 'v = √' + F('2 G M', 'r'), '√2 times the circular speed'], ['Energy', 'gains E<sub>k</sub> as it falls closer', 'so it is fastest at the nearest point']],
      solar: [['Orbital speed', 'v = ' + F('2 π r', 'T'), ''], ['Kepler’s third law (A Level)', 'T² ∝ r³', 'planets further out take much longer'], ['Gravity of the Sun', 'weaker further away', 'so the outer planets move more slowly']],
      moon: [['Half is always lit', 'phase = how much of the lit half we see', ''], ['One month', 'about 27 days to go round', 'about 29.5 days from new moon to new moon'], ['Same face', 'one turn per orbit', 'so we always see the same side']],
      golf: [['Force of gravity', 'F = ' + F('G M m', 'r²'), 'twice as far away: a quarter of the pull'], ['Field strength', 'g = ' + F('G M', 'r²'), 'the probe’s own mass makes no difference'], ['Escaping', 'E<sub>k</sub> ≥ ' + F('G M m', 'r'), 'fast probes bend less'], ['Speed near a planet', 'loses potential energy, gains E<sub>k</sub>', 'so it speeds up, then slows down again']] },
    radioactivity: {
      half: [['Half-life', 'time for half the nuclei to decay', 'or for the count rate to halve'], ['After n half-lives', 'N = N<sub>0</sub> × (½)<sup>n</sup>', 'n = time ÷ half-life'], ['Corrected count rate', 'reading − background', ''], ['A Level', 'N = N<sub>0</sub> e<sup>−λt</sup> , λ = ' + F('0.693', 't<sub>½</sub>'), '']],
      pen: [['Alpha: helium nucleus, charge +2', 'stopped by paper', 'most ionising'], ['Beta: fast electron, charge −1', 'stopped by a few mm of aluminium', ''], ['Gamma: electromagnetic wave', 'reduced by thick lead', 'least ionising']],
      field: [['Alpha', '<sup>A</sup><sub>Z</sub>X → <sup>A−4</sup><sub>Z−2</sub>Y + <sup>4</sup><sub>2</sub>α', ''], ['Beta', '<sup>A</sup><sub>Z</sub>X → <sup>A</sup><sub>Z+1</sub>Y + <sup>0</sup><sub>−1</sub>β', ''], ['In a field', 'α and β bend opposite ways', 'opposite charges. β bends more, because it is so light. γ goes straight.']] },
    circuits: { '*': [
      ['Ohm’s law', 'V = I R', ''], ['Series', 'R = R<sub>1</sub> + R<sub>2</sub>', 'same current everywhere, p.d.s add up'],
      ['Parallel', F('1', 'R') + ' = ' + F('1', 'R<sub>1</sub>') + ' + ' + F('1', 'R<sub>2</sub>'), 'same p.d., currents add up'], ['Power', 'P = I V', 'also P = I² R'], ['Charge', 'Q = I t', '']] },
    moments: { '*': [
      ['Moment', 'force × perpendicular distance', 'from the pivot, in N m'], ['Balanced', 'clockwise moments = anticlockwise moments', 'and no resultant force'], ['Weight', 'W = m g', 'you can use masses in g and distances in cm on both sides, because g cancels'], ['Uniform beam', 'weight acts at the middle', 'the centre of gravity']] },
    pendulum: { '*': [
      ['Period', 'T = 2π √' + F('L', 'g'), 'for small swings', function (S) { return S.place === 'earth' ? '2π√(' + f(S.len) + ' ÷ 9.81) = ' + f(2 * Math.PI * Math.sqrt(S.len / G)) + ' s' : ''; }],
      ['Better timing', 'T = ' + F('time for 10 swings', '10'), 'start counting at the middle, where it moves fastest'], ['Finding g', 'g = ' + F('4π² L', 'T²'), 'or 4π² ÷ gradient of T² against L'], ['The mass', 'makes no difference', '']] },
    falling: {
      sky: [['Resultant force', 'm a = weight − drag', '', function (S) { return S.jump && !S.landed ? S.m + ' × ' + f(S.a, 1) + ' = ' + f(S.m * S.a, 0) + ' N' : ''; }], ['Weight', 'W = m g', '', function (S) { return S.m + ' × 9.81 = ' + f(S.m * G, 0) + ' N'; }], ['Terminal velocity', 'drag = weight → a = 0', 'speed stays constant'], ['Drag', 'grows with speed and area', 'opening the parachute makes the area much larger']],
      oil: [['Forces balance', 'weight = upthrust + drag', 'at terminal velocity'], ['Terminal velocity', 'v = ' + F('distance', 'time'), 'measure low down, where the speed is steady'], ['Stokes’ law (extra)', 'drag = 6 π η r v', 'η: viscosity of the oil']] },
    'youngs-modulus': { '*': [['Stress', 'σ = ' + F('F', 'A'), 'A = ¼ π d²'], ['Strain', 'ε = ' + F('x', 'L'), 'no unit'], ['Young modulus', 'E = ' + F('σ', 'ε') + ' = ' + F('F L', 'A x'), 'gradient of the straight part of stress–strain'], ['Elastic energy', 'E<sub>p</sub> = ½ F x', 'below the limit of proportionality']] },
    'circular-motion': {
      whirl: [['Centripetal force', 'F = ' + F('m v²', 'r') + ' = m ω² r', 'towards the centre'], ['Angular speed', 'ω = ' + F('v', 'r') + ' = ' + F('2π', 'T'), '', function (S) { return f(S.v, 1) + ' ÷ ' + f(S.r) + ' = ' + f(S.v / S.r, 1) + ' rad/s'; }], ['Period', 'T = ' + F('2π r', 'v'), '', function (S) { return '2π × ' + f(S.r) + ' ÷ ' + f(S.v, 1) + ' = ' + f(2 * Math.PI * S.r / S.v) + ' s'; }], ['Cut the string', 'no force → straight line', 'it leaves along the tangent']],
      loop: [['At the top', 'N + m g = ' + F('m v²', 'r'), 'N is the push of the track'], ['Just makes it', 'N = 0 → v = √(g r)', ''], ['Energy', 'm g (h − 2r) = ½ m v²', 'no friction'], ['Smallest height', 'h = 2.5 r', 'put the two together']] },
    shm: {
      free: [['Definition', 'a = −ω² x', 'acceleration points back to the middle'], ['Period', 'T = 2π √' + F('m', 'k'), 'does not depend on the amplitude'], ['Displacement', 'x = x<sub>0</sub> cos ω t', ''], ['Greatest speed', 'v<sub>0</sub> = ω x<sub>0</sub>', 'in the middle'], ['Energy', 'E = ½ m ω² x<sub>0</sub>²', 'swaps between kinetic and potential']],
      drive: [['Natural frequency', 'f<sub>0</sub> = ' + F('1', '2π') + ' √' + F('k', 'm'), ''], ['Resonance', 'driving frequency = f<sub>0</sub>', 'the amplitude is greatest'], ['Damping', 'smaller, wider peak', 'energy is taken out of the system']] },
    'em-induction': { '*': [['Faraday’s law', 'e.m.f. = N ' + F('ΔΦ', 'Δt'), 'faster change of flux → bigger e.m.f.'], ['Magnetic flux', 'Φ = B A', 'field at right angles to the coil'], ['Lenz’s law', 'the current opposes the change', 'push a magnet in and it is pushed back']], gen: [['Peak e.m.f.', 'E<sub>0</sub> = B A N ω', 'ω = 2π f. Greatest when the coil is flat along the field.']] },
    transformer: {
      trans: [['Turns and voltage', F('V<sub>p</sub>', 'V<sub>s</sub>') + ' = ' + F('N<sub>p</sub>', 'N<sub>s</sub>'), '', function (S) { return S.myst || S.dc ? '' : 'Vs = ' + S.vp + ' × ' + S.ns + ' ÷ ' + S.np + ' = ' + f(S.vp * S.ns / S.np, 1) + ' V'; }], ['Power (100% efficient)', 'I<sub>p</sub>V<sub>p</sub> = I<sub>s</sub>V<sub>s</sub>', ''], ['It needs a.c.', 'changing field → induced e.m.f.', 'a steady d.c. gives nothing']],
      grid: [['Current in the cables', 'I = ' + F('P', 'V'), 'high voltage → small current'], ['Power wasted', 'P = I² R', 'halve the current: a quarter of the loss']] },
    motor: { '*': [['Force on a wire', 'F = B I L sin ' + th, 'greatest at 90° to the field'], ['Direction', 'Fleming’s left-hand rule', 'thuMb: Motion, First finger: Field, seCond finger: Current'], ['Bigger turning effect', 'more current, more turns, stronger field', ''], ['Split-ring commutator', 'swaps the current every half turn', 'so it keeps turning the same way']] },
    'magnetic-fields': { '*': [['Field lines', 'north → south', 'closer together: stronger field'], ['Field direction round a current', 'right-hand grip rule', 'thumb along the current, fingers curl with the field']], wire: [['Straight wire (A Level)', 'B = ' + F('μ<sub>0</sub> I', '2π r'), 'circles, weaker further out']], sol: [['Solenoid (A Level)', 'B = μ<sub>0</sub> n I', 'n: turns per metre. Uniform inside.']] },
    capacitor: { '*': [['Charge', 'Q = C V', ''], ['Energy', 'W = ½ Q V = ½ C V²', ''], ['Time constant', 'τ = R C', 'time to fall to 37%', function (S) { return S.myst ? '' : f(S.R, 0) + ' kΩ × ' + S.C + ' µF = ' + f(S.R * S.C / 1000) + ' s'; }], ['Discharging', 'V = V<sub>0</sub> e<sup>−t/RC</sup>', 'the same shape for I and Q']] },
    'internal-resistance': { cell: [['Terminal p.d.', 'V = E − I r', 'r: internal resistance'], ['Current', 'I = ' + F('E', 'R + r'), ''], ['From the V–I graph', 'intercept = E , gradient = −r', '']], div: [['Potential divider', 'V<sub>out</sub> = ' + F('R<sub>2</sub>', 'R<sub>1</sub> + R<sub>2</sub>') + ' × V<sub>in</sub>', ''], ['LDR', 'brighter → less resistance', ''], ['Share of the voltage', 'bigger resistance, bigger p.d.', '']] },
    deflection: { e: [['Speed from the gun', '½ m v² = e V', ''], ['Field between the plates', 'E = ' + F('V', 'd'), 'uniform'], ['Force', 'F = e E', 'constant, so the path is a parabola']], b: [['Force', 'F = B Q v', 'always at right angles to the motion'], ['Radius', 'r = ' + F('m v', 'B Q'), 'stronger field: tighter circle'], ['Speed from the gun', '½ m v² = e V', '']], sel: [['Straight through when', 'e E = B e v', ''], ['Selected speed', 'v = ' + F('E', 'B'), 'the charge and mass do not matter']] },
    photoelectric: { '*': [['Photon energy', 'E = h f = ' + F('h c', 'λ'), '', function (S) { return '1240 ÷ ' + S.l + ' nm = ' + f(1240 / S.l) + ' eV'; }], ['Einstein’s equation', 'h f = Φ + ½ m v<sub>max</sub>²', 'Φ: work function'], ['Threshold frequency', 'h f<sub>0</sub> = Φ', 'below it, no electrons at any brightness'], ['Stopping potential', 'e V<sub>s</sub> = ½ m v<sub>max</sub>²', ''], ['Brighter light', 'more electrons, not faster ones', '']] },
    'double-slit': { slit: [['Fringe spacing', 'x = ' + F('λ D', 'a'), 'a: slit separation', function (S) { return S.l + ' nm × ' + f(S.D, 1) + ' m ÷ ' + f(S.a) + ' mm = ' + f(S.l * S.D / S.a / 1000, 1) + ' mm'; }], ['Bright', 'path difference = n λ', 'waves in phase'], ['Dark', 'path difference = (n + ½) λ', 'waves in antiphase']], grating: [['Grating', 'd sin ' + th + ' = n λ', ''], ['Slit spacing', 'd = ' + F('1', 'lines per metre'), '', function (S) { return '1 ÷ ' + S.n + ' per mm = ' + f(1000 / S.n) + ' µm'; }], ['Highest order', 'n ≤ ' + F('d', 'λ'), 'sin ' + th + ' cannot be more than 1']] },
    rutherford: { '*': [['Most go straight through', 'the atom is mostly empty space', ''], ['Some are deflected', 'the nucleus is positive', 'like charges repel'], ['Very few bounce back', 'the nucleus is tiny and heavy', 'about 1 in 8000'], ['Closest approach (A Level)', 'E<sub>k</sub> = ' + F('Q q', '4π ε<sub>0</sub> r'), '']] },
    'heat-transfer': { cond: [['Conduction', 'vibrating particles pass energy on', 'solids mostly'], ['Metals', 'free electrons carry energy fast', '']], conv: [['Convection', 'warm fluid expands, gets less dense, rises', 'cooler fluid sinks to take its place'], ['Only in', 'liquids and gases', '']], rad: [['Radiation', 'infrared waves', 'the only one that works through a vacuum'], ['Best absorber and emitter', 'dull black', ''], ['Best reflector', 'shiny, silver or white', '']] },
    stars: { life: [['Low mass star', 'star → red giant → planetary nebula → white dwarf', ''], ['High mass star', 'star → red supergiant → supernova → neutron star or black hole', ''], ['Stable star', 'gravity in = radiation pressure out', 'hydrogen fuses to helium']], red: [['Redshift', F('Δλ', 'λ') + ' = ' + F('v', 'c'), 'for speeds much less than c'], ['Hubble’s law', 'v = H<sub>0</sub> d', 'H₀ = 2.2 × 10⁻¹⁸ per second'], ['Age of the Universe', 't ≈ ' + F('1', 'H<sub>0</sub>'), 'about 14 billion years']] },
    waves: { '*': [['Wave equation', 'v = f λ', 'v: wave speed'], ['Period', 'T = ' + F('1', 'f'), ''], ['Transverse', 'vibration at right angles to travel', 'water, light, string'], ['Longitudinal', 'vibration along the direction of travel', 'sound']], behave: [['Refraction', 'slower → shorter wavelength', 'the frequency stays the same'], ['Diffraction', 'most when gap ≈ wavelength', ''], ['Constructive interference', 'path difference = n λ', ''], ['Standing wave on a string', 'L = ' + F('n λ', '2'), 'nodes at both ends']] },
    optics: { refr: [['Refractive index', 'n = ' + F('sin i', 'sin r'), 'i in air, r in the glass'], ['Speed', 'n = ' + F('c', 'v'), 'c = 3.0 × 10⁸ m/s'], ['Critical angle', 'sin c = ' + F('1', 'n'), 'beyond it: total internal reflection']], mirror: [['Law of reflection', 'i = r', 'both measured from the normal'], ['Image in a plane mirror', 'same size, same distance behind', 'upright, virtual, left and right swapped']], lens: [['Lens equation (extra)', F('1', 'f') + ' = ' + F('1', 'u') + ' + ' + F('1', 'v'), 'u: object distance, v: image distance'], ['Magnification', F('image height', 'object height') + ' = ' + F('v', 'u'), ''], ['Real image', 'light really meets there', 'it can be caught on a screen'], ['Object closer than f', 'virtual, upright, magnified', 'a magnifying glass']], maze: [['Law of reflection', 'i = r', 'a mirror at 45° turns the beam by 90°']] }
  };
})();
