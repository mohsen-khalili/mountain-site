/* Git, switched on: a terminal, the steps of a command, and the folder that it changes.
   On the site nothing runs. data/git/terminal.js is a recording of a real Git (docs/maps/git/recording.json), made around
   the stories of docs/maps/git/stories.txt. app.js loads this file when the reader first comes here, and gives it what it
   needs in `kit`. The trial in preview/git shows the same page: there `kit.live` asks a Git that really runs. */
window.MOUNTAIN_GIT = function (kit) {
  "use strict";
  const { esc, count } = kit, R = kit.live ? { stories: [] } : window.MOUNTAIN_MACHINE;
  const HOME = "#/on", PACE = 1700; // ms for one step
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const short = (hash) => hash.slice(0, 7);

  /* ── The state ──
     runs: what was typed, and what came of it: { line, note, out, code, steps, before: the folder before it, to: the point where it leads }
     at: what the reader looks at. step null: the whole command is done
     point: a folder in the recording. Two ways that lead to the same folder have the same number. */
  let on = false, view = "term", runs = [], at = { run: -1, step: null, file: null }, point = 0, next = [], busy = false, timer = 0;
  let tale = null; // the story that is told: { s, early: how many runs were typed before it began, marks: how many runs there were at its start and after each of its lines }
  let code = null; // the function that is open: { chain, i }
  let open = new Set(), known = new Map(), heard = new Set(); // folders that are open, objects by their name, sentences the reader has seen
  let past = [], up = 0;
  const DONE = `${kit.saved}:stories`, done = new Set(kit.store ? kit.store.get(DONE, []) : []);

  const el = document.createElement("div");
  el.className = "computer git ready";
  const list = () => `<ol>${R.stories.map((x) => `<li${done.has(x.id) ? ' class="done"' : ""}><a href="${HOME}/${x.id}" data-story="${x.id}"><b>${esc(x.ask)}</b><span>${esc(x.what)}${done.has(x.id) ? ". You have been here." : ""}</span></a></li>`).join("")}</ol>`;
  el.innerHTML = `
    <section class="off" aria-label="Git is off">
      <div class="far" aria-hidden="true"></div>
      <div class="words"><h1>Switch Git on, and watch what it writes down.</h1>
        <p>Type a command and see every step of it: which functions run, and what changes in the folder called .git. ${kit.live ? "A real Git on this computer runs it." : `All of it really happened: we recorded it from Git ${esc(R.version)}.`}</p>
        <button class="big-switch" type="button" data-do="on"><i aria-hidden="true"></i><span>Switch it on</span></button></div>
      ${R.stories.length ? '<nav class="asks" aria-label="Questions"><h2>Or begin with a question</h2><div></div></nav>' : ""}
    </section>
    <section class="asks all" aria-label="Questions"><a class="quiet" href="${HOME}" data-do="term">Back to the terminal</a><h1>What do you want to know?</h1><p>Every question is a short story of a few commands. You press Enter, and Git shows you the answer.</p><div></div></section>
    <section class="screen" aria-label="Terminal">
      <header class="tale"></header>
      <div class="log"><div class="entries"></div><div class="voice" role="status"></div>
        <form class="prompt"><label for="typed">$ </label><input id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="type a command, or pick one below"><button type="submit">Enter</button></form></div>
      <div class="shelf"><span></span><div class="next"></div></div>
    </section>
    <aside class="strip" aria-label="What Git does"></aside>
    <section class="repo" aria-label="The folder"><header class="moment"></header><div class="pair"><div class="tree"></div><article class="paper" aria-live="polite"></article></div></section>
    <section class="inside" aria-label="The code"></section>`;
  const $ = (q) => el.querySelector(q);
  const input = $("#typed"), log = $(".log"), strip = $(".strip"), tree = $(".tree"), paper = $(".paper"), inside = $(".inside");

  /* What the bar at the top shows while the reader is here. */
  const reach = document.createElement("a"), power = document.createElement("button");
  reach.className = "reached"; reach.href = `${HOME}/questions`;
  power.className = "power"; power.type = "button"; power.textContent = "Switch off";
  power.addEventListener("click", switchOff);

  /* ══ Where the answers come from ══ */
  const words = (line) => line.match(/"[^"]*"|\S+/g) || [];
  /* A few small commands are not Git's. The page answers them itself, from the folder that it shows. Git's version it knows, too. */
  function shell(line, now) {
    const [name, ...rest] = words(line), files = rest.filter((w) => w[0] !== "-"), say = (out, r, sentence) => ({ line, out, code: 0, steps: [{ say: sentence || "Your shell reads, and nothing changes.", f: [], r, more: 0, d: {} }], to: point });
    if (name === "pwd") return say(["/home/you/project"], []);
    if (/^git (--version|-v|version)$/.test(line)) return { line, out: [`git version ${R.version}`], code: 0, steps: [], to: point };
    if (name === "ls") {
      const dir = (files[0] || "").replace(/^(\.\/)+|\/$/g, "").replace(/^\.$/, ""), all = rest.some((w) => /^-\w*[aA]/.test(w));
      if (dir && now[dir] && now[dir] !== -1) return say([dir], [dir]);
      if (dir && !(dir in now)) return { ...say([`ls: ${dir}: No such file or directory`], []), code: 1 };
      const names = new Set(Object.keys(now).filter((p) => !dir || p.startsWith(`${dir}/`)).map((p) => (dir ? p.slice(dir.length + 1) : p).split("/")[0]));
      return say([[...names].filter((n) => all || n[0] !== ".").sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })).join("  ")].filter(Boolean), []);
    }
    if (name === "cat" && files.length === 1) {
      const p = files[0].replace(/^\.\//, ""), v = now[p];
      if (v === undefined) return { ...say([`cat: ${p}: No such file or directory`], []), code: 1 };
      if (v === -1) return { ...say([`cat: ${p}: Is a directory`], []), code: 1 };
      if (KIND[v.k] || /^(index|pack|binary)$/.test(v.k)) return say([], [p], `This file isn’t text, so cat would only show you noise. ${KIND[v.k] ? `Ask Git instead: git cat-file -p ${short(hashOf(p) || "")}` : v.k === "index" ? "Ask Git instead: git ls-files --stage" : ""}`.trim());
      if (v.k === "template") return say([], [p], "Your shell reads a file that Git copied from its own source.");
      return say(v.t.replace(/\n$/, "").split("\n"), [p]);
    }
    return null;
  }

  /* Two readers can come to the same folder on different ways, but each has a log of their own. So the page writes this answer itself, as Git does. */
  function reflog(now) {
    const names = [...new Set([...Object.keys(now).filter((p) => /^\.git\/refs\/(heads|tags)\/./.test(p) && now[p] !== -1).map((p) => p.slice(5)), ...((now[".git/packed-refs"] || {}).t || "").split("\n").map((l) => l.split(" ")[1]).filter((n) => n && n.startsWith("refs/"))])].sort().reverse();
    const commit = (h) => { const o = known.get(h); return o && o.k === "tag" ? commit((/^object (\w+)/m.exec(o.t) || [])[1]) : h; }, on = (/^ref: (\S+)/.exec((now[".git/HEAD"] || {}).t || "") || [])[1], head = headOf(now);
    const beside = (h) => {
      const list = [...(h === head ? [on ? `HEAD -> ${on.slice(11)}` : "HEAD"] : []), ...names.filter((n) => n !== on && commit(refTo(now, n)) === h).map((n) => n.replace("refs/tags/", "tag: ").replace("refs/heads/", ""))];
      return list.length ? ` (${list.join(", ")})` : "";
    };
    return lines((now[".git/logs/HEAD"] || { t: "" }).t).reverse().map((l, i) => `${l.slice(41, 48)}${beside(l.slice(41, 81))} HEAD@{${i}}: ${l.split("\t")[1]}`);
  }

  /* The recording. A line was typed at a point, or it says nearly everywhere the same: then it stands in `usual`. */
  function recording() {
    const lineAt = new Map(R.lines.map((l, i) => [l, i])), rows = [], usual = new Map();
    for (let i = 0; i < R.usual.length; i += 2) usual.set(R.usual[i], R.usual[i + 1]);
    const typedAt = (p) => {
      if (!rows[p]) { rows[p] = new Map(); const l = R.points[p][1]; for (let i = 0; i < l.length; i += 3) rows[p].set(l[i], { a: l[i + 1], to: l[i + 2] < 0 ? p : l[i + 2] }); }
      return rows[p];
    };
    const value = (v) => (v === -2 ? null : v === -1 ? -1 : Array.isArray(v) ? { k: "text", add: R.texts[v[0]][1] } : { k: R.texts[v][0], t: R.texts[v][1] });
    const step = ([say, chain, changes, reads, more]) => {
      const d = {};
      for (let i = 0; i < changes.length; i += 2) d[R.paths[changes[i]]] = value(changes[i + 1]);
      return { say: R.says[Array.isArray(say) ? say[0] : say], again: Array.isArray(say) ? R.says[say[1]] : "", f: R.chains[chain].map((i) => ({ n: R.functions[i][0], p: R.functions[i][1], l: R.functions[i][2] })), r: reads.map((i) => R.paths[i]), more, d };
    };
    const isThere = (now, name) => now[`.git/${name}`] || refTo(now, `refs/heads/${name}`) || refTo(now, `refs/tags/${name}`) || [...known.keys()].some((h) => name.length > 3 && h.startsWith(name) && (now[objectPath(h)] || inPack(now, h)));
    function find(line, now) {
      const key = line.includes("ORIG_HEAD") ? `${line}\0${((now[".git/ORIG_HEAD"] || {}).t || "").trim()}` : line, l = lineAt.get(key), own = l !== undefined && typedAt(point).get(l);
      if (own) return own;
      const [, , , name] = words(line), asks = /^git (cat-file -p|show) ./.test(line);
      return usual.has(l) && (!asks || isThere(now, name || words(line)[2])) ? { a: usual.get(l), to: point } : null;
    }
    const offered = () => R.points[point][0].map((l) => R.lines[l]); // what comes naturally here
    const here = () => [...new Set([...offered(), ...[...typedAt(point).keys()].map((l) => R.lines[l].split("\0")[0])])];
    /* Other words for the same thing. */
    const same = (line, now) => line.replace(/'([^']*)'/g, '"$1"').replace(/(-m|--message)[= ]?(?=")/, "-m ").replace(/^git checkout (?:-- )?(\S+)$/, (all, name) => (now[name] ? `git restore ${name}` : all)).replace(/^git checkout (?!-)/, "git switch ").replace(/^git checkout --detach/, "git switch --detach").replace(/^git add (\.|-A|--all|\*)$/, "git add")
      .replace(/^git stash (push|save)$/, "git stash").replace("--cached", "--staged").replace(/^git (branch|tag) (-l|--list)$/, "git $1").replace(/(HEAD|@)(\^|~)(?=$| )/, "HEAD~1").replace(/^git reset --mixed /, "git reset ").replace(/^git log (?=.*--oneline)(?=.*--graph)(?=.*--all).*/, "git log --oneline --graph --all").replace(/ --no-edit\b/, "");
    /* git tag release has the same shape as git tag v1 */
    const shape = (line) => words(line).map((w, i) => (!i || i === 1 && /^git /.test(line) || w[0] === "-" || /^>>?$/.test(w) ? w : "…")).join(" ");
    /* A line that only looks, with options or names that we didn't record: which one is the nearest? */
    const plain = (line) => {
      const [, name, more] = /^git (\S+)(.*)/.exec(line) || [];
      if (name === "log") return /--graph/.test(more) ? "git log --oneline --graph --all" : /--oneline/.test(more) ? "git log --oneline" : "git log";
      if (name === "diff") return /--staged/.test(more) ? "git diff --staged" : "git diff";
      if (name === "ls-files") return "git ls-files --stage";
      return /^(status|show|reflog|show-ref)$/.test(name) || /^(branch|tag)$/.test(name) && /^( -(a|v+|r|l|n\d*|-all|-list|-verbose))+$/.test(more) ? `git ${name}` : "";
    };
    return {
      start: async () => { point = 0; },
      ask: async (typed) => {
        const now = folder(runs.length - 1, null), own = shell(typed, now);
        if (own) return own;
        let line = same(typed, now), hit = find(line, now), note = "";
        if (!hit) {
          const like = here().find((l) => (shape(l) === shape(line) || line === "git add" && l.startsWith("git add ")) && find(l, now)) || [plain(line)].find((l) => l && find(l, now));
          if (like) { note = line === "git add" ? "" : `You typed ${typed}. This is a recording, so here you see ${like}.`; line = like; hit = find(like, now); }
        }
        if (!hit) {
          const away = /^git (push|pull|fetch|clone|remote)\b/.exec(typed);
          return { line: typed, note: `${away ? `${away[0]} talks to another repository, and here there is only this one. ` : ""}This line isn’t in our recording. The ones below are.`, out: [], code: 1, steps: [], to: point, lost: true };
        }
        const [out, code_, steps] = R.answers[hit.a];
        return { line, note, out: line === "git reflog" && !code_ ? reflog(now) : out, code: code_, steps: steps.map(step), to: hit.to };
      },
      ideas: () => {
        const now = folder(runs.length - 1, null), back = "git reset --hard ORIG_HEAD", was = ((now[".git/ORIG_HEAD"] || {}).t || "").trim();
        return [...(find(back, now) && was !== headOf(now) ? [back] : []), ...offered().filter((l) => /^(cat|ls) /.test(l) || find(l, now))];
      },
      has: (line) => !!find(line, folder(runs.length - 1, null)),
    };
  }
  /* The trial: a Git on this computer runs every line. */
  const running = () => { let ideas = []; return { start: async () => { ideas = await kit.live.start(); }, ask: async (line) => { const a = await kit.live.ask(line); ideas = a.next; return { line, note: "", to: 0, ...a, steps: a.steps.map((x) => ({ more: 0, ...x, f: x.f.map((n) => ({ n })) })) }; }, ideas: () => ideas, has: () => true }; };
  const source = kit.live ? running() : recording();

  /* ══ What is in the folder at one moment? path → { k: its kind, t: its text }, or -1 for a folder ══ */
  function folder(run, step) {
    const r = runs[run];
    if (!r) return {};
    const now = { ...r.before };
    r.steps.slice(0, step === null ? undefined : step + 1).forEach((x) => apply(now, x.d));
    return now;
  }
  function apply(now, d) {
    // add: text at the end of a log. The rest of the log is the reader's own.
    for (const [p, v] of Object.entries(d)) { if (v === null) delete now[p]; else now[p] = v.add === undefined ? v : { k: v.k, t: (now[p] ? now[p].t : "") + v.add }; }
    return now;
  }
  const equal = (a, b) => a === b || (a && b && a !== -1 && b !== -1 && a.t === b.t && a.k === b.k);
  const earlier = (run, step) => (step === null || step === 0 ? (runs[run] || { before: {} }).before : folder(run, step - 1));
  /* What did this step, or this whole command, change? path → new, changed, gone */
  function marks(run, step) {
    const a = earlier(run, step), b = folder(run, step), out = {};
    for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) if (!(p in a)) out[p] = "new"; else if (!(p in b)) out[p] = "gone"; else if (!equal(a[p], b[p])) out[p] = "changed";
    return out;
  }
  const KIND = { blob: "content", tree: "tree", commit: "commit", tag: "tag" };
  const inGit = (p) => p.startsWith(".git/"), isLock = (p) => p.endsWith(".lock"), objectPath = (h) => `.git/objects/${h.slice(0, 2)}/${h.slice(2)}`;
  function hashOf(p) { const m = /^\.git\/objects\/([0-9a-f]{2})\/([0-9a-f]{38})$/.exec(p); return m ? m[1] + m[2] : null; }
  function inPack(now, h) { return Object.entries(now).some(([p, v]) => /\.pack$/.test(p) && v.t.includes(h)); }
  function refTo(now, name) { // refs/heads/main → the name of a commit
    const own = ((now[`.git/${name}`] || {}).t || "").trim(), list = (now[".git/packed-refs"] || {}).t || "";
    return own || (list.split("\n").map((l) => l.split(" ")).find(([h, n]) => n === name && h.length === 40) || [])[0] || null;
  }
  const headOf = (now) => { const h = ((now[".git/HEAD"] || {}).t || "").trim(); return h.startsWith("ref: ") ? refTo(now, h.slice(5)) : h; };

  /* The most telling file: the one to open. */
  function pick(run, step) {
    const all = runs[run].steps, x = all[step ?? all.length - 1], now = folder(run, step), here = (p) => now[p] && now[p] !== -1;
    if (!x) return null;
    const rank = (p) => (/^\.git\/refs\//.test(p) ? 1 : p === ".git/HEAD" ? 2 : hashOf(p) ? 3 : p === ".git/index" ? 4 : p === ".git/packed-refs" || /\.pack$/.test(p) ? 1 : !inGit(p) ? 5 : /logs\/HEAD/.test(p) ? 6 : /logs/.test(p) ? 7 : 8) + (isLock(p) ? 10 : 0) + (/hooks|\.idx$|info\//.test(p) ? 20 : 0);
    const telling = (paths) => paths.filter(here).sort((a, b) => rank(a) - rank(b))[0], made = telling(Object.keys(x.d));
    if (made) return made;
    const lost = Object.keys(x.d).filter((p) => x.d[p] === null && !isLock(p) && earlier(run, step)[p]).sort((a, b) => rank(a) - rank(b))[0];
    if (lost) return lost;
    const read = x.r.filter((p) => here(p) && p !== ".git/info/exclude"); // what it read last is what it was looking for
    if (read.length) return read.find((p) => /refs\/|packed-refs/.test(p)) || [...read].reverse().find(hashOf) || read[read.length - 1];
    return (step === null && telling(all.flatMap((y) => Object.keys(y.d)))) || null; // git gc ends by deleting a note
  }

  /* ══ The folder ══ */
  const lines = (text) => text.replace(/\n$/, "").split("\n");
  const named = (text) => text.split("\n").filter((l) => /^[0-9a-f]{40} /.test(l)).length;
  function noteOf(now, p, v) {
    if (v === -1) return "empty";
    if (isLock(p)) return "lock";
    if (KIND[v.k]) return KIND[v.k];
    if (p === ".git/HEAD") return v.t.startsWith("ref: ") ? v.t.trim().replace("ref: refs/heads/", "") : short(v.t);
    if (/^\.git\/refs\//.test(p)) return short(v.t);
    if (v.k === "index") {
      const n = new Set(v.t.split("\n").filter((x) => /^1\d{5} /.test(x)).map((x) => x.slice(48).replace(/ \(side \d of a conflict\)$/, ""))).size;
      return /of a conflict\)/.test(v.t) ? "conflict" : n ? count(n, "file") : "no files";
    }
    if (v.k === "pack") return count(v.t.split("\n").filter(Boolean).length, "object");
    if (p === ".git/packed-refs") return count(named(v.t), "name");
    if (/^\.git\/logs\//.test(p) || !inGit(p)) return v.k !== "text" ? "" : v.t ? count(lines(v.t).length, "line") : "empty";
    return "";
  }
  const nameOf = (p) => { const h = hashOf(p); return h ? `${h.slice(0, 2)}/${h.slice(2, 8)}…` : p.replace(/(pack-[0-9a-f]{6})[0-9a-f]{34}/, "$1…"); };
  function row(now, p, v, mark, label, deep) {
    const what = { new: "+", changed: "~", gone: "−" }[mark] || "", said = { new: "new", changed: "changed", gone: "gone" }[mark];
    const text = `<i aria-hidden="true">${what}</i><code>${esc(label)}</code><span>${said ? `<b class="hush">${said} </b>` : ""}${mark === "gone" ? "gone" : esc(noteOf(now, p, v))}</span>`, kind = `row${deep ? " deep" : ""}${mark ? ` ${mark}` : ""}`;
    return v === -1 ? `<div class="${kind} bare">${text}</div>` : `<button type="button" class="${kind}" data-file="${esc(p)}"${at.file === p ? ' aria-current="true"' : ""}>${text}</button>`;
  }
  function drawTree() {
    const m = marks(at.run, at.step), last = earlier(at.run, at.step), all = folder(at.run, at.step);
    // What goes away stays in sight for this one moment, except locks: those are told by the step.
    for (const [p, how] of Object.entries(m)) if (how === "gone" && (at.step !== null || !isLock(p))) all[p] = last[p];
    const paths = Object.keys(all).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })), mine = paths.filter((p) => !/^\.git($|\/)/.test(p)), top = new Map();
    for (const p of paths.filter(inGit)) {
      const [head, ...rest] = p.slice(5).split("/");
      if (!top.has(head)) top.set(head, []);
      if (rest.length) top.get(head).push(p);
    }
    const bare = (p) => all[p] !== -1 || !paths.some((q) => q.startsWith(`${p}/`)); // files, and folders with nothing in them
    let html = `<h3>Your files</h3>${mine.map((p) => row(all, p, all[p], m[p], p)).join("") || '<p class="none">Nothing yet.</p>'}<h3>.git</h3>`;
    if (!(".git" in all)) html += '<p class="none">Not there yet.</p>';
    for (const [head, kids] of top) {
      const p = `.git/${head}`;
      if (all[p] !== -1) { html += row(all, p, all[p], m[p], head); continue; }
      const shown = kids.filter(bare), closed = head === "hooks" && !open.has(head);
      html += head === "hooks" ? `<button type="button" class="row dir" data-open="${head}" aria-expanded="${!closed}"><i aria-hidden="true">${m[p] ? "+" : ""}</i><code>${head}/</code><span>${count(shown.length, "example")}</span></button>`
        : `<div class="row dir${m[p] ? ` ${m[p]}` : ""}"><i aria-hidden="true">${m[p] === "new" ? "+" : ""}</i><code>${esc(head)}/</code><span>${shown.length ? "" : "empty"}</span></div>`;
      if (!closed) html += shown.map((q) => row(all, q, all[q], m[q], nameOf(hashOf(q) ? q : q.slice(p.length + 1)) + (all[q] === -1 ? "/" : ""), true)).join("");
    }
    const keep = tree.scrollTop;
    tree.innerHTML = html;
    tree.scrollTop = keep;
    const it = tree.querySelector("[aria-current]") || tree.querySelector(".new, .changed, .gone");
    if (it) into(tree, it);
  }
  function into(box, it) {
    const top = it.offsetTop - box.offsetTop, low = top + it.offsetHeight;
    if (top < box.scrollTop + 40) box.scrollTop = top - 60; else if (low > box.scrollTop + box.clientHeight - 20) box.scrollTop = low - box.clientHeight + 80;
  }

  /* ── One file ── */
  function about(p, v) {
    const n = p.replace(/^\.git\//, ""), branch = n.replace(/^(logs\/)?refs\/heads\//, "");
    if (isLock(p)) return "A lock. While this file is here, no other Git may change what it stands for.";
    if (v.k === "blob") return "The content of a file. The file’s name isn’t in here: that is in the tree.";
    if (v.k === "tree") return "A folder: the names in it, and the object that each name stands for.";
    if (v.k === "commit") return "A commit: which tree, who, when, and why.";
    if (v.k === "tag") return "A tag with a message: what it marks, who made it, when, and why.";
    if (n === "HEAD") return v.t.startsWith("ref:") ? "Where you are. The next commit goes to this branch." : "Where you are: on a commit, not on a branch.";
    if (v.k === "index") return "What the next commit will hold: every file, with the name of its content. On the disk this list isn’t text; here you see what it says.";
    if (/^refs\/heads\//.test(n)) return `The branch ${branch}. That is all it is: the name of its newest commit.`;
    if (/^refs\/tags\//.test(n)) return (known.get(v.t.trim()) || {}).k === "tag" ? `The tag ${n.slice(10)}. One line, and it names a tag object, not the commit.` : `The tag ${n.slice(10)}. That is all it is: the name of the commit it marks.`;
    if (n === "refs/stash") return "The stash: the name of a commit that holds the changes you set aside.";
    if (n === "logs/HEAD") return "Every place HEAD has been: from which commit, to which, who, when, and why. Lost commits are found again here.";
    if (n === "logs/refs/stash") return "Every stash, one line each. This is the list that git stash list shows.";
    if (/^logs\//.test(n)) return `Every commit that ${branch} has named, one line for each move.`;
    if (n === "packed-refs") return "Branches and tags in one list, instead of a file for each. A file in refs with the same name counts more than a line in here.";
    if (v.k === "pack") return "All objects in one file, the big ones stored as differences. Here you see what is inside.";
    if (/\.idx$/.test(n)) return "Says where in the pack each object begins.";
    if (/commit-graph$/.test(n)) return "All commits and their parents in one table, to walk through the history faster.";
    if (/^hooks\/.*\.sample$/.test(n)) return "An example of a hook: a program that Git can start at a certain moment. It sleeps until you take .sample out of its name.";
    if (!inGit(p)) return "Your own file. Git reads it when you say git add, and writes it when you go to another commit.";
    return { COMMIT_EDITMSG: "The message of your last commit, as you wrote it.", config: "The settings of this repository.", description: "A name for the repository. Only gitweb, a web page for Git, ever reads it.",
      ORIG_HEAD: "Where you were before the last big move. git reset --hard ORIG_HEAD takes you back.", "info/exclude": "Files to ignore, only here. Unlike .gitignore, nobody else gets this list.",
      MERGE_HEAD: "The commit that is being merged. While this file is here, the merge isn’t finished.", MERGE_MSG: "The message for the merge, prepared by Git.", "gc.pid": "A note: somebody is tidying up here.",
      AUTO_MERGE: "The tree that the merge wrote into your files. With git diff AUTO_MERGE you see what you have changed since.", CHERRY_PICK_HEAD: "The commit that is being copied. While this file is here, that isn’t finished." }[n] || "";
  }
  const linked = (now, line) => esc(line).replace(/\b[0-9a-f]{40}\b/g, (h) => (known.has(h) ? `<a href="#" data-file="${objectPath(h)}">${h}</a>` : h))
    .replace(/^ref: (refs\/\S+)/, (all, r) => (refTo(now, r) ? `ref: <a href="#" data-file=".git/${now[`.git/${r}`] ? r : "packed-refs"}">${r}</a>` : all));
  /* From a name to the content: the way every Git command walks. */
  function way(now, p) {
    const v = now[p] || known.get(hashOf(p)), out = [], n = p.replace(/^\.git\//, "").replace(/\.lock$/, "");
    if (!v || v === -1) return [];
    let h = null;
    if (KIND[v.k]) h = hashOf(p) || v.id;
    else if (n === "HEAD" || /^refs\//.test(n)) {
      out.push({ file: p, name: n.replace(/^refs\/(heads\/|tags\/)?/, ""), what: n === "HEAD" ? "where you are" : /tags/.test(n) ? "a tag" : /stash/.test(n) ? "the stash" : "a branch" });
      h = v.t.trim();
      if (h.startsWith("ref: ")) {
        const r = h.slice(5);
        h = refTo(now, r);
        if (!h) return [];
        out.push({ file: now[`.git/${r}`] ? `.git/${r}` : ".git/packed-refs", name: r.replace("refs/heads/", ""), what: "a branch" });
      }
    }
    const first = (text) => `“${text.trim().split("\n")[0].slice(0, 24)}${/\n./.test(text.trim()) ? " …" : ""}”`;
    for (let i = 0; h && i < 6; i++) {
      const o = known.get(h), file = objectPath(h);
      if (!o) break;
      const said = `“${o.t.split("\n\n").slice(1).join(" ").trim().split("\n")[0]}”`;
      if (o.k === "tag") { out.push({ file, name: short(h), what: `a tag object: ${said}` }); h = (/^object (\w+)/m.exec(o.t) || [])[1]; }
      else if (o.k === "commit") { out.push({ file, name: short(h), what: `a commit: ${said}` }); h = (/^tree (\w+)/m.exec(o.t) || [])[1]; }
      else if (o.k === "tree") {
        const kids = o.t.split("\n").map((l) => /^\d+ (.*) ([0-9a-f]{40})$/.exec(l)).filter(Boolean);
        out.push({ file, name: short(h), what: "a tree" }, ...kids.slice(0, 4).map(([, name, id]) => ({ file: objectPath(id), name: short(id), what: `${name}${(known.get(id) || {}).k === "blob" ? `: ${first(known.get(id).t)}` : ""}`, leaf: true })));
        if (kids.length > 4) out.push({ name: "", what: `and ${kids.length - 4} more`, leaf: true });
        break;
      } else { out.push({ file, name: short(h), what: `content: ${first(o.t)}` }); break; }
    }
    return out.length > 1 ? out : [];
  }
  function drawPaper() {
    const now = folder(at.run, at.step), prev = earlier(at.run, at.step), p = at.file, h = p && hashOf(p), there = p && now[p] && now[p] !== -1;
    let v = there ? now[p] : h ? known.get(h) : null, gone = false;
    if (!(h && inPack(now, h)) && !there && p && prev[p] && prev[p] !== -1) { v = prev[p]; gone = true; }
    if (!v) { paper.innerHTML = `<p class="none">${runs.length ? "Choose a file to read it." : "Whatever Git writes, you can read here."}</p>`; return; }
    const packed = h && !there && !gone, old = !gone && prev[p] && prev[p] !== -1 ? prev[p].t.split("\n") : null, fresh = !gone && marks(at.run, at.step)[p], rest = old && [...old];
    const text = lines(v.t).map((l) => {
      let isNew = fresh === "new";
      if (rest) { const i = rest.indexOf(l); if (i < 0) isNew = true; else rest.splice(i, 1); }
      return `<span${isNew && fresh === "changed" ? ' class="fresh"' : ""}>${linked(now, l) || " "}</span>`;
    }).join("");
    const steps = way(now, p), by = h ? Object.entries(now).filter(([q, x]) => q !== p && x !== -1 && !/\.pack$/.test(q) && x.t.includes(h)) : [];
    const typed = gone || isLock(p) ? "" : h ? `git cat-file -p ${short(h)}` : v.k === "index" ? "git ls-files --stage" : v.k === "text" ? `cat ${p}` : "", from = v.k === "template" && p.replace(".git/", "templates/");
    paper.innerHTML = `<h2>${esc(packed ? short(h) : p.replace(/([0-9a-f]{2}\/[0-9a-f]{6})[0-9a-f]{32}$/, "$1…"))}</h2><p class="plain">${gone ? "Gone. This is what was in it. " : packed ? "In the pack. " : ""}${esc(about(p, v))}</p>
      ${from ? `<p class="none">Git copies this file from its own source: <a href="${kit.url.file(from)}">${esc(from)}</a></p>` : v.k === "binary" ? '<p class="none">This one isn’t text.</p>' : v.t ? `<pre>${text}</pre>` : '<p class="none">It is empty.</p>'}
      ${typed ? `<p class="self">${h ? "On the disk it is squeezed, so cat can’t show it. Git can:" : v.k === "index" ? "Git can show you this list:" : "Look yourself:"} <button type="button" data-type="${esc(typed)}">${esc(typed)}</button></p>` : ""}
      ${steps.length ? `<h3>Where it leads</h3><ol class="way">${steps.map((x) => `<li${x.leaf ? ' class="leaf"' : ""}>${x.file ? `<a href="#" data-file="${esc(x.file)}"${x.file === p ? ' aria-current="true"' : ""}><code>${esc(x.name)}</code> <span>${esc(x.what)}</span></a>` : `<span>${esc(x.what)}</span>`}</li>`).join("")}</ol>` : ""}
      ${by.length ? `<h3>Named in</h3><ul class="by">${by.slice(0, 7).map(([q, x]) => `<li><a href="#" data-file="${esc(q)}"><code>${esc(nameOf(q).replace(/^\.git\//, ""))}</code>${KIND[x.k] ? ` <span>a ${KIND[x.k]}</span>` : ""}</a></li>`).join("")}</ul>`
        : h && !gone && !packed ? '<h3>Named in</h3><p class="none">Nothing names it at this moment. If that stays so, git gc deletes it one day.</p>' : ""}`;
    paper.scrollTop = 0;
  }
  function drawMoment() {
    const r = runs[at.run], last = at.run === runs.length - 1;
    if (!r) { $(".moment").innerHTML = "<h2>The folder now</h2><p>An empty folder. Git doesn’t know it yet.</p>"; return; }
    const now = folder(at.run, at.step), m = Object.entries(marks(at.run, at.step)).filter(([p]) => (now[p] ?? r.before[p]) !== -1 && !isLock(p)), n = (how) => m.filter(([, x]) => x === how).length;
    const sum = [[n("new"), "new"], [n("changed"), "changed"], [n("gone"), "gone"]].filter(([k]) => k).map(([k, w], i) => (i ? `${k} ${w}` : `${count(k, "file")} ${w}`)).join(", ");
    $(".moment").innerHTML = `<h2>${at.step === null ? (last ? "The folder now" : `The folder after <code>${esc(r.line)}</code>`) : `The folder after step ${at.step + 1} of ${r.steps.length}`}</h2>
      <p>${sum ? `${sum}.` : at.step === null ? "This command changed nothing here." : "This step changed no file here."}${last && at.step === null ? "" : ' <button type="button" class="act" data-do="now">Back to now</button>'}${last || kit.live ? "" : ' <button type="button" class="act" data-do="here">Go on from here</button>'}</p>`;
  }

  /* ══ The steps ══ */
  const isPiece = (f) => { const x = kit.pieces && kit.pieces.get(f.n); return x && kit.files[x.f].p === f.p; };
  const fnHtml = (f, i) => (f.p ? `<button type="button" class="${isPiece(f) ? "ref" : ""}" data-fn="${i}"${isPiece(f) ? ` data-ref="${esc(f.n)}"` : ` title="${esc(f.p)}"`}>${esc(f.n)}</button>` : `<span>${esc(f.n)}</span>`);
  function drawSteps() {
    const r = runs[at.run];
    if (!r) { strip.innerHTML = `<div class="quiet-now"><h2>Nothing has happened yet.</h2><p>${due() ? "Press Enter in the terminal." : "Type a command in the terminal, or pick one."} Every step that Git takes will stand here, with the functions that took it.</p></div>`; return; }
    const n = r.steps.length;
    const chain = (f, all) => f.map((x, i) => [x, i]).filter((x, i) => all || f.length < 5 || !i || i > f.length - 3).map(([x, i], k) => `${k && i > 1 && !all && f.length > 4 && k === 1 ? "<i>… › </i>" : ""}${fnHtml(x, i)}`).join("<i> › </i>");
    const chips = (x) => {
      const d = Object.entries(x.d).filter(([, v]) => v !== -1), shown = d.length ? d : Object.entries(x.d), before = earlier(at.run, r.steps.indexOf(x));
      return shown.slice(0, 4).map(([p, v]) => `<button type="button" data-file="${esc(p)}"${v === -1 ? " disabled" : ""}><i>${v === null ? "−" : p in before ? "~" : "+"}</i>${esc(nameOf(p))}${v === -1 ? "/" : ""}</button>`).join("") + (shown.length > 4 ? `<span>and ${shown.length - 4} more</span>` : "");
    };
    const reads = (x) => {
      const l = x.r.filter((p) => !/info\/exclude|COMMIT_EDITMSG/.test(p)), more = l.length - 3 + x.more;
      return Object.keys(x.d).length || !l.length ? "" : `<span>reads</span>${l.slice(0, 3).map((p) => `<button type="button" data-file="${esc(p)}">${esc(nameOf(p))}</button>`).join("")}${more > 0 ? `<span>and ${more} more</span>` : ""}`;
    };
    strip.innerHTML = `<div class="strip-top"><div><h2 class="mono">${esc(r.line)}</h2><p>${n ? `${count(n, "step")}${/^git /.test(r.line) ? ", as Git did them" : ""}` : r.lost ? "Nothing ran." : r.code ? "Git stopped before it touched any file." : "Git answered without touching a file."}</p>
      ${n ? `<div class="tools">${n > 1 ? `<button type="button" class="act" data-do="${timer ? "pause" : "play"}">${timer ? "Pause" : "Play"}</button><button type="button" class="act" data-do="back"${at.step === 0 ? " disabled" : ""}>Back</button><button type="button" class="act" data-do="next"${at.step === null ? " disabled" : ""}>Next</button>` : ""}${r.steps[at.step ?? n - 1].f.some((f) => f.p) ? '<button type="button" class="act only-small" data-do="code">Code</button>' : ""}</div>` : ""}</div></div>
      <ol class="walk">${r.steps.map((x, k) => `<li class="${at.step !== null && k > at.step ? "ahead" : ""}${k === (at.step ?? n - 1) ? " here-now" : ""}"${k === at.step ? ' aria-current="step"' : ""}><button type="button" class="say" data-step="${k}">${esc(x.say)}</button>${x.f.length ? `<p class="fns">${chain(x.f, k === at.step)}</p>` : ""}${Object.keys(x.d).length || x.r.length ? `<p class="chips">${chips(x)}${reads(x)}</p>` : ""}</li>`).join("")}</ol>`;
    const it = strip.querySelector("[aria-current]");
    if (!it || kit.small()) return;
    const top = strip.querySelector(".strip-top").offsetHeight, y = it.offsetTop - strip.offsetTop;
    if (y < strip.scrollTop + top + 10) strip.scrollTop = y - top - 10; else if (y + it.offsetHeight > strip.scrollTop + strip.clientHeight - 20) strip.scrollTop = y + it.offsetHeight - strip.clientHeight + 60;
  }

  /* ══ The code of one function, in place of the folder ══ */
  function drawCode() {
    el.dataset.right = code ? "code" : "folder";
    if (!code) return;
    const { chain, i } = code, f = chain[i], after = chain[i + 1], x = isPiece(f) && kit.pieces.get(f.n);
    inside.innerHTML = `<header><button class="quiet" type="button" data-do="folder">Back to the folder</button>
        <p class="fns">${chain.map((y, k) => (k === i ? `<b>${esc(y.n)}</b>` : fnHtml(y, k))).join("<i> › </i>")}</p>
        <h2 class="mono">${esc(f.n)}</h2><p>${x && x.about ? esc(x.about) : "The map doesn’t explain this function yet."}</p>
        <p class="path">${esc(f.p)}, line ${f.l}</p><p class="go"><a href="${x ? kit.url.piece(x) : kit.url.file(f.p, f.l)}">${x ? "Study this piece" : "Open the whole file"}</a>${x ? `<a href="${kit.url.topic(x.topic)}">Its stone on the mountain: ${esc(kit.brief(kit.topics.get(x.topic).name))}</a>` : ""}</p>
        <p class="call"></p></header>
      <div class="code" tabindex="0" role="region" aria-label="Git’s code"><p class="loading">Loading the code</p></div>`;
    const box = inside.querySelector(".code"), mine = code;
    kit.file(f.p).then((n) => kit.source(n).then((text) => {
      if (mine !== code) return;
      const all = text.split("\n"), end = all.findIndex((l, k) => k >= f.l - 1 && /^\}/.test(l)) + 1 || Math.min(all.length, f.l + 60);
      box.innerHTML = kit.codeHtml(text, f.l, end, n, f.n);
      const call = after ? all.findIndex((l, k) => k >= f.l && k < end && new RegExp(`\\b${after.n}\\b`).test(l)) + 1 : 0;
      if (!call) return;
      const line = 20, above = parseFloat(getComputedStyle(box).paddingTop); // line: the same as --line in styles.css
      box.insertAdjacentHTML("afterbegin", `<div class="band" style="top:${above + (call - f.l) * line}px;height:${line}px"></div>`);
      box.scrollTop = Math.max(0, (call - f.l - 6) * line);
      inside.querySelector(".call").innerHTML = `In line ${call} it calls <button type="button" class="act" data-fn="${i + 1}">${esc(after.n)}</button>`;
    })).catch((e) => { if (mine === code) box.innerHTML = `<p class="loading">${esc(e.message)}.</p>`; });
  }

  /* ══ The terminal, and the story in it ══ */
  const told = () => tale.marks.length - 1; // how many of its lines
  const waits = () => { const n = tale.marks[told()]; return n ? runs[n - 1].to : 0; }; // the point where it goes on
  const over = () => tale && told() >= tale.s.lines.length;
  /* The next line of the story, as long as the reader is where it goes on. */
  function due() {
    if (!tale || over() || point !== waits()) return null;
    const [l, say] = tale.s.lines[told()], line = R.lines[l];
    return source.has(line) ? { line, say } : null;
  }
  function drawLog() {
    const item = (r, i) => `${r.say ? `<p>${esc(r.say)}</p>` : ""}<button type="button" class="line" data-run="${i}"${i === at.run ? ' aria-current="true"' : ""}>$ <b>${esc(r.line)}</b></button>${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}<pre>${esc(r.out.join("\n"))}</pre>`;
    const early = tale ? tale.early : 0, was = $(".early"), html = runs.map(item);
    $(".entries").innerHTML = (early ? `<details class="early"${was && was.open || at.run < early && at.run >= 0 && at.run !== runs.length - 1 ? " open" : ""}><summary>${count(early, "command was", "commands were")} typed before</summary>${html.slice(0, early).join("")}</details>` : "") + html.slice(early).join("");
    const d = due(), left = tale && !over() && !d, others = over() ? R.stories.filter((x) => x !== tale.s && !done.has(x.id)).slice(0, 3) : [];
    $(".tale").innerHTML = tale ? `<h2>${esc(tale.s.ask)}</h2><span>${over() ? "Done" : `${told() + 1} of ${tale.s.lines.length}`}</span>` : `<h2>${kit.live ? "Type whatever you like" : "Try whatever you like"}</h2>`;
    $(".voice").innerHTML = d ? (d.say ? `<p>${esc(d.say)}</p>` : "")
      : left ? '<p>You have left the story. That is fine: look around as long as you like.</p><button type="button" class="act" data-do="return">Back to the story</button>'
        : over() && point === waits() ? `<p>${esc(tale.s.end)}</p>${others.length ? `<p class="more">Next question:</p>${others.map((x) => `<a class="act" href="${HOME}/${x.id}" data-story="${x.id}">${esc(x.ask)}</a>`).join("")}` : ""}` : "";
    const ideas = next.filter((l) => !d || l !== d.line).slice(0, d ? 4 : 6);
    $(".shelf").hidden = !ideas.length;
    $(".shelf > span").textContent = d ? "Or try" : "Try next";
    $(".next").innerHTML = ideas.map((l) => `<button type="button" data-type="${esc(l)}">${esc(l)}</button>`).join("");
    input.value = d ? d.line : "";
    input.style.minWidth = d ? `${d.line.length + 1}ch` : ""; // a long line pushes the button below it
    el.classList.toggle("busy", busy);
    log.scrollTop = log.scrollHeight;
    const voice = $(".voice"), top = voice.offsetTop - log.offsetTop - 4; // on a phone the end of a story is longer than the terminal
    if (voice.innerHTML && log.scrollTop > top) log.scrollTop = top;
  }
  function draw() { drawSteps(); drawMoment(); drawTree(); drawPaper(); drawCode(); }
  const halt = () => { clearInterval(timer); timer = 0; };
  function go(step, file) {
    const n = (runs[at.run] || { steps: [] }).steps.length;
    at.step = step === null || step >= n ? null : Math.max(0, step);
    const f = file || (n ? pick(at.run, at.step) : null);
    if (f) at.file = f;
    draw();
  }
  function play() {
    halt();
    code = null;
    if (at.step === null) at.step = -1;
    const tick = () => { const k = at.step + 1; if (k >= runs[at.run].steps.length) { halt(); go(null); } else go(k); };
    timer = setInterval(tick, PACE);
    tick();
  }
  function visit(run) {
    halt();
    code = null;
    at = { run, step: null, file: at.file };
    drawLog();
    go(null);
  }
  /* Adds a run. quietly: it was typed before the story began. */
  function add(a, say, quietly) {
    const before = folder(runs.length - 1, null);
    const steps = a.steps.map((x) => { const again = x.again && heard.has(x.say); if (!quietly) heard.add(x.say); return again ? { ...x, say: x.again } : x; });
    steps.forEach((x) => Object.entries(x.d).forEach(([p, v]) => { const h = hashOf(p); if (h && v && KIND[v.k]) known.set(h, v); }));
    runs.push({ ...a, steps, before, say });
    point = a.to;
  }
  async function type(raw) {
    const line = raw.trim().replace(/\s+/g, " ");
    if (!line || busy) return;
    halt();
    past = past.filter((l) => l !== line).concat(line);
    up = 0;
    if (/^(exit|logout)$/.test(line)) return switchOff();
    const d = due();
    busy = true;
    try {
      const a = await source.ask(line), itsLine = d && a.line === d.line;
      add(a, itsLine ? d.say : ""); // while the reader looks around, the story's sentence stays at the prompt
      if (itsLine) tale.marks.push(runs.length);
      if (over() && !done.has(tale.s.id)) { done.add(tale.s.id); if (kit.store) kit.store.set(DONE, [...done]); }
    } catch { add({ line, note: "The trial on this computer has stopped. Start it again and reload this page.", out: [], code: 1, steps: [], to: point, lost: true }); }
    busy = false;
    next = source.ideas();
    code = null;
    at = { run: runs.length - 1, step: null, file: at.file };
    drawLog();
    bar();
    if (runs[at.run].steps.length > 1 && !calm.matches) play(); else go(null);
    ready();
  }
  function ready() { if (!kit.small() && view === "term") { input.focus({ preventScroll: true }); if (input.value) input.select(); } }
  /* Back to where the runs were n: the later ones are forgotten. */
  function cut(n) {
    halt();
    runs.length = n;
    point = n ? runs[n - 1].to : 0;
    if (tale) { while (told() && tale.marks[told()] > n) tale.marks.pop(); if (tale.early > n) tale = null; }
    next = source.ideas();
    visit(n - 1);
    ready();
  }
  /* Begins a story, or an empty folder. ahead: so many lines of the story are typed right away. */
  async function begin(id, ahead = 0) {
    halt();
    try { await source.start(); } catch { strip.innerHTML = ""; $(".off .words p").textContent = "The trial isn’t running on this computer. Start it again, and reload this page."; return; }
    Object.assign(at, { run: -1, step: null, file: null });
    on = true; view = "term"; runs = []; known = new Map(); heard = new Set(); open = new Set(); code = null; point = 0;
    const s = R.stories.find((x) => x.id === id);
    tale = null;
    if (s) {
      for (const l of s.before) add(await source.ask(R.lines[l]), "", true);
      tale = { s, early: runs.length, marks: [runs.length] };
      history.replaceState(null, "", `${HOME}/${id}`);
      for (const [l, say] of s.lines.slice(0, ahead)) { add(await source.ask(R.lines[l]), say); tale.marks.push(runs.length); }
    }
    next = source.ideas();
    at.run = runs.length - 1;
    at.file = runs.length ? pick(at.run, null) : null;
    look();
    drawLog();
    kit.moved();
    if (ahead && runs[at.run].steps.length > 1 && !calm.matches) play(); else go(null);
    ready();
  }
  function switchOn() { begin(R.stories.length ? R.stories[0].id : ""); }
  function switchOff() {
    halt();
    on = false; view = "term"; tale = null;
    if (location.hash !== HOME) history.replaceState(null, "", HOME);
    look();
    kit.moved();
  }

  /* ══ Moving around ══ */
  function bar() { reach.innerHTML = R.stories.length ? `<b>${done.size}</b> of ${R.stories.length} questions<span class="wide"> answered</span>` : ""; reach.hidden = !on || !R.stories.length; power.hidden = !on; }
  function look() {
    el.dataset.state = on ? "on" : "off";
    el.dataset.view = view;
    kit.night(!on);
    bar();
    el.querySelectorAll(".asks > div").forEach((x) => { x.innerHTML = list(); });
  }
  $(".prompt").addEventListener("submit", (e) => { e.preventDefault(); type(input.value); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") back();
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    up = Math.max(0, Math.min(past.length, up + (e.key === "ArrowUp" ? 1 : -1)));
    input.value = up ? past[past.length - up] : "";
  });
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-type], [data-run], [data-step], [data-file], [data-open], [data-do], [data-story], [data-fn], .inside .ref, .log");
    if (!t) return;
    const d = t.dataset;
    if (d.story) { e.preventDefault(); begin(d.story); }
    else if (d.type) type(d.type);
    else if (d.run) visit(+d.run);
    else if (d.fn) {
      e.preventDefault(); e.stopPropagation(); // app.js would open the name in the reader
      halt();
      const li = t.closest(".walk li"), k = li ? [...li.parentNode.children].indexOf(li) : -1;
      code = { chain: li ? runs[at.run].steps[k].f : code.chain, i: +d.fn };
      if (li && at.step !== k) go(k); else { drawSteps(); drawCode(); }
      if (kit.small()) inside.scrollIntoView({ block: "start" });
    } else if (t.matches(".ref")) { // a name in the code
      e.preventDefault(); e.stopPropagation();
      const x = kit.pieces.get(d.ref);
      code = { chain: [...code.chain.slice(0, code.i + 1), { n: x.name, p: kit.files[x.f].p, l: x.a }], i: code.i + 1 };
      drawCode();
    } else if (d.step) { halt(); code = null; go(+d.step); }
    else if (d.open) { open.has(d.open) ? open.delete(d.open) : open.add(d.open); drawTree(); }
    else if (d.file) {
      e.preventDefault();
      halt();
      code = null;
      const li = t.closest(".walk li");
      if (li) return go([...li.parentNode.children].indexOf(li), d.file);
      at.file = d.file;
      draw();
    } else if (d.do === "on") switchOn();
    else if (d.do === "play") play();
    else if (d.do === "pause") { halt(); drawSteps(); }
    else if (d.do === "back") { halt(); go((at.step ?? runs[at.run].steps.length) - 1); }
    else if (d.do === "next") { halt(); go(at.step + 1); }
    else if (d.do === "now") visit(runs.length - 1);
    else if (d.do === "here") cut(at.run + 1);
    else if (d.do === "return") cut(tale.marks[told()]);
    else if (d.do === "folder") { code = null; draw(); }
    else if (d.do === "code") {
      halt();
      const chain = runs[at.run].steps[at.step ?? runs[at.run].steps.length - 1].f, last = chain.findLastIndex(isPiece);
      code = { chain, i: last < 0 ? chain.length - 1 : last };
      drawSteps(); drawCode();
      inside.scrollIntoView({ block: "start" });
    }
    else if (t === log && !String(getSelection())) ready();
  });

  if (window.SCENE) {
    const m = window.SCENE.mountain({ heights: kit.columns ? kit.columns.map((g) => g.topics.length) : [3, 5, 8, 10, 7, 4], left: 60, width: 780, base: 560, row: kit.columns ? 40 : 46, skirt: 50 });
    $(".far").innerHTML = `<svg viewBox="0 -12 900 573" preserveAspectRatio="xMaxYMax meet">${kit.facets(m.slopes)}${m.stones.flat().map((x) => `${kit.facets(x.facets)}<path class="e" d="${x.d}"/>`).join("")}</svg>`;
  }

  /* where: what stands after #/on/ in the address: nothing, "questions", or a story and how many of its lines are typed already */
  function show([a, n]) {
    document.querySelector(".bar").append(reach, power);
    if (R.stories.some((x) => x.id === a) && (+n || !(tale && tale.s.id === a))) return begin(a, +n || 0);
    view = a === "questions" && on ? "asks" : "term";
    if (tale && !a) history.replaceState(null, "", `${HOME}/${tale.s.id}`);
    look();
    if (on && view === "term") { drawLog(); draw(); }
  }
  /* Escape closes the code. True: nothing else is to be closed. */
  function back() {
    if (code) { code = null; draw(); }
    return view !== "asks";
  }
  function leave() { halt(); reach.remove(); power.remove(); kit.night(false); }
  const title = () => (!on ? null : view === "asks" ? "Questions" : tale ? tale.s.ask : null);
  return { el, show, leave, back, title, on: () => on };
};
