(() => {
  "use strict";

  const MAX_GUESSES = 5;
  const LAST_STAGE = 5; // stages 0..5 -> six images per puzzle
  const STORE_KEY = "sketchle:v1";
  const THEME_KEY = "doodel:theme";      // "light" | "dark" (absent = follow the system)
  const HELP_KEY = "doodel:seen-help";   // set once the how-to-play popup has been closed

  const puzzles = window.SKETCHLE_PUZZLES;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- storage
  const memory = {};
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return memory[k] ?? null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { memory[k] = v; } },
    del(k) { try { localStorage.removeItem(k); } catch { delete memory[k]; } },
  };

  const params = new URLSearchParams(location.search);
  if (params.has("reset")) {            // dev helper: index.html?reset
    store.del(STORE_KEY);
    store.del(HELP_KEY);                // so the first-visit popup shows again
    params.delete("reset");
    history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params : ""));
  }

  function loadSave() {
    const fresh = { games: {}, stats: { played: 0, won: 0, streak: 0, max: 0, lastWon: 0, dist: [0, 0, 0, 0, 0] } };
    try {
      const saved = JSON.parse(store.get(STORE_KEY));
      if (saved && saved.games && saved.stats) return saved;
    } catch { /* fall through */ }
    return fresh;
  }
  const save = loadSave();
  const persist = () => store.set(STORE_KEY, JSON.stringify(save));

  // ------------------------------------------------------- which day is it?
  // Everyone sees the same puzzle on the same local calendar day, no server needed.
  const pad = (n) => String(n).padStart(2, "0");
  const localDateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayIndex = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000); // UTC math avoids DST off-by-ones
  };

  const todayKey = localDateKey();
  let dayNumber = Math.max(1, dayIndex(todayKey) - dayIndex(window.SKETCHLE_LAUNCH_DATE) + 1);
  const override = parseInt(params.get("day"), 10); // dev helper: index.html?day=2
  const testMode = Number.isInteger(override) && override >= 1;
  if (testMode) dayNumber = override;

  const n = puzzles.length;
  const puzzle = puzzles[(((dayNumber - 1) % n) + n) % n];

  const game = save.games[dayNumber] || (save.games[dayNumber] = { guesses: [], status: "playing" });

  // ---------------------------------------------------------------- guessing
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

  function isCorrect(guess) {
    const g = norm(guess);
    if (!g) return false;
    return [puzzle.answer, ...(puzzle.aliases || [])].map(norm).some((a) =>
      g === a || g === a + "s" || g === a + "es" || (a.endsWith("s") && g === a.slice(0, -1)));
  }

  const wrongCount = () => game.guesses.filter((g) => !g.ok).length;
  const finished = () => game.status !== "playing";
  const currentStage = () => (finished() ? LAST_STAGE : Math.min(wrongCount(), LAST_STAGE));

  // ---------------------------------------------------------------- elements
  const art = $("art"), layerA = $("layer-a"), layerB = $("layer-b"), artDesc = $("art-desc");
  const form = $("guess-form"), input = $("guess-input"), guessBtn = $("guess-btn");
  const msg = $("msg");

  // ----------------------------------------------------------------- drawing
  const srcFor = (stage) => `puzzles/${puzzle.id}/${stage}.webp`;
  let curLayer = null, curSrc = "";

  function preload(stage) {
    if (stage > LAST_STAGE) return;
    new Image().src = srcFor(stage);
  }

  function showStage(stage, animate) {
    const src = srcFor(stage);
    if (src === curSrc) return;
    const next = curLayer === layerA ? layerB : layerA;
    let done = false;
    const reveal = () => {
      if (done) return;
      done = true;
      next.classList.add("on");
      if (curLayer) curLayer.classList.remove("on");
      curLayer = next;
      curSrc = src;
      if (animate) { art.classList.remove("pop"); void art.offsetWidth; art.classList.add("pop"); }
      if (!finished()) preload(stage + 1);
    };
    next.onload = reveal;
    next.onerror = () => { artDesc.textContent = "The drawing couldn't be loaded."; };
    next.src = src;
    if (next.complete && next.naturalWidth) reveal();
    artDesc.textContent = finished()
      ? `The finished drawing: ${puzzle.answer}.`
      : `Mystery drawing, stage ${stage + 1} of ${LAST_STAGE + 1}.`;
  }

  // --------------------------------------------------------------------- UI
  function renderAttempts() {
    const box = $("attempts");
    box.innerHTML = "";
    for (let i = 0; i < MAX_GUESSES; i++) {
      const dot = document.createElement("span");
      dot.className = "dot";
      const g = game.guesses[i];
      if (g) dot.classList.add(g.ok ? "won" : "used");
      box.appendChild(dot);
    }
    box.setAttribute("aria-label", `${MAX_GUESSES - game.guesses.length} attempts left`);
  }

  function renderBlanks() {
    const box = $("blanks");
    box.innerHTML = "";
    // One non-breaking group per word, so a line can only wrap between words.
    puzzle.answer.split(/\s+/).filter(Boolean).forEach((w) => {
      const word = document.createElement("span");
      word.className = "word";
      [...w].forEach((ch) => {
        const cell = document.createElement("span");
        cell.className = "cell";
        if (finished()) {
          cell.textContent = ch;
          cell.classList.add(game.status === "won" ? "won" : "lost");
        }
        word.appendChild(cell);
      });
      box.appendChild(word);
    });
    const count = [...puzzle.answer].filter((c) => c !== " ").length;
    box.setAttribute("aria-label", `Answer has ${count} letters`);
  }

  function renderGuesses() {
    const list = $("guesses");
    list.innerHTML = "";
    game.guesses.forEach((g) => {
      const li = document.createElement("li");
      li.className = g.ok ? "right" : "wrong";
      const text = document.createElement("span");
      text.textContent = g.text;
      const mark = document.createElement("span");
      mark.className = "mark";
      mark.textContent = g.ok ? "✓" : "✕";
      li.append(text, mark);
      list.appendChild(li);
    });
  }

  const article = (w) => (/^[aeiou]/i.test(w) ? "an" : "a");

  function renderResult() {
    const box = $("result");
    box.hidden = !finished();
    if (!finished()) return;
    const count = game.guesses.length;
    if (game.status === "won") {
      $("result-title").textContent =
        ["Wow, first try!", "Nailed it!", "Nice work!", "Phew, got there!", "Just in time!"][count - 1] || "You got it!";
      $("result-text").textContent =
        `It was ${article(puzzle.answer)} ${puzzle.answer}. Solved in ${count} of ${MAX_GUESSES}.`;
    } else {
      $("result-title").textContent = "Oh no!";
      $("result-text").textContent = `It was ${article(puzzle.answer)} ${puzzle.answer}. Better luck tomorrow!`;
    }
  }

  function renderAll(animate) {
    $("day-label").textContent = `Drawing #${dayNumber}${testMode ? " (test mode)" : ""}`;
    renderAttempts();
    renderBlanks();
    renderGuesses();
    renderResult();
    showStage(currentStage(), animate);
    input.disabled = guessBtn.disabled = finished();
    if (finished()) input.placeholder = "Come back tomorrow!";
  }

  let msgTimer;
  function say(text, bad = false) {
    clearTimeout(msgTimer);
    msg.textContent = text;
    msg.classList.remove("shake");
    if (bad) { void msg.offsetWidth; msg.classList.add("shake"); }
    if (text) msgTimer = setTimeout(() => { msg.textContent = ""; msg.classList.remove("shake"); }, 3200);
  }

  // ------------------------------------------------------------------ stats
  function recordResult() {
    const s = save.stats;
    s.played += 1;
    if (game.status === "won") {
      s.won += 1;
      s.dist[game.guesses.length - 1] += 1;
      s.streak = s.lastWon === dayNumber - 1 ? s.streak + 1 : 1;
      s.lastWon = dayNumber;
      s.max = Math.max(s.max, s.streak);
    } else {
      s.streak = 0;
    }
  }

  function renderStats() {
    const s = save.stats;
    const streakAlive = s.lastWon >= dayNumber - 1;
    $("st-played").textContent = s.played;
    $("st-win").textContent = (s.played ? Math.round((s.won / s.played) * 100) : 0) + "%";
    $("st-streak").textContent = streakAlive ? s.streak : 0;
    $("st-max").textContent = s.max;
    const dist = $("dist");
    dist.innerHTML = "";
    const top = Math.max(1, ...s.dist);
    s.dist.forEach((count, i) => {
      const row = document.createElement("div");
      row.className = "row";
      const label = document.createElement("span");
      label.textContent = i + 1;
      const bar = document.createElement("div");
      bar.className = "bar";
      if (game.status === "won" && game.guesses.length === i + 1) bar.classList.add("hl");
      bar.style.width = Math.max(8, (count / top) * 100) + "%";
      bar.textContent = count;
      row.append(label, bar);
      dist.appendChild(row);
    });
  }

  const dialog = $("stats-dialog");
  const helpDialog = $("help-dialog");
  const canModal = typeof dialog.showModal === "function";

  function openStats() {
    renderStats();
    if (canModal && !dialog.open) dialog.showModal();
  }
  function openHelp() {
    if (canModal && !helpDialog.open) helpDialog.showModal();
  }
  $("stats-btn").addEventListener("click", openStats);
  $("result-stats-btn").addEventListener("click", openStats);
  $("help-btn").addEventListener("click", openHelp);
  helpDialog.addEventListener("close", () => store.set(HELP_KEY, "1"));

  // Clicking the dimmed area outside a dialog closes it.
  [dialog, helpDialog].forEach((d) => d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  }));

  // ------------------------------------------------------------------ theme
  // index.html sets data-theme before first paint; this wires up the toggle.
  const root = document.documentElement;
  const themeBtn = $("theme-btn");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const THEME_COLORS = { light: "#f6efdf", dark: "#1f1b16" };

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    if (themeMeta) themeMeta.setAttribute("content", THEME_COLORS[theme]);
    const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    themeBtn.setAttribute("aria-label", label);
    themeBtn.title = label;
  }
  applyTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light");

  themeBtn.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    store.set(THEME_KEY, next);
  });

  // Until the player picks a theme themselves, follow the system setting live.
  if (window.matchMedia) {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const follow = (e) => { if (!store.get(THEME_KEY)) applyTheme(e.matches ? "dark" : "light"); };
    if (mq.addEventListener) mq.addEventListener("change", follow);
  }

  // ------------------------------------------------------------------ share
  function shareText() {
    const squares = game.guesses.map((g) => (g.ok ? "🟩" : "🟥")).join("");
    const score = game.status === "won" ? game.guesses.length : "X";
    const url = /^https?:/.test(location.protocol) ? `\n${location.origin}${location.pathname}` : "";
    return `Doodel #${dayNumber} ${score}/${MAX_GUESSES}\n${squares}${url}`;
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fallback below */ }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove();
    return ok;
  }

  $("share-btn").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const ok = await copy(shareText());
    btn.textContent = ok ? "Copied!" : "Copy failed";
    setTimeout(() => (btn.textContent = "Share"), 1800);
  });

  // -------------------------------------------------------------- countdown
  function tick() {
    if (!testMode && localDateKey() !== todayKey) { location.reload(); return; }
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const secs = Math.max(0, Math.floor((midnight - now) / 1000));
    const text = `${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`;
    $("countdown").textContent = $("countdown2").textContent = text;
  }
  tick();
  setInterval(tick, 1000);

  // ----------------------------------------------------------------- submit
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (finished()) return;
    const raw = input.value.trim();
    const key = norm(raw);
    if (!raw) return say("Type a guess first!", true);
    if (!key) return say("Letters only, please.", true);
    if (game.guesses.some((g) => norm(g.text) === key)) return say("You already tried that one.", true);

    const ok = isCorrect(raw);
    game.guesses.push({ text: raw, ok });
    if (ok) game.status = "won";
    else if (game.guesses.length >= MAX_GUESSES) game.status = "lost";
    if (finished()) recordResult();
    persist();

    input.value = "";
    say(ok ? "" : finished() ? "" : "Nope! The drawing gets better…");
    renderAll(true);
    if (finished()) $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
    else input.focus();
  });

  // ------------------------------------------------------------------ start
  renderAll(false);
  if (!store.get(HELP_KEY)) openHelp();            // first visit: show how to play
  else if (!finished()) input.focus({ preventScroll: true });
})();
