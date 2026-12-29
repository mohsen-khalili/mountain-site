(async function () {
  "use strict";

  const load = (src) => new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => { s.remove(); fail(new Error(`Could not load ${src}`)); };
    document.head.append(s);
  });

  // One page for every project: build_data.rb fills it for Linux, docs/method/atlas.py for the others.
  // The address says which one: with ?git the data comes from data/git/, without a name from data/.
  const named = /^\?([a-z0-9-]+)$/.exec(location.search);
  let from = named ? `data/${named[1]}/` : "data/";
  if (named) await load(`${from}mountain.js`).catch(() => { from = "data/"; });
  if (!window.MOUNTAIN) await load(`${from}mountain.js`).catch(() => {});
  const DATA = window.MOUNTAIN;
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  if (!DATA) {
    app.innerHTML = `<div class="empty"><h1>The map did not arrive</h1>
      <p>Reload the page to try again. On your own computer, run <code>sh preview/run.sh</code> from the repository root first: it builds the maps and opens them.</p></div>`;
    return;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const by = (list) => new Map(list.map((x) => [x.id, x]));
  const count = (n, one, many) => `${n.toLocaleString("en")} ${n === 1 ? one : many || one + "s"}`;

  const PROJECT = DATA.project; // whole: "the kernel"; title; example: a name to search for; rebuild: a command

  // "Alarms: wake me at a certain time" is "Alarms" where there is little room.
  const brief = (name) => name.split(/: /)[0];
  // Long code names may break after a dot or before a capital letter.
  const codeName = (name) => esc(name).replace(/\.|[a-z](?=[A-Z])|_(?=\w)/g, "$&<wbr>");

  /* ── The map in memory ── */
  const topics = by(DATA.topics);
  const territories = by(DATA.territories);
  const routes = by(DATA.routes);
  const pieces = new Map(); // code name → piece
  const methods = new Map(); // method name → pieces called Class.method
  DATA.territories.forEach((g) => { g.topics = DATA.topics.filter((t) => t.territory === g.id); });
  DATA.topics.forEach((t) => {
    // Height: how many steps of other topics lie below this one.
    t.height = Math.max(-1, ...t.needs.map((id) => topics.get(id).height)) + 1;
    t.opens = DATA.topics.filter((x) => x.needs.includes(t.id));
    t.pieces = t.parts.flatMap((p) => p.pieces);
    t.parts.forEach((p) => p.pieces.forEach((x) => {
      Object.assign(x, { key: `p:${x.name}`, title: x.name, topic: t.id, part: p, usedBy: [] });
      if (pieces.has(x.name)) return;
      pieces.set(x.name, x);
      const [owner, method] = x.name.split(".").slice(-2);
      if (method) { x.owner = owner.toLowerCase(); methods.set(method, [...(methods.get(method) || []), x]); }
    }));
  });
  DATA.routes.forEach((r) => {
    r.byId = by(r.steps);
    // The first summit keeps its bare ids, so progress saved by earlier versions survives.
    r.steps.forEach((s) => Object.assign(s, { key: r.id === "vfs-read" ? s.id : `${r.id}/${s.id}`, route: r }));
    r.order = r.camps.flatMap((c) => c.steps.map((id) => r.byId.get(id)));
  });
  pieces.forEach((x) => x.refs.forEach((n) => pieces.get(n).usedBy.push(x.name)));
  /* The ways nobody has built yet: a question, two places in the code, and a guess of the topics between. */
  const ways = by(DATA.ways || []);
  const wayGroups = DATA.way_groups || [];
  /* Core, data, one of many…: the first kind whose pattern fits the path. */
  const kinds = (DATA.kinds || []).map((k) => ({ ...k, match: k.match.map((m) => new RegExp(m)), except: k.except.map((m) => new RegExp(m)) }));
  const kindOf = (path) => kinds.find((k) => (!k.match.length || k.match.some((m) => m.test(path))) && !k.except.some((m) => m.test(path)));
  const maxHeight = Math.max(...DATA.topics.map((t) => t.height));

  // The tallest columns stand in the middle, so the map has the outline of a mountain.
  const columns = [];
  [...DATA.territories].sort((a, b) => b.topics.length - a.topics.length || 0)
    .forEach((g, i) => (i % 2 ? columns.push(g) : columns.unshift(g)));

  const KINDS = { journey: "Follow an event", life: "The life of one object", promise: "How a promise is kept", family: "One contract, several answers" };
  const ROLES = {
    wiring: "Wiring: it only ties a name or an event to a function", shape: "Shape: it only describes data",
    door: "Door: programs or hardware run it directly", guard: "Guard: it answers yes or no and changes nothing",
    lifetime: "Lifetime: it creates, shares or destroys an object", handoff: "Handoff: it passes the work on, or waits for it",
    junction: "Junction: it chooses between ways forward", work: "Work: it does the job itself",
  };
  const VIA = {
    call: "calls", ipc: "asks another process, where the way goes on with", pointer: "reaches, through a pointer to a function,", async: "later, somewhere else, leads to",
    data: "fills in data for", return: "returns to", "same-function": "goes on, in the same function, as", explains: "explains",
  };

  /* ── What the reader has covered (kept in this browser only) ── */
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } },
  };
  const SAVED = PROJECT.id === "linux" ? "mountain:preview" : `mountain:${PROJECT.id}`;
  const DONE = `${SAVED}:done`, KNOWN = `${SAVED}:topics`;
  const done = new Set(store.get(DONE, []));
  const known = new Set(store.get(KNOWN, []));
  const noteKey = (x) => `${SAVED}:draft:${x.key}`;
  const note = {
    get: (x) => { try { return localStorage.getItem(noteKey(x)) || ""; } catch { return ""; } },
    set: (x, v) => { try { v ? localStorage.setItem(noteKey(x), v) : localStorage.removeItem(noteKey(x)); } catch { /* private window */ } },
  };
  const readIn = (t) => t.pieces.filter((x) => done.has(x.key)).length;
  const part = (t) => (known.has(t.id) || !t.pieces.length ? (known.has(t.id) ? 1 : 0) : readIn(t) / t.pieces.length);
  const nextTopic = () => DATA.topics.find((t) => t.pieces.length && part(t) < 1);
  function showClimbed() {
    const sum = DATA.topics.reduce((n, t) => n + (t.share || 0) * part(t), 0);
    const full = DATA.topics.filter((t) => part(t) === 1).length;
    $("climbed").innerHTML = `<b>${!sum ? 0 : sum < 0.1 ? "&lt;0.1" : sum.toFixed(1)}%</b> climbed<span class="wide">, ${full} of ${DATA.topics.length} topics</span>`;
  }

  /* ── Addresses ── */
  const inUrl = (path) => path.split("/").map(encodeURIComponent).join("/");
  const url = {
    area: (id) => `#/a/${id}`,
    topic: (id) => `#/t/${id}`,
    piece: (x) => `#/t/${x.topic}/${x.name}`,
    route: (id) => `#/r/${id}`,
    ways: () => "#/w",
    way: (id) => `#/w/${id}`,
    step: (s) => `#/r/${s.route.id}/${s.id}`,
    file: (path, line) => `#/f/${inUrl(path)}${line ? `@${line}` : ""}`,
    dir: (path) => `#/d/${inUrl(path)}`,
    files: (id) => `#/l/${id}`,
  };
  const itemUrl = (x) => (x.route ? url.step(x) : url.piece(x));

  /* ── Every file of the project: its path and its topic (only when the map was built with a list) ── */
  const fileAt = new Map(DATA.files.map((f, i) => [f.p, i]));
  let tree = null, treeComing = null; // folder path → { path, files: [{ path, name, topic }], subs, total }
  const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
  const nameOf = (path) => path.slice(path.lastIndexOf("/") + 1);
  window.MOUNTAIN_TREE = (list) => {
    tree = new Map();
    const dir = (path) => {
      if (!tree.has(path)) {
        tree.set(path, { path, files: [], subs: [], total: 0 });
        if (path) dir(parentOf(path)).subs.push(path);
      }
      return tree.get(path);
    };
    list.forEach(([path, names, ids]) => {
      const d = dir(path);
      d.files = names.split("\n").map((name, i) => ({ path: path ? `${path}/${name}` : name, name, topic: DATA.topics[typeof ids === "number" ? ids : ids[i]] || null }));
      for (let p = path; ; p = parentOf(p)) { dir(p).total += d.files.length; if (!p) break; }
    });
    tree.forEach((d) => { d.subs.sort(); d.byName = new Map(d.files.map((f) => [f.name, f])); });
  };
  const loadTree = () => (treeComing = treeComing || load(`${from}tree.js`).catch((e) => { treeComing = null; throw e; }));
  const inTree = (path) => tree && tree.has(parentOf(path)) && tree.get(parentOf(path)).byName.get(nameOf(path));
  function fileIndex(path) {
    if (!fileAt.has(path) && inTree(path)) fileAt.set(path, DATA.files.push({ p: path }) - 1);
    return fileAt.has(path) ? fileAt.get(path) : -1;
  }

  /* ── Source files: from the pinned commit online, or in chunks that came with the map ── */
  async function online(path) {
    for (const base of PROJECT.raw || []) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000); // for the answer to begin, not to end
      try {
        const r = await fetch(base + inUrl(path), { signal: stop.signal, referrerPolicy: "no-referrer", credentials: "omit" });
        clearTimeout(timer);
        if (r.ok) return await r.text();
      } catch { clearTimeout(timer); /* try the next place */ }
    }
    throw new Error(`Could not get ${path} from the internet. Check your connection and open it again`);
  }
  const texts = {}, waiting = {};
  const packed = {}; // page.py packs the files, build_data.rb does not
  window.MOUNTAIN_SOURCE = (chunk, files) => (typeof files === "string" ? (packed[chunk] = files) : Object.assign(texts, files));
  async function unpack(chunk) {
    if (!packed[chunk]) return;
    const bytes = Uint8Array.from(atob(packed[chunk]), (c) => c.charCodeAt(0));
    Object.assign(texts, await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json());
    delete packed[chunk];
  }
  function source(f) {
    if (texts[f] !== undefined) return Promise.resolve(texts[f]);
    const c = DATA.files[f].c;
    if (c === undefined) {
      const k = `online ${f}`;
      return (waiting[k] = waiting[k] || online(DATA.files[f].p).then((text) => (texts[f] = text)).catch((e) => { delete waiting[k]; throw e; }));
    }
    waiting[c] = waiting[c] || load(`${from}src/${c}.js`).then(() => unpack(c)).catch((e) => {
      delete waiting[c];
      throw new Error(`${e.message}. Run ${PROJECT.rebuild} again`);
    });
    return waiting[c].then(() => texts[f]);
  }

  /* ── Light and dark. It is always dark around a computer that is off or still starting. ── */
  let theme = store.get("mountain:theme", null), dark = false;
  function showTheme() {
    const t = dark ? "dark" : theme;
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  }
  function night(on) { dark = on; $("theme").hidden = on; showTheme(); }
  showTheme();

  /* ══ The mountain ══ */
  let mountain = null; // the DOM of the map, kept while the reader moves around in it
  let rockFace = null; // its shapes, from scene.js
  let trail = DATA.routes[0] || null; // the route whose way is drawn
  const FONT = '12px "Plex Condensed", "Vazirmatn", "Roboto Condensed", "Arial Narrow", sans-serif';
  const placeOf = new Map(); // topic id → its column and its height in it
  columns.forEach((g, c) => g.topics.forEach((t, k) => placeOf.set(t.id, { c, k })));
  const facets = (list) => list.map((f) => `<path class="s${f.snow ? " snow" : ""}" d="${f.d}" style="--v:${f.v.toFixed(0)}%"/>`).join("");
  const label = (lines, x, y, gap, anchor) => `<text${anchor ? ` text-anchor="${anchor}"` : ""}>${lines.map((l, i) => `<tspan x="${x.toFixed(1)}" y="${(y + i * gap).toFixed(1)}">${esc(l)}</tspan>`).join("")}</text>`;
  const small = () => innerWidth <= 860;

  function partsHtml(t) {
    const links = (list) => list.map((x) => `<a href="${url.topic(x.id)}">${esc(x.name)}</a>`).join("");
    const needs = t.needs.map((id) => topics.get(id));
    return `<div class="relations">
        <p><b>Stands on</b>${needs.length ? links(needs) : "<span>nothing. You can start here.</span>"}</p>
        ${t.opens.length ? `<p><b>Carries</b>${links(t.opens.slice(0, 8))}${t.opens.length > 8 ? `<span>and ${t.opens.length - 8} more</span>` : ""}</p>` : ""}
      </div>
      <div class="parts">${t.parts.map((p) => `
        <section>
          <h3>${esc(p.name)}</h3>
          <p>${esc(p.about)}</p>
          <ul>${p.pieces.map((x) => `
            <li class="${done.has(x.key) ? "done" : ""}"><a href="${url.piece(x)}"><code>${codeName(x.name)}</code>${x.about ? `<span>${esc(x.about)}</span>` : ""}</a></li>`).join("")}
          </ul>
        </section>`).join("") || (t.unread
        ? `<p>This topic is only marked on the map. Its code lives in ${t.lives && t.lives.length ? t.lives.map((p) => `<code>${esc(p)}</code>`).join(", ") : "another repository"}, which has not been read for this map.</p>`
        : "<p>No code has been picked for this topic yet.</p>")}
      </div>
      ${waysThrough(t)}
      ${t.runs ? `<section class="through"><h3>Commands that run through this topic</h3><p>${esc(PROJECT.machine.runs)}</p><p class="commands">${t.runs.map(([id, line]) => `<a href="#/on/${id}"><code>${esc(line)}</code></a>`).join("")}</p></section>` : ""}
      ${t.files ? `<p class="all"><a href="${url.files(t.id)}">${count(t.files, "file")} in this topic</a></p>` : ""}
      ${t.pieces.length || t.unread ? `<button class="quiet" type="button" data-know="${t.id}">${known.has(t.id) ? "I need to look at this again" : "I know this topic already"}</button>` : ""}`;
  }

  const wayRow = (w) => `<li data-way="${w.id}"><a href="${url.way(w.id)}"><b>${esc(w.question)}</b><span>Not built yet</span></a></li>`;
  const routeRow = (r) => `<li class="${solid(r.order) === r.order.length ? "done" : ""}"><a href="${url.route(r.id)}"><b>${esc(r.question)}</b><span>${esc(r.title)}, ${count(r.steps.length, "piece")}</span></a></li>`;
  function waysThrough(t) {
    const built = DATA.routes.filter((r) => r.steps.some((s) => s.topic === t.id)), planned = [...ways.values()].filter((w) => w.topics.includes(t.id));
    return built.length + planned.length ? `<section class="through"><h3>Summits that lead through this topic</h3><ul class="topics">${built.map(routeRow).join("")}${planned.map(wayRow).join("")}</ul></section>` : "";
  }

  /* What stands beside the mountain when a topic or a whole part of it is open. */
  function sheetHtml() {
    const t = view.topic, g = view.area;
    const head = (over, name, text, facts) => `<div class="sheet-top"><span>${over}</span><a class="plain-button" href="#/">Back to the mountain</a></div>
      <h2>${esc(name)}</h2><p class="lead">${esc(text)}</p><p class="facts">${facts}</p>`;
    if (view.list) {
      return head(`Summits of ${esc(PROJECT.whole)}`, "All the ways up", "Each one starts with something a person does or sees, and asks what the kernel does for it.",
        `<span>${count(DATA.routes.length, "summit")} you can climb now</span><span>${ways.size} planned: they have a question, a start and an end, but no pieces yet</span>`)
        + wayGroups.map((g) => {
          const built = DATA.routes.filter((r) => r.group === g.id), planned = [...ways.values()].filter((w) => w.group === g.id);
          return built.length + planned.length ? `<section class="through"><h3>${esc(g.name)}</h3><ul class="topics">${built.map(routeRow).join("")}${planned.map(wayRow).join("")}</ul></section>` : "";
        }).join("");
    }
    if (t) {
      return head(`<a href="${url.area(g.id)}">${esc(g.name)}</a>`, t.name, t.question,
        `${t.pieces.length ? `${count(t.pieces.length, "piece")} of code${readIn(t) ? `, ${readIn(t)} read` : ""}` : t.unread ? "Its code is not in this map yet" : ""}${t.share ? `, ${t.share < 0.1 ? "under 0.1" : t.share.toFixed(1)}% of the vocabulary` : ""}`) + partsHtml(t);
    }
    return `${head(`Part of ${esc(PROJECT.whole)}`, g.name, g.test, count(g.topics.length, "topic"))}
      <ul class="topics">${g.topics.map((x) => `<li class="${part(x) === 1 ? "done" : ""}"><a href="${url.topic(x.id)}"><b>${esc(x.name)}</b><span>${esc(x.question)}</span></a></li>`).join("")}</ul>`;
  }

  /* The stops of a route on the mountain, each with the numbers of the camps that are there. */
  function stopsOf(r) {
    const stops = [];
    r.camps.forEach((c, i) => c.steps.forEach((id) => {
      const topic = r.byId.get(id).topic, last = stops[stops.length - 1];
      if (last && last.topic === topic) last.camps.add(i + 1); else stops.push({ topic, camps: new Set([i + 1]), ...placeOf.get(topic) });
    }));
    return stops;
  }
  const spans = (numbers) => {
    const out = [];
    [...numbers].sort((a, b) => a - b).forEach((n) => { const l = out[out.length - 1]; if (l && l[1] === n - 1) l[1] = n; else out.push([n, n]); });
    return out.map(([a, b]) => (a === b ? a : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`)).join(", ");
  };

  function buildMountain() {
    const el = document.createElement("div");
    el.className = "map";
    el.innerHTML = `
      <section class="corner intro" id="intro"></section>
      <aside class="corner routes" id="routes"></aside>
      <div class="scene" id="scene"></div>
      <aside class="sheet" id="sheet" aria-label="Topic" hidden></aside>`;
    const point = (e) => {
      const w = e.target.closest("[data-way]"), t = e.target.closest("[data-topic]");
      if (w || t || e.type === "focusin" || e.target.closest(".scene, .sheet")) { hint(w ? ways.get(w.dataset.way) : null); trace(t); }
    };
    el.addEventListener("mouseover", point);
    el.addEventListener("focusin", point);
    el.addEventListener("mouseleave", () => { hint(null); trace(null); });
    el.addEventListener("click", (e) => {
      const k = e.target.closest("[data-know]"), r = e.target.closest("[data-route]");
      if (r) { trail = trail && trail.id === r.dataset.route && r.tagName === "BUTTON" ? null : routes.get(r.dataset.route); drawTrail(); routesHtml(); return; }
      if (!k) return;
      known.has(k.dataset.know) ? known.delete(k.dataset.know) : known.add(k.dataset.know);
      store.set(KNOWN, [...known]);
      refreshMountain();
    });
    let size = "";
    new ResizeObserver(() => {
      const now = `${el.clientWidth}x${el.clientHeight}`;
      if (now !== size && el.clientWidth) { size = now; drawMountain(); refreshMountain(); trace(null, true); }
    }).observe(el);
    return el;
  }

  function drawMountain() {
    const tall = Math.max(...columns.map((g) => g.topics.length));
    const W = Math.max(mountain.clientWidth, 1080), H = Math.max(mountain.clientHeight, small() ? 700 : 560);
    const base = H - 88, row = Math.max(22, Math.min(40, (base - 100) / tall)), left = Math.max(44, W * 0.036);
    const m = (rockFace = window.SCENE.mountain({ heights: columns.map((g) => g.topics.length), left, width: W - 2 * left, base, row, skirt: left + 4 }));
    const two = row >= 29, gap = 12.5;
    const stone = (t, s) => {
      const lines = window.SCENE.wrap(brief(t.name), s.col - 17, two ? 2 : 1, `500 ${FONT}`);
      const low = Math.max(s.points[0][1], s.points[3][1]), high = Math.min(s.points[1][1], s.points[2][1]);
      return `<a class="stone${t.unread ? " unread" : ""}" href="${url.topic(t.id)}" data-topic="${t.id}" aria-label="${esc(t.name)}">${facets(s.facets)}
        <path class="read" d=""/>${label(lines, s.x + 10, (low + high) / 2 + 4 - ((lines.length - 1) * gap) / 2, gap)}<path class="e" d="${s.d}"/></a>`;
    };
    // Large flags: summits that can be climbed. Small ones: summits that are only planned.
    const over = columns.map(() => []), columnOf = (x) => placeOf.get(x.order ? x.order[x.order.length - 1].topic : x.over).c;
    [...ways.values()].forEach((w) => over[columnOf(w)].push(w));
    DATA.routes.forEach((r) => { const list = over[columnOf(r)], n = list.filter((x) => x.order).length; list.splice(Math.ceil((list.length + n) / 2), 0, r); });
    const stand = (x) => { const list = over[columnOf(x)]; return m.surface(columnOf(x), (list.indexOf(x) + 1) / (list.length + 1)); };
    const pins = [...ways.values()].map((w) => {
      const [x, y] = stand(w);
      return `<a class="flag pin" href="${url.way(w.id)}" data-way="${w.id}" aria-label="Planned summit: ${esc(w.question)}"><path class="pole" d="M${x.toFixed(1)} ${(y + 4).toFixed(1)}V${(y - 13).toFixed(1)}"/><path class="cloth" d="M${x.toFixed(1)} ${(y - 13).toFixed(1)}l8 3l-8 3.4z"/><path class="grab" d="M${(x - 3).toFixed(1)} ${(y - 18).toFixed(1)}h12v24h-12z"/></a>`;
    });
    const flags = DATA.routes.map((r) => {
      const [x, y] = stand(r);
      return `<a class="flag" href="${url.route(r.id)}" data-flag="${r.id}" aria-label="Summit: ${esc(r.title)}"><title>${esc(r.title)}</title><path class="pole" d="M${x.toFixed(1)} ${(y + 5).toFixed(1)}V${(y - 28).toFixed(1)}"/><path class="cloth" d="M${x.toFixed(1)} ${(y - 28).toFixed(1)}l21 6l-21 7z"/><path class="grab" d="M${x - 8} ${y - 34}h36v42h-36z"/></a>`;
    });
    const share = (g) => { const n = g.topics.reduce((a, t) => a + (t.share || 0), 0); return n ? `${n < 1 ? "under 1" : Math.round(n)}%` : ""; };
    $("scene").innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="The mountain of topics">
      <g aria-hidden="true"><path class="hill far-hill" d="${window.SCENE.ridge({ width: W, base: H, high: H * 0.58, seed: 5, step: W / 3.4 })}"/><path class="hill" d="${window.SCENE.ridge({ width: W, base: H, high: H * 0.4, seed: 9, step: W / 5 })}"/>${facets(m.slopes)}</g>
      ${columns.map((g, c) => g.topics.map((t, k) => stone(t, m.stones[c][k])).join("")).join("")}
      <path class="seams" d="${m.seams}" aria-hidden="true"/>
      <path class="ground" d="M0 ${base}H${W}V${H}H0Z"/>
      ${columns.map((g, c) => {
        const x = left + c * m.col + 5, lines = window.SCENE.wrap(g.name, m.col - 10, 3, `600 13.5px ${FONT.slice(5)}`);
        return `<a class="foot" href="${url.area(g.id)}" aria-label="${esc(g.name)}">${label(lines, x, base + 20, 14.5)}<text class="share" x="${x}" y="${base + 21 + lines.length * 14.5}">${share(g)}</text></a>`;
      }).join("")}
      <g id="trail"></g>${pins.join("")}${flags.join("")}</svg>`;
    drawTrail();
  }

  function drawTrail() {
    const box = $("trail");
    if (!box) return;
    const way = view.way || hinted, guess = new Set(way ? way.topics : []);
    mountain.querySelectorAll(".stone").forEach((a) => a.classList.toggle("maybe", guess.has(a.dataset.topic)));
    const stops = trail && !way ? stopsOf(trail) : [], on = new Set(stops.map((s) => s.topic));
    mountain.querySelectorAll(".stone").forEach((a) => a.classList.toggle("stop", on.has(a.dataset.topic)));
    mountain.querySelectorAll("[data-flag]").forEach((a) => a.classList.toggle("on", !!trail && !way && a.dataset.flag === trail.id));
    if (!stops.length) { box.innerHTML = ""; return; }
    const { d, reached } = window.SCENE.way(rockFace, stops), marks = new Map();
    reached.forEach(({ v, p }, i) => { const m = marks.get(v) || { p, camps: new Set() }; stops[i].camps.forEach((c) => m.camps.add(c)); marks.set(v, m); });
    box.innerHTML = `<path class="halo" d="${d}"/><path class="way" d="${d}"/>${[...marks.values()].map(({ p: [x, y], camps }) => {
      const text = spans(camps), w = Math.max(18, text.length * 5.6 + 11);
      return `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - 9).toFixed(1)}" width="${w.toFixed(1)}" height="18" rx="9"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${text}</text>`;
    }).join("")}`;
  }

  /* A way that is only planned: where to start reading, and where it should end. */
  function wayHtml(w) {
    const place = (label, at, text) => `<p class="end"><b>${label}</b>${text ? `<span>${esc(text)}</span>` : ""}<a href="${url.file(at.path, at.line)}"><code>${codeName(at.name)}</code></a><small>${codeName(at.path)}, line ${at.line}</small></p>`;
    const near = (w.reuses || []).map((id) => (routes.has(id) ? `<a href="${url.route(id)}">${esc(routes.get(id).title)}</a>` : ways.has(id) ? `<a href="${url.way(id)}">${esc(ways.get(id).question)}</a>` : "")).filter(Boolean);
    return `<h2>Read it yourself</h2><p>Nobody has traced the way between these two places yet.</p>
      ${w.kind === "family" ? place("The contract", w.from) + place("Who picks one", w.to) : place("It starts when", w.from, w.start) + place("It ends when", w.to, w.stop)}
      ${w.try ? `<p class="end"><b>Make it happen</b><code>${esc(w.try)}</code></p>` : ""}
      ${near.length ? `<div class="end"><b>Shares ground with</b><ul>${near.map((x) => `<li>${x}</li>`).join("")}</ul></div>` : ""}`;
  }

  function routesHtml() {
    $("routes").classList.toggle("plan", !!view.way);
    if (view.way) { $("routes").innerHTML = wayHtml(view.way); return; }
    $("routes").innerHTML = `
      ${DATA.routes.length ? `<h2>Summits on this mountain</h2><p>Each flag is one story through the code. ${ways.size ? `You can climb these ${DATA.routes.length}. The small flags are <a href="${url.ways()}">${ways.size} more, planned</a>.` : "Pick one to see the way up; the numbers on the way are its camps."}</p>
      <ul>${DATA.routes.map((r) => `<li><button type="button" data-route="${r.id}" aria-pressed="${trail === r}">${esc(r.title)}<span>${count(r.steps.length, "piece")}</span></button></li>`).join("")}</ul>
      ${trail ? `<a class="climb-link" href="${url.route(trail.id)}">Climb: ${esc(trail.title)}</a>` : ""}` : ""}
      ${(PROJECT.notes || []).length ? `<details><summary>What this map leaves out</summary><ul>${PROJECT.notes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}
      ${(PROJECT.links || []).filter((l) => /^https:\/\//.test(l.u)).map((l) => `<a class="other" href="${esc(l.u)}">${esc(l.n)}</a>`).join("")}`;
  }

  const below = (t, set = new Set()) => { t.needs.forEach((id) => { if (!set.has(id)) { set.add(id); below(topics.get(id), set); } }); return set; };

  /* Point at a planned summit: its question comes to the corner, and the topics it may cross light up. */
  let hinted = null;
  function hint(w) {
    if (w === hinted) return;
    hinted = w;
    drawTrail();
    if (!traced) intro(null);
  }

  /* Point at a topic: what lies under it lights up, and the corner says what it is about. */
  let traced;
  function trace(target, force) {
    const t = target ? topics.get(target.dataset.topic) : null, box = $("scene");
    if (!box || (t === traced && !force)) return;
    traced = t;
    const at = t || view.topic, all = at ? below(at) : null;
    box.classList.toggle("tracing", !!at);
    box.querySelectorAll(".stone").forEach((b) => {
      const id = b.dataset.topic;
      b.classList.toggle("here", !!at && id === at.id);
      b.classList.toggle("under", !!at && all.has(id));
      b.classList.toggle("far", !!at && id !== at.id && !all.has(id));
    });
    intro(t);
  }

  function intro(t) {
    const box = $("intro");
    if (t) {
      const needs = t.needs.map((id) => topics.get(id).name);
      box.innerHTML = `<p class="over-line">${esc(territories.get(t.territory).name)}</p>
        <h1>${esc(t.name)}</h1><p>${esc(t.question)}</p>
        <p class="small">${needs.length ? `Stands on ${esc(needs.join(", "))}.` : "Stands on nothing. You can start here."}
        ${t.pieces.length ? `${count(t.pieces.length, "piece")} of code inside${readIn(t) ? `, ${readIn(t)} read` : ""}.` : t.unread ? "Its code is not in this map yet." : ""}</p>`;
      return;
    }
    if (view.way || hinted) {
      const w = hinted || view.way, group = wayGroups.find((g) => g.id === w.group);
      box.innerHTML = `<p class="over-line">${esc(group ? group.name : "")}</p><h1 class="question">${esc(w.question)}</h1>
        <p>This way is planned, not built. The ${count(w.topics.length, "marked stone")} ${w.topics.length === 1 ? "is a guess at the topic" : "are a guess at the topics"} it goes through.</p>
        ${w.notes ? `<p class="small">${esc(w.notes)}</p>` : ""}<p class="go"><a href="${url.ways()}">All the ways up</a></p>`;
      return;
    }
    const n = nextTopic(), started = done.size || known.size, shares = DATA.topics.some((x) => x.share);
    const doors = [n ? `<a class="button" href="${url.topic(n.id)}">${started ? `Go on: ${esc(brief(n.name))}` : "Start at the foot"}</a>` : "",
      ways.size ? `<a class="plain-button" href="${url.ways()}">${DATA.routes.length + ways.size} ways up</a>` : "", PROJECT.machine ? `<a class="plain-button" href="#/on">Switch ${esc(PROJECT.name)} on</a>` : ""].join("");
    box.innerHTML = `<h1>${esc(PROJECT.title)}</h1>
      <p>Every stone is a topic. Stones at the foot need little before them; stones near the snow stand on many others. A stone turns dark once you know it.${shares ? ` The percentage under each part is how much of the vocabulary of ${esc(PROJECT.whole)} it teaches you.` : ""}${DATA.topics.some((x) => x.unread) ? " The code behind a pale, dashed stone has not been read for this map." : ""}</p>
      ${doors ? `<p class="go">${doors}</p>` : ""}
      ${PROJECT.files ? `<p class="all"><a href="${url.dir("")}">Browse all ${count(PROJECT.files, "file")}</a></p>` : ""}`;
  }

  function refreshMountain() {
    DATA.topics.forEach((t) => {
      const b = mountain.querySelector(`.stone[data-topic="${t.id}"]`), { c, k } = placeOf.get(t.id), p = part(t);
      if (!b) return;
      b.classList.toggle("full", p === 1);
      const [a, , , z] = rockFace.stones[c][k].points; // a red line along the foot of the stone: how much is read
      b.querySelector(".read").setAttribute("d", p > 0 && p < 1 ? `M${a[0] + 3} ${a[1] - 2.5}L${a[0] + 3 + (z[0] - a[0] - 6) * p} ${a[1] - 2.5 + (z[1] - a[1]) * p}` : "");
    });
    const sheet = $("sheet"), open = !!view.area || view.list, was = sheet.dataset.of, now = view.topic ? view.topic.id : view.area ? view.area.id : view.list ? "ways" : "";
    sheet.hidden = !open;
    sheet.innerHTML = open ? sheetHtml() : "";
    sheet.dataset.of = now;
    if (was !== now) sheet.scrollTop = 0;
    // Keep the open part of the mountain in sight beside the sheet.
    const c = view.area ? columns.indexOf(view.area) : 0, right = view.area && rockFace && !small() ? rockFace.corner[c + 1][0][0] : 0;
    $("scene").style.transform = right ? `translateX(${-Math.max(0, right + 24 - (mountain.clientWidth - sheet.offsetWidth))}px)` : "";
    mountain.classList.toggle("opened", open);
    drawTrail();
    routesHtml();
    showClimbed();
  }

  function showMountain() {
    document.body.dataset.view = "map";
    if (!mountain) mountain = buildMountain();
    if (!mountain.isConnected) app.replaceChildren(mountain);
    if (!rockFace) drawMountain();
    refreshMountain();
    trace(null, true);
    here(view.topic ? [[view.area.name, url.area(view.area.id)], [brief(view.topic.name)]] : view.area ? [[view.area.name]] : view.list ? [["All the ways up"]] : view.way ? [["All the ways up", url.ways()], ["Planned"]] : []);
    document.title = `${view.topic ? view.topic.name : view.area ? view.area.name : view.list ? "All the ways up" : view.way ? view.way.question : PROJECT.title} · Mountain`;
  }

  /* ── The line at the top: where am I? ── */
  function here(rest) {
    const list = [...(PROJECT.range || PROJECT.home ? [["Mountains", PROJECT.home || "#/range"]] : []), [PROJECT.name, "#/"], ...rest]; // home: the page where the range is
    $("here").innerHTML = list.map(([name, href], i) => (href && i < list.length - 1 ? `<a href="${href}">${esc(name)}</a>` : `<span aria-current="page">${esc(name)}</span>`)).join('<i aria-hidden="true">/</i>');
  }

  /* ══ One summit: a stone for each piece of code on the route ══ */
  const stateOf = (s) => (done.has(s.key) ? "solid" : note.get(s) ? "begun" : "open");
  const STATES = { solid: "Understood", begun: "Started: you wrote about it", open: "Open" };
  const solid = (list) => list.filter((s) => done.has(s.key)).length;
  let cliff = null;
  function showSummit(r) {
    document.body.dataset.view = "summit";
    here([[r.title]]);
    document.title = `${r.title} · Mountain`;
    cliff = document.createElement("div");
    cliff.className = "climb";
    const n = r.order.length, up = solid(r.order);
    cliff.innerHTML = `<section class="corner about-climb"><h1>${esc(r.title)}</h1><p>${esc(r.question)}</p>
        <p class="score"><b>${up} of ${n}</b> pieces understood. ${up === n ? "You reached the summit." : "When every stone is solid rock, you have reached the summit."}</p>
        <ul class="legend">${Object.entries(STATES).map(([k, v]) => `<li class="${k}">${v}</li>`).join("")}</ul></section>
      <div class="scene"></div><section class="card" aria-live="polite"></section>`;
    app.replaceChildren(cliff);
    let chosen = r.order.find((s) => !done.has(s.key)) || r.order[0];
    const choose = (s) => {
      chosen = s;
      cliff.querySelectorAll(".stone").forEach((a) => a.classList.toggle("sel", a.dataset.step === s.id));
      cliff.querySelector(".card").innerHTML = `<p class="card-top"><span>${STATES[stateOf(s)].split(":")[0]}</span><span>${esc(s.level ? s.level[0].toUpperCase() + s.level.slice(1) : "")}</span></p>
        <h2>${esc(s.title)}</h2><p>${esc(s.about)}</p><p class="path">${esc(DATA.files[s.f].p)}, lines ${s.a} to ${s.b}</p>
        <a class="button" href="${url.step(s)}">${done.has(s.key) ? "Read it again" : note.get(s) ? "Go on with this piece" : "Explain this piece"}</a>`;
    };
    // On a stone, "name — what it does" is only the name, unless another stone would then have the same name.
    const short = (s) => s.title.split(" — ")[0], name = (s) => (r.order.some((o) => o !== s && short(o) === short(s)) ? s.title.replace(" — ", ": ") : short(s));
    const draw = () => {
      const narrow = matchMedia("(max-width: 860px)").matches; // the words are above the rock, not beside it
      const box = cliff.querySelector(".scene"), W = Math.max(cliff.clientWidth, narrow ? 760 : 1080), H = Math.max(cliff.clientHeight, 600);
      const half = narrow ? Math.min(310, (W - 260) / 2) : Math.min(400, W * 0.275), centre = narrow ? half + 16 : Math.max(W * 0.53, 384 + half), bottom = H - 46, tip = 74;
      const m = window.SCENE.summit({ camps: r.camps.map((c) => c.steps.map((id) => r.byId.get(id))), centre, half, bottom, top: tip });
      const text = Math.min(W - 210, centre + half + 34);
      box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="The summit, one stone for each piece of code">
        <g aria-hidden="true"><path class="hill far-hill" d="${window.SCENE.ridge({ width: W, base: H, high: H * 0.5, seed: 21, step: W / 3 })}"/><path class="hill" d="${window.SCENE.ridge({ width: W, base: H, high: H * 0.33, seed: 4, step: W / 4 })}"/><path class="near-ground" d="${window.SCENE.ridge({ width: W, base: H, high: 74, seed: 13, step: W / 2 })}"/></g>
        ${m.stones.map((s) => {
          const most = Math.max(1, Math.min(3, Math.floor((s.high - 26) / 14))), lines = window.SCENE.wrap(name(s.item), s.wide, most, `500 13${FONT.slice(2)}`);
          return `<a class="stone ${stateOf(s.item)}" href="${url.step(s.item)}" data-step="${s.item.id}" aria-label="${esc(s.item.title)}, ${STATES[stateOf(s.item)]}">${facets(s.facets)}<path class="e" d="${s.d}"/>${label(lines, s.x, s.y - ((lines.length - 1) * 14) / 2, 14, "middle")}</a>`;
        }).join("")}
        <g class="line" aria-hidden="true"><path class="way" d="${m.way}"/>${m.stones.map((s) => `<circle class="${stateOf(s.item)}" cx="${s.dot[0].toFixed(1)}" cy="${s.dot[1].toFixed(1)}" r="5"/>`).join("")}
          <path class="pole" d="M${centre} ${tip + 4}V${tip - 34}"/><path class="cloth${up === n ? " up" : ""}" d="M${centre + 1} ${tip - 34}l32 9l-32 10z"/></g>
        ${r.camps.map((c, i) => {
          const list = c.steps.map((id) => r.byId.get(id)), k = solid(list), { x, y } = m.marks[i];
          return `<g class="camp"><path class="dots" d="M${(x + 14).toFixed(1)} ${y.toFixed(1)}H${text - 14}"/><circle cx="${text}" cy="${y.toFixed(1)}" r="9"/><text class="num" x="${text}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${i + 1}</text>
            <text class="name" x="${text + 18}" y="${(y + 1).toFixed(1)}">${esc(window.SCENE.wrap(c.name, W - text - 24, 1, `600 14.5${FONT.slice(2)}`)[0])}</text><text class="share" x="${text + 18}" y="${(y + 18).toFixed(1)}">${k === list.length ? "All understood" : `${k} of ${list.length} understood`}</text></g>`;
        }).join("")}</svg>`;
      choose(chosen);
    };
    const pick = (e) => { const a = e.target.closest("[data-step]"); if (a && a.dataset.step !== chosen.id) choose(r.byId.get(a.dataset.step)); };
    cliff.addEventListener("mouseover", pick);
    cliff.addEventListener("focusin", pick);
    new ResizeObserver(() => { if (cliff.isConnected) draw(); }).observe(cliff);
    draw();
    showClimbed();
  }

  /* ══ The range: every project is a mountain ══ */
  function showRange() {
    document.body.dataset.view = "range";
    document.title = "The range: all mountains · Mountain";
    $("here").innerHTML = '<span aria-current="page">Mountains</span>';
    const el = document.createElement("div");
    el.className = "range";
    const list = PROJECT.range;
    el.innerHTML = `<div class="pan" tabindex="0" role="region" aria-label="The range. Scroll sideways to walk."></div>
      <nav aria-label="Walk to a mountain"><span>Walk to</span>${list.map((x, i) => `<button type="button" data-walk="${i}">${esc(x.name)}</button>`).join("")}</nav>`;
    app.replaceChildren(el);
    const pan = el.querySelector(".pan");
    let steps = [], wide = 0;
    const walk = () => {
      const span = pan.scrollWidth - pan.clientWidth, q = span > 0 ? pan.scrollLeft / span : 0, x = 420 + q * (wide - 620);
      const man = pan.querySelector(".man");
      if (!man) return;
      man.setAttribute("transform", `translate(${x.toFixed(1)} ${pathY(x).toFixed(1)})`);
      pan.querySelector("#walked rect").setAttribute("width", x);
      pan.querySelectorAll("[data-slow]").forEach((g) => { g.style.transform = `translateX(${pan.scrollLeft * g.dataset.slow}px)`; });
      const near = steps.reduce((a, s, i) => (Math.abs(s - x) < Math.abs(steps[a] - x) ? i : a), 0);
      el.querySelectorAll("[data-walk]").forEach((b, i) => b.classList.toggle("near", i === near));
    };
    let floor = 0;
    const pathY = (x) => floor + 62 + 14 * Math.sin(x / 170) + 8 * Math.sin(x / 67 + 1);
    const draw = () => {
      // There is room for four mountains. The walk ends a little after the last one that stands there.
      const spot = [0.262, 0.442, 0.6, 0.745], size = [0.215, 0.135, 0.115, 0.135], last = list.length - 1; // the first two fit on one screen
      const H = Math.max(pan.clientHeight, 480), room = Math.max(pan.clientWidth * 2, 2500);
      const W = (wide = Math.round(room * Math.min(1, spot[last] + size[last] / 2 + 0.05)));
      floor = H - 168;
      const unit = (floor - 150) / Math.max(...list.map((x) => Math.max(...x.heights)));
      const hills = list.map((x, i) => window.SCENE.mountain({ heights: x.heights, left: room * (spot[i] - size[i] / 2) + 30, width: room * size[i] - 60, base: floor + 16, row: unit, seed: 7 + i * 5, skirt: 46 }));
      steps = list.map((x, i) => spot[i] * room);
      steps[0] = 420;
      const ground = (dy, a) => { let d = `M0 ${H}L0 ${floor + dy}`; for (let x = 0; x <= W + 40; x += 40) d += `L${x} ${(floor + dy + a * Math.sin(x / 210) + a * 0.6 * Math.sin(x / 83 + 2)).toFixed(1)}`; return `${d}L${W + 40} ${H}Z`; };
      let path = "";
      for (let x = 0; x <= W + 20; x += 20) path += `${x ? "L" : "M"}${x} ${pathY(x).toFixed(1)}`;
      const rocks = Array.from({ length: 34 }, (_, i) => { const x = ((i * 397) % 1000) / 1000 * W, y = floor + (i % 3 ? 104 + (i * 29) % 38 : 30 + (i * 13) % 14), s = 0.7 + ((i * 7) % 10) / 12; return `<path class="s" style="--v:${40 + (i * 37) % 50}%" d="M${x.toFixed(0)} ${y}l${(6 * s).toFixed(1)} ${(-10 * s).toFixed(1)}l${(12 * s).toFixed(1)} -1l${(8 * s).toFixed(1)} ${(11 * s).toFixed(1)}z"/>`; });
      pan.innerHTML = `<div class="walkway" style="width:${W}px;height:${H}px">
        <svg data-slow=".45" width="${W}" height="${H}" aria-hidden="true"><path class="hill far-hill" d="${window.SCENE.ridge({ width: W, base: H, high: H * 0.68, seed: 3, step: 460 })}"/></svg>
        <svg data-slow=".22" width="${W}" height="${H}" aria-hidden="true"><path class="hill" d="${window.SCENE.ridge({ width: W, base: H, high: H * 0.5, seed: 8, step: 330 })}"/></svg>
        <svg width="${W}" height="${H}" aria-hidden="true">
          ${hills.map((m, i) => `${list[i].link ? `<a class="peak" href="${esc(list[i].link)}" tabindex="-1">` : '<g class="peak">'}${facets(m.slopes)}${facets(m.stones.flat().flatMap((s) => s.facets))}<path class="seams" d="${m.seams}"/>${(list[i].flags || []).map((c, k, all) => {
            const [x, y] = m.surface(c, (all.slice(0, k).filter((z) => z === c).length + 1) / (all.filter((z) => z === c).length + 1));
            return `<path class="pole" d="M${x.toFixed(1)} ${(y + 4).toFixed(1)}V${(y - 22).toFixed(1)}"/><path class="cloth up" d="M${x.toFixed(1)} ${(y - 22).toFixed(1)}l17 5l-17 6z"/>`;
          }).join("")}${list[i].link ? "</a>" : "</g>"}`).join("")}
          <path class="near-ground" d="${ground(0, 6)}"/><g class="peak">${rocks.join("")}</g>
          <clipPath id="walked"><rect x="0" y="0" width="420" height="${H}"/></clipPath><path class="ahead" d="${path}"/><path class="behind" d="${path}" clip-path="url(#walked)"/>
          <g class="man"><path d="M-7 0L-1 -17L6 0M-1 -17L1 -34M1 -30L11 -20M13 -36V0"/><rect x="-10" y="-36" width="9" height="16" rx="3"/><circle cx="3" cy="-42" r="6"/></g>
        </svg>
        <section class="hello"><h1>Every great project is a mountain</h1><p>Walk from one to the next, and climb the parts you want to understand.</p>
          ${list.filter((x) => x.link).map((x) => `<div class="door"><h2>${esc(x.name)}</h2>${x.on ? `<p>Climb the map, or type <code>${esc(x.type)}</code> and watch ${esc(x.see)}.</p>` : `<p>${esc(x.note)}</p>`}<p class="go"><a class="button" href="${esc(x.link)}">Climb ${esc(x.name)}</a>${x.on ? `<a class="plain-button" href="${esc(x.on)}">Switch it on</a>` : ""}</p></div>`).join("")}</section>
        ${list.map((x, i) => `<div class="peak-name" style="left:${hills[i].apex[0].toFixed(0)}px;top:${(hills[i].apex[1] - 66).toFixed(0)}px"><h2>${x.link ? `<a href="${esc(x.link)}">${esc(x.name)}</a>` : esc(x.name)}</h2><span>${esc(x.note)}</span></div>`).join("")}
        ${(PROJECT.passes || []).map((p) => { const x = room * (spot[p.after] + size[p.after] / 2 + spot[p.after + 1] - size[p.after + 1] / 2) / 2; return `<div class="pass" style="left:${x.toFixed(0)}px;top:${floor - 6}px"><b>Pass: ${esc(p.name)}</b><span>${esc(p.about)}</span></div>`; }).join("")}</div>`;
      walk();
    };
    pan.addEventListener("scroll", walk, { passive: true });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-walk]");
      if (!b) return;
      const span = pan.scrollWidth - pan.clientWidth, target = ((steps[b.dataset.walk] - 420) / (wide - 620)) * span;
      pan.scrollTo({ left: target, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    new ResizeObserver(() => { if (el.isConnected) draw(); }).observe(pan);
    draw();
    showClimbed();
  }

  /* ══ The computer: the other way in. It is in files of its own, loaded when somebody comes here. ══ */
  let machine = null, machineComing = null;
  const sheet = (href) => new Promise((ok, fail) => {
    const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href, onload: ok });
    l.onerror = () => { l.remove(); fail(new Error(`Could not load ${href}`)); };
    document.head.append(l);
  });
  // page: the file that plays the recording, terminal.js for Linux and git.js for Git. Git's styles stand on those of the terminal.
  const loadMachine = () => (machineComing = machineComing || sheet("terminal.css").then(() => Promise.all([
    PROJECT.machine.page === "terminal" ? null : sheet(`${PROJECT.machine.page}.css`), load(`${from}terminal.js`), load(`${PROJECT.machine.page}.js`),
  ])).then(() => {
    machine = (window.MOUNTAIN_COMPUTER || window.MOUNTAIN_GIT)({
      name: `${PROJECT.name} ${PROJECT.version.replace(/^v/, "")}`, saved: SAVED, files: DATA.files, topics, pieces, territories, columns,
      esc, count, url, brief, codeName, facets, small, store, source, codeHtml, night, moved: machineHere,
      file: async (path) => { if (fileIndex(path) < 0) await loadTree(); return fileIndex(path); }, // its number, for source and codeHtml
    });
  }).catch((e) => { machineComing = null; throw e; }));
  function machineHere() {
    const at = machine.title();
    here(at ? [["The terminal", "#/on"], [at]] : [["The terminal"]]);
    document.title = `${at || `Switch ${PROJECT.name} on`} · Mountain`;
  }
  function showMachine(where) {
    document.body.dataset.view = "machine";
    hidePeek();
    if (!machine) {
      const asked = location.hash, still = () => location.hash === asked;
      here([["The terminal"]]);
      app.innerHTML = '<div class="empty"><p>Getting the computer</p></div>';
      loadMachine().then(() => still() && navigate(), (e) => { if (still()) app.innerHTML = `<div class="empty"><h1>The computer did not come</h1><p>${esc(e.message)}. Reload the page to try again.</p></div>`; });
      return;
    }
    if (!machine.el.isConnected) app.replaceChildren(machine.el);
    machine.show(where);
    machineHere();
  }

  /* ══ Files and folders ══ */
  const crumbs = (dir) => [`<a href="${url.dir("")}">All files</a>`,
    ...(dir ? dir.split("/").map((n, i, all) => `<a href="${url.dir(all.slice(0, i + 1).join("/"))}">${esc(n)}</a>`) : [])].join(" ");
  const topicLink = (t) => (t ? `<a href="${url.topic(t.id)}">${esc(brief(t.name))}</a>` : "No topic yet");
  /* The topics that own most of a folder. */
  function mainTopics(dir) {
    const n = new Map(), add = (d) => { d.files.forEach((f) => n.set(f.topic, (n.get(f.topic) || 0) + 1)); d.subs.forEach((s) => add(tree.get(s))); };
    add(dir);
    const top = [...n].sort((a, b) => b[1] - a[1]);
    return top.slice(0, 2).map(([t]) => topicLink(t)).join(", ") + (top.length > 2 ? ` and ${top.length - 2} more` : "");
  }
  function showFiles(html, title) {
    document.body.dataset.view = "files";
    const el = document.createElement("div");
    el.className = "files";
    el.innerHTML = html;
    app.replaceChildren(el);
    here([["Files"]]);
    showClimbed();
    document.title = `${title} · Mountain`;
    return el;
  }
  const kindNote = (path) => { const k = kindOf(path); return k && k.id !== "core" ? esc(k.name) : ""; };
  function showDir(d) {
    const legend = d.path || !kinds.length ? "" : `<table class="kinds"><caption>Every file can be opened. Not every file is worth your time:</caption><tbody>${[...kinds].reverse().map((k) => `<tr class="${k.id}"><th scope="row">${esc(k.name)}</th><td>${k.lines}% of the lines<br>${count(k.files, "file")}</td><td>${esc(k.about)}</td></tr>`).join("")}</tbody></table>`;
    showFiles(`<p class="crumbs">${d.path ? crumbs(parentOf(d.path)) : ""}</p>
      <h1>${d.path ? esc(nameOf(d.path)) : `Every file of ${esc(PROJECT.whole)}`}</h1><p class="facts">${count(d.total, "file")}</p>${legend}
      <ul>${d.subs.map((s) => `<li><a class="path" href="${url.dir(s)}">${esc(nameOf(s))}/</a><span>${count(tree.get(s).total, "file")}</span><span>${mainTopics(tree.get(s))}</span></li>`).join("")}
      ${d.files.map((f) => `<li><a class="path" href="${url.file(f.path)}">${esc(f.name)}</a><span>${kindNote(f.path)}</span><span>${topicLink(f.topic)}</span></li>`).join("")}</ul>`, d.path || "All files");
  }
  function showTopicFiles(t) {
    const groups = [...tree.values()].map((d) => ({ d, files: d.files.filter((f) => f.topic === t) })).filter((g) => g.files.length).sort((a, b) => (a.d.path < b.d.path ? -1 : 1));
    const list = (g) => `<ul>${g.files.map((f) => `<li><a class="path" href="${url.file(f.path)}">${esc(f.name)}</a></li>`).join("")}</ul>`;
    const few = t.files <= 200;
    const el = showFiles(`<p class="crumbs"><a href="${url.area(t.territory)}">${esc(territories.get(t.territory).name)}</a> <a href="${url.topic(t.id)}">${esc(t.name)}</a></p>
      <h1>${esc(brief(t.name))}: every file</h1><p class="facts"><span>${count(t.files, "file")} in ${count(groups.length, "folder")}</span>${kinds.length ? `<span>${groups.reduce((n, g) => n + g.files.filter((f) => !kindNote(f.path)).length, 0)} of them in the core</span>` : ""}</p>
      ${groups.map((g, i) => `<details data-group="${i}"${few ? " open" : ""}><summary><span class="path">${esc(g.d.path || "Top folder")}</span> <span>${count(g.files.length, "file")}</span></summary>${few ? list(g) : ""}</details>`).join("")}`, `Files of ${t.name}`);
    if (!few) el.querySelectorAll("details").forEach((x) => x.addEventListener("toggle", () => x.insertAdjacentHTML("beforeend", list(groups[x.dataset.group])), { once: true }));
  }

  /* ══ The reader ══ */
  const LINE = 20; // px, the same as --line in styles.css
  const PLAIN = 20000; // lines; a longer piece of code gets no colours and no links
  let reader = null, shown = [];

  /* The mountain or the summit, small: where am I? */
  function miniature(x) {
    const wrap = (href, name, box, body) => `<a class="miniature" href="${href}" aria-label="${name}"><svg viewBox="${box}">${body}</svg></a>`;
    if (x && x.route) {
      const r = x.route, m = window.SCENE.summit({ camps: r.camps.map((c) => c.steps.map((id) => r.byId.get(id))), centre: 400, half: 400, bottom: 760, top: 0 });
      return wrap(url.route(r.id), "Back to the summit", "-6 -4 812 772", m.stones.map((s) => `<path class="${s.item === x ? "here" : stateOf(s.item)}" d="${s.d}"/>`).join(""));
    }
    const m = window.SCENE.mountain({ heights: columns.map((g) => g.topics.length), left: 30, width: 740, base: 520, row: 24, skirt: 30 });
    return wrap(x ? url.topic(x.topic) : "#/", "Back to the mountain", "0 0 800 522", m.slopes.map((f) => `<path class="slope" d="${f.d}"/>`).join("") + columns.map((g, c) => g.topics.map((t, k) =>
      `<path class="${x && t.id === x.topic ? "here" : part(t) === 1 ? "solid" : part(t) > 0 ? "begun" : "open"}" d="${m.stones[c][k].d}"/>`).join("")).join(""));
  }

  function rail(first) {
    const item = (x, label) => `<li class="${done.has(x.key) ? "done" : ""}"><a href="${itemUrl(x)}" ${x === first ? 'aria-current="true"' : ""}>${label}</a></li>`;
    // Only the camp or the part the reader is in lies open; the others show how far they are.
    const group = (name, list, label) => `<details${list.includes(first) ? " open" : ""}><summary><span>${esc(name)}</span><small>${solid(list)}/${list.length}</small></summary><ul>${list.map((x) => item(x, label(x))).join("")}</ul></details>`;
    if (first.route) {
      const r = first.route;
      return `${miniature(first)}<h2><a href="${url.route(r.id)}">${esc(r.title)}</a></h2>
        ${r.camps.map((c) => group(c.name, c.steps.map((id) => r.byId.get(id)), (x) => esc(x.title))).join("")}`;
    }
    if (first.file) {
      const path = DATA.files[first.f].p, at = inTree(path), t = at && at.topic;
      return `${miniature(t && { topic: t.id })}<p class="crumbs">${at ? crumbs(parentOf(path)) : ""}</p><h2 class="path">${esc(at ? nameOf(path) : path)}</h2>
        ${at ? `<p class="belongs">${t ? `Topic: <a href="${url.topic(t.id)}">${esc(t.name)}</a>` : "No topic yet"}</p>` : ""}${kindOf(path) ? `<p class="belongs">${esc(kindOf(path).name)}. ${esc(kindOf(path).about)}</p>` : ""}<div class="outline" id="outline"></div>`;
    }
    const t = topics.get(first.topic);
    return `${miniature(first)}<h2><a href="${url.topic(t.id)}">${esc(t.name)}</a></h2>
      ${t.parts.map((p) => group(p.name, p.pieces, (x) => `<code>${codeName(x.name)}</code>`)).join("")}`;
  }

  /* Names of functions and types in a file. C: found by the "{" that starts a body in the first column. */
  const TYPE = /^\s*(?:(?:export|default|public|protected|private|internal|abstract|final|static|sealed|open|data|inner|inline|value|enum|annotation|companion|pub(?:\([^)]*\))?|case|async|unsafe|typedef|template\s*<[^>]*>)\s+)*(?:class|interface|@interface|enum|record|object|struct|union|trait|impl|type|protocol)\s+(?:class\s+)?(?:[A-Z_]+\s+)?([A-Za-z_]\w*)(?!.*;\s*$)/;
  const MEMBER = {
    java: /^ {4}(?:@\w+(?:\([^)]*\))?\s+)*(?:[\w<>\[\],.?&@]+\s+)+(\w+)\s*\((?!.*;\s*$)/, cs: /^\s{4,8}(?:[\w<>\[\],.?]+\s+)+(\w+)\s*\((?!.*;\s*$)/,
    kt: /^\s{0,4}(?:(?:@\w+(?:\([^)]*\))?|\w+)\s+)*fun\s+(?:<[^>]*>\s*)?(?:[\w<>?]+\.)?(\w+)\s*\(/, py: /^\s*(?:async\s+)?def\s+(\w+)/,
    go: /^func\s+(?:\([^)]*\)\s*)?(\w+)/, rs: /^\s*(?:\w+(?:\([^)]*\))?\s+)*fn\s+(\w+)/,
    js: /^(?:(?:export|default|async)\s+)*function\*?\s+(\w+)|^(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\(|^ {2,4}(?:(?:public|private|protected|static|async|get|set|readonly)\s+)*(?!if|for|while|switch|return|catch)(\w+)\s*\([^;]*\{\s*$/,
  };
  const LANG = { kts: "kt", ts: "js", tsx: "js", jsx: "js", mjs: "js", cjs: "js", pyi: "py", scala: "kt", aidl: "java" };
  const ext = (path) => { const e = path.split(".").pop(); return LANG[e] || e; };
  function outline(text, path) {
    const lines = text.split("\n"), out = [], member = MEMBER[ext(path)], c = !member;
    lines.forEach((l, i) => {
      let m = !c || /\.(h|hpp|hh|cc|cpp|cxx)$/.test(path) ? l.match(TYPE) : null;
      if (c && !m) m = l.match(/^(?:typedef\s+)?(?:static\s+|const\s+)*(?:struct|union|enum)\s+(\w+)[^;()]*\{/);
      if (!c && !m) m = l.match(member);
      if (m) return out.push([m[1] || m[2] || m[3], i + 1]);
      if (!c || l[0] !== "{" && !/^\S.*\)[^;(]*\{\s*$/.test(l)) return;
      for (let k = l[0] === "{" ? i - 1 : i; k >= Math.max(0, i - 12); k--) {
        if (/^[A-Za-z_]/.test(lines[k]) && (m = lines[k].match(/((?:\w+::~?)*\w+)\s*\(([^,)]*)/))) {
          return out.push([/^(COMPAT_)?SYSCALL_DEFINE/.test(m[1]) ? `sys_${m[2].trim()}` : m[1], k + 1]);
        }
        if (/^[};]/.test(lines[k])) return;
      }
    });
    return out;
  }

  const listed = (names, label, max = 6) => {
    if (!names.length) return "";
    const row = (n) => `<li><b class="ref" role="link" tabindex="0" data-ref="${n}"><code>${codeName(n)}</code></b><span>${esc(pieces.get(n).about || "")}</span></li>`;
    return `<h3>${label}</h3><ul class="names">${names.slice(0, max).map(row).join("")}</ul>
      ${names.length > max ? `<details><summary>${names.length - max} more</summary><ul class="names">${names.slice(max).map(row).join("")}</ul></details>` : ""}`;
  };

  /* Which piece does a name in the code of file f mean? page.py decides the same way. */
  const linkIn = (f, own) => (word, before, after) => {
    let x = pieces.get(word);
    if (x) {
      // `struct file` names the record; a plain `file` is only a variable, and `x->file` a field.
      const named = /\b(struct|union|enum)\s+$/.test(before);
      if (x.record ? !named : /(->|\.)\s*$/.test(before)) x = null;
      // In Python a small name alone is mostly a variable.
      if (/\.py$/.test(DATA.files[f].p) && word === word.toLowerCase() && after[0] !== "(" && !before.endsWith("@")) x = null;
    } else if (methods.has(word) && /^\s*[(<{]/.test(after)) {
      const m = before.match(/(\w+)(?:\(\))?\s*(?:\?\.|!!\.|::|->|\.)\s*$/), on = m && m[1].replace(/^(m|s|get|obtain)(?=[A-Z])/, "").toLowerCase();
      const list = methods.get(word);
      x = list.find((y) => y.owner === on) || list.find((y) => y.f === f && (!on || on === "this" || on === "self")) || list.find((y) => y.sole);
    }
    return x && x.name !== own ? x.name : null;
  };

  function codeHtml(text, from, to, f, own) {
    const part = text.split("\n").slice(from - 1, to);
    // Generated headers can have 200,000 lines. Colouring those would stop the browser.
    const html = part.length > PLAIN ? part.map(esc) : window.highlight(part.join("\n"), linkIn(f, own), ext(DATA.files[f].p));
    let gutter = "";
    for (let i = from; i <= to; i++) gutter += `${i}\n`;
    return `<pre class="gutter" aria-hidden="true">${gutter}</pre><pre class="lines">${html.join("\n")}\n</pre>`;
  }

  function neighbours(x) {
    const list = x.route ? x.route.order : topics.get(x.topic).pieces;
    const i = list.indexOf(x);
    return { prev: list[i - 1], next: list[i + 1], i, n: list.length };
  }

  function pane(x, depth) {
    const el = document.createElement("article");
    el.className = x.file ? "pane file" : "pane";
    el.dataset.depth = depth;
    const file = DATA.files[x.f], t = x.topic && topics.get(x.topic);
    const { prev, next, i, n } = x.file ? {} : neighbours(x);
    const following = x.next || [];
    el.innerHTML = `
      <header>
        <div class="where"><span class="path">${esc(file.p)}</span>
          ${PROJECT.blob ? `<a class="quiet" href="${esc(PROJECT.blob + inUrl(file.p))}#L${x.file ? x.line || 1 : `${x.a}-L${x.b}`}" target="_blank" rel="noopener noreferrer">On GitHub</a>` : ""}
          ${depth ? `<button class="quiet" type="button" data-close aria-label="Close this code">Close</button>` : ""}</div>
        ${x.file ? "" : `<h1 class="${x.route ? "" : "mono"}">${esc(x.title)}</h1>`}
        ${x.about && !(x.route && !depth) ? `<p class="plain">${esc(x.about)}</p>` : ""}
        <p class="facts">
          ${t && (depth || x.route) ? `<a href="${url.topic(t.id)}">${esc(t.name)}</a>` : ""}
          ${x.used ? `<span>${count(x.used, "file")} in ${esc(PROJECT.whole)} ${x.used === 1 ? "mentions" : "mention"} it</span>` : ""}
          ${x.role ? `<span>${esc(ROLES[x.role])}</span>` : ""}
          ${x.file ? `<span data-lines>${file.n === undefined ? "" : count(file.n, "line")}</span>` : x.full ? `<span>The first ${x.b - x.a + 1} of ${count(x.full, "line")}</span>` : `<span>${count(x.b - x.a + 1, "line")}</span>`}
        </p>
      </header>
      ${x.file ? "" : `<div class="tools" role="group" aria-label="What to show">
        <button type="button" data-show="piece" aria-pressed="true">This piece</button>
        ${x.doc ? '<button type="button" data-show="doc" aria-pressed="false">With the authors\' comment</button>' : ""}
        <button type="button" data-show="file" aria-pressed="false">Whole file</button>
      </div>`}
      <div class="code" tabindex="0" aria-label="Source code"><p class="loading">Loading the code</p></div>
      ${x.file ? "" : `
      ${(x.context || []).length ? `<details class="context"><summary>Code you need beside it (${x.context.length})</summary>${x.context.map((c, k) => `<p class="path">${esc(DATA.files[c.f].p)}</p><div class="code small" data-context="${k}"></div>`).join("")}</details>` : ""}
      <section class="after">
        ${following.length ? `<h3>Where it goes from here</h3><ul class="names">${following.map((l) => {
          const s = x.route.byId.get(l.to);
          return `<li><span>It ${esc(VIA[l.via] || "leads to")}</span> <a href="${url.step(s)}">${esc(s.title)}</a></li>`;
        }).join("")}</ul>` : ""}
        ${listed(x.refs, "Names in this code that you can open")}
        ${listed(x.usedBy || [], "Where it is used")}
      </section>
      ${depth ? "" : `<footer>
        <span>Piece ${i + 1} of ${n}</span>
        <nav aria-label="Pieces">${prev ? `<a href="${itemUrl(prev)}" rel="prev">Back</a>` : ""}${next ? `<a href="${itemUrl(next)}" rel="next">Next: ${esc(next.title)}</a>` : `<a href="${x.route ? url.route(x.route.id) : url.topic(x.topic)}">Back to the mountain</a>`}</nav>
      </footer>`}`}`;

    const code = el.querySelector(".code");
    const draw = (mode) => source(x.f).then((text) => {
      const whole = mode === "file" || !!x.file;
      if (text.includes("\0")) { code.innerHTML = '<p class="loading">This file is not text, so there is nothing to read here.</p>'; return; }
      if (file.n === undefined) {
        file.n = text.split("\n").length - (text.endsWith("\n") || !text ? 1 : 0);
        el.querySelector("[data-lines]").textContent = count(file.n, "line");
      }
      const from = whole ? 1 : mode === "doc" ? x.doc : x.a, to = whole ? file.n : x.b;
      code.innerHTML = codeHtml(text, from, to, x.f, x.name);
      code.classList.toggle("whole", whole);
      if (!whole) return;
      const line = x.file ? x.line : x.a, last = x.file ? x.line : x.b;
      if (line) {
        code.insertAdjacentHTML("afterbegin", `<div class="band" style="top:${(line - 1) * LINE}px;height:${(last - line + 1) * LINE}px"></div>`);
        code.scrollTop = Math.max(0, (line - 3) * LINE);
      }
      const box = $("outline");
      if (x.file && box) {
        const names = outline(text, file.p);
        box.innerHTML = `<h3>${count(names.length, "function and type", "functions and types")}</h3><ul>${names.map(([n2, l]) => `<li><a href="${url.file(file.p, l)}"><code>${esc(n2)}</code></a></li>`).join("")}</ul>`;
      }
    }).catch((e) => { code.innerHTML = `<p class="loading">${esc(e.message)}.</p>`; });
    draw("piece");
    const ctx = el.querySelector("details.context");
    if (ctx) ctx.addEventListener("toggle", () => x.context.forEach((c, k) => source(c.f).then((text) => {
      ctx.querySelector(`[data-context="${k}"]`).innerHTML = codeHtml(text, c.a, c.b, c.f);
    })), { once: true });

    el.addEventListener("click", (e) => {
      const show = e.target.closest("[data-show]");
      if (show) {
        el.querySelectorAll("[data-show]").forEach((b) => b.setAttribute("aria-pressed", b === show));
        draw(show.dataset.show);
      } else if (e.target.closest("[data-close]")) {
        location.hash = address(shown.slice(0, depth));
      }
    });
    return el;
  }

  /* Where the reader explains the piece. A piece counts when the reader says so; nothing is sent anywhere. */
  function desk(x) {
    const el = document.createElement("section");
    el.className = "desk";
    el.setAttribute("aria-label", "Your explanation");
    const { next } = neighbours(x), list = x.route ? x.route.order : topics.get(x.topic).pieces, home = x.route ? url.route(x.route.id) : url.topic(x.topic);
    const draw = () => {
      const on = done.has(x.key), n = solid(list);
      el.innerHTML = `${on ? `<h2 class="solid-now">This stone is solid now</h2><p>${n === list.length ? (x.route ? "It was the last one: you reached the summit." : "You know every piece of this topic.") : `${n} of ${list.length} pieces ${x.route ? "on this climb" : "of this topic"} are understood.`}</p>
          <p class="go">${next ? `<a class="button" href="${itemUrl(next)}">Next: ${esc(next.title)}</a>` : ""}<a href="${home}">${x.route ? "Back to the summit" : "Back to the topic"}</a></p>` : ""}
        <h2><label for="own">In your own words</label></h2>
        <p>${x.route ? esc(x.about) : "What does it do, and why is it needed?"}</p>
        <textarea id="own" rows="${on ? 7 : 11}">${esc(note.get(x))}</textarea>
        <p class="saved" role="status">Your words stay in this browser.</p>
        <button class="${on ? "quiet" : "button"}" type="button" data-done>${on ? "I need to look at this again" : "I understand this"}</button>`;
      const input = el.querySelector("textarea");
      input.addEventListener("input", () => { note.set(x, input.value); el.querySelector(".saved").textContent = "Saved in this browser."; });
    };
    el.addEventListener("click", (e) => {
      if (!e.target.closest("[data-done]")) return;
      done.has(x.key) ? done.delete(x.key) : done.add(x.key);
      store.set(DONE, [...done]);
      draw();
      const box = reader.querySelector(".rail"), at = box.scrollTop;
      box.innerHTML = rail(x);
      box.scrollTop = at;
      showClimbed();
    });
    draw();
    return el;
  }

  const address = (list) => [list[0].file ? url.file(DATA.files[list[0].f].p, list[0].line) : itemUrl(list[0]), ...list.slice(1).map((x) => x.name)].join(list[0].file ? "+" : "/");

  function showReader(list) {
    document.body.dataset.view = "reader";
    if (!reader || !reader.isConnected) {
      reader = document.createElement("div");
      reader.className = "reader";
      reader.innerHTML = '<nav class="rail" aria-label="Where you are"></nav><div class="panes"></div>';
      app.replaceChildren(reader);
      shown = [];
    }
    const panes = reader.querySelector(".panes"), railBox = reader.querySelector(".rail");
    if (shown[0] !== list[0]) {
      const keep = shown[0] && shown[0].topic === list[0].topic && shown[0].route === list[0].route ? railBox.scrollTop : 0;
      railBox.innerHTML = rail(list[0]);
      railBox.scrollTop = keep;
      const cur = railBox.querySelector('[aria-current="true"]');
      if (cur) cur.scrollIntoView({ block: "nearest" });
    }
    let same = 0;
    while (same < list.length && shown[same] === list[same]) same++;
    // One piece alone has the writing desk beside it. With more code open, the code gets the room.
    const old = reader.querySelector(".desk"), alone = list.length === 1 && !list[0].file;
    if (old && (!alone || shown[0] !== list[0])) old.remove();
    if (alone && !reader.querySelector(".desk")) reader.append(desk(list[0]));
    reader.classList.toggle("with-desk", alone);
    while (panes.children.length > same) panes.lastElementChild.remove();
    list.slice(same).forEach((x, i) => panes.append(pane(x, same + i)));
    shown = list;
    showClimbed();
    const last = panes.lastElementChild;
    if (list.length > 1) last.scrollIntoView({ inline: "end", block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    else panes.scrollLeft = 0;
    const f = list[0];
    here(f.file ? [["Files", PROJECT.files ? url.dir("") : null], [nameOf(DATA.files[f.f].p)]] : [f.route ? [f.route.title, url.route(f.route.id)] : [brief(topics.get(f.topic).name), url.topic(f.topic)], [f.title]]);
    document.title = `${list[list.length - 1].title || DATA.files[list[0].f].p} · Mountain`;
  }

  /* Clicking a name opens its code beside the code you came from. */
  function follow(ref) {
    const from = +ref.closest(".pane").dataset.depth, name = ref.dataset.ref;
    const seen = shown.findIndex((x) => x.name === name);
    location.hash = address(seen >= 0 ? shown.slice(0, seen + 1) : [...shown.slice(0, from + 1), pieces.get(name)]);
  }
  document.addEventListener("click", (e) => { const r = e.target.closest(".ref"); if (r) { hidePeek(); follow(r); } });

  /* ── A short explanation when pointing at a name ── */
  const peek = $("peek");
  const hidePeek = () => { peek.hidden = true; };
  function showPeek(ref) {
    const x = pieces.get(ref.dataset.ref);
    if (!x || ref.closest(".names")) return hidePeek();
    peek.innerHTML = `<code>${esc(x.name)}</code><p>${esc(x.about || "One of the main objects of this topic.")}</p><small>${esc(topics.get(x.topic).name)}</small>`;
    peek.hidden = false;
    const r = ref.getBoundingClientRect(), p = peek.getBoundingClientRect();
    peek.style.left = `${Math.max(8, Math.min(innerWidth - p.width - 8, r.left))}px`;
    peek.style.top = `${r.top - p.height - 8 < 8 ? r.bottom + 8 : r.top - p.height - 8}px`;
  }
  document.addEventListener("mouseover", (e) => { const r = e.target.closest(".ref"); r ? showPeek(r) : hidePeek(); });
  document.addEventListener("focusin", (e) => { const r = e.target.closest(".ref"); r ? showPeek(r) : hidePeek(); });
  document.addEventListener("scroll", hidePeek, true);

  /* ── Find ── */
  const palette = $("palette"), query = $("query"), hits = $("hits");
  const index = [
    ...DATA.territories.map((g) => ({ kind: `Part of ${PROJECT.whole}`, name: g.name, about: g.test, href: url.area(g.id), w: 3 })),
    ...DATA.topics.map((t) => ({ kind: "Topic", name: t.name, about: t.question, href: url.topic(t.id), w: 2 })),
    ...DATA.routes.map((r) => ({ kind: "Route", name: r.title, about: r.question, href: url.route(r.id), w: 1 })),
    ...[...ways.values()].map((w) => ({ kind: "Route, not built yet", name: w.question, about: w.start ? `From: ${w.start}. To: ${w.stop}.` : "", href: url.way(w.id), w: 0.5 })),
    ...[...pieces.values()].map((x) => ({ kind: topics.get(x.topic).name, name: x.name, about: x.about || "", href: url.piece(x), w: 1, code: true })),
    ...DATA.files.map((f) => ({ kind: "File", name: f.p, about: count(f.n, "line"), href: url.file(f.p), w: 0, code: true })),
  ].map((x) => ({ ...x, low: x.name.toLowerCase(), text: `${x.name} ${x.about}`.toLowerCase() }));
  let everyFile = null;
  function findFiles(words) {
    if (!tree) return [];
    everyFile = everyFile || [...tree.values()].flatMap((d) => d.files.map((f) => ({ f, low: f.path.toLowerCase(), base: f.name.toLowerCase() })));
    const q = words.join(" ");
    if (q.length < 2) return [];
    return everyFile.filter((x) => words.every((w) => x.low.includes(w)))
      .map(({ f, low, base }) => ({ x: f, s: (base === q || low === q ? 20 : base.startsWith(q) ? 10 : low.includes(q) ? 6 : 0) - low.length / 100 }))
      .sort((a, b) => b.s - a.s).slice(0, 40)
      .map(({ x, s }) => ({ s, x: { kind: "File", name: x.path, about: x.topic ? x.topic.name : "", href: url.file(x.path), code: true } }));
  }
  function search() {
    const words = query.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const found = !words.length ? index.filter((x) => x.w === 3) : index
      .map((x) => {
        if (tree && x.kind === "File" || !words.every((w) => x.text.includes(w))) return null;
        const q = words.join(" ");
        return { x, s: x.w + (x.low === q ? 20 : x.low.startsWith(q) ? 10 : x.low.includes(q) ? 6 : 0) - x.low.length / 100 };
      }).filter(Boolean).concat(findFiles(words)).sort((a, b) => b.s - a.s).map((h) => h.x);
    hits.innerHTML = found.slice(0, 40).map((x, i) => `<a href="${esc(x.href)}" class="${i ? "" : "at"}"><span class="${x.code ? "mono" : ""}">${esc(x.name)}</span><small>${esc(x.kind)}</small><p>${esc(x.about)}</p></a>`).join("")
      || '<p class="none">Nothing matches. Try a function name, such as ' + esc(PROJECT.example) + ', or a word such as memory.</p>';
  }
  const openPalette = () => {
    if (palette.open) return;
    palette.showModal(); query.value = ""; search(); query.focus();
    if (PROJECT.files && !tree) loadTree().then(search, () => {}); // without the list, the files of the map can still be found
  };
  $("find").addEventListener("click", openPalette);
  query.addEventListener("input", search);
  palette.addEventListener("click", (e) => { if (e.target === palette || e.target.closest("a")) palette.close(); });
  palette.addEventListener("keydown", (e) => {
    const at = hits.querySelector(".at");
    if (e.key === "Enter" && at) { e.preventDefault(); location.hash = at.getAttribute("href"); palette.close(); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" || !at) return;
    e.preventDefault();
    const to = e.key === "ArrowDown" ? at.nextElementSibling : at.previousElementSibling;
    if (to) { at.classList.remove("at"); to.classList.add("at"); to.scrollIntoView({ block: "nearest" }); }
  });

  /* ── Moving around ── */
  const view = { area: null, topic: null, list: false, way: null }; // at most one of area, list and way
  const go = (area, topic, more) => { Object.assign(view, { area: area || null, topic: topic || null, list: false, way: null }, more); showMountain(); };
  function navigate() {
    hidePeek();
    const hash = decodeURIComponent(location.hash.replace(/^#\/?/, "")).replace(/^m\//, "r/"); // m/ was the old address of a route
    const [kind, id, ...rest] = hash.split("/");
    if (kind === "on" && PROJECT.machine) return showMachine([id, ...rest]);
    if (machine && machine.el.isConnected) machine.leave();
    const chain = (names) => names.map((n) => pieces.get(n)).filter(Boolean);
    if (PROJECT.range && (kind === "range" || !location.hash)) return showRange();
    if (kind === "a" && territories.has(id)) return go(territories.get(id));
    if (kind === "t" && topics.has(id)) {
      const t = topics.get(id), first = t.pieces.find((x) => x.name === rest[0]);
      if (first) return showReader([first, ...chain(rest.slice(1))]);
      return go(territories.get(t.territory), t);
    }
    if (kind === "w" && routes.has(id)) return showSummit((trail = routes.get(id))); // it has been built since the link was made
    if (kind === "w" && ways.size) return ways.has(id) ? go(null, null, { way: ways.get(id) }) : go(null, null, { list: true });
    if (kind === "r" && routes.has(id)) {
      const r = routes.get(id), step = r.byId.get(rest[0]);
      if (step) return showReader([step, ...chain(rest.slice(1))]);
      trail = r;
      return showSummit(r);
    }
    if (PROJECT.files && !tree && /^[fdl]$/.test(kind)) {
      loadTree().then(navigate, (e) => showFiles(`<h1>The list of files did not load</h1><p>${esc(e.message)}. Run <code>${esc(PROJECT.rebuild)}</code> again.</p>`, "Files"));
      return;
    }
    if (kind === "d" && tree && tree.has(hash.slice(2))) return showDir(tree.get(hash.slice(2)));
    if (kind === "l" && tree && topics.has(id)) return showTopicFiles(topics.get(id));
    if (kind === "f") {
      // Split before decoding: a file name may contain + or @ itself.
      const [where, ...more] = location.hash.replace(/^#\/?f\//, "").split("+").map((p) => p.split("@").map(decodeURIComponent)).map((p, i) => (i ? p.join("@") : p));
      const [path, line] = where, f = fileIndex(path);
      if (f >= 0) return showReader([fileItem(f, +line || null), ...chain(more)]);
    }
    go();
  }
  const fileItems = {};
  function fileItem(f, line) {
    const k = `${f}@${line}`;
    return (fileItems[k] = fileItems[k] || { file: true, f, line, refs: [], title: DATA.files[f].p.split("/").pop() });
  }

  document.addEventListener("keydown", (e) => {
    if (e.target.classList && e.target.classList.contains("ref") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return follow(e.target); }
    if (palette.open || /^(TEXTAREA|INPUT)$/.test(e.target.tagName)) return;
    if (e.key === "/" || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); return openPalette(); }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (document.body.dataset.view === "reader") {
        const x = shown[0];
        location.hash = shown.length > 1 ? address(shown.slice(0, -1)) : x.route ? url.route(x.route.id) : x.file ? (tree ? url.dir(parentOf(DATA.files[x.f].p)) : "#/") : url.topic(x.topic);
      } else if (document.body.dataset.view === "machine") {
        if (!(machine.back && machine.back()) && location.hash !== "#/on") location.hash = "#/on";
      } else if (document.body.dataset.view !== "range") location.hash = "#/";
    }
    if (document.body.dataset.view === "reader" && !shown[0].file && !(e.target.closest && e.target.closest(".code"))) {
      const { prev, next } = neighbours(shown[0]);
      if (e.key === "ArrowRight" && next) location.hash = itemUrl(next);
      if (e.key === "ArrowLeft" && prev) location.hash = itemUrl(prev);
    }
  });

  $("theme").addEventListener("click", () => {
    const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    theme = dark ? "light" : "dark";
    store.set("mountain:theme", theme);
    showTheme();
  });

  if (PROJECT.lang) document.documentElement.lang = PROJECT.lang;
  $("source").textContent = PROJECT.version;
  // What a reader must know on every page: who made this, and whose code it shows.
  $("notice").hidden = !(PROJECT.notice || []).length;
  $("notice").innerHTML = (PROJECT.notice || []).map((x) => `<span>${esc(x.text)}${x.file ? ` <a href="${url.file(x.file)}">${esc(x.name)}</a>` : ""}</span>`).join("");
  // The names on the stones are measured, so measure again once the fonts are here.
  if (document.fonts) document.fonts.load(`500 ${FONT}`).then(() => { if (mountain && mountain.isConnected) { drawMountain(); refreshMountain(); trace(null, true); } });
  window.addEventListener("hashchange", navigate);
  showClimbed();
  navigate();
})();
