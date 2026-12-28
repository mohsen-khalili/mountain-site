/* The computer beside the mountain: switch it on, type a command, and see what the kernel did for it.
   Nothing runs here. data/terminal.js is a recording of a real Linux (docs/terminal), played back step by step.
   app.js loads this file when the reader first comes here, and gives it what it needs in `kit`. */
window.MOUNTAIN_COMPUTER = function (kit) {
  "use strict";
  const { esc, count, topics, pieces, url, columns } = kit;
  const D = window.MOUNTAIN_MACHINE, runs = new Map(D.runs.map((r) => [r.id, r]));
  const HOME = "#/on", BEAT = 60; // ms
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const PROMPT = "you@mountain:~$ ";

  // A line that was recorded twice shows the second recording when it is typed again.
  const shown = [], again = new Map();
  D.runs.forEach((r) => {
    if (!r.line) return;
    const first = shown.find((x) => x.line === r.line);
    first ? again.set(first.id, r.id) : shown.push(r);
  });

  /* ── The state of the machine ── */
  const s = { on: false, lit: false, view: "term", run: null, step: -1, tick: 0, playing: false, ran: [], log: [], waiting: false, pressed: false, at: 0, piece: null, stone: null, vote: null };
  const typed = []; // what was typed before, for the up arrow
  let clock = 0, alarm = 0, back = 0;

  const el = document.createElement("div");
  el.className = "computer";
  el.innerHTML = `
    <section class="off" aria-label="The computer is off">
      <div class="far" aria-hidden="true"></div>
      <div class="words"><h1>Switch on a computer and watch what Linux does.</h1>
        <p>Type a command, and see every step it takes inside the kernel, down to the code. All of it really happened: we recorded it from ${esc(kit.name)}.</p>
        <button class="big-switch" type="button" data-do="on"><i aria-hidden="true"></i><span>Switch it on</span></button></div>
    </section>
    <section class="screen" aria-label="Terminal">
      <div class="log"><div class="entries"></div><p class="aside" role="status"></p>
        <button class="button stop" type="button" data-do="stop">Press Ctrl and C</button>
        <form class="prompt"><label for="typed">${esc(PROMPT)}</label><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="type a command, or pick one below"></form></div>
      <div class="shelf"><span>Recorded</span><div class="have"></div><span>Not recorded yet</span><div class="lack"></div></div>
    </section>
    <section class="inside" aria-label="Inside this step"></section>
    <section class="reach" aria-label="The mountain"></section>
    <aside class="strip" aria-label="Inside the kernel"></aside>`;
  const $ = (q) => el.querySelector(q);
  const input = $("#typed"), log = $(".log"), strip = $(".strip");

  /* What the bar at the top shows while the reader is here. */
  const reach = document.createElement("a"), power = document.createElement("button");
  reach.className = "reached"; reach.href = `${HOME}/mountain`;
  power.className = "power"; power.type = "button"; power.textContent = "Switch off";
  power.addEventListener("click", () => { switchOff(); if (location.hash !== HOME) location.hash = HOME; });

  /* ── The rock ── */
  const placed = columns.flatMap((g, c) => g.topics.map((t, k) => ({ t, c, k })));
  function rock(box, size, stone) {
    const m = window.SCENE.mountain({ heights: columns.map((g) => g.topics.length), ...size });
    return `${kit.facets(m.slopes)}${placed.map(({ t, c, k }) => stone(t, m.stones[c][k])).join("")}`;
  }
  const BIG = { left: 60, width: 780, base: 560, row: 28, skirt: 50 }, MINI = { left: 13, width: 240, base: 128, row: 6.2, skirt: 11 };
  $(".far").innerHTML = `<svg viewBox="0 -12 900 573" preserveAspectRatio="xMaxYMax meet">${rock(null, BIG, (t, x) => `${kit.facets(x.facets)}<path class="e" d="${x.d}"/>`)}</svg>`;

  /* Which stones did Linux cross? boot: only while it started. mine: for the reader's commands. now: in the run that is shown. */
  function crossed() {
    const boot = new Set(s.ran.includes("boot") ? runs.get("boot").topics.map((x) => x[0]) : []), mine = new Map(), now = new Set();
    s.ran.filter((id) => id !== "boot").forEach((id) => runs.get(id).topics.forEach(([t]) => mine.set(t, [...(mine.get(t) || []), id])));
    if (s.run) runs.get(s.run).topics.forEach(([t, n]) => { if (n <= s.step) now.add(t); });
    if (s.run && s.run !== "boot") now.forEach((t) => { if (!mine.has(t)) mine.set(t, []); });
    return { boot, mine, now };
  }
  const marks = ({ boot, mine, now }, id) => (now.has(id) ? "now" : mine.has(id) ? "mine" : boot.has(id) ? "boot" : "");
  function showReach() {
    const x = crossed(), starting = s.run === "boot" && !s.ran.includes("boot"), n = starting ? x.now.size : x.mine.size;
    reach.innerHTML = `<b>${n}</b> of ${topics.size} stones<span class="wide"> ${starting ? "crossed so far" : "reached by your commands"}</span>`;
    strip.querySelectorAll(".mini [data-id]").forEach((p) => p.setAttribute("class", marks(x, p.dataset.id)));
  }

  /* ── Switching on and off ── */
  function look() {
    el.dataset.state = s.on ? "on" : "off";
    el.dataset.view = s.view;
    el.classList.toggle("busy", s.playing && s.run !== "key");
    el.classList.toggle("ready", s.ran.includes("boot"));
    el.classList.toggle("waiting", s.waiting);
    kit.night(!s.lit);
    reach.hidden = power.hidden = !s.on;
  }
  const halt = () => { clearInterval(clock); clearTimeout(alarm); s.playing = false; };
  function reset(on) {
    halt();
    Object.assign(s, { on, lit: false, view: "term", run: null, step: -1, tick: 0, ran: [], log: [], waiting: false, pressed: false, vote: null });
    $(".entries").replaceChildren();
    aside("");
    input.value = "";
  }
  function switchOn() { reset(true); play("boot", ""); }
  function switchOff() { reset(false); look(); }
  /* Straight to a machine that has started: for a link to a step, or from a topic of the map. */
  function wake() {
    if (s.on && s.ran.includes("boot")) return;
    reset(true);
    Object.assign(s, { lit: true, ran: ["boot"], pressed: true });
    write({ id: "boot", line: "", out: runs.get("boot").out });
  }
  const outOf = (id) => (/^ls2?$/.test(id) ? D.ls[(s.ran.includes("echo") ? "n" : "") + (s.ran.includes("mkdir") ? "m" : "")] : runs.get(id).out);

  /* ── The terminal ── */
  const aside = (text) => { $(".aside").textContent = text; };
  const bottom = () => { log.scrollTop = log.scrollHeight; };
  function write(entry, partly) {
    const div = document.createElement("div");
    div.className = entry.id === "boot" ? "entry boot" : "entry";
    div.innerHTML = `${entry.line ? `<button class="line" type="button"${entry.id ? "" : " disabled"}>${esc(PROMPT)}<b>${esc(entry.line)}</b></button>` : ""}${entry.note ? `<p>${esc(entry.note)}</p>` : ""}<pre></pre>`;
    Object.assign(entry, { div, pre: div.querySelector("pre"), n: 0 });
    if (entry.id && entry.line) div.querySelector(".line").addEventListener("click", () => { halt(); Object.assign(s, { run: entry.id, step: runs.get(entry.id).steps.length - 1, vote: null, waiting: false }); drawStrip(); look(); });
    s.log.push(entry);
    $(".entries").append(div);
    if (!partly) print(entry, Infinity);
    bottom();
  }
  function print(entry, n) {
    n = Math.min(n, (entry.out || []).length);
    if (n === entry.n) return;
    entry.pre.append(`${entry.n ? "\n" : ""}${entry.out.slice(entry.n, n).join("\n")}`);
    entry.n = n;
    bottom();
  }
  const live = () => { const e = s.log[s.log.length - 1]; return e && e.id === s.run ? e : null; };

  /* ── Playing a recording ── */
  function play(id, line) {
    halt();
    if (location.hash !== HOME) { history.replaceState(null, "", HOME); kit.moved(); }
    Object.assign(s, { run: id, step: 0, tick: 0, playing: true, view: "term", vote: null, waiting: false });
    aside("");
    if (id !== "key") { write({ id, line, out: outOf(id) }, true); input.value = ""; }
    drawStrip();
    look();
    if (kit.small()) el.scrollTop = 0;
    calm.matches ? finish() : wind();
  }
  const wind = () => { clearInterval(clock); s.playing = true; clock = setInterval(beat, BEAT); look(); };
  function beat() {
    const r = runs.get(s.run), out = r.steps[s.step].out, long = s.run === "boot" ? Math.max(20, out / 2.5) : s.run === "key" ? 16 : 24;
    if (s.tick < long) {
      s.tick++;
      const e = live();
      if (e) print(e, r.steps.slice(0, s.step).reduce((n, x) => n + x.out, 0) + Math.min(out, Math.ceil(s.tick * 2.5)));
      return;
    }
    if (s.step === r.steps.length - 1) return finish();
    s.step++;
    s.tick = 0;
    // The first program starts: from here on the computer is awake, and it gets light.
    if (s.run === "boot" && r.steps[s.step].f === "run_init_process") { s.lit = true; look(); }
    addStep(s.step);
    showReach();
  }
  function finish() {
    halt();
    const r = runs.get(s.run), from = s.step + 1, e = live();
    s.step = r.steps.length - 1;
    s.lit = true;
    if (!s.ran.includes(s.run)) s.ran.push(s.run);
    if (e) print(e, Infinity);
    for (let i = from; i <= s.step; i++) addStep(i);
    head();
    showReach();
    look();
    // The strip followed the newest step. The story is told now, so it goes back to where it begins.
    if (s.view === "term" && !kit.small()) strip.scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
    if (s.view === "term" && s.run !== "key" && !kit.small()) input.focus({ preventScroll: true });
    bottom();
  }

  /* ── Typing ── */
  function submit(raw) {
    const line = raw.trim().replace(/\s+/g, " ");
    if (!line || !s.ran.includes("boot")) return;
    if (s.playing) finish();
    typed.push(line);
    back = typed.length;
    input.value = "";
    if (/^(clear|reset)$/.test(line)) { $(".entries").replaceChildren(); s.log = []; return aside(""); }
    if (/^(exit|logout|(sudo )?(poweroff|halt|shutdown( -h)? now))$/.test(line)) return switchOff();
    const hit = shown.find((r) => r.line === line);
    if (hit && hit.id === "ctrl-c") {
      Object.assign(s, { waiting: true, run: null, step: -1, vote: null });
      aside("");
      write({ id: null, line, out: [] });
      alarm = setTimeout(() => { s.waiting = false; drawStrip(); look(); }, 100000);
      drawStrip();
      return look();
    }
    if (hit) return play(s.ran.includes(hit.id) && again.get(hit.id) || hit.id, line);
    const name = line.replace(/^sudo (?=\w)/, "").split(" ")[0].replace(/^\/(usr\/)?s?bin\//, ""), near = shown.find((r) => r.line.split(" ")[0] === name);
    Object.assign(s, { run: null, step: -1, vote: null });
    if (near) {
      aside(`We recorded ${near.line}, not ${line}. Press Enter to run the recorded one.`);
      input.value = near.line;
    } else {
      const known = D.votes.names.includes(name);
      s.vote = { name, known };
      if (known) votes.add(name);
      aside("");
      write({ id: null, line, out: [], note: known ? `We haven’t recorded ${name} yet.` : `No command is called ${name}.` });
    }
    drawStrip();
    look();
    bottom();
  }
  const interrupt = () => play("ctrl-c", "");
  $(".prompt").addEventListener("submit", (e) => { e.preventDefault(); submit(input.value); });
  input.addEventListener("input", () => {
    if (s.playing && s.run !== "key") return finish(); // whoever types doesn't want to wait
    if (!s.pressed && input.value.length === 1 && !s.playing) { s.pressed = true; play("key", ""); }
  });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown" || !typed.length) return;
    e.preventDefault();
    back = Math.max(0, Math.min(typed.length, back + (e.key === "ArrowUp" ? -1 : 1)));
    input.value = typed[back] || "";
  });
  document.addEventListener("keydown", (e) => {
    if (s.waiting && el.isConnected && e.ctrlKey && e.key.toLowerCase() === "c" && !String(getSelection())) { e.preventDefault(); interrupt(); }
  });
  log.addEventListener("click", (e) => { if (!e.target.closest("button, a, input") && !String(getSelection()) && !kit.small()) input.focus({ preventScroll: true }); });

  /* ── The strip: a core drilled through the twelve parts of the kernel, and the rope that a command leaves in it ── */
  const L = 20, M = 13, WIDE = 12 * L + 2 * M, laneOf = new Map(columns.map((g, i) => [g.id, i]));
  const laneX = (f) => M + (laneOf.get(topics.get(pieces.get(f).topic).territory) + 0.5) * L;
  function core(step) {
    const p = ["", "", "", ""], rows = step.core.length || 1, u = 140 / rows;
    step.core.forEach((row, k) => [...row].forEach((v, i) => { if (+v) p[+v < 3 ? 0 : +v < 5 ? 1 : +v < 7 ? 2 : 3] += `M${M + laneOf.get(D.cols[i]) * L + 0.5} ${(k * u).toFixed(1)}h${L - 1}v${(u * 0.92).toFixed(1)}h${1 - L}z`; }));
    return `<svg viewBox="0 0 ${WIDE} 140" preserveAspectRatio="none">${p.map((d, i) => `<path class="c${i + 1}" d="${d}"/>`).join("")}</svg>`;
  }
  const rope = (kind, high, d) => `<svg class="rope ${kind}" viewBox="0 0 ${WIDE} ${high}" preserveAspectRatio="none"><path class="halo" d="${d}"/><path d="${d}"/></svg>`;
  function stepHtml(r, i) {
    const x = r.steps[i], a = laneX(x.f), next = r.steps[i + 1], b = next && laneX(next.f);
    return `<a class="step" href="${HOME}/${r.id}/${i + 1}" data-step="${i}"><span class="core" aria-hidden="true">${core(x)}${i ? rope("in", 24, `M${a} 0V24`) : ""}${next ? rope("out", 100, `M${a} 0C${a} 55 ${b} 45 ${b} 100`) : ""}<i style="left:${((a / WIDE) * 100).toFixed(2)}%"></i></span>
      <span class="told"><span class="say">${esc(x.say)}</span><span class="fn"><u>${kit.codeName(x.f)}</u> <span>${count(x.n, "call")}</span></span></span></a>`;
  }
  function addStep(i) {
    const list = strip.querySelector(".steps");
    if (!list || list.children[i]) return;
    const li = document.createElement("li");
    li.innerHTML = stepHtml(runs.get(s.run), i);
    list.append(li);
    current();
    if (!kit.small() && s.view === "term") strip.scrollTop = strip.scrollHeight;
  }
  function current() {
    const at = s.view === "deep" ? s.at : s.playing ? s.step : -1;
    strip.querySelectorAll(".step").forEach((a) => (+a.dataset.step === at ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current")));
  }
  const nameOf = (r) => r.id === "ctrl-c" ? "Ctrl and C" : r.line || (r.id === "boot" ? "Switching it on" : "You pressed one key");
  function head() {
    const box = strip.querySelector(".tools");
    if (!box) return;
    const done = s.step >= runs.get(s.run).steps.length - 1 && !s.playing;
    box.innerHTML = `<button class="act" type="button" data-do="toggle">${s.playing ? "Pause" : done ? "Play it again" : "Go on"}</button>${done ? "" : '<button class="quiet" type="button" data-do="all">Show it all</button>'}`;
    current();
  }
  function drawStrip() {
    const r = s.run && runs.get(s.run);
    if (r) {
      strip.innerHTML = `<div class="strip-top"><svg class="mini" viewBox="0 0 ${WIDE} 128" preserveAspectRatio="none" role="img" aria-label="The mountain, with the stones on this way lit">${rock(null, MINI, (t, x) => `<path data-id="${t.id}" d="${x.d}"/>`)}</svg>
        <div><h2${r.line && r.id !== "ctrl-c" ? ' class="mono"' : ""}>${esc(nameOf(r))}</h2><p>${count(r.calls, "call")} inside the kernel, through ${r.topics.length} of the mountain’s ${topics.size} stones.</p><div class="tools"></div></div></div>
        <ol class="steps"></ol>`;
      for (let i = 0; i <= s.step; i++) addStep(i);
      head();
      strip.scrollTop = 0;
    } else if (s.vote) drawVote();
    else {
      strip.innerHTML = `<div class="quiet-now"><h2>${s.waiting ? "sleep has asked to be woken in 100 seconds." : "Nothing is happening."}</h2><p>${s.waiting
        ? "Until then the kernel gives it no time at all. You can wait with it, or press Ctrl and C to see how a program is stopped."
        : "The kernel only works when somebody asks. Type a command, or pick one."}</p></div>`;
    }
    showReach();
  }

  /* ── Votes: trying a command that isn't recorded is the vote. Each account has one vote for a command, so a vote waits
     in this browser until the reader signs in (preview/votes). Only the command's name is sent, never what stands after it. ── */
  const DOORS = { github: "GitHub", google: "Google" };
  const votes = (() => {
    const KEY = `${kit.saved}:votes`, PASS = `${kit.saved}:pass`, TRIP = `${kit.saved}:trip`, at = D.votes.counter.replace(/\/$/, "");
    const mine = kit.store.get(KEY, {}); // name → 1: it is counted, 0: it waits here
    let pass = kit.store.get(PASS, null); // { door, note } of a reader who signed in
    let counts = null, doors = [], silent = false; // counts: name → votes of everybody. silent: the counter didn't take what we sent last
    Object.keys(mine).forEach((n) => { if (!D.votes.names.includes(n)) delete mine[n]; }); // recorded since then
    const save = () => { kit.store.set(KEY, mine); kit.store.set(PASS, pass); };
    const changed = () => { shelf(); if (s.vote && !s.run) drawVote(); };
    const all = (n) => (counts && counts[n]) || 0;
    function out() {
      pass = null;
      Object.keys(mine).forEach((n) => { if (mine[n]) delete mine[n]; }); // they belong to the account, not to this browser
      save();
    }
    async function ask(body) {
      const used = pass;
      const r = await fetch(`${at}/`, { credentials: "omit", headers: used ? { Authorization: `Bearer ${used.note}` } : {}, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
      const got = await r.json();
      if (used !== pass) return; // signed in or out in the meantime
      if (r.status === 401) out();
      if (!r.ok) throw new Error(r.status);
      counts = got.votes;
      doors = got.doors.filter((d) => DOORS[d]);
      if (used && !got.mine) out(); // the pass is too old
      if (!got.mine) return;
      Object.keys(mine).forEach((n) => { if (mine[n] && !got.mine.includes(n)) delete mine[n]; });
      got.mine.forEach((n) => { mine[n] = 1; });
      save();
    }
    /* Tells the counter about one vote. When it doesn't answer, everything stays as it was, and the page says so. */
    const send = (name, vote) => ask({ name, vote }).then(() => { silent = false; }, () => { silent = true; if (vote < 0 && pass) { mine[name] = 1; save(); } }).then(changed);
    async function start() {
      if (!at) return;
      try { await ask(); } catch { return; }
      changed();
      for (const name of Object.keys(mine).filter((n) => !mine[n])) if (pass) await send(name, 1);
    }
    return {
      start, at, get counting() { return !!counts && !!(pass || doors.length); }, get silent() { return silent; }, get mine() { return Object.keys(mine); },
      get door() { return pass && pass.door; }, get doors() { return doors; }, has: (n) => n in mine, counted: (n) => !!mine[n], of: (n) => Math.max(all(n), mine[n] ? 1 : 0), others: (n) => Math.max(0, all(n) - (mine[n] ? 1 : 0)),
      top: () => Object.keys(counts || {}).filter((n) => counts[n] > 0).sort((a, b) => counts[b] - counts[a]),
      add(name) { if (mine[name]) return; mine[name] = 0; save(); if (at && pass) send(name, 1); },
      drop(name) { const sent = mine[name]; delete mine[name]; save(); changed(); if (sent && pass) send(name, -1); },
      out() { out(); changed(); },
      /* To GitHub or Google, and back to #/on/signed. The mark shows on the way back that it was this browser that set out. */
      leave(door) {
        const mark = crypto.randomUUID();
        kit.store.set(TRIP, { mark, door, ran: s.ran, name: s.vote && s.vote.name });
        location.href = `${at}/login/${door}?${new URLSearchParams({ site: location.origin + location.pathname, mark })}`;
      },
      arrive(note, mark) {
        const trip = kit.store.get(TRIP, null), fine = trip && trip.mark === mark && note && note !== "no";
        kit.store.set(TRIP, null);
        if (fine) { pass = { door: trip.door, note }; save(); start(); }
        return trip && { ...trip, failed: !fine };
      },
    };
  })();
  function drawVote() {
    const { name, known, failed } = s.vote, mine = votes.has(name), others = votes.others(name), stuck = votes.door && votes.silent;
    const waits = mine && votes.counting && !votes.counted(name) && (stuck || !votes.door);
    const title = !known ? [`We don’t know a command called ${name}.`] : [`${name} isn’t recorded yet.`, !mine ? "" : waits ? "Your vote is waiting." : "You just voted for it."];
    const text = !known ? "So nothing was counted. If it was a slip of the finger, just type again." : !mine ? "Your vote is taken back."
      : !votes.counting ? `Trying a command is the vote, and what most people reach for is recorded next. This site can’t count votes ${votes.at ? "right now" : "yet"}, so yours waits in this browser until it can.`
        : stuck ? `The place that counts votes didn’t answer, so ${waits ? "yours is sent the next time you come here" : "your vote still stands"}.`
          : `${failed && waits ? "Signing in didn’t work, so nothing is counted yet. " : ""}${others > 0 ? `${count(others, "other person", "other people")} voted for it.` : "Nobody else has voted for it yet."} ${waits ? "Sign in, and yours counts too." : "What most people vote for is recorded next."}`;
    const list = votes.counting ? [...new Set([...votes.top().slice(0, 7), ...(mine ? [name] : [])])] : votes.mine, most = Math.max(1, ...list.map(votes.of));
    strip.innerHTML = `<div class="ballot"><h2>${title.map((t) => `<span>${esc(t)}</span>`).join(" ")}</h2><p>${esc(text)}</p>
      ${waits && !votes.door ? `<p class="go">${votes.doors.map((d) => `<button type="button" data-door="${d}">Sign in with ${DOORS[d]}</button>`).join("")}</p>` : ""}
      ${known && mine ? `<button class="quiet" type="button" data-drop="${esc(name)}">Take my vote back</button>` : ""}
      ${list.length ? `<h3>${votes.counting ? "Next to be recorded" : "What you have tried so far"}</h3><ul>${list.map((n) => `<li><button type="button" data-type="${esc(n)}" class="${votes.has(n) ? "mine" : ""}">${votes.counting ? `<i style="width:${Math.max(2, Math.round((votes.of(n) / most) * 100))}%"></i>` : ""}<code>${esc(n)}</code>${votes.counting ? `<span>${votes.of(n) ? count(votes.of(n), "vote") : "yours is waiting"}</span>` : ""}</button></li>`).join("")}</ul>` : ""}
      <p class="small">${votes.counting ? `Each account has one vote for each command. We keep the command’s name and a code for your account, not your name or your email. <a href="${esc(votes.at)}/privacy">What we keep</a>` : "Each visitor counts once for each command."}</p>
      ${votes.door ? `<p class="small">You are signed in with ${DOORS[votes.door]}. <button class="quiet" type="button" data-do="out">Sign out</button></p>` : ""}</div>`;
  }
  function shelf() {
    const offer = votes.counting ? [...new Set([...votes.top(), ...D.votes.offer])].slice(0, 9) : D.votes.offer;
    $(".have").innerHTML = shown.map((r) => `<button type="button" data-type="${esc(r.line)}" title="${esc(r.what)}">${esc(r.line)}</button>`).join("");
    $(".lack").innerHTML = offer.map((n) => `<button type="button" data-type="${esc(n)}">${esc(n)}</button>`).join("");
  }

  /* ── Deeper: one step, the calls in it, and their code ── */
  function drawInside() {
    const r = runs.get(s.run), x = r.steps[s.at], p = pieces.get(s.piece), t = topics.get(p.topic), box = $(".inside"), to = (f) => `${HOME}/${r.id}/${s.at + 1}/${f}`;
    const was = box.querySelector(".calls"), same = was && box.dataset.of === `${r.id}/${s.at}`, keep = same ? was.scrollTop : 0;
    box.dataset.of = `${r.id}/${s.at}`;
    box.innerHTML = `<header><a class="quiet" href="${HOME}">Back to the terminal</a><h1>${esc(x.say)}</h1>
        <p>${count(x.n, "call")} in this step. These are the ones the map explains, in the order they first ran.</p></header>
      <div class="both"><ul class="calls">${x.tree.map(([f, d, n]) => `<li><a href="${to(f)}" style="--d:${Math.min(d, 5)}"${f === p.name ? ' aria-current="true"' : ""}><code>${kit.codeName(f)}</code>${n > 1 ? `<small>${count(n, "time")}</small>` : ""}<span>${esc(pieces.get(f).about || "")}</span></a></li>`).join("")}</ul>
        <article><h2>${esc(p.name)}</h2><p class="plain">${esc(p.about || "")}</p><p class="path">${esc(kit.files[p.f].p)}, lines ${p.a} to ${p.b}</p>
          <p class="go"><a href="${url.piece(p)}">Study this piece</a><a href="${url.topic(t.id)}">Its stone on the mountain: ${esc(kit.brief(t.name))}</a></p>
          <div class="code" tabindex="0" role="region" aria-label="Kernel code"><p class="loading">Loading the code</p></div></article></div>
      <a class="bar-prompt" href="${HOME}">${esc(PROMPT)}<b>${esc(r.line)}</b></a>`;
    box.querySelector(".calls").scrollTop = keep;
    // On a phone the code stands under the list, not beside it.
    if (kit.small()) same ? box.querySelector("article").scrollIntoView({ block: "start" }) : (el.scrollTop = 0);
    const code = box.querySelector(".code");
    kit.source(p.f).then((text) => { code.innerHTML = kit.codeHtml(text, p.a, p.b, p.f, p.name); }, (e) => { code.innerHTML = `<p class="loading">${esc(e.message)}.</p>`; });
  }
  // A name in the code opens its code here, not in the reader.
  const follow = (e) => {
    const ref = e.target.closest(".inside .ref");
    if (!ref || e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation();
    location.hash = `${HOME}/${s.run}/${s.at + 1}/${ref.dataset.ref}`;
  };
  el.addEventListener("click", follow);
  el.addEventListener("keydown", follow);

  /* ── The mountain: how far did the reader's commands come? ── */
  function drawMountain() {
    const x = crossed(), id = s.stone || (x.mine.size ? [...x.mine.keys()][0] : "sched-core"), t = topics.get(id) || [...topics.values()][0];
    const lines = [...new Set((x.mine.get(t.id) || []).map((i) => runs.get(i).line).filter(Boolean))], could = shown.filter((r) => !s.ran.includes(r.id) && r.topics.some((y) => y[0] === t.id)).map((r) => r.line);
    const only = [...x.boot].filter((b) => !x.mine.has(b)).length;
    const how = lines.length ? "You came through here with" : `${x.mine.has(t.id) ? "You came through here with a single key." : x.boot.has(t.id) ? "Linux came through here while it was starting." : "Nothing on this machine has come here so far."}${could.length ? " These commands would take you:" : " No command that we recorded goes here yet."}`;
    const box = $(".reach"), top = box.scrollTop;
    box.innerHTML = `<header><a class="quiet" href="${HOME}">Back to the terminal</a>
        <h1>${x.mine.size ? `You have only used Linux, and your commands already reached ${x.mine.size} of its ${topics.size} stones.` : "Linux is awake. Your commands haven’t reached a stone yet."}</h1>
        <p>The dark stones are the parts of the kernel your commands ran through. The lighter ones, ${only} more, Linux needed only to start. Reaching a stone isn’t knowing it. Pick one to see what it answers.</p></header>
      <svg viewBox="0 -12 900 588" role="group" aria-label="The ${topics.size} topics of the Linux kernel">${rock(null, BIG, (y, z) => `<a href="${HOME}/mountain/${y.id}" class="${y === t ? "sel" : x.mine.has(y.id) ? "mine" : x.boot.has(y.id) ? "boot" : ""}" aria-label="${esc(y.name)}">${kit.facets(z.facets)}<path class="e" d="${z.d}"/></a>`)}</svg>
      <footer><div><p>${esc(kit.territories.get(t.territory).name)}</p><h2>${esc(t.name)}</h2><p class="lead">${esc(t.question)}</p><a class="act" href="${url.topic(t.id)}">Open this stone</a></div>
        <div><p>${how}</p><p class="lines">${(lines.length ? lines : could).map((l) => `<button type="button" data-type="${esc(l)}">${esc(l)}</button>`).join("")}</p></div></footer>`;
    box.scrollTop = top;
    const sel = box.querySelector(".sel");
    if (s.stone && sel && document.activeElement === document.body) sel.focus({ preventScroll: true });
  }

  /* ── Pressing things ── */
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-do], [data-type], [data-drop], [data-door]");
    if (!b) return;
    if (b.dataset.type) {
      if (s.view !== "term") { s.view = "term"; history.pushState(null, "", HOME); kit.moved(); }
      return submit(b.dataset.type);
    }
    if (b.dataset.drop) return votes.drop(b.dataset.drop);
    if (b.dataset.door) return votes.leave(b.dataset.door);
    if (b.dataset.do === "out") return votes.out();
    if (b.dataset.do === "on") switchOn();
    if (b.dataset.do === "stop") interrupt();
    if (b.dataset.do === "all") finish();
    if (b.dataset.do === "toggle") {
      if (s.playing) { halt(); head(); look(); return; }
      if (s.view !== "term") { s.view = "term"; history.pushState(null, "", HOME); kit.moved(); }
      if (s.step >= runs.get(s.run).steps.length - 1) { s.step = 0; s.tick = 0; drawStrip(); }
      wind();
      head();
    }
  });

  shelf();
  votes.start();

  /* Back from GitHub or Google. The page was loaded anew, so the machine is put back to where the reader left it. */
  function signed(pass, mark) {
    history.replaceState(null, "", HOME); // the pass doesn't belong in the address
    const trip = votes.arrive(pass, mark);
    if (!trip) return;
    wake();
    trip.ran.filter((id) => id !== "boot" && runs.has(id)).forEach((id) => { const { line } = runs.get(id); if (line) write({ id, line, out: outOf(id) }); s.ran.push(id); });
    if (!trip.name) return;
    write({ id: null, line: trip.name, out: [], note: `We haven’t recorded ${trip.name} yet.` });
    s.vote = { name: trip.name, known: true, failed: trip.failed };
  }

  /* where: what stands after #/on/ in the address: nothing, "mountain" and a stone, a run, a step and a piece of code,
     or "signed", a pass and a mark. */
  function show(where) {
    if (where[0] === "signed") { signed(where[1], where[2]); where = []; }
    const [a, b, c] = where, r = runs.get(a), step = r && r.steps[b - 1];
    document.querySelector(".bar").append(reach, power);
    if (a === "mountain" || r) wake();
    if (a === "mountain") {
      halt();
      Object.assign(s, { view: "peak", stone: topics.has(b) ? b : null });
      if (!strip.firstChild) drawStrip();
      drawMountain();
    } else if (step) {
      halt();
      const same = s.run === a && s.step >= b - 1;
      if (!same) {
        if (!s.ran.includes(a)) { if (r.line) write({ id: a, line: r.line, out: outOf(a) }); s.ran.push(a); }
        Object.assign(s, { run: a, step: r.steps.length - 1, vote: null, waiting: false });
      }
      Object.assign(s, { view: "deep", at: b - 1, piece: pieces.has(c) ? c : step.f });
      if (!same || !strip.firstChild) drawStrip();
      head();
      showReach();
      drawInside();
    } else if (r && s.run !== a && r.line && a !== "ctrl-c") {
      el.dataset.state = "on";
      play(a, r.line);
    } else {
      s.view = "term";
      if (!strip.firstChild) drawStrip();
      if (s.run) head();
      showReach();
    }
    look();
    // On a page that was just loaded, the log gets its height only with the letters.
    if (s.view === "term") { bottom(); document.fonts.ready.then(() => requestAnimationFrame(bottom)); }
  }
  /* The reader goes to another page: the machine stays on, and waits. */
  function leave() {
    if (s.playing) { halt(); head(); }
    reach.remove();
    power.remove();
    kit.night(false);
  }
  const title = () => (s.view === "deep" ? `Inside ${nameOf(runs.get(s.run))}` : s.view === "peak" ? "How far you came" : null);
  return { el, show, leave, title, on: () => s.on };
};
