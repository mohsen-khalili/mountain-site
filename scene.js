/* Draws the rock: a mountain of topics, a summit of code pieces, and the hills behind them.
   It only computes shapes from numbers. app.js decides what they mean, styles.css how they look.
   The same seed always gives the same rock, so a mountain keeps its face between visits. */
window.SCENE = (function () {
  "use strict";
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const at = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const line = (points) => `M${points.map(at).join("L")}`;
  const shape = (points) => `${line(points)}Z`;
  const mix = (a, b, t) => a + (b - a) * t;
  const middle = (points) => [0, 1].map((k) => points.reduce((n, p) => n + p[k], 0) / points.length);

  /* Triangles around one point. v: how dark each one is, in percent. */
  const fan = (centre, points, v, r, closed, spread = 9) => {
    const out = [];
    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const pair = [points[i], points[(i + 1) % points.length]];
      out.push({ d: shape([centre, ...pair]), v: Math.max(0, Math.min(100, v + (r() - 0.5) * 2 * spread)), top: Math.min(pair[0][1], pair[1][1]) });
    }
    return out;
  };

  /* A mountain of columns. heights: stones per column, highest in the middle; box: where it stands. */
  function mountain({ heights, left, width, base, row, seed = 7, skirt = 60 }) {
    const r = random(seed), n = heights.length, col = width / n;
    const h = (b) => heights[b] || 0;
    const corner = []; // corner[b][k]: the corner on seam b, k stones up
    for (let b = 0; b <= n; b++) {
      corner.push([]);
      for (let k = 0; k <= Math.max(h(b - 1), h(b)); k++) {
        corner[b].push([left + b * col + (k ? (r() - 0.5) * Math.min(14, col * 0.12) : 0), base - k * row + (k ? (r() - 0.5) * row * 0.24 : 0)]);
      }
    }
    const tall = Math.max(...heights), peak = heights.indexOf(tall);
    const dark = (v) => Math.max(0, Math.min(100, v)), tint = heights.map(() => (r() - 0.5) * 22); // no two columns look the same
    const stones = heights.map((count, c) => Array.from({ length: count }, (_, k) => {
      const points = [corner[c][k], corner[c][k + 1], corner[c + 1][k + 1], corner[c + 1][k]], v = 80 + tint[c] - (k / tall) * 74;
      return { points, d: shape(points), x: left + c * col, col, facets: [{ d: shape(points.slice(0, 3)), v: dark(v + r() * 9) }, { d: shape([points[0], points[2], points[3]]), v: dark(v + r() * 9 + 9) }] };
    }));
    // The slopes: over every column that is lower than its neighbour towards the peak.
    const curves = [];
    const curve = (from, to) => {
      const steps = Math.max(3, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 26));
      return Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps, up = Math.sin((t * Math.PI) / 2), rough = i && i < steps ? 1 : 0;
        return [mix(from[0], to[0], t) + rough * (r() - 0.5) * 5, mix(from[1], to[1], up * 0.62 + t * 0.38) + rough * (r() - 0.5) * 5];
      });
    };
    const top = (b, c) => corner[b][h(c)];
    const slope = (from, to, inner, c) => { const p = curve(from, to); curves.push({ c, p }); return fan(inner, p, 40, r, false, 24); };
    const slopes = [
      ...slope([left - skirt, base], top(0, 0), corner[0][0], -1),
      ...slope([left + width + skirt, base], top(n, n - 1), corner[n][0], n),
    ];
    for (let c = 0; c < peak; c++) if (h(c) < h(c + 1)) slopes.push(...slope(top(c, c), top(c + 1, c + 1), top(c + 1, c), c));
    for (let c = n - 1; c > peak; c--) if (h(c) < h(c - 1)) slopes.push(...slope(top(c + 1, c), top(c, c - 1), top(c, c), c));
    // The snow cap stands on every column of the greatest height.
    const last = heights.lastIndexOf(tall), a = top(peak, peak), z = top(last + 1, last), apex = [mix(a[0], z[0], 0.62), Math.min(a[1], z[1]) - Math.min(row * 2.1, 74)];
    const capMiddle = [mix(a[0], z[0], 0.48), Math.max(a[1], z[1])];
    const cap = [[a, [mix(a[0], apex[0], 0.5), mix(a[1], apex[1], 0.46)], apex], [apex, [mix(z[0], apex[0], 0.42), mix(z[1], apex[1], 0.5)], z]]
      .flatMap((p, i) => fan(capMiddle, p, i ? 16 : 4, r, false, 5)).map((f) => ({ ...f, snow: true }));
    const snowLine = base - tall * row * 0.74;
    slopes.forEach((f) => { f.snow = f.top < snowLine; if (f.snow) f.v = f.v > 46 ? 22 : 5; });
    const seams = corner.slice(1, -1).map((p, i) => line(p.slice(0, Math.min(h(i), h(i + 1)) + 1))).join("");
    /* The height of the rock over the middle of a column, for a flag. */
    const surface = (c, t = 0.5) => {
      const own = curves.find((x) => x.c === c), x = left + (c + t) * col;
      if (!own) return [x, h(c) === tall ? mix(a[1], z[1], 0.5) : mix(top(c, c)[1], top(c + 1, c)[1], t)];
      const p = [...own.p].sort((q, w) => q[0] - w[0]), i = Math.max(1, p.findIndex((q) => q[0] >= x));
      return [x, mix(p[i - 1][1], p[i][1], (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1))];
    };
    return { corner, heights, stones, slopes: [...slopes, ...cap], seams, surface, apex, col };
  }

  /* The way between stones, along the seams: it never crosses a stone that is not on the route.
     stops: [{ c, k }]. Gives the line and the corner where each stop is reached. */
  function way(m, stops) {
    const id = (b, k) => b * 1000 + k, point = (v) => m.corner[Math.floor(v / 1000)][v % 1000];
    const has = (b, k) => m.corner[b] && m.corner[b][k];
    const next = (v) => {
      const b = Math.floor(v / 1000), k = v % 1000, out = [];
      if (has(b, k + 1)) out.push(id(b, k + 1));
      if (k && has(b, k - 1)) out.push(id(b, k - 1));
      if (b < m.heights.length && k <= m.heights[b]) out.push(id(b + 1, k));
      if (b && k <= m.heights[b - 1]) out.push(id(b - 1, k));
      return out;
    };
    const corners = (s) => [id(s.c, s.k), id(s.c, s.k + 1), id(s.c + 1, s.k + 1), id(s.c + 1, s.k)];
    const walk = (from, goals) => {
      const cost = new Map(from.map((v) => [v, 0])), back = new Map(), open = new Set(from);
      while (open.size) {
        const v = [...open].reduce((x, y) => (cost.get(y) < cost.get(x) ? y : x));
        open.delete(v);
        if (goals.includes(v)) { const path = [v]; while (back.has(path[0])) path.unshift(back.get(path[0])); return path; }
        next(v).forEach((w) => {
          const p = point(v), q = point(w), c = cost.get(v) + Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (c < (cost.get(w) ?? Infinity)) { cost.set(w, c); back.set(w, v); open.add(w); }
        });
      }
      return [from[0]];
    };
    if (!stops.length) return { d: "", reached: [] };
    let path = stops.length > 1 ? walk(corners(stops[0]), corners(stops[1])) : [corners(stops[0])[1]];
    const reached = [path[0]], all = [path[0]];
    stops.slice(1).forEach((s, i) => {
      if (i) path = walk([reached[reached.length - 1]], corners(s));
      all.push(...path.slice(1));
      reached.push(path[path.length - 1]);
    });
    return { d: all.length > 1 ? line(all.map(point)) : "", reached: reached.map((v) => ({ v, p: point(v) })) };
  }

  /* A summit: one stone for each piece, camps from the foot to the top, the way up winding from side to side. */
  function summit({ camps, centre, half, bottom, top, stone = 118, seed = 11 }) {
    const r = random(seed);
    // How many rows are needed when every row must leave its stones wide enough to read?
    const layout = (total) => {
      const rows = [];
      camps.forEach((c, i) => {
        let left = c.slice();
        while (left.length) {
          const wide = 2 * half * Math.max(0.12, 1 - (rows.length + 0.6) / total), most = Math.max(1, Math.floor(wide / stone));
          const need = Math.ceil(left.length / most), take = Math.ceil(left.length / need);
          rows.push({ camp: i, items: left.splice(0, take) });
          if (rows.length > 60) return rows;
        }
      });
      return rows;
    };
    let total = camps.length, rows = layout(total);
    while (rows.length > total && total < 40) rows = layout(++total);
    const n = rows.length, unit = (bottom - top) / (n + 0.45), edgeY = (k) => (k >= n ? top : bottom - k * unit);
    const side = (y) => half * Math.pow(Math.max(0, (y - top) / (bottom - top)), 0.94);
    const bump = new Map();
    const rough = (k, x) => { // the same uneven edge for the stones below and above it
      const i = Math.floor(x / 48), key = (j) => { const q = `${k}/${j}`; if (!bump.has(q)) bump.set(q, (r() - 0.5) * 7); return bump.get(q); };
      return mix(key(i), key(i + 1), x / 48 - i);
    };
    const edge = (k, x) => [x, edgeY(k) + (k >= n ? 0 : rough(k, x))];
    const along = (k, x0, x1) => { const steps = Math.max(1, Math.round(Math.abs(x1 - x0) / 44)); return Array.from({ length: steps + 1 }, (_, i) => edge(k, mix(x0, x1, i / steps))); };
    const stones = [];
    rows.forEach((row, k) => {
      const count = row.items.length, y0 = edgeY(k), y1 = edgeY(k + 1), s0 = side(y0), s1 = side(y1);
      const cuts = Array.from({ length: count + 1 }, (_, i) => {
        const a = edge(k, centre - s0 + (2 * s0 * i) / count), z = edge(k + 1, centre - s1 + (2 * s1 * i) / count);
        return [a, ...[0.3, 0.64].map((t) => [mix(a[0], z[0], t) + (r() - 0.5) * 11, mix(a[1], z[1], t)]), z];
      });
      const placed = row.items.map((item, i) => {
        const slot = k % 2 ? count - 1 - i : i, a = cuts[slot], z = cuts[slot + 1];
        const points = [...a, ...along(k + 1, a[3][0], z[3][0]).slice(1), ...[...z].reverse().slice(1), ...along(k, z[0][0], a[0][0]).slice(1, -1)];
        const x = (a[1][0] + a[2][0] + z[1][0] + z[2][0]) / 4 - (k === n - 1 ? 2 : 0), low = mix(y0, y1, 0.24);
        return { item, camp: row.camp, row: k, points, d: shape(points), x, y: mix(y0, y1, k === n - 1 ? 0.45 : 0.56), wide: z[2][0] - a[2][0] - (k === n - 1 ? 14 : 34 + 24 * ((k > 0 && !i) + (i === count - 1))), high: y0 - y1, dot: [x, low], facets: fan([x + (r() - 0.5) * 30, mix(y0, y1, 0.5)], points, 50, r, true, 38) };
      });
      stones.push(...placed);
    });
    let d = "";
    stones.forEach((s, i) => {
      if (!i) { d = `M${at([centre - half - 40, bottom + 6])}L${at(s.dot)}`; return; }
      const p = stones[i - 1];
      if (p.row === s.row) { d += `L${at(s.dot)}`; return; }
      // The turn runs just inside the edge of the rock, clear of the names. A curve reaches three quarters of the way to its handles.
      const to = p.row % 2 ? -1 : 1, edgeX = centre + to * (side((p.dot[1] + s.dot[1]) / 2) - 5), far = (edgeX - (p.dot[0] + s.dot[0]) / 8) / 0.75;
      d += `C${at([far, p.dot[1]])} ${at([far, s.dot[1]])} ${at(s.dot)}`;
    });
    const marks = camps.map((_, i) => {
      const own = rows.map((row, k) => (row.camp === i ? k : -1)).filter((k) => k >= 0), y = (edgeY(own[0]) + edgeY(own[own.length - 1] + 1)) / 2;
      return { y, x: centre + side(y) };
    });
    return { stones, way: d, marks, apex: [centre, top] };
  }

  /* Hills in the distance. */
  function ridge({ width, base, high, seed, step = 330 }) {
    const r = random(seed), points = [[-60, base]];
    for (let x = -60; x < width + 60;) {
      const w = step * (0.7 + r() * 0.7), h = high * (0.55 + r() * 0.45), n = 12;
      for (let i = 0; i <= n; i++) points.push([x + (w * i) / n, base - h * (0.3 + 0.7 * Math.pow(Math.sin((Math.PI * i) / n), 1.25)) + (r() - 0.5) * 12]);
      x += w;
    }
    return shape([...points, [width + 60, base]]);
  }

  /* Breaks a name into lines that fit. The last line gets an ellipsis when there is more. */
  const pen = document.createElement("canvas").getContext("2d");
  function wrap(text, width, most, font) {
    pen.font = font;
    const fits = (s) => pen.measureText(s).width <= width, lines = [""];
    const pieces = text.split(/(?<=[ _:]|->)/); // a code name may also break after an underscore
    for (const [i, w] of pieces.entries()) {
      const now = lines[lines.length - 1];
      if (!now || fits((now + w).trimEnd())) { lines[lines.length - 1] += w; continue; }
      if (lines.length === most) {
        let s = now + w; // letter by letter: half a word says more than none
        while (s && !fits(`${s.trimEnd()}…`)) s = s.slice(0, -1);
        lines[lines.length - 1] = `${s.trimEnd()}…`;
        return lines;
      }
      lines.push(w);
    }
    return lines.map((l) => { let s = l.trimEnd(); if (fits(s)) return s; while (s && !fits(`${s}…`)) s = s.slice(0, -1); return `${s}…`; });
  }

  return { mountain, way, summit, ridge, wrap, shape, middle };
})();
