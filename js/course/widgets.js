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

  return { confetti: confetti };
}

// Confetti burst for the portal itself (e.g. when a page is completed).
export function confetti(x, y) { enhance(document.createElement('div'), null).confetti(x, y); }
