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

  root.querySelectorAll('.pp-flip').forEach(function (card) {
    if (card.__pp) return; card.__pp = true;
    card.setAttribute('tabindex', '0');
    card.addEventListener('click', function (e) { if (!e.target.closest('a')) card.classList.toggle('pp-flipped'); });
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.classList.toggle('pp-flipped'); } });
    // Size the card to its taller face.
    var f = card.querySelector('.pp-front'), b = card.querySelector('.pp-back'), inner = card.querySelector('.pp-flip-inner');
    function fit() {
      if (!f || !b || !inner) return;
      [f, b].forEach(function (x) { x.style.position = 'relative'; });
      var hgt = Math.max(150, f.scrollHeight, b.scrollHeight);
      [f, b].forEach(function (x) { x.style.position = ''; });
      inner.style.height = hgt + 'px';
    }
    fit();
    setTimeout(fit, 400);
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
    var url = new URL('sims/' + sim + '.html', document.baseURI);
    Object.keys(preset).forEach(function (k) { url.searchParams.set(k, preset[k]); });
    var frame = document.createElement('iframe');
    frame.className = 'pp-lab-frame';
    frame.title = title;
    frame.setAttribute('sandbox', 'allow-scripts allow-popups');
    frame.setAttribute('allow', 'fullscreen');
    frame.setAttribute('loading', 'lazy');
    frame.src = url.href;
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
          send({ ppsim: 'init', preset: preset, missions: missions, done: list || [], saving: !!(bridge && bridge.simDone), theme: theme(), sound: snd === null ? undefined : snd === '1' });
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
