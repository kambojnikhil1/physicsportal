// Interactive blocks on course pages: quick-check quizzes, polls, flip cards.
// enhance() must stay self-contained (no imports, no outside variables):
// it is also copied as text into sandboxed page frames.
//
// Markup (what the composer inserts):
//   <div class="pp-quiz" data-answer="1"><p class="pp-q">…</p><ol class="pp-options"><li>…</li>…</ol><p class="pp-explain">…</p></div>
//   <div class="pp-poll" data-poll="key"><p class="pp-q">…</p><ol class="pp-options"><li>…</li>…</ol></div>
//   <div class="pp-flip"><div class="pp-flip-inner"><div class="pp-front">…</div><div class="pp-back">…</div></div></div>
//
// bridge: { vote(key, choice) -> Promise<{counts, mine}>, results(key) -> Promise<…> } or null (preview).
export function enhance(root, bridge) {
  function confetti(x, y) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var colors = ['#38bdf8', '#a78bfa', '#fbbf24', '#34d399', '#fb7185'];
    for (var i = 0; i < 26; i++) {
      var p = document.createElement('span');
      var a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 90;
      p.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;width:7px;height:7px;border-radius:2px;left:' + x + 'px;top:' + y + 'px;background:' + colors[i % 5] + ';transition:transform .8s cubic-bezier(.2,.8,.3,1),opacity .8s .2s;';
      document.body.appendChild(p);
      (function (p, a, d) {
        requestAnimationFrame(function () {
          p.style.transform = 'translate(' + Math.cos(a) * d + 'px,' + (Math.sin(a) * d + 40) + 'px) rotate(' + (Math.random() * 540) + 'deg)';
          p.style.opacity = '0';
        });
        setTimeout(function () { p.remove(); }, 1100);
      })(p, a, d);
    }
  }

  function answerIndex(el) {
    var v = String(el.getAttribute('data-answer') || '0').trim();
    if (/^[a-z]$/i.test(v)) return v.toUpperCase().charCodeAt(0) - 65;
    return parseInt(v, 10) || 0;
  }

  function items(block) {
    return Array.prototype.slice.call(block.querySelectorAll('.pp-options > li'));
  }

  root.querySelectorAll('.pp-quiz').forEach(function (quiz) {
    if (quiz.__pp) return; quiz.__pp = true;
    var correct = answerIndex(quiz);
    var opts = items(quiz);
    opts.forEach(function (li, i) {
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      function pick(e) {
        if (quiz.classList.contains('pp-answered')) return;
        quiz.classList.add('pp-answered');
        li.classList.add(i === correct ? 'pp-correct' : 'pp-wrong');
        if (i !== correct && opts[correct]) opts[correct].classList.add('pp-correct');
        if (i === correct) {
          var r = li.getBoundingClientRect();
          confetti(e && e.clientX ? e.clientX : r.left + 30, e && e.clientY ? e.clientY : r.top + 10);
        }
        var again = document.createElement('button');
        again.type = 'button'; again.className = 'pp-retry'; again.textContent = '↺ Try again';
        again.onclick = function () {
          quiz.classList.remove('pp-answered');
          opts.forEach(function (o) { o.classList.remove('pp-correct', 'pp-wrong'); });
          again.remove();
        };
        quiz.appendChild(again);
      }
      li.addEventListener('click', pick);
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
  });

  root.querySelectorAll('.pp-poll').forEach(function (poll, n) {
    if (poll.__pp) return; poll.__pp = true;
    var key = poll.getAttribute('data-poll') || ('poll-' + n);
    var opts = items(poll);
    var note = document.createElement('div');
    note.className = 'pp-poll-note';
    note.textContent = bridge ? 'Tap an answer to vote. Results are anonymous.' : 'Preview: votes are not saved.';
    poll.appendChild(note);
    function show(res) {
      if (!res) return;
      var counts = res.counts || {}, total = 0;
      Object.keys(counts).forEach(function (k) { total += Number(counts[k]) || 0; });
      opts.forEach(function (li, i) {
        var c = Number(counts[i] || counts[String(i)] || 0);
        var pct = total ? Math.round((c / total) * 100) : 0;
        li.style.setProperty('--pct', pct + '%');
        li.classList.toggle('pp-mine', res.mine === i);
        var tag = li.querySelector('.pp-poll-pct');
        if (!tag) { tag = document.createElement('span'); tag.className = 'pp-poll-pct'; li.insertBefore(tag, li.firstChild); }
        tag.textContent = res.mine === null || res.mine === undefined ? '' : pct + '%';
      });
      if (res.mine !== null && res.mine !== undefined) note.textContent = total + (total === 1 ? ' vote' : ' votes') + ' so far. You can change your vote.';
    }
    opts.forEach(function (li, i) {
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      function vote() {
        if (!bridge) { var c = {}; c[i] = 1; show({ counts: c, mine: i }); return; }
        bridge.vote(key, i).then(show).catch(function (e) { note.textContent = 'Could not save your vote: ' + (e && e.message || e); });
      }
      li.addEventListener('click', vote);
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vote(); } });
    });
    if (bridge) bridge.results(key).then(show).catch(function () {});
  });

  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('.pp-flip').forEach(function (card) {
    if (card.__pp) return; card.__pp = true;
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    function flip() { card.classList.toggle('pp-flipped'); card.__seen = true; if (card.__deck) card.__deck(); }
    card.addEventListener('click', function (e) { if (!e.target.closest('a, button')) flip(); });
    card.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); flip(); } });
    // Gentle 3D tilt and a light spot that follows the pointer.
    if (!calm) {
      card.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        var r = card.getBoundingClientRect(); var x = (e.clientX - r.left) / r.width; var y = (e.clientY - r.top) / r.height;
        card.style.setProperty('--ry', ((x - 0.5) * 14).toFixed(1) + 'deg');
        card.style.setProperty('--rx', ((0.5 - y) * 10).toFixed(1) + 'deg');
        card.style.setProperty('--mx', (x * 100).toFixed(0) + '%'); card.style.setProperty('--my', (y * 100).toFixed(0) + '%');
      });
      card.addEventListener('pointerleave', function () { card.style.setProperty('--ry', '0deg'); card.style.setProperty('--rx', '0deg'); });
    }
    // Size the card to its taller face.
    var f = card.querySelector('.pp-front'), b = card.querySelector('.pp-back'), inner = card.querySelector('.pp-flip-inner');
    function fit() {
      if (!f || !b || !inner) return;
      [f, b].forEach(function (x) { x.style.position = 'relative'; });
      var hgt = Math.max(170, f.scrollHeight, b.scrollHeight);
      [f, b].forEach(function (x) { x.style.position = ''; });
      inner.style.height = hgt + 'px';
    }
    card.__fit = fit;
    fit();
    setTimeout(fit, 400);
  });

  // Flashcard decks: numbering, "know it / again" marks, progress, shuffle, entrance animation.
  root.querySelectorAll('.pp-cards').forEach(function (deck) {
    if (deck.__pp) return; deck.__pp = true;
    var cards = [].slice.call(deck.querySelectorAll('.pp-flip'));
    if (!cards.length) return;
    cards.forEach(function (card, i) {
      card.setAttribute('data-n', String(i + 1));
      var f = card.querySelector('.pp-front');
      if (f && !f.querySelector('.pp-num')) { var n = document.createElement('span'); n.className = 'pp-num'; n.textContent = (i + 1) + '/' + cards.length; f.insertBefore(n, f.firstChild); }
      var b = card.querySelector('.pp-back');
      if (b && !b.querySelector('.pp-mark')) {
        var m = document.createElement('div'); m.className = 'pp-mark';
        m.innerHTML = '<button type="button" class="pp-yes">✓ I knew it</button><button type="button" class="pp-no">↻ Again</button>';
        b.appendChild(m);
        m.querySelector('.pp-yes').addEventListener('click', function (e) { e.stopPropagation(); mark(card, true); });
        m.querySelector('.pp-no').addEventListener('click', function (e) { e.stopPropagation(); mark(card, false); });
      }
      card.style.setProperty('--i', String(i));
    });
    var bar = null; var fill = null; var label = null; var done = null;
    if (cards.length >= 3) {
      bar = document.createElement('div'); bar.className = 'pp-deckbar';
      bar.innerHTML = '<div class="pp-deckprog"><span class="lbl"></span><span class="bar"><i></i></span></div><button type="button" class="pp-shuffle">🔀 Shuffle</button><button type="button" class="pp-reset">↺ Start again</button>';
      deck.parentNode.insertBefore(bar, deck);
      fill = bar.querySelector('i'); label = bar.querySelector('.lbl');
      bar.querySelector('.pp-shuffle').addEventListener('click', function () {
        var order = cards.slice().sort(function () { return Math.random() - 0.5; });
        order.forEach(function (c, i) { c.classList.remove('pp-in'); c.style.setProperty('--i', String(i)); deck.appendChild(c); });
        if (deck.classList.contains('pp-anim')) requestAnimationFrame(function () { requestAnimationFrame(function () { order.forEach(function (c) { c.classList.add('pp-in'); }); }); });
      });
      bar.querySelector('.pp-reset').addEventListener('click', function () {
        cards.forEach(function (c) { c.classList.remove('pp-flipped', 'pp-known', 'pp-again'); c.__seen = false; });
        update();
      });
    }
    function update() {
      if (!bar) return;
      var known = cards.filter(function (c) { return c.classList.contains('pp-known'); }).length;
      var seen = cards.filter(function (c) { return c.__seen; }).length;
      label.textContent = known + ' of ' + cards.length + ' known · ' + seen + ' flipped';
      fill.style.width = (100 * known / cards.length) + '%';
      if (known === cards.length && !done) {
        done = document.createElement('p'); done.className = 'pp-deckdone'; done.textContent = '🎉 You know every card in this set!';
        deck.parentNode.insertBefore(done, deck.nextSibling);
        var r = deck.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + Math.min(r.height, 300) / 2);
      } else if (known < cards.length && done) { done.remove(); done = null; }
    }
    function mark(card, yes) {
      card.classList.remove('pp-known', 'pp-again');
      card.classList.add(yes ? 'pp-known' : 'pp-again');
      card.__seen = true;
      setTimeout(function () { card.classList.remove('pp-flipped'); }, 350);
      update();
    }
    cards.forEach(function (c) { c.__deck = update; });
    // Every card in a set gets the height of the tallest face, so the grid stays tidy.
    function fitDeck() {
      var m = 170;
      cards.forEach(function (c) {
        var faces = [c.querySelector('.pp-front'), c.querySelector('.pp-back')].filter(Boolean);
        faces.forEach(function (x) { x.style.position = 'relative'; });
        faces.forEach(function (x) { m = Math.max(m, x.scrollHeight); });
        faces.forEach(function (x) { x.style.position = ''; });
      });
      cards.forEach(function (c) { var inner = c.querySelector('.pp-flip-inner'); if (inner) inner.style.height = m + 'px'; c.__fit = fitDeck; });
    }
    fitDeck(); setTimeout(fitDeck, 450);
    window.addEventListener('resize', function () { if (deck.isConnected) fitDeck(); });
    update();
    if (!calm && 'IntersectionObserver' in window) {
      deck.classList.add('pp-anim');
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) { cards.forEach(function (c) { c.classList.add('pp-in'); }); io.disconnect(); } });
      }, { threshold: 0.1 });
      io.observe(deck);
      setTimeout(function () { cards.forEach(function (c) { c.classList.add('pp-in'); }); }, 1500);
    }
  });

  // Built-in simulators (sims/<id>.html), run in a sandboxed frame.
  //   <div class="pp-lab" data-sim="motion-graphs" data-title="…" data-preset='{"mode":"match"}' data-missions="match1,match2"></div>
  // bridge.simDone(sim, mission, score) -> Promise<{points}> and bridge.simProgress(sim) -> Promise<[mission ids]>.
  root.querySelectorAll('.pp-lab').forEach(function (lab) {
    if (lab.__pp) return; lab.__pp = true;
    var sim = String(lab.getAttribute('data-sim') || '');
    if (!/^[a-z0-9-]+$/.test(sim)) { lab.textContent = 'Unknown simulator.'; return; }
    var preset = {};
    try { preset = JSON.parse(lab.getAttribute('data-preset') || '{}') || {}; } catch (e) { preset = {}; }
    var missions = String(lab.getAttribute('data-missions') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var title = lab.getAttribute('data-title') || 'Simulator';
    var url = new URL((document.documentElement.getAttribute('data-root') || '') + 'sims/' + sim + '.html', document.baseURI);
    Object.keys(preset).forEach(function (k) { url.searchParams.set(k, preset[k]); });
    var frame = document.createElement('iframe');
    frame.className = 'pp-lab-frame';
    frame.title = title;
    frame.setAttribute('sandbox', 'allow-scripts allow-popups');
    frame.setAttribute('allow', 'fullscreen');
    frame.setAttribute('loading', 'lazy');
    // Exported (offline) copies carry each simulator inline: js/course/export.js.
    var inline = window.__ppSims && window.__ppSims[sim];
    if (inline) { frame.removeAttribute('loading'); frame.srcdoc = inline; } else frame.src = url.href;
    var head = document.createElement('div'); head.className = 'pp-lab-bar';
    var name = document.createElement('span'); name.className = 'pp-lab-name'; name.textContent = '🧪 ' + title;
    var fsBtn = document.createElement('button'); fsBtn.type = 'button'; fsBtn.className = 'pp-lab-fs'; fsBtn.textContent = '⛶ Full screen';
    head.appendChild(name); head.appendChild(fsBtn);
    lab.textContent = ''; lab.appendChild(head); lab.appendChild(frame);
    var lastH = 640;
    frame.style.height = lastH + 'px';
    function send(m) { if (frame.contentWindow) frame.contentWindow.postMessage(m, '*'); }
    function theme() {
      var d = document.documentElement, cs = getComputedStyle(d);
      var light = d.getAttribute('data-theme') === 'light' || (!d.getAttribute('data-theme') && /^light/.test(cs.colorScheme || ''));
      return { dark: !light, accent: cs.getPropertyValue('--accent').trim() || null };
    }
    function isFs() { return document.fullscreenElement === lab || document.webkitFullscreenElement === lab || lab.classList.contains('pp-lab-max'); }
    function fsChanged() {
      var on = isFs();
      frame.style.height = on ? '' : lastH + 'px';
      fsBtn.textContent = on ? '✕ Exit full screen' : '⛶ Full screen';
      send({ ppsim: 'fs', on: on });
    }
    fsBtn.addEventListener('click', function () {
      if (isFs()) {
        if (lab.classList.contains('pp-lab-max')) { lab.classList.remove('pp-lab-max'); document.documentElement.style.overflow = ''; }
        else (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        fsChanged(); return;
      }
      var req = lab.requestFullscreen || lab.webkitRequestFullscreen;
      var fallback = function () { lab.classList.add('pp-lab-max'); document.documentElement.style.overflow = 'hidden'; fsChanged(); };
      if (!req) { fallback(); return; }
      try { var p = req.call(lab); if (p && p.catch) p.catch(fallback); } catch (e) { fallback(); }
    });
    document.addEventListener('fullscreenchange', fsChanged);
    document.addEventListener('webkitfullscreenchange', fsChanged);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lab.classList.contains('pp-lab-max')) fsBtn.click(); });
    document.addEventListener('themechange', function () { send({ ppsim: 'theme', theme: theme() }); });
    window.addEventListener('message', function (e) {
      var d = e.data;
      if (e.source !== frame.contentWindow || !d || typeof d !== 'object' || !d.ppsim) return;
      if (d.ppsim === 'ready') {
        var done = bridge && bridge.simProgress ? bridge.simProgress(sim).catch(function () { return []; }) : Promise.resolve([]);
        done.then(function (list) {
          var snd = null; try { snd = localStorage.getItem('pp-sim-sound'); } catch (e) { /* sandboxed page */ }
          send({ ppsim: 'init', preset: preset, missions: missions, done: list || [], saving: !!(bridge && bridge.simDone && !bridge.guest), guest: !!(bridge && bridge.guest), theme: theme(), sound: snd === null ? undefined : snd === '1' });
        });
      } else if (d.ppsim === 'pref') {
        try { localStorage.setItem('pp-sim-sound', d.sound ? '1' : '0'); } catch (e) { /* sandboxed page */ }
      } else if (d.ppsim === 'height') {
        lastH = Math.max(300, Math.min(4000, Number(d.h) || 0));
        if (!isFs()) frame.style.height = lastH + 'px';
      } else if (d.ppsim === 'mission') {
        if (!bridge || !bridge.simDone) { send({ ppsim: 'saved', id: d.id, ok: false, error: 'Preview: progress is not saved' }); return; }
        bridge.simDone(sim, String(d.mission), Number(d.score) || 100).then(function (r) {
          send({ ppsim: 'saved', id: d.id, ok: true, points: r && r.points || 0 });
        }).catch(function (err) { send({ ppsim: 'saved', id: d.id, ok: false, error: (err && err.message) || String(err) }); });
      }
    });
  });

  return { confetti: confetti };
}

// Confetti burst for the portal itself (e.g. when a page is completed).
export function confetti(x, y) { enhance(document.createElement('div'), null).confetti(x, y); }
