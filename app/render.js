/* Tables and SVG marks as HTML strings (pure functions). Plain script: extends globalThis.App; no imports. */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});
  var esc = App.esc, num = App.num;

  /* fixed axes (never scaled to the data) */
  App.AXIS = {
    effectTargets: [-3.5, 0.5],   /* targets table, line page */
    effectStrip: [-3.5, 1],       /* lineage strip chart */
    rhoResistant: [-0.4, 0],
    rhoSensitive: [0, 0.4],
    rhoBoth: [-0.4, 0.4],
    rhoGja1: [-0.4, 0.2]          /* GJA1 view: every bar of the view on this axis */
  };
  App.DEP = -0.5;                 /* dependent: gene effect < -0.5 (config.yml: dependency_threshold) */

  function f1(x) { return (Math.round(x * 10) / 10).toString(); }
  function px(v, lo, hi, w) {
    var t = (v - lo) / (hi - lo);
    return (t < 0 ? 0 : t > 1 ? 1 : t) * w;
  }
  App.px = px;

  App.LABELS = ["established", "annotated suppressor", "ambiguous", "no"];
  /* the label of a target; long = with its name, for a place where no column header says what it is */
  App.chip = function (label, long) {
    if (!label) return "";
    return '<span class="chip chip-' + esc(String(label).replace(/[^a-z]+/gi, "-")) + '" title="loss_is_ferroptosis, by annotation">' +
      esc((long ? "loss is ferroptosis: " : "") + label) + "</span>";
  };

  App.fileNote = function (files) {
    files = [].concat(files || []);
    if (!files.length) return "";
    return '<div class="tfoot">' + files.map(function (f) {
      return /</.test(f) ? esc(f) : esc(f) + ' <a href="' + esc(f) + '" download>csv</a>';
    }).join(" &middot; ") + "</div>";
  };

  /* Generic table. cols: [{key, label, help, cls, html(row) -> string, text(row) -> string, group, ghelp, w}].
     Without html / text the cell is the row's cell text for key, unchanged.
     group: neighbouring columns with the same group share one header cell above their own.
     help / ghelp: key of App.HELP (help.js) for the header of the column / of its group; title: native tooltip of a header without help.
     w: width in px, used when the table is drawn with fixed: true (table-layout: fixed). */
  App.cellHTML = function (col, row) {
    if (col.html) return col.html(row);
    var s = col.text ? col.text(row) : row[col.key];
    return esc(s === undefined || s === null ? "" : s);
  };
  App.rowHTML = function (cols, row, attrs) {
    return "<tr" + (attrs || "") + ">" + cols.map(function (c) {
      var cls = (c.cls || "") + (c.rowCls ? " " + c.rowCls(row) : "");
      return "<td" + (cls.trim() ? ' class="' + esc(cls.trim()) + '"' : "") + ">" + App.cellHTML(c, row) + "</td>";
    }).join("") + "</tr>";
  };
  /* The header of a table and the help of its columns.
     ctx: the context of the help texts (help.js); o.help === false: no help; o.intro === false: no line above the table;
     o.hint: the line also says where the help is (the first table of a page).
     Returns {thead, desc, intro, items}. A header with help carries data-help (the key), data-role, tabindex and aria-describedby;
     desc holds one hidden element per header with the lines of its readout (main.js shows them; a screen reader reads them as
     the description); intro is the one line that names the column to read first. items: [{id, key, role, name, lines}]. */
  var hseq = 0;
  function plain(html) {
    return String(html).replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
      .replace(/\s+/g, " ").trim();
  }
  App.tableHead = function (cols, ctx, o) {
    o = o || {};
    var on = o.help !== false && !!App.helpFor, uid = "hd" + (++hseq) + "-", items = [], mains = [], hasCheck = false, hasContext = false;
    var hs = cols.map(function (c) { return on && c.help ? App.helpFor(c.help, ctx) : null; });
    function shown(c) { return c.labelHTML ? plain(c.labelHTML) : String(c.label === undefined ? c.key : c.label); }
    function nameOf(c, h) { return h.name || (shown(c) || h.label || c.key) + (c.group ? ", " + c.group : ""); }
    cols.forEach(function (c, i) {
      var h = hs[i];
      if (!h) return;
      if (h.role === "main") mains.push(nameOf(c, h)); else if (h.role === "check") hasCheck = true; else hasContext = true;
    });
    var main = mains.join(" and ");
    function attrs(h, name) {
      if (!h) return "";
      var id = uid + items.length;
      items.push({ id: id, key: h.key, role: h.role, name: name, lines: App.helpLines(h, name, main) });
      return ' data-help="' + esc(h.key) + '" data-role="' + esc(h.role) + '" tabindex="0" aria-describedby="' + id + '"';
    }
    function th(c, i, extra) {
      var h = hs[i];
      return '<th scope="col"' + (extra || "") + attrs(h, h ? nameOf(c, h) : "") + (h && !shown(c) ? ' aria-label="' + esc(h.label || c.key) + '"' : "") +
        (c.cls ? ' class="' + esc(c.cls) + '"' : "") + (!h && c.title ? ' title="' + esc(c.title) + '"' : "") + ">" +
        (c.labelHTML || esc(c.label === undefined ? c.key : c.label)) + "</th>";
    }
    var thead, top = "", sub = "", i = 0, j;
    if (!cols.some(function (c) { return c.group; })) thead = "<thead><tr>" + cols.map(function (c, k) { return th(c, k); }).join("") + "</tr></thead>";
    else {
      while (i < cols.length) {
        if (!cols[i].group) { top += th(cols[i], i, ' rowspan="2"'); i++; continue; }
        top += '<th scope="colgroup"' + attrs(on && cols[i].ghelp ? App.helpFor(cols[i].ghelp, ctx) : null, cols[i].group) +
          ' class="grph" colspan="';
        for (j = i; j < cols.length && cols[j].group === cols[i].group; j++) sub += th(cols[j], j);
        top += (j - i) + '">' + esc(cols[i].group) + "</th>";
        i = j;
      }
      thead = "<thead><tr>" + top + "</tr><tr>" + sub + "</tr></thead>";
    }
    var desc = !items.length ? "" : '<div class="hd" hidden>' + items.map(function (it) {
      return '<div class="hi" id="' + it.id + '">' + it.lines.map(function (s, k) {
        return (k === 0 ? "<b>" : k === 3 ? '<span class="hc">' : "<span>") + esc(s) + (k === 0 ? "</b>" : "</span>");
      }).join("") + "</div>";
    }).join("") + "</div>";
    var intro = items.length && o.intro !== false && mains.length ? '<p class="rd1">' + App.helpIntro(mains.map(function (m) { return "<b>" + esc(m) + "</b>"; }), hasCheck, hasContext, !!o.hint) + "</p>" : "";
    return { thead: thead, desc: desc, intro: intro, items: items };
  };
  App.headHTML = function (cols, ctx) { return App.tableHead(cols, ctx, {}).thead; };
  /* o: {cols, rows or groups, tail, empty, rowAttrs, cls, fixed, caption, file, help (context of the header help, or false), intro (false: no line),
         hint (true: the line above the table also says where the help is)} */
  App.renderTable = function (o) {
    var cols = o.cols, rows = o.rows || [], body;
    function one(r, i) { return App.rowHTML(cols, r, o.rowAttrs ? o.rowAttrs(r, i) : ""); }
    if (o.groups) {
      /* groups: [{label or labelHTML, rows}] ; a group without rows is left out */
      body = o.groups.map(function (g) {
        if (!g.rows.length) return "";
        var head = g.labelHTML || esc(g.label || "");
        return (head ? '<tr class="grp"><th scope="colgroup" colspan="' + cols.length + '">' + head + "</th></tr>" : "") + g.rows.map(one).join("");
      }).join("") + (o.tail || "");
      if (!body) body = '<tr><td class="na" colspan="' + cols.length + '">' + esc(o.empty || "not available") + "</td></tr>";
    } else if (!rows.length && o.tail !== undefined) {
      body = o.tail;   /* the caller says above the table why there is no row */
    } else if (!rows.length) {
      body = '<tr><td class="na" colspan="' + cols.length + '">' + esc(o.empty || "not available") + "</td></tr>";
    } else {
      body = rows.map(one).join("") + (o.tail || "");
    }
    var colg = "", width = 0;
    if (o.fixed) {
      /* explicit widths: the columns do not move when a row is opened */
      colg = "<colgroup>" + cols.map(function (c) { width += c.w; return '<col style="width:' + c.w + 'px">'; }).join("") + "</colgroup>";
    }
    var hd = App.tableHead(cols, o.help === false ? null : o.help || {}, { help: o.help, intro: o.intro, hint: o.hint });
    return hd.intro + '<div class="tw"><table class="t ' + esc(o.cls || "") + (o.fixed ? ' fixed" style="width:' + width + 'px' : "") + '">' +
      (o.caption ? "<caption>" + esc(o.caption) + "</caption>" : "") + colg +
      hd.thead + "<tbody>" + body + "</tbody></table></div>" + hd.desc + App.fileNote(o.file);
  };

  /* ---- SVG marks ---- */

  /* rho on a fixed axis, with the null band (|rho| below the shuffle threshold) shaded and an optional tick */
  App.rhoBar = function (o) {
    var lo = o.axis[0], hi = o.axis[1], w = o.w || 110, h = 12, rho = num(o.rho), nul = num(o.nul), tick = num(o.tick);
    var s = '<svg class="bar" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="rho ' + esc(o.rho) + '">';
    s += '<rect class="bg" x="0" y="0" width="' + w + '" height="' + h + '"/>';
    if (isFinite(nul)) {
      var a = px(Math.max(lo, -nul), lo, hi, w), b = px(Math.min(hi, nul), lo, hi, w);
      s += '<rect class="null" x="' + f1(a) + '" y="0" width="' + f1(Math.max(0, b - a)) + '" height="' + h + '"/>';
    }
    var z = px(0, lo, hi, w);
    if (isFinite(rho)) {
      var r = px(rho, lo, hi, w), x0 = Math.min(z, r), ww = Math.abs(r - z);
      s += '<rect class="v' + (o.grey ? " grey" : "") + '" x="' + f1(x0) + '" y="3" width="' + f1(Math.max(ww, 1)) + '" height="6"/>';
      if (rho < lo || rho > hi) {
        var e = rho < lo ? 0 : w, d = rho < lo ? 4 : -4;
        s += '<path class="clip" d="M' + f1(e) + " 6 L" + f1(e + d) + " 2 L" + f1(e + d) + ' 10 Z"><title>beyond the axis</title></path>';
      }
    }
    if (isFinite(tick)) {
      var t = px(tick, lo, hi, w);
      s += '<line class="tick" x1="' + f1(t) + '" x2="' + f1(t) + '" y1="0" y2="' + h + '"/>';
    }
    s += '<line class="zero" x1="' + f1(z) + '" x2="' + f1(z) + '" y1="0" y2="' + h + '"/>';
    return s + "</svg>";
  };

  /* p05 - median - p95 of the gene effect on the fixed axis, with the line at -0.5 */
  App.rangeBar = function (o) {
    var ax = o.axis || App.AXIS.effectTargets, lo = ax[0], hi = ax[1], w = o.w || 150, h = 12;
    var a = num(o.p05), m = num(o.median), b = num(o.p95);
    var s = '<svg class="bar" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="p05 ' +
      esc(o.p05) + ", median " + esc(o.median) + ", p95 " + esc(o.p95) + '">';
    s += '<rect class="bg" x="0" y="0" width="' + w + '" height="' + h + '"/>';
    var d = px(App.DEP, lo, hi, w), z = px(0, lo, hi, w);
    s += '<line class="dep" x1="' + f1(d) + '" x2="' + f1(d) + '" y1="0" y2="' + h + '"/>';
    s += '<line class="zero" x1="' + f1(z) + '" x2="' + f1(z) + '" y1="0" y2="' + h + '"/>';
    if (isFinite(a) && isFinite(b)) {
      s += '<line class="rng" x1="' + f1(px(a, lo, hi, w)) + '" x2="' + f1(px(b, lo, hi, w)) + '" y1="6" y2="6"/>';
    }
    if (isFinite(m)) s += '<rect class="med" x="' + f1(px(m, lo, hi, w) - 1.5) + '" y="1" width="3" height="10"/>';
    return s + "</svg>";
  };

  /* one value on the fixed gene-effect axis */
  App.posBar = function (o) {
    var ax = o.axis || App.AXIS.effectTargets, lo = ax[0], hi = ax[1], w = o.w || 150, h = 12, v = num(o.value);
    var s = '<svg class="bar" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="gene effect ' + esc(o.value) + '">';
    s += '<rect class="bg" x="0" y="0" width="' + w + '" height="' + h + '"/>';
    var d = px(App.DEP, lo, hi, w), z = px(0, lo, hi, w);
    s += '<line class="dep" x1="' + f1(d) + '" x2="' + f1(d) + '" y1="0" y2="' + h + '"/>';
    s += '<line class="zero" x1="' + f1(z) + '" x2="' + f1(z) + '" y1="0" y2="' + h + '"/>';
    if (isFinite(v) && o.showBar !== false) {
      var p = px(v, lo, hi, w);
      s += '<rect class="med' + (v < lo || v > hi ? " out" : "") + '" x="' + f1(p - 1.5) + '" y="1" width="3" height="10"/>';
    }
    return s + "</svg>";
  };

  /* axis labels for a fixed axis */
  App.axisSVG = function (ax, w, ticks, h) {
    var lo = ax[0], hi = ax[1];
    h = h || 14;
    var s = '<svg class="axis" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true">';
    ticks.forEach(function (t) {
      var x = px(t, lo, hi, w), anchor = x < 8 ? "start" : x > w - 8 ? "end" : "middle";
      s += '<text x="' + f1(x) + '" y="' + (h - 3) + '" text-anchor="' + anchor + '">' + (t > 0 ? "+" : "") + t + "</text>";
    });
    return s + "</svg>";
  };

  /* One square per cell line or specimen, in the order of ids. byId: id -> row of pnf_mpnst_lines (or undefined).
     Filled when the row's "expressed" cell is True, empty with a thin border when it is not, dashed when there is no row.
     kind: "mp" (MPNST models) or "pn" (pNF specimens), the fill colour. src names the readout source for the hover text. */
  /* The pNF table has gene symbols and no gene identifier. pnf_lookup (pnf_mpnst_ranked, pnf_mpnst_ranked_sensitive) says how a gene was looked for:
     "symbol" (the DepMap symbol is a pNF symbol), "alias" (found under an older symbol), "not in table", "ambiguous", "not looked up".
     A file without the column: found_in_pnf False is read as "not looked up". Only the last three have a cell text; none of them says "not expressed". */
  var NO_ID = "the pNF table has gene symbols and no gene identifier";
  App.PNF_CELL = {
    "not in table": { text: "not in pNF table",
      why: NO_ID + "; it has no row under the DepMap symbol or under an older symbol of the gene. No value, which is not the same as not expressed" },
    "ambiguous": { text: "ambiguous in pNF table",
      why: NO_ID + "; the older symbol that is in it does not identify this gene alone (more than one row, or the symbol of another gene), so no value is taken" },
    "not looked up": { text: "symbol not matched",
      why: NO_ID + "; the DepMap symbol is not one of its symbols and no older symbol was looked up for this gene, so the gene can be there under another name" }
  };
  App.PNF_LOOKED_UP = "an older symbol was looked up for every mRNA among the first 50 of either end of a target";
  App.SQ_NO_PCT = "squares without a percentile (MPNST or pNF): the gene is outside the common gene set that the percentiles are computed over (no pNF value, or found under an older symbol)";
  /* a gene without a row of the pNF table where no pnf_lookup is at hand (mRNA lookup) */
  App.NO_PNF_ROW = NO_ID + "; no row was matched for this gene under its DepMap symbol, or under an older symbol where one was looked up (" +
    "the targets, every mRNA among the first 50 of either end of a target and the resistant-end mRNAs with p_fwer < 0.05). No value, which is not the same as not expressed";
  App.pnfLookup = function (a) {
    if (!a) return "";
    if (a.pnf_lookup !== undefined && a.pnf_lookup !== "") return a.pnf_lookup;
    return a.found_in_pnf === "False" ? "not looked up" : "symbol";
  };
  /* replication-dependent histone genes with an HGNC cluster symbol (H2ACn, H2BCn, H3Cn, H4Cn; the pattern of scripts/site_check.py): they read much higher
     in the pNF table than in DepMap, as a family. H1-n and the variant histones (H1-10, H3-3A, MACROH2A2, H2AZ1) are not matched: the note is not about them */
  App.isHistone = function (g) { return /^H(1|2A|2B|3|4)C\d+$/.test(g); };
  App.SQ = 11;        /* side of a square, px */
  App.SQ_GAP = 3;
  App.squares = function (ids, byId, src, label, kind) {
    var sz = App.SQ, gap = App.SQ_GAP, w = ids.length * (sz + gap), h = sz + 2, s;
    s = '<span class="marks" tabindex="0" role="group" aria-label="' + esc(label || "") + '" data-src="' + esc(src) + '">' +
      '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">';
    ids.forEach(function (id, i) {
      var r = byId ? byId[id] : null, cls = !r ? "na" : App.isTrue(r.expressed) ? "on" : "off";
      s += '<rect class="m sq ' + (kind === "pn" ? "pn " : "mp ") + cls + '" data-line="' + esc(id) + '" x="' + (i * (sz + gap) + 1) + '" y="1" width="' + (sz - 1) + '" height="' + (sz - 1) + '"/>';
    });
    return s + "</svg></span>";
  };

  function jitter(id) {
    var h = 0, i;
    for (i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return (h % 9) - 4;
  }

  /* One row of the lineage strip chart. pts: [{id, v (number), mark (bool)}].
     noDep: no line at -0.5 (a composite is a mean z-score, not a gene effect). */
  App.stripRow = function (pts, src, label, w, noDep) {
    var ax = App.AXIS.effectStrip, lo = ax[0], hi = ax[1], h = 16;
    w = w || 540;
    var d = px(App.DEP, lo, hi, w), z = px(0, lo, hi, w), late = "";
    var s = '<span class="marks strip" tabindex="0" role="group" aria-label="' + esc(label || "") + '" data-src="' + esc(src) + '">' +
      '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      (noDep ? "" : '<line class="dep" x1="' + f1(d) + '" x2="' + f1(d) + '" y1="0" y2="' + h + '"/>') +
      '<line class="zero" x1="' + f1(z) + '" x2="' + f1(z) + '" y1="0" y2="' + h + '"/>';
    pts.forEach(function (p) {
      var out = p.v < lo || p.v > hi;
      var c = '<circle class="m dot' + (out ? " out" : "") + (p.mark ? " mk" : "") + '" data-line="' + esc(p.id) + '" cx="' +
        f1(Math.min(w - 3, Math.max(3, px(p.v, lo, hi, w)))) + '" cy="' + (8 + (p.mark ? 0 : jitter(p.id))) + '" r="' + (p.mark ? 3.4 : 2.3) + '"/>';
      if (p.mark) late += c; else s += c;
    });
    return s + late + "</svg></span>";
  };

  /* ---- column sets shared by the views and the tests ---- */
  App.tables = {};

  /* mRNAs of one end of one anchor (rows of by_anchor/tolerance_expression/<ANCHOR>.csv) in the order given, fixed column widths.
     No cell and no bar depends on p_fwer: it is a column. Grey says that an effect is small (|rho| below a threshold), in two columns only.
     The context of the header help (comp, nExpr, zeroM, zeroP ...) is given to renderTable by the view.
     ctx: {end, nul, drugRho: gene -> cell of data/drug_rho.csv (drug_GPX4I), drugThr: smallest |rho| with p_fwer < 0.05 for it,
           sq: draw the MPNST / pNF columns, ranked: gene -> row of by_anchor/pnf_mpnst_ranked (resistant end) or pnf_mpnst_ranked_sensitive,
           lines: gene -> id -> row of pnf_mpnst_lines or pnf_mpnst_lines_sensitive, mpnst: [ids], pnf: [ids], anchor}
     The four MPNST / pNF columns are the same at both ends: only the files differ. */
  App.tables.tolerance = function (ctx) {
    var sens = ctx.end === "sensitive", axis = sens ? App.AXIS.rhoSensitive : App.AXIS.rhoResistant, nul = num(ctx.nul), thr = num(ctx.drugThr);
    var rk = sens ? "rank_sensitive" : "rank_resistant";
    var wm = (ctx.mpnst || []).length * (App.SQ + App.SQ_GAP) + 4, wp = (ctx.pnf || []).length * (App.SQ + App.SQ_GAP) + 4;
    var cols = [
      { key: rk, label: "rank", cls: "n", w: 36, help: "tol.rank" },
      { key: "gene", label: "mRNA", w: 140, cls: "clip", help: "tol.gene", html: function (r) {
        return '<button class="exp" type="button" aria-expanded="false" title="checks of this gene">+</button> ' +
          '<a href="' + App.buildRoute("gene", r.gene) + '">' + esc(r.gene) + "</a>" +
          (App.isTrue(r.is_member) ? ' <span class="dim">(own mRNA)</span>' : "");
      } },
      { key: "_bar", label: "", labelHTML: App.axisSVG(axis, 110, sens ? [0, 0.2, 0.4] : [-0.4, -0.2, 0]), cls: "barc", w: 120, help: "tol.bar",
        html: function (r) { return App.rhoBar({ rho: r.rho, nul: ctx.nul, tick: r.rho_emt_nrf2, axis: axis }); } },
      { key: "rho", label: "rho", cls: "n", w: 54, help: "tol.rho" },
      { key: "rho_emt_nrf2", label: "rho, EMT + NRF2 removed", cls: "n", w: 70, help: "tol.emt",
        rowCls: function (r) { return Math.abs(num(r.rho_emt_nrf2)) < nul ? "dim" : ""; } },
      { key: "p_fwer", label: "p_fwer", cls: "n", w: 58, help: "tol.p",
        text: function (r) { return App.pFwer(r.p_fwer); } },
      { key: "_drug", label: "rho, GPX4 inhibitors", cls: "n", w: 70, help: "tol.drug",
        text: function (r) { var c = ctx.drugRho && ctx.drugRho[r.gene]; return c === undefined ? "" : c; },
        rowCls: function (r) { var c = ctx.drugRho && ctx.drugRho[r.gene]; return isFinite(thr) && Math.abs(num(c)) < thr ? "dim" : ""; } }
    ];
    if (!ctx.sq) return cols.concat([{ key: "_fill", label: "", w: wm + wp + 128 }]);
    return cols.concat([
      { key: "_mpnst", label: "MPNST models", cls: "sqc", w: wm, help: "tol.mpnst", html: function (r) {
        var by = ctx.lines && ctx.lines[r.gene];
        return by ? App.squares(ctx.mpnst || [], by, "sq:" + r.gene, r.gene + ", MPNST models", "mp") : "";
      } },
      { key: "_wpm", label: "percentile in sample", cls: "n", w: 64, help: "tol.wpm",
        text: function (r) { var a = ctx.ranked && ctx.ranked[r.gene]; return a ? a.wp_mpnst : ""; } },
      { key: "_pnf", label: "pNF specimens", cls: "sqc", w: wp, help: "tol.pnf", html: function (r) {
        var a = ctx.ranked && ctx.ranked[r.gene], by = ctx.lines && ctx.lines[r.gene];
        var c = App.PNF_CELL[App.pnfLookup(a)];
        if (c) return '<span class="dim" title="' + esc(c.why) + '">' + esc(c.text) + "</span>";
        return by ? App.squares(ctx.pnf || [], by, "sq:" + r.gene, r.gene + ", pNF specimens", "pn") : "";
      } },
      { key: "_wpp", label: "percentile in sample", cls: "n", w: 64, help: "tol.wpp",
        text: function (r) { var a = ctx.ranked && ctx.ranked[r.gene]; return a ? a.wp_pnf : ""; } }
    ]);
  };

  /* cells of tolerance_top.csv; the first five identify the row, the rest summarise its checks */
  App.tables.top = function () {
    var V = "variants of the analysis", W = "variant with the smallest |rho|", L = "variants with >= 500 lines",
      P = "inside Peripheral Nervous System", R = "this mRNA against every dependency";
    return [
      { key: "gene", label: "mRNA", help: "top.gene" },
      { key: "end", label: "end", help: "top.end" },
      { key: "rho", label: "rho", cls: "n", help: "top.rho" },
      { key: "rank", label: "rank", cls: "n", help: "top.rank" },
      { key: "p_fwer", label: "p_fwer", cls: "n", help: "top.p", text: function (r) { return App.pFwer(r.p_fwer); } },
      { key: "n_variants_same_sign", group: V, ghelp: "top.gV", label: "same sign", cls: "n", help: "top.same" },
      { key: "n_variants_p05_same_sign", group: V, ghelp: "top.gV", label: "same sign and p < 0.05", cls: "n", help: "top.samep" },
      { key: "n_variants", group: V, ghelp: "top.gV", label: "of", cls: "n", help: "top.of" },
      { key: "weakest_variant", group: W, ghelp: "top.gW", label: "variant", help: "top.wname" },
      { key: "rho_weakest", group: W, ghelp: "top.gW", label: "rho", cls: "n", help: "top.wrho" },
      { key: "p_weakest", group: W, ghelp: "top.gW", label: "p", cls: "n", help: "top.wp" },
      { key: "n_variants_500_p05_same_sign", group: L, ghelp: "top.gL", label: "same sign and p < 0.05", cls: "n", help: "top.l500p" },
      { key: "n_variants_500", group: L, ghelp: "top.gL", label: "of", cls: "n", help: "top.l500" },
      { key: "rho_pns", group: P, ghelp: "top.gP", label: "rho", cls: "n", help: "top.pns" },
      { key: "p_pns", group: P, ghelp: "top.gP", label: "p", cls: "n", help: "top.ppns" },
      { key: "reverse_rank", group: R, ghelp: "top.gR", label: "rank of the target", cls: "n", help: "top.rev" },
      { key: "reverse_n_genes", group: R, ghelp: "top.gR", label: "of", cls: "n", help: "top.revn" }
    ];
  };

  /* rows of ctrp_anchor_agreement.csv. drugName: optional function, drug variable -> the name shown */
  App.tables.agreement = function (withAnchor, drugName) {
    var c = [
      { key: "drug", label: "drug variable", help: "agr.drug" },
      { key: "n_lines", label: "lines", cls: "n", help: "agr.n" },
      { key: "rho_lines", label: "rho over lines", cls: "n", help: "agr.rho" },
      { key: "rank_lines", labelHTML: 'rank among dependencies<span id="ndepc"></span>', cls: "n", help: "agr.rank" },
      { key: "rho_profiles", label: "rho of expression profiles", cls: "n", help: "agr.prof" },
      { key: "profile_percentile_other", label: "percentile among other single agents", cls: "n", help: "agr.pct" },
      { key: "n_other_single_agents", label: "of", cls: "n", help: "agr.nother" }
    ];
    if (drugName) c[0].text = function (r) { return drugName(r.drug); };
    if (withAnchor) c.unshift({ key: "anchor", label: "target", help: "agr.anchor" });
    return c;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
