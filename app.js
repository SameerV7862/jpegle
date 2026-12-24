(() => {
  "use strict";

  const PUZZLES = window.JPEGLE_PUZZLES || [];
  const EPOCH = new Date(2026, 11, 24); // puzzle #1
  const POINTS = [800, 700, 600, 500, 400, 300, 200, 100];
  const MAX_STRIKES = 3;
  const STORE = "jpegle:v1";

  const $ = (id) => document.getElementById(id);
  const els = {
    label: $("puzzle-label"), strikes: $("strikes"), score: $("score"),
    photo: $("photo"), credit: $("credit"), form: $("guess-form"), input: $("guess"),
    subject: $("subject"), board: $("board"), misses: $("misses"), toast: $("toast"),
    hint: $("btn-hint"), giveup: $("btn-giveup"), dlg: $("dlg"), dlgBody: $("dlg-body"),
  };

  // ---------- Daily schedule ----------
  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const ORDER = (() => {
    const idx = PUZZLES.map((_, i) => i);
    const rnd = mulberry32(20261224);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx;
  })();
  function todayNumber() {
    const d = new Date();
    const local = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.max(1, Math.round((local - EPOCH) / 86400000) + 1);
  }
  const puzzleForDay = (n) => PUZZLES[ORDER[(n - 1) % ORDER.length]];

  // ---------- Guess matching ----------
  const STOP = new Set("the a an of in on for to is it and or vs versus how what why when where who does do did with from my your at by are was".split(" "));
  const SYN = {
    picture: "photo", pic: "photo", image: "photo", photograph: "photo", pix: "photo",
    colour: "color", tall: "height", high: "height", old: "age",
  };
  function stem(w) {
    if (SYN[w]) return SYN[w];
    if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
    else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    return SYN[w] || w;
  }
  const clean = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  function tokens(s) {
    const all = clean(s).split(" ").filter(Boolean);
    const content = all.filter((w) => !STOP.has(w));
    return (content.length ? content : all).map(stem);
  }
  function lev(a, b) {
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0]; dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return dp[b.length];
  }
  function close(a, b) {
    if (a === b) return true;
    const [s, l] = a.length <= b.length ? [a, b] : [b, a];
    if (s.length >= 4 && l.startsWith(s) && l.length - s.length <= 2) return true; // smil(ing) ~ smile
    return s.length >= 6 && lev(a, b) <= 1; // typo tolerance, but plant != planet
  }
  const within = (xs, ys) => xs.every((x) => ys.some((y) => close(x, y)));
  function termMatches(guessToks, term) {
    return [term.t, ...term.aka].map(tokens).some((tt) =>
      within(guessToks, tt) || (within(tt, guessToks) && guessToks.length <= tt.length + 1));
  }
  function stripSubject(text, subject) {
    const g = clean(text), s = clean(subject);
    if (g === s) return "";
    return g.startsWith(s + " ") ? g.slice(s.length + 1) : g;
  }

  // ---------- Persistence ----------
  const load = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(`${STORE}:${k}`)) ?? fallback; } catch { return fallback; }
  };
  const save = (k, v) => { try { localStorage.setItem(`${STORE}:${k}`, JSON.stringify(v)); } catch { /* private mode */ } };

  // ---------- Game state ----------
  let game;

  function newGame(puzzle, mode, day) {
    return { subject: puzzle.subject, mode, day, found: [], guesses: [], misses: [], strikes: 0, hint: false, subjectKnown: false, done: false };
  }
  const puzzleOf = (g) => PUZZLES.find((p) => p.subject === g.subject);
  const scoreOf = (g) => g.found.reduce((s, i) => s + POINTS[i], 0);
  const maxScore = (p) => p.terms.reduce((s, _, i) => s + POINTS[i], 0);

  function startDaily() {
    const day = todayNumber();
    const p = puzzleForDay(day);
    const saved = load(`day:${day}`, null);
    game = saved && saved.subject === p.subject ? saved : newGame(p, "daily", day);
    render(true);
    if (game.done) setTimeout(showResult, 400);
  }
  function startPractice() {
    const current = game && game.subject;
    const pool = PUZZLES.filter((p) => p.subject !== current && p.subject !== puzzleForDay(todayNumber()).subject);
    const p = pool[Math.floor(Math.random() * pool.length)];
    game = newGame(p, "practice", null);
    render(true);
    els.input.focus();
  }
  function persist() { if (game.mode === "daily") save(`day:${game.day}`, game); }

  // ---------- Rendering ----------
  function render(fresh) {
    const p = puzzleOf(game);
    els.label.textContent = game.mode === "daily" ? `Daily #${game.day}` : "Practice 🎲";
    if (fresh) {
      els.photo.src = p.img;
      els.board.innerHTML = p.terms.map((t, i) => `
        <li class="slot" data-i="${i}">
          <div class="inner">
            <div class="face front">${i + 1}</div>
            <div class="face back"><span class="rank">${i + 1}</span><span class="term"></span><span class="pts">${POINTS[i]}</span></div>
          </div>
        </li>`).join("");
    }
    p.terms.forEach((t, i) => {
      const slot = els.board.children[i];
      const isFound = game.found.includes(i);
      const show = isFound || game.done;
      slot.querySelector(".term").textContent = show ? t.t : "";
      slot.classList.toggle("open", show);
      slot.classList.toggle("missed", game.done && !isFound);
      slot.setAttribute("aria-label", show ? `#${i + 1} ${t.t}${isFound ? "" : " (missed)"}` : `#${i + 1} hidden`);
    });
    els.strikes.innerHTML = Array.from({ length: MAX_STRIKES }, (_, i) =>
      `<span class="strike ${i < game.strikes ? "on" : ""}">✕</span>`).join("");
    els.score.textContent = `${scoreOf(game).toLocaleString()} pts`;
    const known = game.subjectKnown || game.hint || game.done;
    els.subject.textContent = known ? p.subject : p.subject.replace(/[a-z0-9]/gi, "▢");
    els.subject.classList.toggle("masked", !known);
    els.photo.alt = known ? p.subject : "Mystery picture";
    els.misses.innerHTML = game.misses.length ? "Misses: " + game.misses.map((m) => `<s>${escapeHtml(m)}</s>`).join("") : "";
    const c = p.credit;
    // The author can give the subject away (e.g. a painter), so full credit waits for the round to end.
    els.credit.innerHTML = game.done
      ? `Photo: ${escapeHtml(c.author)} · ${escapeHtml(c.license)} · <a href="${encodeURI(c.source)}" target="_blank" rel="noopener">Wikimedia Commons</a>`
      : `Photo: Wikimedia Commons · ${escapeHtml(c.license)} · full credit after the round`;
    els.input.disabled = game.done;
    els.form.classList.toggle("disabled", game.done);
    els.input.placeholder = game.done ? "round over. try 🎲 practice" : "what do people search?";
    els.hint.disabled = game.done || known;
    els.giveup.disabled = game.done;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  let toastTimer;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), 1600);
  }
  function shake() {
    els.form.classList.remove("shake");
    void els.form.offsetWidth;
    els.form.classList.add("shake");
  }

  // ---------- Actions ----------
  function guess(raw) {
    if (game.done) return;
    const p = puzzleOf(game);
    const text = raw.trim();
    if (clean(text).length < 2) return;

    const rest = stripSubject(text, p.subject);
    if (!rest) {
      if (!game.subjectKnown) {
        game.subjectKnown = true;
        toast(`Yep, it's ${p.subject}! Now guess what people search.`);
        persist(); render();
      } else toast("Now guess what people search about it.");
      return;
    }
    const gt = tokens(rest);
    const key = gt.join(" ");
    if (game.guesses.includes(key)) { toast("Already guessed"); return; }
    game.guesses.push(key);

    const hits = p.terms.map((t, i) => i).filter((i) => !game.found.includes(i) && termMatches(gt, p.terms[i]));
    const alreadyFoundHit = p.terms.some((t, i) => game.found.includes(i) && termMatches(gt, t));
    if (hits.length) {
      game.found.push(...hits);
      const pts = hits.reduce((s, i) => s + POINTS[i], 0);
      toast(hits.length > 1 ? `${hits.length} hits! +${pts}` : `#${hits[0] + 1}! +${pts}`);
      if (game.found.length === p.terms.length) finish();
    } else if (alreadyFoundHit) {
      toast("Already on the board");
      game.guesses.pop();
      return;
    } else {
      game.strikes++;
      game.misses.push(text);
      shake();
      if (game.strikes >= MAX_STRIKES) finish();
      else toast(`Not in the top ${p.terms.length}`);
    }
    persist(); render();
    if (game.done) setTimeout(showResult, 900);
  }

  function finish() {
    game.done = true;
    if (game.mode !== "daily") return;
    const stats = load("stats", { played: 0, total: 0, best: 0, streak: 0, maxStreak: 0, lastDay: 0, dist: {} });
    if (stats.lastDay === game.day) return;
    stats.played++;
    stats.total += scoreOf(game);
    stats.best = Math.max(stats.best, scoreOf(game));
    stats.streak = stats.lastDay === game.day - 1 ? stats.streak + 1 : 1;
    stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
    stats.lastDay = game.day;
    stats.dist[game.found.length] = (stats.dist[game.found.length] || 0) + 1;
    save("stats", stats);
  }

  function shareText() {
    const p = puzzleOf(game);
    const grid = p.terms.map((_, i) => (game.found.includes(i) ? "🟩" : "⬛")).join("");
    const strikes = "❌".repeat(game.strikes) + "⬜".repeat(MAX_STRIKES - game.strikes);
    const title = game.mode === "daily" ? `jpegle #${game.day}` : "jpegle practice";
    return `${title} 🖼️ ${scoreOf(game).toLocaleString()}/${maxScore(p).toLocaleString()}${game.hint ? " 💡" : ""}\n${grid}\n${strikes}`;
  }

  // ---------- Dialogs ----------
  let countdownTimer;
  function openDialog(html) {
    clearInterval(countdownTimer);
    els.dlgBody.innerHTML = html;
    if (!els.dlg.open) els.dlg.showModal();
  }
  els.dlg.addEventListener("close", () => clearInterval(countdownTimer));
  $("dlg-close").addEventListener("click", () => els.dlg.close());
  els.dlg.addEventListener("click", (e) => { if (e.target === els.dlg) els.dlg.close(); });

  function showHelp() {
    openDialog(`
      <h2>How to play</h2>
      <p>Each day <b>jpegle</b> shows a picture. Guess the <b>8 things people search most</b> about it.</p>
      <ul>
        <li>Type a search term, like what you'd type after the subject in a search box.</li>
        <li>Higher-ranked terms are worth more: #1 = 800 pts … #8 = 100 pts.</li>
        <li>A wrong guess is a strike. <b>3 strikes</b> and the round ends.</li>
        <li>Not sure what's pictured? Use 💡 to reveal the subject, or just guess it (no penalty).</li>
      </ul>
      <p>Example for a picture of the Eiffel Tower:</p>
      <div class="example"><span>tickets</span><span>height</span><span>lego</span><span class="no">croissant ✕</span></div>
      <p style="color:var(--muted);font-size:13px">Rankings are built from Google Autocomplete suggestions, combined across six English-speaking countries.
      Autocomplete reflects search popularity, not exact search volumes. A new picture appears every day at midnight; 🎲 plays a random practice picture.</p>
      <div class="btn-row"><button class="btn" id="dlg-play">Play</button></div>`);
    $("dlg-play").onclick = () => { els.dlg.close(); els.input.focus(); };
  }

  function showStats() {
    const s = load("stats", { played: 0, total: 0, best: 0, streak: 0, maxStreak: 0, lastDay: 0, dist: {} });
    const streak = s.lastDay >= todayNumber() - 1 ? s.streak : 0;
    const maxN = Math.max(1, ...Object.values(s.dist));
    const todayFound = game.mode === "daily" && game.done ? game.found.length : -1;
    const dist = Array.from({ length: 9 }, (_, n) => {
      const v = s.dist[n] || 0;
      return `<div><span style="width:14px">${n}</span><span class="bar ${n === todayFound ? "today" : ""}" style="width:${8 + (v / maxN) * 82}%">${v}</span></div>`;
    }).join("");
    openDialog(`
      <h2>Statistics</h2>
      <div class="stat-row">
        <div><b>${s.played}</b><span>Played</span></div>
        <div><b>${s.played ? Math.round(s.total / s.played).toLocaleString() : 0}</b><span>Avg score</span></div>
        <div><b>${streak}</b><span>Streak</span></div>
        <div><b>${s.maxStreak}</b><span>Max streak</span></div>
      </div>
      <p style="margin:0 0 6px;font-weight:700;font-size:14px">Terms found per daily</p>
      <div class="dist">${dist}</div>
      <p style="color:var(--muted);font-size:12px;margin:4px 0 0">Best score: ${s.best.toLocaleString()}. Practice rounds don't count.</p>`);
  }

  function showResult() {
    const p = puzzleOf(game);
    const n = game.found.length;
    const title = n === p.terms.length ? "Perfect board! 🏆" : n >= 5 ? "Great searching! 🔥" : n >= 3 ? "Nice! 👏" : "Round over";
    openDialog(`
      <h2>${title}</h2>
      <p style="margin:0 0 6px">The picture: <b class="big-subject">${escapeHtml(p.subject)}</b></p>
      <p style="margin:0 0 8px">You found <b>${n}/${p.terms.length}</b> for <b>${scoreOf(game).toLocaleString()}</b> of ${maxScore(p).toLocaleString()} pts.</p>
      <div class="result-grid">${p.terms.map((_, i) => (game.found.includes(i) ? "🟩" : "⬛")).join("")}</div>
      <div class="btn-row">
        <button class="btn" id="dlg-share">Share</button>
        <button class="btn secondary" id="dlg-practice">🎲 Practice</button>
      </div>
      ${game.mode === "daily" ? `<p class="countdown">Next picture in <b id="cd"></b></p>` : `<div class="btn-row"><button class="btn secondary" id="dlg-daily">Back to today's puzzle</button></div>`}`);
    $("dlg-share").onclick = async () => {
      const text = shareText();
      try {
        if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ text });
        else { await navigator.clipboard.writeText(text); toast("Copied results to clipboard"); }
      } catch { toast("Couldn't share. Copy manually:\n" + text); }
    };
    $("dlg-practice").onclick = () => { els.dlg.close(); startPractice(); };
    if ($("dlg-daily")) $("dlg-daily").onclick = () => { els.dlg.close(); startDaily(); };
    const cd = $("cd");
    if (cd) {
      const tick = () => {
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const s = Math.max(0, Math.floor((next - now) / 1000));
        cd.textContent = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((x) => String(x).padStart(2, "0")).join(":");
        if (s === 0) { els.dlg.close(); startDaily(); }
      };
      tick();
      countdownTimer = setInterval(tick, 1000);
    }
  }

  // ---------- Wiring ----------
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    guess(els.input.value);
    els.input.value = "";
  });
  els.hint.addEventListener("click", () => {
    if (game.done) return;
    game.hint = true;
    persist(); render(); els.input.focus();
  });
  els.giveup.addEventListener("click", () => {
    if (game.done || !confirm("Reveal all answers and end this round?")) return;
    finish(); persist(); render();
    setTimeout(showResult, 700);
  });
  $("btn-help").addEventListener("click", showHelp);
  $("btn-stats").addEventListener("click", showStats);
  $("btn-practice").addEventListener("click", startPractice);
  $("data-date").textContent = window.JPEGLE_DATA_DATE || "";

  if (!PUZZLES.length) {
    document.querySelector("main").innerHTML = "<p>No puzzles found. Run <code>python3 build/build_puzzles.py</code>.</p>";
    return;
  }
  startDaily();
  if (!load("seenHelp", false)) { save("seenHelp", true); showHelp(); }

  // Exposed for automated checks
  window.__jpegle = { tokens, termMatches, stripSubject, guess: (t) => guess(t), state: () => game };
})();
