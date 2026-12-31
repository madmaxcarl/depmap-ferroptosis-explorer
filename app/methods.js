/* The methods animation (view #/methods): nine steps from the two DepMap tables to one ranked list of mRNAs.
   Draws only the numbers of App.METHODS (methods_data.js, written by scripts/21_methods_demo.py). Plain script,
   no imports; extends globalThis.App. Without a canvas (the tests) the view is its text and draws nothing. */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});
  var esc = App.esc;
  var DUR = 9000;                      /* one step, in ms */
  var SEED_A = 12.9898, SEED_B = 43758.5453;

  /* ---- the numbers, unpacked once ---- */
  var M = null, N = 0, lin, eff, g1, g2, effc, g1c, g2c, jit, rDep, rNeg, r1, r2, nDep, linShift, NLIN;
  var GENE1 = "AIFM2", GENE2 = "NREP";

  function ranks(v) {
    var i, idx = [];
    for (i = 0; i < v.length; i++) idx.push(i);
    idx.sort(function (a, b) { return v[a] - v[b]; });
    var out = new Float32Array(v.length);
    for (i = 0; i < idx.length; i++) out[idx[i]] = i / (idx.length - 1);
    return out;
  }
  function corr(x, y) {
    var n = x.length, mx = 0, my = 0, i, a, b, sxy = 0, sxx = 0, syy = 0;
    for (i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
    mx /= n; my /= n;
    for (i = 0; i < n; i++) { a = x[i] - mx; b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
    return sxy / Math.sqrt(sxx * syy);
  }
  function unpack() {
    if (M) return true;
    M = App.METHODS;
    if (!M) return false;
    N = M.lines.length;
    NLIN = M.lineages.length;
    lin = new Int8Array(N); eff = new Float32Array(N); g1 = new Float32Array(N); g2 = new Float32Array(N);
    effc = new Float32Array(N); g1c = new Float32Array(N); g2c = new Float32Array(N); jit = new Float32Array(N);
    var i, h;
    for (i = 0; i < N; i++) {
      var r = M.lines[i];
      lin[i] = r[0]; eff[i] = r[1]; g1[i] = r[2]; g2[i] = r[3]; effc[i] = r[4]; g1c[i] = r[5]; g2c[i] = r[6];
      h = Math.sin(i * SEED_A) * SEED_B; jit[i] = (h - Math.floor(h)) * 2 - 1;      /* a fixed place in the band, not a value */
    }
    rDep = ranks(effc);
    rNeg = new Float32Array(N);
    for (i = 0; i < N; i++) rNeg[i] = 1 - rDep[i];                                  /* right = more dependent */
    r1 = ranks(g1c); r2 = ranks(g2c);
    nDep = 0;
    for (i = 0; i < N; i++) if (eff[i] < -0.5) nDep++;
    /* what the centring took off each displayed row: the mean of (raw - centred) over its lines */
    linShift = new Float32Array(NLIN);
    var cnt = new Int32Array(NLIN);
    for (i = 0; i < N; i++) { linShift[lin[i]] += eff[i] - effc[i]; cnt[lin[i]]++; }
    for (i = 0; i < NLIN; i++) linShift[i] /= Math.max(1, cnt[i]);
    return true;
  }

  /* ---- canvas ---- */
  var cv, ctx, W = 900, H = 460, DPR = 1, P = {};
  function pal() {
    var s = root.getComputedStyle(document.documentElement);
    ["fg", "dim", "line", "band", "soft", "bg", "val", "hl", "dep", "res", "sen"].forEach(function (k) {
      P[k] = s.getPropertyValue("--" + k).trim() || "#888";
    });
    P.lin = [];
    var hues = [206, 28, 266, 8, 150, 325, 44, 184, 300, 96, 232, 64];
    for (var k = 0; k < NLIN; k++) P.lin.push(k === NLIN - 1 ? P.dim : "hsl(" + hues[k % hues.length] + " 45% " + (dark() ? 62 : 44) + "%)");
  }
  function dark() { return root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches; }
  function clear() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); }
  function txt(s, x, y, o) {
    o = o || {};
    ctx.save();
    ctx.fillStyle = o.color || P.fg;
    ctx.font = (o.weight || 400) + " " + (o.size || 12) + "px " + (o.mono ? "ui-monospace, Consolas, monospace" : "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif");
    ctx.textAlign = o.align || "left";
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.fillText(s, x, y);
    ctx.restore();
  }
  function seg(x1, y1, x2, y2, c, w, dash, al) {
    ctx.save();
    ctx.strokeStyle = c; ctx.lineWidth = w || 1;
    if (dash) ctx.setLineDash(dash);
    if (al != null) ctx.globalAlpha = al;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.restore();
  }
  function dot(x, y, r, c, al) {
    ctx.save();
    if (al != null) ctx.globalAlpha = al;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    ctx.restore();
  }
  function box(x, y, w, h, c, al) {
    ctx.save();
    if (al != null) ctx.globalAlpha = al;
    ctx.fillStyle = c; ctx.fillRect(x, y, w, h);
    ctx.restore();
  }
  function words(x, y, items, size, al) {          /* a run of words, each in its own colour */
    ctx.save();
    ctx.font = "400 " + size + "px system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";
    if (al != null) ctx.globalAlpha = al;
    for (var i = 0; i < items.length; i++) {
      ctx.fillStyle = items[i][1];
      ctx.fillText(items[i][0], x, y);
      x += ctx.measureText(items[i][0] + "   ").width;
    }
    ctx.restore();
  }
  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ez(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function ph(t, a, b) { return ez(cl((t - a) / (b - a))); }
  function mix(a, b, u) { return a + (b - a) * u; }
  function pad() { return { l: Math.max(42, W * 0.06), r: Math.max(22, W * 0.04), t: 40, b: 40 }; }
  function dr() { return W < 520 ? 1.6 : W < 860 ? 2 : 2.4; }
  function fs(b) { return Math.max(9, Math.round(b * Math.min(1, W / 860))); }
  function n0(x) { return x.toLocaleString("en-US"); }

  /* ---- the nine steps ---- */
  var S = [];

  S.push({
    tag: "Input", name: "two tables", title: "Two numbers for every cell line and gene",
    body: "<p>DepMap screens each cell line twice. A pooled CRISPR screen gives a <b>gene effect</b> for every gene: how far the line's growth falls when that gene is knocked out, 0 for no change and more negative for a larger fall. RNA-seq gives the <b>mRNA level</b> of every gene in the same line.</p>" +
      "<p>Everything that follows is read off these two tables and nothing else. No gene is measured twice, and no cell is treated with anything.</p>",
    facts: function () { return [["Rows", n0(M.n_cohort) + " cell lines"], ["Gene effect", "Chronos, 17,786 genes"], ["mRNA", "log2(TPM+1), " + n0(M.n_genes_rnaseq) + " genes"]]; },
    draw: function (t) {
      var p = pad(), gs = M.patch.genes, ls = M.patch.lines, two = W > 740;
      var tw = two ? (W - p.l - p.r - 40) / 2 : W - p.l - p.r, cw = tw / gs.length, head = 58;
      var avail = H - p.t - p.b + 12 - (two ? head : head * 2 + 14);
      var chh = Math.min(26, avail / (two ? ls.length : ls.length * 2));
      function table(ox, oy, vals, lo, hi, c, label, sub, u) {
        txt(label, ox, oy - head + 2, { size: fs(12.5), weight: 600, color: c });
        txt(sub, ox, oy - head + 16, { size: fs(10.5), color: P.dim });
        for (var g = 0; g < gs.length; g++) {
          ctx.save();
          ctx.translate(ox + g * cw + cw / 2 - 3, oy - 5);
          ctx.rotate(-Math.PI / 3.1);
          txt(gs[g], 0, 0, { size: fs(8.5), color: P.dim, mono: true });
          ctx.restore();
        }
        for (var i = 0; i < ls.length; i++) {
          var ru = cl(u * (ls.length + 4) - i);
          if (ru <= 0) continue;
          txt(ls[i], ox - 5, oy + i * chh + chh * 0.74, { size: Math.max(7, Math.min(fs(9), chh * 0.78)), align: "right", color: P.dim, mono: true, alpha: ru });
          for (g = 0; g < gs.length; g++) {
            var v = vals[i][g], k = cl((v - lo) / (hi - lo));
            box(ox + g * cw + 0.6, oy + i * chh + 0.6, cw - 1.2, chh - 1.2, c, (0.1 + 0.8 * k) * ru);
            if (chh > 15 && cw > 34) txt(v.toFixed(2), ox + g * cw + cw / 2, oy + i * chh + chh * 0.68,
              { size: fs(8.5), align: "center", mono: true, color: k > 0.55 ? P.bg : P.fg, alpha: ru });
          }
        }
      }
      /* the two tables sit in the middle of what is left over */
      var oy = p.t + head - 6 + Math.max(0, avail - chh * (two ? ls.length : ls.length * 2)) / 2;
      table(p.l, oy, M.patch.effect, 0.1, -2, P.val, "CRISPR gene effect", "more negative = knockout costs more viability", ph(t, 0.02, 0.5));
      table(two ? p.l + tw + 40 : p.l, two ? oy : oy + ls.length * chh + head + 14, M.patch.expr, 0, 7, P.hl, "mRNA", "log2(TPM+1), the same lines", ph(t, 0.3, 0.82));
      txt("12 of " + n0(M.n_cohort) + " lines x 10 of the genes, as they are in the files", p.l, H - 12, { size: fs(11), color: P.dim, alpha: ph(t, 0.86, 1) });
    }
  });

  S.push({
    tag: "Step 1", name: "cohort", title: "Leave out the models that behave differently",
    body: "<p>" + "1,292 lines have both a screen and RNA-seq. 148 of them are organoid or neurosphere models, and they do not depend on GPX4 the way flat-grown lines do: 4% of organoids against 55% of adherent lines.</p>" +
      "<p>They sit inside ordinary lineages such as Bowel, Pancreas, Stomach and CNS, so adjusting for lineage later would not remove them. They come out here instead, leaving <b>1,144 conventional 2D lines</b> for every step after this one.</p>",
    facts: function () { return [["Start", n0(M.n_all) + " lines"], ["Out", M.n_excluded + " (" + M.excluded_by.Dome + " organoid, " + M.excluded_by.Spheroid + " neurosphere)"], ["Cohort", n0(M.n_cohort) + " lines"]]; },
    draw: function (t) {
      var p = pad(), tot = M.n_all, out = M.n_excluded;
      var cols = Math.max(26, Math.floor((W - p.l - p.r) / (W < 560 ? 12 : 15)));
      var rows = Math.ceil(tot / cols), cell = Math.min((W - p.l - p.r) / cols, (H - p.t - p.b - 30) / rows), r = Math.max(1.4, cell * 0.3);
      var x0 = p.l, y0 = p.t + 6, u = ph(t, 0.12, 0.38), fly = ph(t, 0.4, 0.78), step = tot / out, ex = {};
      for (var k = 0; k < out; k++) ex[Math.floor(k * step + (k % 7) * 3) % tot] = 1;
      for (var i = 0; i < tot; i++) {
        var ap = cl(u * tot * 1.6 - i * 0.6);
        if (ap <= 0) continue;
        var cx = x0 + (i % cols) * cell + cell / 2, cy = y0 + Math.floor(i / cols) * cell + cell / 2;
        if (ex[i]) {
          var h = Math.sin(i * 7.7) * 10000; h -= Math.floor(h);
          dot(cx + fly * (W * 0.5 + h * W * 0.3) * (h > 0.5 ? 1 : -1) * 0.6, cy - fly * (H * 0.5 + h * 60), r, P.hl, ap * (1 - fly * 0.85));
        } else dot(cx, cy, r, P.val, ap * 0.75);
      }
      var ly = y0 + rows * cell + 18;
      txt(n0(tot) + " lines with a CRISPR screen and RNA-seq", p.l, ly, { size: fs(11.5), color: P.dim, alpha: ph(t, 0.12, 0.3) });
      if (fly > 0.02) {
        txt("- " + out + " organoid and neurosphere models", p.l, ly + 17, { size: fs(11.5), color: P.hl, alpha: fly });
        txt("= " + n0(M.n_cohort) + " conventional 2D lines", p.l, ly + 34, { size: fs(12.5), weight: 600, color: P.fg, alpha: ph(t, 0.6, 0.9) });
      }
    }
  });

  S.push({
    tag: "Step 2", name: "targets", title: "A gene becomes a target when the lines disagree about it",
    body: "<p>The ferroptosis gene set is the union of KEGG hsa04216, WikiPathways WP4313, GO:0097707, the six non-ribosomal genes of Reactome selenocysteine synthesis, and an 84-gene curated list: <b>138 genes</b>.</p>" +
      "<p>For each one, count the lines whose gene effect is below -0.5. A gene nothing depends on has no resistant and sensitive lines to compare; a gene everything depends on has none either. Keeping <b>2% to 90%</b> leaves <b>55 targets</b>. Three composites are added, each the mean z of genes whose effects track together, giving <b>58 anchors</b>.</p>",
    facts: function () { return [["Gene set", M.n_geneset + " genes"], ["Selective", M.n_selective + " (2-90% of lines dependent)"], ["Anchors", "58 = 55 + 3 composites"]]; },
    draw: function (t) {
      var p = pad(), g = M.frac_dep_geneset.slice().sort(function (a, b) { return a[1] - b[1]; });
      var bw = (W - p.l - p.r) / g.length, base = H - p.b - 14, top = p.t + 20;
      var u = ph(t, 0.04, 0.4), band = ph(t, 0.42, 0.62), fade = ph(t, 0.6, 0.84), comp = ph(t, 0.86, 1);
      function Y(f) { return base - f * (base - top); }
      if (band > 0) {
        box(p.l, Y(0.9), W - p.l - p.r, Y(0.02) - Y(0.9), P.band, 0.5 * band);
        seg(p.l, Y(0.9), W - p.r, Y(0.9), P.dim, 1, [4, 4], band);
        seg(p.l, Y(0.02), W - p.r, Y(0.02), P.dim, 1, [4, 4], band);
        txt("90%", p.l - 5, Y(0.9) + 4, { size: fs(10), align: "right", mono: true, color: P.dim, alpha: band });
        txt("2%", p.l - 5, Y(0.02) + 4, { size: fs(10), align: "right", mono: true, color: P.dim, alpha: band });
      }
      for (var i = 0; i < g.length; i++) {
        var ap = cl(u * g.length * 1.5 - i * 0.5);
        if (ap <= 0) continue;
        var h = base - Y(g[i][1]);
        box(p.l + i * bw + 0.5, base - h * ap, Math.max(1, bw - 1), h * ap, g[i][2] ? P.val : P.dim, g[i][2] ? 0.9 : 0.9 - 0.65 * fade);
      }
      seg(p.l, base, W - p.r, base, P.line, 1);
      txt("138 genes of the set, ordered by the share of lines that depend on them", p.l, base + 20, { size: fs(11), color: P.dim, alpha: u });
      txt("share of lines dependent", p.l, top - 8, { size: fs(10), color: P.dim, alpha: u });
      if (fade > 0.05) txt(M.n_selective + " selective targets", W - p.r, top - 8, { size: fs(12), weight: 600, align: "right", color: P.val, alpha: fade });
      if (comp > 0.03) {
        var names = ["SEC_AXIS", "SREBP_SCD_AXIS", "LAT1_AXIS"], st = Math.min(140, (W - p.l - p.r - 104) / 3);
        txt("+ 3 composites:", p.l, base + 38, { size: fs(11), color: P.fg, alpha: comp });
        for (var k = 0; k < 3; k++) txt(names[k], p.l + 100 + k * st, base + 38, { size: fs(11), mono: true, color: P.val, alpha: comp });
      }
    }
  });

  S.push({
    tag: "Step 3", name: "one target", title: "One target: how hard each line is hit",
    body: "<p>Take GPX4. Each of the 1,144 lines has a gene effect for it, from -3.57 to +0.69. Lines below -0.5 are called dependent: <b>680 of them, 59.4%</b>.</p>" +
      "<p>No line is dropped here. The whole spread is the measurement, and the steps that follow ask what the lines at one end have in common with each other.</p>",
    facts: function () { return [["Target", "GPX4"], ["Lines", n0(M.gpx4.n_lines)], ["Dependent", n0(nDep) + " (" + (M.gpx4.frac_dep * 100).toFixed(1) + "%)"], ["Threshold", "gene effect < -0.5"]]; },
    draw: function (t) {
      var p = pad(), x0 = p.l, x1 = W - p.r, mid = (p.t + H - p.b) / 2, lo = -3.8, hi = 1.0;
      function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
      var u = ph(t, 0.05, 0.5), thr = ph(t, 0.52, 0.72), cnt = ph(t, 0.74, 0.95), hb = Math.min(52, (H - p.t - p.b) / 2.6);
      seg(x0, mid + hb + 10, x1, mid + hb + 10, P.line, 1);
      for (var v = -3; v <= 1; v += 1) {
        seg(X(v), mid + hb + 10, X(v), mid + hb + 15, P.line, 1);
        txt(String(v), X(v), mid + hb + 29, { size: fs(10), align: "center", mono: true, color: P.dim });
      }
      txt("GPX4 gene effect", (x0 + x1) / 2, mid + hb + 46, { size: fs(11), align: "center", color: P.dim });
      if (thr > 0) {
        box(x0, mid - hb - 6, X(-0.5) - x0, hb * 2 + 12, P.val, 0.07 * thr);
        seg(X(-0.5), mid - hb - 10, X(-0.5), mid + hb + 14, P.dep, 1.2, [2, 2], thr);
        txt("-0.5", X(-0.5), mid - hb - 18, { size: fs(11), align: "center", mono: true, color: P.fg, alpha: thr });
        txt("dependent", X(-0.5) - 8, mid - hb - 18, { size: fs(11), align: "right", color: P.val, alpha: thr });
      }
      for (var i = 0; i < N; i++) {
        var ap = cl(u * N * 1.4 - i * 0.3);
        if (ap > 0) dot(X(eff[i]), mid + jit[i] * hb, dr(), P.lin[lin[i]], 0.62 * ap);
      }
      if (cnt > 0.02) {
        txt(n0(nDep) + " dependent", X(-0.5) - 9, mid + hb - 6, { size: fs(12), weight: 600, align: "right", color: P.val, alpha: cnt });
        txt(n0(N - nDep) + " not", X(-0.5) + 9, mid + hb - 6, { size: fs(12), weight: 600, color: P.dim, alpha: cnt });
      }
      txt("one dot = one cell line, coloured by lineage", x0, p.t - 2, { size: fs(11), color: P.dim, alpha: u });
    }
  });

  S.push({
    tag: "Step 4", name: "within lineage", title: "Compare each line only against its own lineage",
    body: "<p>Lineages differ in both dependency and mRNA, so a gene that is simply high in blood cancers would look like a hit. Splitting the lines by lineage shows it: each group has its own mean gene effect.</p>" +
      "<p>Subtracting that mean from both the gene effect and the mRNA leaves only the variation inside a lineage. It costs much of the signal, which is the point: for AIFM2 against GPX4 the plain correlation is <b>-0.36</b> and within lineage <b>-0.19</b>. The larger number was mostly lineage.</p>",
    facts: function () { return [["Strata", "29 OncotreeLineage groups"], ["AIFM2, plain", M.rho_raw.AIFM2.toFixed(2)], ["AIFM2, within lineage", M.rho_check.AIFM2.toFixed(2)], ["Then", "rank, then correlate"]]; },
    draw: function (t) {
      var p = pad(), x0 = p.l, x1 = W - p.r, lo = -3.8, hi = 1.0;
      function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
      var split = ph(t, 0.04, 0.34), mean = ph(t, 0.36, 0.5), merge = ph(t, 0.56, 0.92);
      var top = p.t + 8, avail = H - p.b - 24 - top, rh = avail / NLIN, mid = top + avail / 2;
      for (var i = 0; i < N; i++) {
        var L = lin[i];
        var yR = top + L * rh + rh / 2 + jit[i] * Math.min(8, rh * 0.3), yO = mid + jit[i] * Math.min(46, avail / 2.4);
        dot(X(mix(eff[i], effc[i], merge)), mix(yO, yR, split * (1 - merge)), dr(), P.lin[L], 0.6);
      }
      if (split > 0.1 && rh > 10) {
        for (var k = 0; k < NLIN; k++) {
          var y = top + k * rh + rh / 2;
          txt(M.lineages[k], x0 - 5, y + 3.5, { size: fs(Math.min(10, rh * 0.6)), align: "right", color: P.dim, alpha: split * (1 - merge) });
          if (mean > 0) seg(X(mix(linShift[k], 0, merge)), y - rh * 0.36, X(mix(linShift[k], 0, merge)), y + rh * 0.36, P.fg, 1.5, null, mean * (1 - merge * 0.6));
        }
        txt("| = lineage mean", x1, top - 2, { size: fs(10.5), align: "right", color: P.fg, alpha: mean * (1 - merge) });
      }
      seg(x0, H - p.b - 4, x1, H - p.b - 4, P.line, 1);
      txt(merge > 0.5 ? "gene effect, lineage mean subtracted" : "GPX4 gene effect", (x0 + x1) / 2, H - p.b + 13, { size: fs(11), align: "center", color: P.dim });
      if (merge > 0.6) txt("every lineage now centred on 0", x1, top - 2, { size: fs(11), align: "right", color: P.fg, alpha: ph(t, 0.8, 1) });
    }
  });

  function scatter(o) {
    return {
      tag: o.tag, name: o.name, title: o.title, body: o.body, facts: o.facts,
      draw: function (t) {
        var p = pad(), x0 = p.l, x1 = W - p.r, y1 = H - p.b - 14, y0 = p.t + 18;
        var rise = ph(t, 0.05, 0.45), fit = ph(t, 0.5, 0.7), note = ph(t, 0.72, 1), c = P[o.key], yr = o.key === "res" ? r1 : r2;
        for (var i = 0; i < N; i++) {
          var x = mix(x0, x1, rNeg[i]);
          dot(x, mix((y0 + y1) / 2 + jit[i] * Math.min(42, (y1 - y0) / 3), mix(y1, y0, yr[i]), rise), dr(), rise < 0.5 ? P.lin[lin[i]] : c, mix(0.6, 0.5, rise));
        }
        seg(x0, y1 + 7, x1, y1 + 7, P.line, 1);
        seg(x0 - 7, y0, x0 - 7, y1, P.line, 1, null, rise);
        txt("depends less", x0, y1 + 23, { size: fs(11), color: P.dim });
        txt("depends more", x1, y1 + 23, { size: fs(11), align: "right", color: P.dim });
        txt("GPX4 gene effect, within lineage, ranked", (x0 + x1) / 2, y1 + 23, { size: fs(10.5), align: "center", color: P.dim });
        ctx.save();
        ctx.translate(x0 - 20, (y0 + y1) / 2); ctx.rotate(-Math.PI / 2);
        txt(o.gene + " mRNA, within lineage, ranked", 0, 0, { size: fs(10.5), align: "center", color: c, alpha: rise });
        ctx.restore();
        if (fit > 0.02) {
          var v = o.rho(), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2, hh = (y1 - y0) / 2, dy = v * hh;
          seg(cx - hw * fit, cy + dy * fit, cx + hw * fit, cy - dy * fit, c, 2.2, null, fit);
          txt("rho = " + (v > 0 ? "+" : "-") + Math.abs(v).toFixed(2), x1, y0 - 4, { size: fs(16), weight: 600, align: "right", mono: true, color: c, alpha: fit });
        }
        if (note > 0.02) txt(o.note, x0, y0 - 4, { size: fs(11.5), color: P.fg, alpha: note });
      }
    };
  }

  S.push(scatter({
    tag: "Step 5", name: "resistant end", gene: GENE1, key: "res", rho: function () { return corr(rNeg, r1); },
    title: "One mRNA against dependency: the resistant end",
    note: "AIFM2 mRNA is higher in the lines that depend less on GPX4.",
    body: "<p>Now one mRNA at a time. Each line keeps its place along the dependency axis and rises to its AIFM2 level, both centred on the lineage mean and then ranked across lines. The correlation of those two rank columns is rho.</p>" +
      "<p>AIFM2 slopes down to the right: <b>rho = -0.19</b>. More AIFM2 mRNA goes with depending less on GPX4, which puts the gene at the <b>resistant end</b> of this target's list. AIFM2 is FSP1, known to substitute for GPX4, so finding it here says the method works rather than saying anything new.</p>",
    facts: function () { return [["Gene", "AIFM2 (FSP1)"], ["rho", M.rho_check.AIFM2.toFixed(4)], ["Rank", "2 of " + n0(M.n_expressed) + " from the resistant end"], ["Reading", "higher mRNA, depends less"]]; }
  }));

  S.push(scatter({
    tag: "Step 6", name: "sensitive end", gene: GENE2, key: "sen", rho: function () { return corr(rNeg, r2); },
    title: "The same plot, the other direction",
    note: "NREP mRNA is higher in the lines that depend more on GPX4.",
    body: "<p>Nothing changes except which mRNA is on the vertical axis. NREP slopes up: <b>rho = +0.25</b>, the largest positive value of any gene for GPX4. Lines with more NREP mRNA depend more on GPX4.</p>" +
      "<p>A positive rho puts the gene at the <b>sensitive end</b>. The two ends answer different questions: the resistant end suggests what lets a cell manage without the target, the sensitive end what marks a cell that cannot.</p>",
    facts: function () { return [["Gene", "NREP"], ["rho", "+" + M.rho_check.NREP.toFixed(4)], ["Rank", "1 of " + n0(M.n_expressed) + " from the sensitive end"], ["Reading", "higher mRNA, depends more"]]; }
  }));

  S.push({
    tag: "Step 7", name: "four genes", title: "Four genes from the same tolerance end",
    body: "<p>Nothing about the method is particular to AIFM2. Every one of the 15,548 mRNAs is put through the same two rank columns against GPX4, and these are the four that come out nearest the top.</p>" +
      "<p>In each panel the horizontal axis is how much a line depends on GPX4 and the vertical axis is that gene\u2019s mRNA, both ranked within lineage. Each panel is square, so the tilt of the line <b>is</b> the rho. SCD and ERBB3 sit at ranks 4 and 7, beside the known one.</p>",
    facts: function () {
      return M.reg.map(function (g) {
        return [g.gene + ", rank " + g.rank, (g.rho > 0 ? "+" : "\u2212") + Math.abs(g.rho).toFixed(2)];
      });
    },
    draw: function (t) {
      var p = pad(), n = M.reg.length, gap = Math.max(14, W * 0.025);
      var side = Math.min((W - p.l - p.r - gap * (n - 1)) / n, H - p.t - p.b - 76);
      var ox = (W - (side * n + gap * (n - 1))) / 2, oy = p.t + Math.max(0, (H - p.t - p.b - 76 - side) / 2) + 26;
      for (var k = 0; k < n; k++) {
        var g = M.reg[k], bx = ox + k * (side + gap);
        var grow = ph(t, 0.04 + k * 0.06, 0.40 + k * 0.06), fit = ph(t, 0.52 + k * 0.06, 0.74 + k * 0.06);
        seg(bx, oy, bx + side, oy, P.line, 1); seg(bx, oy + side, bx + side, oy + side, P.line, 1);
        seg(bx, oy, bx, oy + side, P.line, 1); seg(bx + side, oy, bx + side, oy + side, P.line, 1);
        for (var i = 0; i < g.pts.length; i++) {
          var u = cl(grow * (g.pts.length + 6) - i * 0.2);
          if (u <= 0) continue;
          dot(bx + 7 + g.pts[i][0] * (side - 14), oy + side - 7 - g.pts[i][1] * (side - 14), dr(), P.res, 0.45 * u);
        }
        if (fit > 0.02) {                       /* square panel, so the drawn slope is the rho itself */
          var half = (side - 14) / 2, cx = bx + side / 2, cy = oy + side / 2;
          seg(cx - half * fit, cy + g.rho * half * fit, cx + half * fit, cy - g.rho * half * fit, P.res, 2.4, null, fit);
          txt((g.rho > 0 ? "+" : "\u2212") + Math.abs(g.rho).toFixed(2), bx + side - 8, oy + side - 10,
            { size: fs(12), align: "right", mono: true, color: P.fg, alpha: fit });
        }
        txt("#" + g.rank, bx + 8, oy - 8, { size: fs(11), color: P.dim });
        txt(g.gene, bx + side / 2, oy + side + 20, { size: fs(12.5), weight: 600, align: "center", color: P.res });
      }
      txt("x: dependency on GPX4", ox, oy + side + 44, { size: fs(10.5), color: P.dim });
      txt("y: the gene\u2019s mRNA", ox + side * n + gap * (n - 1), oy + side + 44, { size: fs(10.5), align: "right", color: P.dim });
    }
  });

  S.push({
    tag: "Step 8", name: "all mRNAs", title: "Repeat for every expressed gene, then sort",
    body: "<p>The same correlation is computed for all <b>15,548</b> mRNAs expressed in at least 5% of lines. Most land near zero; sorting them puts the two ends at the edges.</p>" +
      "<p>To say which edge is more than chance, the dependency column is shuffled within lineage 10,000 times and the largest rho anywhere in the genome is kept each time. For GPX4 that null reaches <b>0.136</b> in 95% of shuffles, so the genes beyond it are the ones the tables count: <b>73 at the resistant end, 147 at the sensitive end</b>. Each end is listed by rho; p_fwer is a column, not a filter.</p>",
    facts: function () { return [["Genes tested", n0(M.n_expressed) + " expressed"], ["Shuffles", "10,000, within lineage"], ["Null reaches", "|rho| = " + M.gpx4.null_max_q95.toFixed(3)], ["Beyond it", M.gpx4.n_res + " resistant, " + M.gpx4.n_sen + " sensitive"]]; },
    draw: function (t) {
      var p = pad(), h = M.rho_hist, c = h.counts, n = c.length, x0 = p.l, x1 = W - p.r, base = H - p.b - 34, top = p.t + 22;
      var mx = 0, k;
      for (k = 0; k < n; k++) if (c[k] > mx) mx = c[k];
      var bw = (x1 - x0) / n, q = M.gpx4.null_max_q95;
      function X(v) { return x0 + (v - h.min) / (h.max - h.min) * (x1 - x0); }
      var grow = ph(t, 0.04, 0.4), nb = ph(t, 0.42, 0.6), ends = ph(t, 0.6, 0.78), list = ph(t, 0.78, 1);
      if (nb > 0) {
        box(X(-q), top, X(q) - X(-q), base - top, P.band, 0.55 * nb);
        txt("shuffles reach this far", (X(-q) + X(q)) / 2, top - 6, { size: fs(10.5), align: "center", color: P.dim, alpha: nb });
      }
      for (k = 0; k < n; k++) {
        var cx = h.min + (k + 0.5) * (h.max - h.min) / n, hh = (c[k] / mx) * (base - top) * grow, be = Math.abs(cx) > q;
        box(x0 + k * bw + 0.4, base - hh, Math.max(1, bw - 0.8), hh, be ? (cx < 0 ? P.res : P.sen) : P.dim, be ? 0.35 + 0.6 * ends : 0.5);
      }
      seg(x0, base, x1, base, P.line, 1);
      for (var v = -0.2; v <= 0.25; v += 0.1) {
        if (v >= h.min && v <= h.max) txt(Math.abs(v) < 0.001 ? "0" : (v > 0 ? "+" : "-") + Math.abs(v).toFixed(1), X(v), base + 15, { size: fs(10), align: "center", mono: true, color: P.dim });
      }
      txt("rho of each of the " + n0(M.n_expressed) + " expressed mRNAs with GPX4 dependency", (x0 + x1) / 2, base + 31, { size: fs(11), align: "center", color: P.dim, alpha: grow });
      if (ends > 0.1) {
        txt("resistant end", x0, top - 6, { size: fs(12), weight: 600, color: P.res, alpha: ends });
        txt("sensitive end", x1, top - 6, { size: fs(12), weight: 600, align: "right", color: P.sen, alpha: ends });
      }
      if (list > 0.02) {
        var show = H > 380 ? 6 : 4;
        for (var e = 0; e < 2; e++) {
          var arr = M.top[e ? "sensitive" : "resistant"];
          for (var j = 0; j < show; j++) {
            var a = cl(list * show * 1.4 - j);
            if (a <= 0) continue;
            var y = top + 14 + j * fs(16);
            txt(arr[j][0], e ? x1 - 50 : x0 + 50, y, { size: fs(11), mono: true, align: e ? "right" : "left", color: P.fg, alpha: a });
            txt((arr[j][1] > 0 ? "+" : "-") + Math.abs(arr[j][1]).toFixed(2), e ? x1 : x0, y, { size: fs(11), mono: true, align: e ? "right" : "left", color: e ? P.sen : P.res, alpha: a });
          }
        }
      }
    }
  });

  S.push({
    tag: "Step 9", name: "58 anchors", title: "Every target gets the same run",
    body: "<p>Steps 3 to 7 are repeated for all 58 anchors. Each gets its own two lists, its own shuffle null and a label saying whether losing it is ferroptosis at all, so a gene at the resistant end of SOX10 is not read as a ferroptosis suppressor.</p>" +
      "<p>The listed genes are then recomputed under 23 variants: other strata, line subsets by library, growth pattern, medium and RNA-seq protocol, and covariates. A gene that keeps its sign and its significance in every variant with at least 500 lines is marked as holding throughout.</p>",
    facts: function () {
      var L = M.labels;
      return [["Anchors", "58"], ["Label", L.established + " established, " + L["annotated suppressor"] + " suppressor, " + L.ambiguous + " ambiguous, " + L.no + " no"],
        ["Per anchor", "2 lists, 10,000 shuffles, 23 variants"], ["Output", "tolerance_top.csv, tolerance_expression.csv"]];
    },
    draw: function (t) {
      var p = pad(), A = M.anchors, cols = W < 520 ? 3 : W < 740 ? 4 : 6, rows = Math.ceil(A.length / cols);
      var gw = (W - p.l - p.r) / cols, gh = Math.min(40, (H - p.t - p.b - 14) / rows), u = ph(t, 0.04, 0.5), bars = ph(t, 0.5, 0.86);
      var col = { established: P.fg, "annotated suppressor": P.val, ambiguous: P.hl, no: P.dim }, mxc = 0, k;
      for (k = 0; k < A.length; k++) mxc = Math.max(mxc, A[k][3], A[k][4]);
      for (k = 0; k < A.length; k++) {
        var ap = cl(u * A.length * 1.5 - k * 0.7);
        if (ap <= 0) continue;
        var cx = p.l + (k % cols) * gw, cy = p.t + 4 + Math.floor(k / cols) * gh;
        var nm = gw < 96 ? A[k][0].replace("_AXIS", "") : A[k][0];
        txt(nm, cx, cy + gh * 0.44, { size: fs(Math.min(11, gh * 0.33)), mono: true, color: col[A[k][1]], alpha: ap, weight: A[k][1] === "established" ? 600 : 400 });
        var bx = cx, by = cy + gh * 0.62, bw = gw - 10, bh = Math.max(2.5, gh * 0.13);
        box(bx, by, bw, bh, P.band, ap);
        box(bx, by, bw * (A[k][3] / mxc) * bars, bh, P.res, ap);
        box(bx, by + bh + 1.5, bw, bh, P.band, ap);
        box(bx, by + bh + 1.5, bw * (A[k][4] / mxc) * bars, bh, P.sen, ap);
      }
      txt("bars: genes beyond the shuffle null at the resistant and at the sensitive end", p.l, H - p.b + 10, { size: fs(11), color: P.dim, alpha: bars });
      words(p.l, p.t - 6, [["colour:", P.dim], ["established", P.fg], ["annotated suppressor", P.val], ["ambiguous", P.hl], ["not ferroptosis", P.dim]], fs(11), u);
    }
  });

  /* ---- the view ---- */
  var cur = 0, tt = 0, playing = false, anchor = 0, myTok = -1, reduce = false, els = null;

  function markup() {
    var chips = S.map(function (s, k) {
      return '<button type="button" class="tg mt" data-step="' + k + '">' + esc(k === 0 ? "input" : k + "  " + s.name) + "</button>";
    }).join("");
    return "<h1>How the data are handled</h1>" +
      '<p class="cap">Nine steps from the two DepMap tables to one ranked list of mRNAs for one target. Every number drawn is the number in the result tables; the data are ' +
      'docs/app/methods_data.js, written by scripts/21_methods_demo.py. DepMap Public 26Q3, Chronos gene effect and RNA-seq log2(TPM+1), ' + n0(M.n_cohort) + " cell lines.</p>" +
      '<div id="mstage"><canvas id="mcv" tabindex="0" role="img" aria-label="Diagram of the step named below"></canvas>' +
      '<span id="mtag" class="dim"></span></div>' +
      '<div class="opts" id="mbar"><button type="button" class="tg mt" id="mplay">Play</button>' +
      '<button type="button" class="tg mt" id="mprev">&larr; Back</button><button type="button" class="tg mt" id="mnext">Next &rarr;</button>' +
      '<span class="mprog"><i id="mfill"></i></span></div>' +
      '<div class="opts">' + chips + "</div>" +
      '<div class="two" id="mread"><div><h2 id="mtitle"></h2><div id="mbody" class="intro"></div></div>' +
      '<div><dl class="facts col" id="mfacts"></dl></div></div>' +
      '<p class="cap"><b>Reading the two ends.</b> <span class="mk res"></span> resistant end: mRNA higher in the lines that depend less. ' +
      '<span class="mk sen"></span> sensitive end: mRNA higher in the lines that depend more.</p>' +
      "<h2>What this is, and what it is not</h2><ul>" +
      "<li>Every step is a correlation over cell lines. At either end |rho| is about 0.2: a tendency across " + n0(M.n_cohort) + " lines, not a prediction for one line.</li>" +
      "<li>Nothing was perturbed. A gene at the resistant end has not been shown to protect a cell, and the screen cannot tell ferroptosis from other kinds of death.</li>" +
      "<li>For an enzyme whose product is a small molecule, a knockout cell in a pooled screen sits among cells that still carry the gene and can be supplied by them. That is why GJA1 heads the resistant end of TFRC, DHFR, PGD and HMGCR: see the GJA1 view.</li>" +
      "<li>The example is GPX4 throughout, with AIFM2 and NREP as the two mRNAs. Every target has the same two lists: open one from Targets.</li></ul>";
  }

  function paint() {
    var s = S[cur];
    els.title.textContent = s.title;
    els.body.innerHTML = s.body;
    els.tag.textContent = s.tag;
    els.facts.innerHTML = s.facts().map(function (f) {
      return "<div><dt>" + esc(f[0]) + "</dt><dd>" + esc(f[1]) + "</dd></div>";
    }).join("");
    for (var k = 0; k < els.chips.length; k++) {
      if (k === cur) els.chips[k].classList.add("on"); else els.chips[k].classList.remove("on");
    }
  }
  function draw() {
    if (!ctx) return;
    clear();
    ctx.save();
    S[cur].draw(tt);
    ctx.restore();
    if (els.fill) els.fill.style.width = ((cur + tt) / S.length * 100).toFixed(1) + "%";
  }
  function size() {
    if (!cv || !cv.parentNode) return;
    var w = cv.parentNode.clientWidth || 900;
    if (w < 240) w = 240;
    var h = Math.round(Math.min(Math.max(w * (w > 740 ? 0.52 : 0.95), 300), 520));   /* the first step stacks its two tables below 740 */
    DPR = Math.min(root.devicePixelRatio || 1, 2);
    cv.style.height = h + "px";
    cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR);
    W = w; H = h;
    draw();
  }
  function stop() { playing = false; anchor = 0; if (els && els.play) els.play.textContent = "Play"; }
  function go(k) { cur = (k + S.length) % S.length; tt = playing ? 0 : 1; anchor = 0; paint(); draw(); }
  function frame(ts) {
    if (myTok !== App.navTok || !cv || !cv.parentNode) return;     /* the view was left: the loop ends with it */
    if (playing) {
      if (!anchor) anchor = ts - tt * DUR;
      tt = (ts - anchor) / DUR;                                     /* wall clock, so a slow frame rate shows fewer frames, not a slower run */
      if (tt >= 1) {
        if (cur === S.length - 1) { tt = 1; playing = false; els.play.textContent = "Replay"; }
        else { tt = 0; anchor = ts; cur++; paint(); }
      }
      draw();
    }
    root.requestAnimationFrame(frame);
  }

  App.views.methods = function (route, tok) {
    if (!unpack()) {
      document.getElementById("view").innerHTML = '<h1>How the data are handled</h1><p class="na">methods_data.js is not loaded</p>';
      return;
    }
    var v = document.getElementById("view");
    v.innerHTML = markup();
    cv = document.getElementById("mcv");
    ctx = cv && cv.getContext ? cv.getContext("2d") : null;
    els = { title: document.getElementById("mtitle"), body: document.getElementById("mbody"), facts: document.getElementById("mfacts"),
      tag: document.getElementById("mtag"), fill: document.getElementById("mfill"), play: document.getElementById("mplay"),
      chips: (v.querySelectorAll ? v.querySelectorAll("button[data-step]") : []) };
    myTok = tok;
    reduce = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    cur = 0; tt = reduce ? 1 : 0; anchor = 0; playing = !reduce;
    paint();
    if (!ctx) return;                                              /* no canvas (the tests): the text is the whole view */
    pal();
    if (els.play) els.play.textContent = playing ? "Pause" : "Play";
    els.play.addEventListener("click", function () {
      if (!playing && cur === S.length - 1 && tt >= 1) { cur = 0; paint(); }
      if (playing) { stop(); } else { playing = true; tt = tt >= 1 ? 0 : tt; anchor = 0; els.play.textContent = "Pause"; }
      draw();
    });
    document.getElementById("mprev").addEventListener("click", function () { go(cur - 1); });
    document.getElementById("mnext").addEventListener("click", function () { go(cur + 1); });
    for (var k = 0; k < els.chips.length; k++) {
      (function (i) { els.chips[i].addEventListener("click", function () { go(i); }); })(k);
    }
    cv.addEventListener("keydown", function (e) {                  /* only while the canvas has the keyboard */
      if (e.key === "ArrowRight") { go(cur + 1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { go(cur - 1); e.preventDefault(); }
      else if (e.key === " " || e.key === "Enter") { els.play.click(); e.preventDefault(); }
    });
    if (!App.methodsBound) {
      App.methodsBound = true;
      root.addEventListener("resize", function () { if (cv && cv.parentNode) size(); });
      if (root.matchMedia) {
        var mq = root.matchMedia("(prefers-color-scheme: dark)");
        if (mq.addEventListener) mq.addEventListener("change", function () { if (cv && cv.parentNode) { pal(); draw(); } });
      }
    }
    size();
    root.requestAnimationFrame(frame);
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
