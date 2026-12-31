/* The seven views. Each loads only the files it needs and writes HTML into #view. Extends globalThis.App. */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});
  var esc = App.esc, num = App.num, T = "data/tables/", BA = "data/by_anchor/";
  var DRUGS = ["GPX4I", "erastin", "RSL3", "ML210", "ML162"];
  var DRUG_NAME = { GPX4I: "GPX4 inhibitors", erastin: "erastin", RSL3: "RSL3", ML210: "ML210", ML162: "ML162" };
  var ONE_MEASUREMENT = "RSL3, ML210, ML162: one measurement";
  var ONE_AXIS = "one correlated axis: one result";
  var MZ = "mean z of members";              /* what a composite value is; never called gene effect, never judged against -0.5 */
  var NOT_SEL = "not a selective dependency";
  var PNF_SLICES = ["SEC_AXIS", "GPX4", "TXNRD1"];
  var TOP_N = 50;                            /* rows of one end of a target shown first, and the rows of that end that have MPNST / pNF squares */
  var GJA1_VIEW = "GJA1 view";
  /* the six tables of scripts/19_gja1.py; dep and rank are large and are asked for by the GJA1 view only */
  var GJ = { targets: T + "gja1_targets.csv", sets: T + "gja1_sets.csv", checks: T + "gja1_checks.csv", prog: T + "gja1_programme.csv",
    dep: T + "gja1_dependencies.csv", rank: T + "gja1_gene_ranking.csv" };
  /* the eight tables of scripts/22_erbb3.py that are exported */
  var ERBB3_VIEW = "ERBB3 view";
  var EB = { anchors: T + "erbb3_anchors.csv", subsets: T + "erbb3_subsets.csv", drug: T + "erbb3_drug.csv", cal: T + "erbb3_calibration.csv", checks: T + "erbb3_checks.csv",
    prog: T + "erbb3_programme.csv", pgenes: T + "erbb3_programme_genes.csv", psize: T + "erbb3_programme_size.csv" };
  var GJ_SHARED = "shared, without PGD, HMGCR, DHODH", GJ_CONTROL = "control, all sets";     /* rows of gja1_sets.csv behind gja1_gene_ranking.csv */
  /* OmicsSomaticMutationsMatrixDamaging (scripts/16_pnf_mpnst.py): small variants only */
  var NF1_CODE = { "0": "no damaging small variant called", "1": "summed allele fraction of the damaging variants <= 0.95", "2": "summed allele fraction of the damaging variants > 0.95" };
  App.views = {};
  App.sqIndex = Object.create(null);     /* gene -> sample id -> row of pnf_mpnst_lines (filled as tables arrive) */

  function view() { return document.getElementById("view"); }
  function set(html) { view().innerHTML = html; }
  function hold(html) { if (!App.keep) set(html); }
  function stale(tok) { return tok !== App.navTok; }
  function na(what) { return '<p class="na">' + esc(what) + ": not available</p>"; }
  function dim(text) { return ' <span class="dim">' + esc(text) + "</span>"; }
  /* lookups have no prototype: a name typed into the address bar ("constructor") is not found */
  function by(tab, key) {
    var m = Object.create(null);
    if (tab) tab.objs.forEach(function (r) { if (!(r[key] in m)) m[r[key]] = r; });
    return m;
  }
  function link(view_, arg, text, params) {
    return '<a href="' + App.buildRoute(view_, arg, params) + '">' + esc(text === undefined ? arg : text) + "</a>";
  }
  function toggle(route, key, value, text, on) {
    var p = Object.assign({}, route.params);
    delete p.sec;
    if (value === null) delete p[key]; else p[key] = value;
    return '<a class="tg' + (on ? " on" : "") + '" href="' + App.buildRoute(route.view, route.arg, p) + '"' + (on ? ' aria-current="true"' : "") + ">" + esc(text) + "</a>";
  }
  function facts(pairs) {
    return '<dl class="facts">' + pairs.filter(function (p) { return p; }).map(function (p) {
      return "<div><dt>" + esc(p[0]) + "</dt><dd>" + (p[2] ? p[1] : esc(p[1])) + "</dd></div>";
    }).join("") + "</dl>";
  }
  function byLabel(rows, labelOf) {
    return App.LABELS.map(function (l) {
      return { label: "loss is ferroptosis: " + l + (l === "established" ? " (" + ONE_AXIS + ")" : ""), rows: rows.filter(function (r) { return labelOf(r) === l; }) };
    });
  }
  /* legend sentences for the pNF cells of one end of a target: the cell texts that occur in its file, and the histone genes among the rows drawn */
  function pnfNotes(ranked, drawn) {
    if (!ranked) return "";
    var seen = Object.create(null), found = Object.create(null), out = "";
    ranked.objs.forEach(function (r) { var k = App.pnfLookup(r); seen[k] = true; if (k === "symbol" || k === "alias") found[r.gene] = true; });
    Object.keys(App.PNF_CELL).forEach(function (k) {
      var c = App.PNF_CELL[k];
      if (seen[k]) out += " " + c.text.charAt(0).toUpperCase() + c.text.slice(1) + ": " + c.why + ".";
    });
    if (out && "pnf_lookup" in ranked.idx) out += " " + App.PNF_LOOKED_UP.charAt(0).toUpperCase() + App.PNF_LOOKED_UP.slice(1) + ".";
    if (ranked.objs.some(function (r) { return r.wp_mpnst === ""; })) out += " " + App.SQ_NO_PCT.charAt(0).toUpperCase() + App.SQ_NO_PCT.slice(1) + ".";
    var hist = drawn.filter(function (g) { return found[g] && App.isHistone(g); });
    if (hist.length) out += " Histone genes (" + hist.join(", ") + ") read much higher in the pNF table than in DepMap, as the histone family does there: not to be read as biology.";
    return out;
  }
  function indexLines(tab) {
    if (!tab) return;
    tab.objs.forEach(function (r) {
      (App.sqIndex[r.gene] || (App.sqIndex[r.gene] = Object.create(null)))[r.id] = r;
    });
  }
  function sampleIds(samples) {
    var o = { mpnst: [], pnf: [], screened: [], all: Object.create(null) };
    if (!samples) return o;
    samples.objs.forEach(function (s) {
      o.all[s.id] = s;
      if (s.dataset === "DepMap MPNST") { o.mpnst.push(s.id); if (App.isTrue(s.has_crispr)) o.screened.push(s.id); }
      else if (s.group === "pNF NF1-/-") o.pnf.push(s.id);
    });
    return o;
  }
  function distinct(ids, all, key) {
    var seen = Object.create(null), n = 0;
    ids.forEach(function (i) { var v = all[i][key]; if (!(v in seen)) { seen[v] = 1; n++; } });
    return n;
  }
  /* smallest and largest cell of a column over some samples, as cell text */
  function cellRange(ids, all, key) {
    var lo = null, hi = null;
    ids.forEach(function (i) {
      var c = all[i][key], v = num(c);
      if (!isFinite(v)) return;
      if (lo === null || v < num(lo)) lo = c;
      if (hi === null || v > num(hi)) hi = c;
    });
    return lo === null ? "" : lo === hi ? lo : lo + " to " + hi;
  }
  function groupName(g) {
    if (g === "MPNST with CRISPR") return "MPNST, CRISPR-screened";
    if (g === "MPNST without CRISPR") return "MPNST, not CRISPR-screened";
    return g;
  }
  /* one name per line on the whole page: the name of the MPNST / pNF table where the line is in it */
  function lineName(id, L) {
    var s = App.samplesById && App.samplesById[id];
    return s ? s.line : L ? L.StrippedCellLineName : id;
  }
  function threshold(tab, drug, kind) {
    var r = tab ? tab.objs.filter(function (x) { return x.drug === drug && x.kind === kind; })[0] : null;
    return r || null;
  }
  /* class of a rho cell against the smallest |rho| that passed p_fwer < 0.05 (row of drug_thresholds.csv; an empty cell = no row passed) */
  function below(cell, thr) {
    if (!thr || cell === "" || cell === undefined) return false;
    return thr.threshold === "" || Math.abs(num(cell)) < num(thr.threshold);
  }
  function passNote(thr) {
    if (!thr) return "";
    return thr.threshold === "" ? "no row has p_fwer < 0.05" :
      "|rho| below " + thr.threshold + ", the smallest |rho| with p_fwer < 0.05 (" + thr.n_rows_pass + " rows pass)";
  }
  /* the threshold cell of a row of drug_thresholds.csv for the header help: "" = no row passes; undefined = the file is not there */
  function thrOf(thr) { return thr ? thr.threshold : undefined; }
  var COMPOSITE_RANK = "A composite is not one of the ranked genes: its rank is 1 + the number of genes with a larger rho.";

  /* dependent = gene effect < -0.5, decided on the unrounded value: the cell text of data/effect.csv decides,
     unless the cell is listed in data/effect_exceptions.csv (exc: its row there) */
  App.isDependent = function (cell, exc) {
    if (exc) return App.isTrue(exc.dependent);
    return num(cell) < App.DEP;
  };

  /* ---- hover readouts: text lines for a mark, from the tables already loaded ---- */
  App.tipFor = function (src, id) {
    var k = src.indexOf(":"), kind = src.slice(0, k), arg = src.slice(k + 1), s, r;
    if (kind === "sq") {
      r = App.sqIndex[arg] && App.sqIndex[arg][id];
      s = App.samplesById && App.samplesById[id];
      if (!r) return [s ? s.line : id, s ? groupName(s.group) : "", arg + ": no value for this sample"];
      var unit = /TPM/.test(r.unit) ? "TPM" : /CPM/.test(r.unit) ? "CPM" : "";
      return [r.line, groupName(r.group), arg + " " + r.value + " " + r.unit,
        r.within_sample_percentile === "" ? "percentile in sample: not computed (gene outside the common gene set)" :
          "percentile in sample " + r.within_sample_percentile,
        App.isTrue(r.expressed) ? "expressed (>= 1 " + unit + ")" : "not expressed (< 1 " + unit + ")"];
    }
    if (kind === "fx" || kind === "fz") {      /* fx: gene effect of a gene; fz: mean z of the members of a composite */
      var L = App.linesById && App.linesById[id], E = App.effectById && App.effectById[id], fx = App.effectTab;
      if (!L) return [id];
      var out = [lineName(id, L), L.OncotreeLineage, L.OncotreePrimaryDisease,
        arg + (kind === "fz" ? ", " + MZ + " " : " gene effect ") + (E && fx ? E[fx.idx[arg]] : ""), "sgRNA library " + L.library];
      if (App.isTrue(L.in_ctrp)) out.push("AUC (larger = less sensitive): RSL3 " + (L.auc_RSL3 || "-") + ", ML210 " + (L.auc_ML210 || "-"));
      return out;
    }
    return [id];
  };

  /* ================= 1. Targets ================= */
  App.views.targets = function (route, tok) {
    hold('<h1>Targets</h1><p class="loading">loading</p>');
    var want = { anchors: T + "tolerance_anchors.csv", rank: T + "gene_ranking.csv", agr: T + "ctrp_anchor_agreement.csv",
      tg: T + "pnf_mpnst_targets.csv", samples: T + "pnf_mpnst_samples.csv", thr: "data/drug_thresholds.csv" };
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      if (!d.anchors) { set("<h1>Targets</h1>" + na(want.anchors)); return; }
      var rank = by(d.rank, "gene"), tg = by(d.tg, "gene"), ag = Object.create(null), ids = sampleIds(d.samples);
      if (d.agr) d.agr.objs.forEach(function (r) { if (r.drug === "GPX4I") ag[r.anchor] = r; });
      var all = !!route.params.all, isAnchor = Object.create(null), thr = threshold(d.thr, "GPX4I", "dependency");
      var rows = d.anchors.objs.map(function (a) {
        isAnchor[a.anchor] = true;
        var comp = a.kind === "composite", g = rank[a.anchor];
        /* one source for a single gene (gene_ranking.csv); a composite has its mean over the members in tolerance_anchors.csv */
        return { name: a.anchor, a: a, comp: comp, label: a.loss_is_ferroptosis, frac: !comp && g ? g.frac_dependent : a.frac_dependent, g: g, ag: ag[a.anchor], tg: tg[a.anchor] };
      });
      var rest = [];
      if (all && d.rank) {
        rest = d.rank.objs.filter(function (g) { return !isAnchor[g.gene]; }).map(function (g) {
          return { name: g.gene, a: null, comp: false, label: tg[g.gene] ? tg[g.gene].loss_is_ferroptosis : "", frac: g.frac_dependent, g: g, ag: null, tg: tg[g.gene] };
        });
      }
      var nM = ids.mpnst.length, G = "dependency vs GPX4-inhibitor sensitivity";
      function greyG(r) { return r.ag && below(r.ag.rho_lines, thr) ? "dim" : ""; }
      var cols = [
        { key: "name", label: "target", help: "targets.name", html: function (r) {
          return link("target", r.name) + (r.comp ? dim(r.a.members) : "");
        } },
        { key: "label", label: "loss is ferroptosis", help: "targets.label", html: function (r) { return App.chip(r.label); } },
        { key: "frac", label: "% lines dependent", cls: "n", help: "targets.frac", text: function (r) { return App.fracPct(r.frac); } },
        { key: "mean", label: "mean gene effect", cls: "n", help: "targets.mean", text: function (r) { return r.g ? r.g.mean_effect : ""; } },
        { key: "_bar", labelHTML: App.axisSVG(App.AXIS.effectTargets, 150, [-3, -2, -1, 0]), cls: "barc", help: "targets.bar",
          html: function (r) { return r.g ? App.rangeBar({ p05: r.g.p05, median: r.g.median, p95: r.g.p95 }) : ""; } },
        { key: "_grho", group: G, ghelp: "targets.g", label: "rho", cls: "n", help: "targets.grho",
          text: function (r) { return r.ag ? r.ag.rho_lines : ""; }, rowCls: greyG },
        { key: "_grank", group: G, ghelp: "targets.g", labelHTML: 'rank<span id="ndep"></span>', cls: "n", help: "targets.grank",
          text: function (r) { return r.ag ? r.ag.rank_lines : ""; }, rowCls: greyG },
        { key: "_md", label: "MPNST models dependent", cls: "n", help: "targets.md",
          text: function (r) { return r.tg && r.tg.mpnst_n_dependent !== "" ? r.tg.mpnst_n_dependent + " of " + r.tg.mpnst_n_with_effect : ""; } },
        { key: "_me", label: "MPNST models expressed", cls: "n", help: "targets.me",
          text: function (r) { return r.tg && r.tg.mpnst_n_expressed !== "" ? r.tg.mpnst_n_expressed + (nM ? " of " + nM : "") : ""; } }
      ];
      var groups = byLabel(rows, function (r) { return r.label; });
      if (rest.length) groups.push({ label: NOT_SEL, rows: rest });
      var files = [want.anchors, want.rank, want.agr, want.tg, want.thr];
      set("<h1>Targets</h1>" +
        '<div class="intro"><p><b>Which cancer cell lines depend on a ferroptosis gene for viability, and what distinguishes the lines that do not?</b></p>' +
        "<ul><li>Pick a gene from the list below (a target).</li>" +
        "<li>You get two gene lists: mRNAs higher in the less dependent lines (knockout costs little viability), and mRNAs higher in the more dependent lines.</li>" +
        "<li>Each listed mRNA also shows whether it is expressed in MPNST and plexiform neurofibroma (pNF) cells, and whether sensitivity to GPX4 inhibitors agrees.</li></ul>" +
        "<p>Data: DepMap CRISPR knockout screens and CTRP drug response. These are correlations across cell lines, not experiments. " +
        "Point at a column name to see what the number means.</p></div>" +
        '<p class="opts">' + toggle(route, "all", null, "selective targets and composites", !all) + " " +
        toggle(route, "all", "1", "all " + (d.rank ? d.rank.rows.length + " " : "") + "gene-set genes", all) + "</p>" +
        App.renderTable({ cols: cols, groups: groups, cls: "click", file: files, help: { thr: thrOf(thr) }, hint: true,
          rowAttrs: function (r) { return ' data-href="' + App.buildRoute("target", r.name) + '"'; } }) +
        '<p class="cap">Label (loss_is_ferroptosis): by annotation, not a result. ' +
        "Bar: p05, median, p95 of the gene effect over the cohort lines, fixed axis; dashed line at -0.5 (dependent below). " +
        "A composite is the " + MZ + ": no gene effect, no bar; its % lines dependent is the mean over members.</p>" +
        '<p class="cap">' + esc(G + ": rho over lines of -effect with -AUC (mean z of RSL3, ML210, ML162); rank 1 = most associated with sensitivity. " +
        (thr ? "Grey: " + passNote(thr) + ". " : "") + COMPOSITE_RANK) + "</p>");
      /* the number of ranked dependencies is one cell (n_genes) of a large table: read after the view is drawn */
      App.loadHead(T + "ctrp_dependency.csv").then(function (head) {
        var el = document.getElementById("ndep");
        if (el && !stale(tok) && head && head.objs.length && head.objs[0].n_genes) el.textContent = " of " + head.objs[0].n_genes;
      });
    });
  };

  /* ================= 2. Target ================= */
  var SEC = { a: "a. mRNA against dependency", b: "b. Cell lines", c: "c. Drug response" };
  App.views.target = function (route, tok) {
    var A = route.arg, end = route.params.end === "sensitive" ? "sensitive" : "resistant";
    hold("<h1>" + esc(A) + '</h1><p class="loading">loading</p>');
    var want = { anchors: T + "tolerance_anchors.csv", agr: T + "ctrp_anchor_agreement.csv", rank: T + "gene_ranking.csv",
      tg: T + "pnf_mpnst_targets.csv", samples: T + "pnf_mpnst_samples.csv", thr: "data/drug_thresholds.csv", ctl: T + "controls_anchors.csv",
      gja1: T + "gja1_targets.csv", genes: "data/genes.json" };
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      var a = by(d.anchors, "anchor")[A], g = by(d.rank, "gene")[A], tgRow = by(d.tg, "gene")[A], ctl = by(d.ctl, "anchor")[A];
      /* GJA1 mRNA against this dependency: the row of gja1_targets.csv; its rank is among the expressed mRNAs (data/genes.json) */
      var gj = by(d.gja1, "anchor")[A], nExpr = d.genes && d.genes.genes ? d.genes.genes.length.toLocaleString("en-US") : "";
      var ids = sampleIds(d.samples);
      App.samplesById = ids.all;
      if (!a && !g) {
        set("<h1>" + esc(A) + "</h1>" + '<p class="na">not a gene-set gene or composite. ' + link("gene", A, "mRNA lookup for " + A) + "</p>");
        return;
      }
      var comp = !!a && a.kind === "composite", agr = Object.create(null);
      if (d.agr) d.agr.objs.forEach(function (r) { if (r.anchor === A) agr[r.drug] = r; });
      var label = a ? a.loss_is_ferroptosis : (tgRow ? tgRow.loss_is_ferroptosis : "");
      var thrDep = threshold(d.thr, "GPX4I", "dependency"), gi = agr.GPX4I;
      var established = a && d.anchors ? d.anchors.objs.filter(function (x) { return x.loss_is_ferroptosis === "established"; }).map(function (x) { return x.anchor; }) : [];
      var frac = !comp && g ? g.frac_dependent : a.frac_dependent;
      var head = "<h1>" + esc(A) + " " + App.chip(label, true) + (a ? "" : dim(NOT_SEL)) + "</h1>" +
        (label === "established" && established.length > 1 ? '<p class="cap">' + esc(established.join(", ") + " are " + ONE_AXIS + ", not " + established.length + ".") + "</p>" : "") +
        facts([
          comp ? ["members", a.members] : null,
          [comp ? "lines dependent, mean over members" : "lines dependent", App.fracPct(frac)],
          ["n lines", a ? a.n_lines : g.n_lines],
          a ? ["null |rho| (null_max_q95)", a.null_max_q95] : null,
          a ? ["dependency vs GPX4-inhibitor sensitivity", gi ? "rho " + esc(gi.rho_lines) + ", rank " + esc(gi.rank_lines) + '<span id="ndep"></span>' +
            " (1 = most associated with sensitivity)" + (below(gi.rho_lines, thrDep) ? dim(passNote(thrDep)) : "") : "not available", true] : null,
          a && ctl && A !== "SEC_AXIS" ? [(comp ? MZ : "gene effect") + " vs SEC_AXIS, rho (rho_effect_sec_axis)", ctl.rho_effect_sec_axis] : null,
          gj ? ["GJA1 mRNA against this dependency", "rho " + esc(gj.rho) + ", rank " + esc(App.rankText(gj.rank)) + (nExpr ? " of " + nExpr : "") + " (1 = most negative rho)" +
            (a && Math.abs(num(gj.rho)) < num(a.null_max_q95) ? dim("|rho| below the null |rho| of this target (" + a.null_max_q95 + ")") : "") + " " + link("gja1", "", GJA1_VIEW), true] : null
        ]) + '<p class="secnav">' + ["a", "b", "c"].map(function (k) {
          return '<a href="' + App.buildRoute("target", A, { sec: k }) + '" data-scroll="sec-' + k + '">' + esc(SEC[k]) + "</a>";
        }).join(" ") + (App.isGeneSymbol(A, a) ? " " + link("gene", A, "mRNA lookup for " + A) : "") + "</p>";
      set(head + ["a", "b", "c"].map(function (k) {
        return '<section id="sec-' + k + '" tabindex="-1"><h2>' + esc(SEC[k]) + "</h2>" + (k === "c" ? "" : '<p class="loading">loading</p>') + "</section>";
      }).join(""));
      if (a) {
        App.loadHead(T + "ctrp_dependency.csv").then(function (hd) {
          if (stale(tok) || !hd || !hd.objs.length || !hd.objs[0].n_genes) return;
          ["ndep", "ndepc"].forEach(function (i) { var el = document.getElementById(i); if (el) el.textContent = " of " + hd.objs[0].n_genes; });
        });
      }

      var jobs = [];
      /* c. drug response */
      var secC = document.getElementById("sec-c"), hC = "<h2>" + esc(SEC.c) + "</h2>";
      if (!a) secC.innerHTML = hC + '<p class="na">' + esc(NOT_SEL) + ": no drug-response analysis</p>";
      else if (!d.agr) secC.innerHTML = hC + na(want.agr);
      else {
        var thrE = threshold(d.thr, "erastin", "dependency");
        var cName = function (k) { return k === "erastin" ? "erastin (less AUC range)" : DRUG_NAME[k]; };
        secC.innerHTML = hC + App.renderTable({ cols: App.tables.agreement(false, cName), file: want.agr, help: { comp: comp, thr: thrOf(thrDep), thrE: thrOf(thrE) }, groups: [
          { label: "", rows: ["GPX4I", "erastin"].map(function (k) { return agr[k]; }).filter(Boolean) },
          { label: ONE_MEASUREMENT, rows: ["RSL3", "ML210", "ML162"].map(function (k) { return agr[k]; }).filter(Boolean) }] }) +
          '<p class="cap">' + esc("x = -effect and -AUC (larger AUC = less sensitive): positive rho over lines = the more dependent lines are the more drug-sensitive. " +
          "GPX4 inhibitors = mean z-scored AUC of RSL3, ML210 and ML162. " +
          (thrDep ? "GPX4 inhibitors: the smallest |rho| with p_fwer < 0.05 is " + thrDep.threshold + " (" + thrDep.n_rows_pass + " rows pass). " : "") +
          (thrE && thrE.threshold === "" ? "Erastin: no dependency has p_fwer < 0.05. " : "") + (comp ? COMPOSITE_RANK : "")) + "</p>";
      }

      /* a. mRNA against dependency */
      var secA = document.getElementById("sec-a"), hA = "<h2>" + esc(SEC.a) + "</h2>";
      if (!a) {
        var tcols = [["kind", "kind", "ns.kind"], ["frac_dependent", "fraction of lines dependent", "ns.frac"], ["mpnst_n_dependent", "MPNST models dependent", "ns.md"],
          ["mpnst_n_with_effect", "of (screened)", "ns.mn"], ["mpnst_effect_median", "MPNST median gene effect", "ns.meff"], ["mpnst_n_expressed", "MPNST models expressed", "ns.me"],
          ["mpnst_median", "MPNST median, log2(TPM+1)", "ns.mmed"], ["pnf_n_expressed", "pNF specimens expressed", "ns.pe"], ["pnf_median", "pNF median, log2(CPM+1)", "ns.pmed"],
          ["wp_mpnst", "MPNST median percentile in sample", "ns.wpm"], ["wp_pnf", "pNF median percentile in sample", "ns.wpp"], ["expression_class", "expression class", "ns.cls"]
        ].map(function (k) { return { key: k[0], label: k[1], help: k[2], cls: "n" }; });
        secA.innerHTML = hA + '<p class="na">' + esc(NOT_SEL) + ": no mRNA analysis</p>" +
          (tgRow ? "<h3>MPNST models and pNF specimens</h3>" + App.renderTable({ cols: tcols, rows: [tgRow], file: want.tg, hint: true }) +
            '<p class="cap">Descriptive. Read as expressed or not (TPM or CPM &gt;= 1); TPM and CPM levels are not comparable. Per model and specimen: ' +
            link("gene", A, "mRNA lookup for " + A) + ".</p>" : "");
      } else {
        var sens = end === "sensitive", wantA = { te: BA + "tolerance_expression/" + A + ".csv", rho: "data/drug_rho.csv" };
        /* the MPNST / pNF cells of an end: one row per gene (pnf_mpnst_ranked: resistant end, first TOP_N and p_fwer < 0.05;
           pnf_mpnst_ranked_sensitive: sensitive end, first TOP_N) and one row per gene and sample (pnf_mpnst_lines, pnf_mpnst_lines_sensitive),
           for every target. data/drug_rho.csv (every expressed gene) is read once and kept. */
        var sfx = sens ? "_sensitive/" : "/";
        wantA.ranked = BA + "pnf_mpnst_ranked" + sfx + A + ".csv";
        wantA.lines = BA + "pnf_mpnst_lines" + sfx + A + ".csv";
        jobs.push(App.need(wantA).then(function (s) {
          if (stale(tok)) return;
          indexLines(s.lines);
          var h = hA;
          if (!s.te) { secA.innerHTML = h + na(wantA.te); return; }
          /* every row of this end, by rank; p_fwer is a column and decides nothing here */
          var rk = sens ? "rank_sensitive" : "rank_resistant";
          var rows = s.te.objs.filter(function (r) { var v = num(r.rho); return sens ? v > 0 : v < 0; })
            .sort(function (x, y) { return num(x[rk]) - num(y[rk]); });
          var showAll = !!route.params.all, first = rows.slice(0, TOP_N), rest = rows.slice(TOP_N);
          var thrX = threshold(d.thr, "GPX4I", "expression");
          /* squares only for the genes of this target's own files (App.sqIndex also holds genes of tables read earlier) */
          var own = Object.create(null), sq = !!s.lines || !!s.ranked;
          if (s.lines) s.lines.objs.forEach(function (r) { own[r.gene] = App.sqIndex[r.gene]; });
          var ctx = { end: end, nul: a.null_max_q95, drugRho: drugRhoOf(s.rho), drugThr: thrX ? thrX.threshold : "", sq: sq,
            ranked: by(s.ranked, "gene"), lines: own, mpnst: ids.mpnst, pnf: ids.pnf, anchor: A };
          var cols = App.tables.tolerance(ctx);
          var attrs = function (r) { return ' class="xr" data-gene="' + esc(r.gene) + '" data-anchor="' + esc(A) + '" data-end="' + end + '"'; };
          var tail = "";
          if (rest.length) {
            tail = '<tr class="more"><td colspan="' + cols.length + '">' + toggle(route, "all", showAll ? null : "1",
              showAll ? "show the first " + TOP_N + " rows" : "show all rows (" + rows.length + ")", false) + "</td></tr>";
            if (showAll) tail += rest.map(function (r) { return App.rowHTML(cols, r, attrs(r)); }).join("");
          }
          h += '<p class="opts">' + toggle(route, "end", null, "resistant end: mRNA higher in less dependent lines", !sens) + " " +
            toggle(route, "end", "sensitive", "sensitive end: mRNA higher in more dependent lines", sens) + "</p>";
          h += "<h3>" + (sens ? "mRNA higher in more dependent lines, by rho" : "mRNA higher in less dependent lines, by rho") + "</h3>";
          if (!s.rho) h += '<p class="na">rho, GPX4 inhibitors: ' + esc(wantA.rho) + " not available</p>";
          [["ranked", "percentile columns"], ["lines", "MPNST and pNF squares"]].forEach(function (k) {
            if (!s[k[0]]) h += '<p class="na">' + esc(k[1]) + ": " + esc(wantA[k[0]]) + " not available</p>";
          });
          var zeroOf = function (set) { return cellRange(set, ids.all, "zero_percentile"); };
          h += App.renderTable({ cols: cols, rows: first, tail: tail, rowAttrs: attrs, cls: "tol", fixed: true, empty: "no row at this end", hint: true,
            help: { sens: sens, comp: comp, nul: a.null_max_q95, nExpr: nExpr, thrX: thrOf(thrX), zeroM: zeroOf(ids.mpnst), zeroP: zeroOf(ids.pnf) },
            file: [wantA.te, wantA.rho, want.thr].concat(s.ranked ? [wantA.ranked] : [], s.lines ? [wantA.lines] : []) });
          h += '<p class="cap">' + esc("p_fwer = family-wise p over the expressed mRNAs for this target; shown as a column, not used as a filter. " +
            "In the report a tolerance gene is a resistant-end mRNA with p_fwer < 0.05.") + "</p>";
          h += '<p class="cap">' + esc("First " + TOP_N + " rows by " + rk + " (1 = most " + (sens ? "positive" : "negative") + " rho); the file lists the first 100 of each end and every row with p_fwer < 0.05 " +
            "in either estimator (p_fwer_rank_first is a column of the file), so a row beyond rank 100 can have p_fwer >= 0.05. " +
            "Bar: rho, fixed axis; band = |rho| below the null |rho| of this target (null_max_q95 " + a.null_max_q95 + ": the |rho| at which p_fwer is 0.05); " +
            "tick = rho with the EMT and NRF2 scores removed, grey in its column when it is inside that band. " +
            "rho, GPX4 inhibitors: the same mRNA against -AUC" + (thrX ? "; grey = " + passNote(thrX) : "") + ". Click a row for its checks (the first 10 mRNAs of each end, the target's own mRNA not counted).") + "</p>";
          if (sq) {
            var z = cellRange(ids.mpnst.concat(ids.pnf), ids.all, "zero_percentile"), one = cellRange(ids.mpnst.concat(ids.pnf), ids.all, "percentile_of_1");
            h += '<p class="cap"><span class="lg">' + legendSq("mp on") + " MPNST model, expressed " + legendSq("pn on") + " pNF specimen, expressed " +
              legendSq("mp off") + " not expressed " + legendSq("mp na") + " no value</span> " +
              esc("One square per MPNST model (" + ids.mpnst.length + ", from " + distinct(ids.mpnst, ids.all, "origin") + " patients) and pNF NF1-/- specimen (" +
              ids.pnf.length + ", from " + distinct(ids.pnf, ids.all, "origin") + " tumours), for the first " + TOP_N + " rows" + (sens ? ". " : " and every row with p_fwer < 0.05. ") +
              "Expressed = TPM or CPM >= 1. Read as expressed or not: " +
              "TPM and CPM levels are not comparable, and the percentile (median within-sample percentile) still carries the assay difference" +
              (z && one ? " (a gene that is not detected has percentile " + z + ", a gene at 1 TPM or CPM " + one + ")" : "") + ". Descriptive: these lines cannot test tolerance." +
              pnfNotes(s.ranked, (showAll ? rows : first).map(function (r) { return r.gene; }))) + "</p>";
          }
          var notes = ["Correlation over cell lines; none tested by perturbation. Ordered by rho; a difference between neighbouring ranks is not a result."];
          if (!sens && ctl) {
            /* the same sentence for every target: a count of the rows, not a rule for showing them */
            var nB = ctl.n_resistant_beyond_null;
            if (num(nB) > 0) {
              notes.push(nB + (nB === "1" ? " mRNA" : " mRNAs") + " beyond the null |rho|; " + ctl.n_resistant_beyond_null_given_top_gene + " with the mRNA of the first gene (" +
                ctl.top_gene + ") as covariate. A large drop = one expression programme, not independent genes.");
            } else if (nB !== "") {
              notes.push(nB + " mRNAs beyond the null |rho| (" + a.null_max_q95 + ").");
            }
            /* targets of the one established axis share their genes by construction: not counted here */
            var shared = d.ctl.objs.filter(function (x) {
              return x.top_gene === ctl.top_gene && x.anchor !== A && !(label === "established" && x.loss_is_ferroptosis === "established");
            }).map(function (x) { return x.anchor; });
            if (ctl.top_gene && shared.length) notes.push(ctl.top_gene + " is also the first gene of " + shared.join(", ") + ": not specific to this target.");
          }
          if (!sens && label !== "established") notes.push("Loss of " + A + " is not established as ferroptosis (label: " + label + "): an mRNA of this list is not a ferroptosis gene by that fact.");
          if (!comp && num(frac) < 0.05) notes.push(App.fracPct(frac) + " of the lines depend on " + A + ": less dependent here is a ranking by gene effect among mostly non-dependent lines.");
          /* GJA1 among the rows shown: report section 13 says what it is not (the same sentence for every target; what it is read as is in the GJA1 view) */
          var gjRow = sens ? null : (showAll ? rows : first).filter(function (r) { return r.gene === "GJA1"; })[0];
          h += '<p class="cap">' + esc(notes.join(" ")) + (gjRow ? esc(" GJA1 (rank " + gjRow.rank_resistant + ") at this end is not read as a way the cell tolerates the loss, " +
            "whatever its p_fwer (report section 13): ") + link("gja1", "", GJA1_VIEW) + "." : "") + "</p>" +
            (!sens && ctl ? App.fileNote(want.ctl) : "");
          secA.innerHTML = h;
        }));
      }

      /* b. cell lines */
      var secB = document.getElementById("sec-b");
      var wantB = { effect: "data/effect.csv", lines: "data/lines.csv" };
      if (!comp) wantB.bt = "data/by_target/cell_lines_by_target/" + A + ".csv";
      jobs.push(App.need(wantB).then(function (x) {
        if (stale(tok)) return;
        secB.innerHTML = "<h2>" + esc(SEC.b) + "</h2>" + cellLines(A, x, ids, route, comp);
      }));
      return Promise.all(jobs);
    });
  };

  App.isGeneSymbol = function (name, anchorRow) { return !(anchorRow && anchorRow.kind === "composite"); };

  function legendSq(cls) {
    var s = App.SQ;
    return '<svg width="' + (s + 2) + '" height="' + (s + 2) + '" aria-hidden="true"><rect class="sq ' + cls + '" x="1" y="1" width="' + (s - 1) + '" height="' + (s - 1) + '"/></svg>';
  }

  /* gene -> cell of the GPX4-inhibitor column of data/drug_rho.csv; built once per table */
  function drugRhoOf(tab) {
    if (!tab || tab.idx.drug_GPX4I === undefined) return null;
    if (!tab.byGene) {
      var m = Object.create(null), g = tab.idx.gene, c = tab.idx.drug_GPX4I;
      tab.rows.forEach(function (r) { m[r[g]] = r[c]; });
      tab.byGene = m;
    }
    return tab.byGene;
  }

  function setLineIndex(x) {
    if (x.lines && !App.linesById) App.linesById = by(x.lines, "ModelID");
    if (x.effect && !App.effectById) {
      App.effectTab = x.effect; App.effectById = Object.create(null);
      x.effect.rows.forEach(function (r) { App.effectById[r[0]] = r; });
    }
  }

  function cellLines(A, x, ids, route, comp) {
    if (!x.effect) return na("data/effect.csv");
    if (!x.lines) return na("data/lines.csv");
    setLineIndex(x);
    var ci = x.effect.idx[A], what = comp ? MZ : "gene effect";
    if (ci === undefined) return '<p class="na">' + esc(A) + ": no column in data/effect.csv</p>";
    var avana = !!route.params.avana, marked = Object.create(null), pts = [], byLin = Object.create(null);
    ids.screened.forEach(function (i) { marked[i] = true; });
    x.effect.rows.forEach(function (r) {
      var L = App.linesById[r[0]], cell = r[ci];
      if (!L || cell === "" || cell === undefined) return;
      if (avana && L.library !== "Avana only") return;
      var p = { id: r[0], v: Number(cell), cell: cell, L: L, mark: !!marked[r[0]] };
      pts.push(p);
      (byLin[L.OncotreeLineage] || (byLin[L.OncotreeLineage] = [])).push(p);
    });
    function median(a) {
      var s = a.map(function (p) { return p.v; }).sort(function (m, n) { return m - n; }), k = s.length >> 1;
      return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
    }
    var lins = Object.keys(byLin).sort(function (m, n) { return median(byLin[m]) - median(byLin[n]); });
    var W = 540, ax = App.AXIS.effectStrip;
    var h = '<p class="opts">' + toggle(route, "avana", null, "all lines", !avana) + " " + toggle(route, "avana", "1", "Avana-only lines", avana) + "</p>";
    var hx = { comp: comp }, hd = App.tableHead([{ key: "lin", label: "lineage", help: "strip.lin" },
      { key: "_axis", labelHTML: App.axisSVG(ax, W, comp ? [-3, -2, -1, 0, 1] : [-3, -2, -1, -0.5, 0, 1]), cls: "barc", help: "strip.axis" }], hx, { intro: false });
    h += hd.intro + '<div class="tw"><table class="t stripT">' + hd.thead + "<tbody>";
    lins.forEach(function (l) {
      var p = byLin[l].slice().sort(function (m, n) { return m.v - n.v; });
      h += '<tr><th scope="row">' + esc(l) + '</th><td class="barc">' + App.stripRow(p, (comp ? "fz:" : "fx:") + A, l + ", " + A + ", " + what, W, comp) + "</td></tr>";
    });
    h += "</tbody></table></div>" + hd.desc + App.fileNote(["data/effect.csv", "data/lines.csv"]);
    h += '<p class="cap">' + esc("One dot per cell line: " + (comp ? A + ", " + MZ + " (z-scores of the member gene effects: not a gene effect, no dependency threshold)" :
      "gene effect of " + A + "; dashed line at -0.5 (dependent below)") + ". Fixed axis; lineages ordered by median; open dots at the edge are beyond the axis. " +
      "Ringed dots: the MPNST models with a CRISPR screen; nothing else is highlighted.") + "</p>";
    var ms = pts.filter(function (p) { return p.mark; }).sort(function (m, n) { return m.v - n.v; });
    if (ids.screened.length) {
      h += '<p class="mlist">Screened MPNST models, ' + esc(what) + ": " + (ms.length ? ms.map(function (p) {
        return link("line", p.id, lineName(p.id, p.L)) + " " + esc(p.cell);
      }).join("; ") : "none in this selection") + "</p>";
    }
    /* order by the cell; lines with the same cell text in the order of the result table (rank of cell_lines_by_target) */
    var rk = Object.create(null);
    if (x.bt) x.bt.objs.forEach(function (r) { rk[r.ModelID] = (r.group === "sensitive" ? 1 : -1) * num(r.rank); });
    var sorted = pts.slice().sort(function (m, n) {
      if (m.v !== n.v) return m.v - n.v;
      var a = rk[m.id], b = rk[n.id];
      return a !== undefined && b !== undefined && a * b > 0 ? a - b : 0;
    }), N = 25, AUC = "CTRP AUC (larger = less sensitive)";
    var cols = [
      { key: "name", label: "cell line", help: "cl.name", html: function (p) { return link("line", p.id, lineName(p.id, p.L)); } },
      { key: "lin", label: "lineage", cls: "wrap", help: "cl.lin", text: function (p) { return p.L.OncotreeLineage; } },
      { key: "dis", label: "primary disease", cls: "wrap", help: "cl.dis", text: function (p) { return p.L.OncotreePrimaryDisease; } },
      { key: "lib", label: "sgRNA library", help: "cl.lib", text: function (p) { return p.L.library; } },
      { key: "cell", label: what, cls: "n", help: "cl.cell" },
      { key: "rsl3", group: AUC, ghelp: "cl.gauc", label: "RSL3", cls: "n", help: "cl.rsl3", text: function (p) { return p.L.auc_RSL3; } },
      { key: "ml210", group: AUC, ghelp: "cl.gauc", label: "ML210", cls: "n", help: "cl.ml210", text: function (p) { return p.L.auc_ML210; } }
    ];
    var files = ["data/effect.csv", "data/lines.csv"];
    h += '<div class="two"><div><h3>' + N + " most dependent lines</h3>" + App.renderTable({ cols: cols, rows: sorted.slice(0, N), help: hx }) +
      "</div><div><h3>" + N + " least dependent lines</h3>" + App.renderTable({ cols: cols, rows: sorted.slice(-N).reverse(), help: hx, intro: false }) + "</div></div>" + App.fileNote(files);
    /* stated for GPX4 only, and only where KY-screened lines are among the lines shown */
    h += '<p class="cap">' + (A === "GPX4" && !avana ? "The GPX4 gene effect is more spread in KY-screened lines than in Avana-only lines (README; data/tables/annotation_effects.csv), so they are over-represented at both ends. " : "") +
      (comp ? "A high mean z is not the same as not dependent on the members." : "Least dependent is not the same as not dependent.") + "</p>";
    return h;
  }

  /* checks of one gene of one anchor, loaded when a row is opened */
  App.evidence = function (anchor, gene, end) {
    var f = { checks: BA + "tolerance_checks/" + anchor + ".csv", top: BA + "tolerance_top/" + anchor + ".csv",
      rev: BA + "tolerance_reverse/" + anchor + ".csv", ctl: T + "controls_top_genes.csv" };
    return App.need(f).then(function (d) {
      function mine(tab) {
        return tab ? tab.objs.filter(function (r) { return r.gene === gene && (r.anchor === undefined || r.anchor === anchor) && (r.end === undefined || r.end === end); }) : [];
      }
      var top = mine(d.top), ch = mine(d.checks), rev = mine(d.rev), ctl = end === "resistant" ? mine(d.ctl) : [];
      if (!top.length && !ch.length && !rev.length && !ctl.length) {
        return '<p class="na">not checked: the checks cover the first genes of each end, without the target\'s own mRNA (' + esc(f.top) + ")</p>";
      }
      var h = '<div class="ev">', used = [];
      if (top.length) {
        used.push(f.top);
        h += "<div><h4>Summary</h4>" + App.renderTable({ cols: App.tables.top().slice(5), rows: top, intro: false }) + "</div>";
      }
      var variants = ch.filter(function (r) { return r.section === "variant"; }), lin = ch.filter(function (r) { return r.section === "by_lineage"; });
      if (ch.length) used.push(f.checks);
      if (variants.length) {
        h += "<div><h4>Variants of the analysis</h4>" + App.renderTable({ cols: [{ key: "name", label: "variant", help: "var.name" }, { key: "n_lines", label: "lines", cls: "n", help: "var.n" },
          { key: "rho", cls: "n", help: "var.rho" }, { key: "p", label: "p (single test, unadjusted)", cls: "n", help: "var.p" }], rows: variants, intro: false }) + '<p class="cap">variants re-analyse the same lines; not replications</p></div>';
      }
      if (lin.length) {
        h += "<div><h4>Inside each lineage</h4>" + App.renderTable({ cols: [{ key: "name", label: "lineage", help: "lin.name" }, { key: "n_lines", label: "lines", cls: "n", help: "lin.n" },
          { key: "rho", cls: "n", help: "lin.rho" }], rows: lin, intro: false }) + "</div>";
      }
      if (rev.length) {
        used.push(f.rev);
        h += "<div><h4>Reverse: this mRNA against every dependency</h4>" + App.renderTable({ cols: [{ key: "member", label: "target", help: "rev.member" }, { key: "rho_member", label: "rho", cls: "n", help: "rev.rho" },
          { key: "rank_member", label: "rank of the target", cls: "n", help: "rev.rank" }, { key: "n_genes", label: "of", cls: "n", help: "rev.n" },
          { key: "top5", label: "first 5 dependencies", help: "rev.top5" }], rows: rev, intro: false }) + "</div>";
      }
      if (ctl.length) {
        used.push(f.ctl);
        var S = "sgRNA library", M = "target mRNA as covariate", C = "a higher-ranked gene as covariate";
        h += "<div><h4>Controls</h4>" + App.renderTable({ cols: [
          { key: "rho_avana_only", group: S, ghelp: "ctl.gS", label: "rho, Avana-only lines", cls: "n", help: "ctl.avana" },
          { key: "rho_ky_screened", group: S, ghelp: "ctl.gS", label: "rho, KY-screened lines", cls: "n", help: "ctl.ky" },
          { key: "z_ky_vs_avana", group: S, ghelp: "ctl.gS", label: "z of the difference", cls: "n", help: "ctl.z" },
          { key: "r_gene_target_mrna", group: M, ghelp: "ctl.gM", label: "rho of the two mRNAs", cls: "n", help: "ctl.rgt" },
          { key: "rho_given_target_mrna", group: M, ghelp: "ctl.gM", label: "rho", cls: "n", help: "ctl.rgiven" },
          { key: "coexpressed_higher_gene", group: C, ghelp: "ctl.gC", label: "gene", help: "ctl.hgene" },
          { key: "r_coexpressed", group: C, ghelp: "ctl.gC", label: "rho of the two mRNAs", cls: "n", help: "ctl.rco" },
          { key: "rho_given_higher_gene", group: C, ghelp: "ctl.gC", label: "rho", cls: "n", help: "ctl.rhigh" }
        ], rows: ctl, intro: false }) + "</div>";
      }
      return h + "</div>" + App.fileNote(used) + (ch.length ? '<p class="cap">Not shown: the leave-one-lineage-out rows of ' + esc(f.checks) + ".</p>" : "");
    });
  };

  /* ================= 3. Gene ================= */
  App.views.gene = function (route, tok) {
    var G = route.arg;
    hold("<h1>" + esc(G) + ' <span class="dim">mRNA</span></h1><p class="loading">loading</p>');
    var want = { genes: "data/genes.json", anchors: T + "tolerance_anchors.csv", thr: "data/drug_thresholds.csv", rank: T + "gene_ranking.csv",
      samples: T + "pnf_mpnst_samples.csv" };
    var panelPath = T + "pnf_mpnst_lines.csv";
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      var ids = sampleIds(d.samples);
      App.samplesById = ids.all;
      var isTarget = !!by(d.rank, "gene")[G] || !!by(d.anchors, "anchor")[G];
      var links = [isTarget ? link("target", G, "target page for " + G) : "", G === "GJA1" ? link("gja1", "", GJA1_VIEW) : "", G === "ERBB3" ? link("erbb3", "", ERBB3_VIEW) : ""].filter(Boolean);
      var tlink = links.length ? '<p class="secnav">' + links.join(" ") + "</p>" : "";
      var h1 = "<h1>" + esc(G) + ' <span class="dim">mRNA</span></h1>' + tlink;
      if (!d.genes || !d.genes.genes) { set(h1 + na(want.genes)); return; }
      var gi = d.genes.genes.indexOf(G), nG = d.genes.genes.length.toLocaleString("en-US");
      if (gi < 0) {
        set(h1 + '<p class="na">not among the ' + nG + " expressed genes</p>");
        return;
      }
      var chunk = Math.floor(gi / d.genes.chunk_size), cpath = "data/gene_rho/" + ("00" + chunk).slice(-3) + ".csv";
      return App.load(cpath).then(function (ct) {
        if (stale(tok)) return;
        var row = ct ? by(ct, "gene")[G] : null;
        if (!row) { set(h1 + na(cpath)); return; }
        var anchors = d.anchors ? d.anchors.objs : [], slices = Object.create(null), done = false, sqDone = false;
        /* grey says the effect is small: |rho| below the null |rho| of the target (null_max_q95). p_fwer is a column. */
        function grey(a) { return Math.abs(num(row[a.anchor])) < num(a.null_max_q95); }
        function draw() {
          var cols = [
            { key: "anchor", label: "target", help: "gene.target", html: function (a) { return link("target", a.anchor); } },
            { key: "_bar", labelHTML: App.axisSVG(App.AXIS.rhoBoth, 160, [-0.4, -0.2, 0, 0.2, 0.4]), cls: "barc", help: "gene.bar",
              html: function (a) { return App.rhoBar({ rho: row[a.anchor], nul: a.null_max_q95, axis: App.AXIS.rhoBoth, w: 160, grey: grey(a) }); } },
            { key: "_rho", label: "rho", cls: "n", help: "gene.rho", text: function (a) { return row[a.anchor]; } },
            { key: "null_max_q95", label: "null |rho|", cls: "n", help: "gene.nul" },
            { key: "_rank", label: "rank from its end, of " + nG, cls: "n", help: "gene.rank", text: function (a) {
              var s = slices[a.anchor];
              if (s === undefined) return done ? "" : "...";
              if (!s) return "";
              return num(s.rho) < 0 ? s.rank_resistant + " (resistant)" : s.rank_sensitive + " (sensitive)";
            } },
            { key: "_p", label: "p_fwer", cls: "n", help: "gene.p", text: function (a) { var s = slices[a.anchor]; return s ? App.pFwer(s.p_fwer) : ""; } }
          ];
          var h = h1 + "<h2>Against the dependency on each target</h2>" +
            App.renderTable({ cols: cols, groups: byLabel(anchors, function (a) { return a.loss_is_ferroptosis; }), help: { nExpr: nG }, hint: true,
              file: [cpath, want.anchors, BA + "tolerance_expression/<target>.csv"] }) +
            '<p class="cap">Negative rho = this mRNA is higher in the lines that depend less on the target. Band and grey = |rho| below the null |rho| of the target (the |rho| at which p_fwer is 0.05). ' +
            "Rank and p_fwer: listed genes only (first 100 of either end, or p_fwer &lt; 0.05 in either estimator); p_fwer is per target, a column and not a filter.</p>";
          var thr = Object.create(null);
          if (d.thr) d.thr.objs.forEach(function (r) { if (r.kind === "expression") thr[r.drug] = r; });
          var drows = DRUGS.map(function (k) { return { drug: k, rho: row["drug_" + k], thr: thr[k] ? thr[k].threshold : "" }; });
          h += "<h2>Against drug response (CTRP v2)</h2>" + App.renderTable({ cols: [
            { key: "drug", label: "drug variable", help: "gdrug.drug", text: function (r) { return r.drug === "erastin" ? "erastin (less AUC range)" : DRUG_NAME[r.drug]; } },
            { key: "_bar", labelHTML: App.axisSVG(App.AXIS.rhoBoth, 160, [-0.4, -0.2, 0, 0.2, 0.4]), cls: "barc", help: "gdrug.bar",
              html: function (r) { return App.rhoBar({ rho: r.rho, nul: r.thr, axis: App.AXIS.rhoBoth, w: 160, grey: r.thr !== "" && Math.abs(num(r.rho)) < num(r.thr) }); } },
            { key: "rho", label: "rho", cls: "n", help: "gdrug.rho" },
            { key: "thr", label: "smallest |rho| with p_fwer < 0.05", cls: "n", help: "gdrug.thr" }
          ], groups: [{ label: "", rows: drows.slice(0, 2) }, { label: ONE_MEASUREMENT, rows: drows.slice(2) }], file: [cpath, want.thr] }) +
            '<p class="cap">x = -AUC (larger AUC = less sensitive): negative rho = this mRNA is higher in the less drug-sensitive lines. ' +
            "GPX4 inhibitors = mean z-scored AUC of RSL3, ML210 and ML162. Grey = |rho| below the smallest |rho| that passed.</p>";
          h += '<div id="gene-sq"></div>';
          set(h);
          drawSquares();
        }
        function drawSquares() {
          var el = document.getElementById("gene-sq"), byId = App.sqIndex[G], h2 = "<h2>MPNST models and pNF specimens</h2>";
          if (!el) return;
          if (!byId) {
            if (sqDone) el.innerHTML = h2 + '<p class="na">no per-sample value for ' + esc(G) + " in the export: only the panel genes (" + esc(panelPath) +
              ") and, for each target, the first " + TOP_N + " mRNAs of each end and the resistant-end mRNAs with p_fwer &lt; 0.05 (" + esc(BA) + "pnf_mpnst_lines/, " +
              esc(BA) + "pnf_mpnst_lines_sensitive/) have them</p>";
            return;
          }
          var unitM = "", unitP = "";
          ids.mpnst.forEach(function (k) { if (byId[k]) unitM = byId[k].unit; });
          ids.pnf.forEach(function (k) { if (byId[k]) unitP = byId[k].unit; });
          el.innerHTML = h2 + '<div class="tw"><table class="t"><tbody>' +
            '<tr><th scope="row">MPNST models' + (unitM ? ", " + esc(unitM) : "") + "</th><td>" +
            (unitM ? App.squares(ids.mpnst, byId, "sq:" + G, G + ", MPNST models", "mp") : '<span class="dim">no value</span>') + "</td></tr>" +
            '<tr><th scope="row">pNF NF1-/- specimens' + (unitP ? ", " + esc(unitP) : "") + "</th><td>" +
            (unitP ? App.squares(ids.pnf, byId, "sq:" + G, G + ", pNF specimens", "pn") : '<span class="dim" title="' + esc(App.NO_PNF_ROW) + '">no value matched in the pNF table</span>') + "</td></tr>" +
            "</tbody></table></div>" + App.fileNote([panelPath, BA + "pnf_mpnst_lines/<target>.csv", BA + "pnf_mpnst_lines_sensitive/<target>.csv", want.samples]) +
            '<p class="cap"><span class="lg">' + legendSq("mp on") + " " + legendSq("pn on") + " expressed (TPM or CPM &gt;= 1) " + legendSq("mp off") + " not expressed</span> " +
            "Read as expressed or not: TPM and CPM levels are not comparable. Descriptive: these lines cannot test tolerance.</p>";
        }
        draw();
        return Promise.all(anchors.map(function (a) {
          return App.load(BA + "tolerance_expression/" + a.anchor + ".csv").then(function (t) {
            slices[a.anchor] = t ? (t.objs.filter(function (r) { return r.gene === G; })[0] || null) : null;
          });
        })).then(function () {
          if (stale(tok)) return;
          done = true;
          draw();
          if (App.sqIndex[G]) return;
          /* squares: the panel table (targets and panel genes), else a pnf_mpnst_lines slice of a target that lists this gene
             (resistant end: one of the first TOP_N by rank, or p_fwer < 0.05; sensitive end: one of the first TOP_N by rank) */
          return App.load(panelPath).then(function (t) {
            indexLines(t);
            var cand = [];
            anchors.forEach(function (a) {
              var s = slices[a.anchor];
              if (!s) return;
              if (num(s.rho) < 0 && (num(s.rank_resistant) <= TOP_N || num(s.p_fwer) < 0.05)) cand.push("pnf_mpnst_lines/" + a.anchor);
              else if (num(s.rho) > 0 && num(s.rank_sensitive) <= TOP_N) cand.push("pnf_mpnst_lines_sensitive/" + a.anchor);
            });
            cand = cand.slice(0, 4);
            return cand.reduce(function (p, k) {
              return p.then(function () {
                if (App.sqIndex[G]) return;
                return App.load(BA + k + ".csv").then(indexLines);
              });
            }, Promise.resolve());
          }).then(function () { sqDone = true; if (!stale(tok)) drawSquares(); });
        });
      });
    });
  };

  /* ================= 4. Line ================= */
  App.views.line = function (route, tok) {
    var id = route.arg;
    hold("<h1>" + esc(id) + '</h1><p class="loading">loading</p>');
    var want = { lines: "data/lines.csv", samples: T + "pnf_mpnst_samples.csv", anchors: T + "tolerance_anchors.csv" };
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      var L = by(d.lines, "ModelID")[id], S = by(d.samples, "id")[id];
      App.samplesById = sampleIds(d.samples).all;
      if (!L && !S) {
        set("<h1>" + esc(id) + "</h1>" + '<p class="na">no cohort line and no MPNST or pNF sample with this id: not available</p>');
        return;
      }
      var name = lineName(id, L), mpnst = !!S && S.dataset === "DepMap MPNST";
      var other = [L && L.StrippedCellLineName !== name ? L.StrippedCellLineName : "", name !== id ? id : ""].filter(Boolean).join(", ");
      var h = "<h1>" + esc(name) + (other ? dim(other) : "") + "</h1>";
      if (L) {
        var ctrp = App.isTrue(L.in_ctrp);
        h += facts([["lineage", L.OncotreeLineage], ["primary disease", L.OncotreePrimaryDisease], ["subtype", L.OncotreeSubtype],
          ["growth pattern", L.GrowthPattern], ["sgRNA library", L.library],
          ctrp ? ["CTRP AUC (larger = less sensitive)", "RSL3 " + (L.auc_RSL3 || "-") + ", ML210 " + (L.auc_ML210 || "-") + ", ML162 " + (L.auc_ML162 || "-") +
            ", erastin " + (L.auc_erastin || "-")] : ["CTRP", "not in CTRP"],
          ctrp ? ["GPX4 inhibitors, mean z of AUC (GPX4I)", L.GPX4I || "-"] : null]) + App.fileNote(want.lines);
      }
      if (S) {
        var code = S.nf1_damaging;
        h += facts([["data set", S.dataset], ["group", groupName(S.group)], ["patient or tumour of origin", S.origin], S.culture ? ["culture", S.culture] : null,
          S.nf1_genotype ? ["NF1 genotype", S.nf1_genotype] : null,
          code !== "" ? ["NF1 damaging small variant (nf1_damaging)", code + (Object.prototype.hasOwnProperty.call(NF1_CODE, code) ? " = " + NF1_CODE[code] : "") +
            "; deletions are not in this matrix"] : null,
          ["NF1 mRNA", S.NF1 + " " + S.unit], ["SOX10 mRNA", S.SOX10 + " " + S.unit], ["SOX10 high (sox10_high)", S.sox10_high]]) + App.fileNote(want.samples);
      }
      h += '<div id="line-dep"></div><div id="line-sample"></div>';
      set(h);
      var jobs = [], fDep = T + "pnf_mpnst_dependency.csv", fExc = "data/effect_exceptions.csv";
      if (L) {
        var wantD = { effect: "data/effect.csv", rank: T + "gene_ranking.csv", exc: fExc };
        if (mpnst) wantD.dep = fDep;
        jobs.push(App.need(wantD).then(function (x) {
          if (stale(tok)) return;
          var el = document.getElementById("line-dep");
          if (!x.effect) { el.innerHTML = "<h2>Dependencies</h2>" + na("data/effect.csv"); return; }
          setLineIndex({ effect: x.effect, lines: d.lines });
          var E = App.effectById[id];
          if (!E) { el.innerHTML = "<h2>Dependencies</h2>" + na("row " + id + " of data/effect.csv"); return; }
          var all = !!route.params.all, isA = Object.create(null), anchors = d.anchors ? d.anchors.objs : [];
          var exc = Object.create(null), dep = Object.create(null), nDep = 0, nCohort = "";
          if (x.exc) x.exc.objs.forEach(function (r) { if (r.ModelID === id) exc[r.gene] = r; });
          if (x.dep) x.dep.objs.forEach(function (r) { if (r.ModelID === id) { dep[r.gene] = r; nDep++; nCohort = r.n_cohort; } });
          function one(name_, label, comp) { return { name: name_, label: label, comp: comp, cell: E[x.effect.idx[name_]], dep: dep[name_] }; }
          var rows = anchors.map(function (a) { isA[a.anchor] = true; return one(a.anchor, a.loss_is_ferroptosis, a.kind === "composite"); });
          var groups = byLabel(rows, function (r) { return r.label; });
          if (all && x.rank) {
            groups.push({ label: NOT_SEL, rows: x.rank.objs.filter(function (g) { return !isA[g.gene]; }).map(function (g) { return one(g.gene, "", false); }) });
          } else {
            /* targets of the MPNST / pNF panel that are not selective dependencies stay in view for a screened MPNST model */
            groups.push({ label: "panel target, " + NOT_SEL, rows: Object.keys(dep).filter(function (g) { return !isA[g] && x.effect.idx[g] !== undefined; })
              .map(function (g) { return one(g, "", false); }) });
          }
          function blank(r) { return r.cell === undefined || r.cell === ""; }
          var cols = [
            { key: "name", label: "target", help: "line.target", html: function (r) { return link("target", r.name); } },
            { key: "cell", label: "gene effect (composite: " + MZ + ")", cls: "n", help: "line.cell", html: function (r) { return blank(r) ? "not screened" : esc(r.cell) + (r.comp ? dim(MZ) : ""); } },
            { key: "_dep", label: "dependent (< -0.5)", help: "line.dep", text: function (r) { return r.comp || blank(r) ? "" : (App.isDependent(r.cell, exc[r.name]) ? "True" : "False"); } },
            { key: "_bar", labelHTML: App.axisSVG(App.AXIS.effectTargets, 150, [-3, -2, -1, 0]), cls: "barc", help: "line.bar", html: function (r) { return r.comp ? "" : App.posBar({ value: r.cell }); } }
          ];
          if (nDep) {
            cols.push({ key: "_cp", label: "percentile among the " + nCohort + " cohort lines (low = more dependent)", cls: "n", help: "line.cp",
              text: function (r) { return r.dep ? r.dep.cohort_percentile : ""; } });
          }
          el.innerHTML = "<h2>Dependencies</h2>" + '<p class="opts">' + toggle(route, "all", null, "selective targets and composites", !all) + " " +
            toggle(route, "all", "1", "all " + (x.rank ? x.rank.rows.length + " " : "") + "gene-set genes", all) + "</p>" +
            App.renderTable({ cols: cols, groups: groups, hint: true, file: ["data/effect.csv", want.anchors].concat(x.exc ? [fExc] : [], nDep ? [fDep] : []) }) +
            '<p class="cap">' + esc("Gene effect (Chronos): the cell of data/effect.csv, 4 decimals; fixed axis, dashed line at -0.5. " +
            "Dependent = gene effect < -0.5 before rounding" + (x.exc ? " (data/effect_exceptions.csv lists the cells where the rounded text says otherwise)" : "") + ". " +
            "Composites: " + MZ + ", no dependent call, no bar." + (nDep ? " Percentile: data/tables/pnf_mpnst_dependency.csv." : "")) + "</p>";
        }));
      } else if (mpnst) {
        document.getElementById("line-dep").innerHTML = '<h2>Dependencies</h2><p class="na">not CRISPR-screened</p>';
      }
      if (S) {
        var f = { panel: T + "pnf_mpnst_lines.csv" };
        PNF_SLICES.forEach(function (k) { f[k] = BA + "pnf_mpnst_lines/" + k + ".csv"; });
        jobs.push(App.need(f).then(function (x) {
          if (stale(tok)) return;
          var el = document.getElementById("line-sample");
          indexLines(x.panel);
          var seen = Object.create(null), panel = [], rows = [], of = Object.create(null);
          if (x.panel) x.panel.objs.forEach(function (r) { if (r.id === id && !seen[r.gene]) { seen[r.gene] = true; panel.push(r); } });
          PNF_SLICES.forEach(function (k) {
            indexLines(x[k]);
            if (x[k]) x[k].objs.forEach(function (r) {
              if (r.id !== id || seen[r.gene]) return;
              if (!of[r.gene]) { of[r.gene] = []; rows.push(r); }
              of[r.gene].push(k);
            });
          });
          var unit = S.unit, lin = /CPM/.test(unit) ? "CPM" : /TPM/.test(unit) ? "TPM" : "linear";
          var cols = [
            { key: "gene", label: "mRNA", help: "lx.gene", html: function (r) { return link("gene", r.gene); } },
            { key: "value", label: unit || "level", cls: "n", help: "lx.value" }, { key: "linear", label: lin, cls: "n", help: "lx.linear" },
            { key: "expressed", label: "expressed (" + lin + " >= 1)", help: "lx.expr" }, { key: "within_sample_percentile", label: "percentile in sample", cls: "n", help: "lx.wsp" },
            { key: "cohort_percentile", label: "percentile among cohort lines", cls: "n", help: "lx.cp", text: function (r) { return r.cohort_percentile === "" ? "different assay" : r.cohort_percentile; } }
          ];
          var tolCols = cols.concat([{ key: "_of", label: "resistant end of", help: "lx.of", html: function (r) { return of[r.gene].map(function (k) { return link("target", k); }).join(", "); } }]);
          var hx = { zero: S.zero_percentile, one: S.percentile_of_1, lin: lin };
          el.innerHTML = "<h2>Expression</h2>" +
            "<h3>Targets and panel genes</h3>" + (x.panel ? App.renderTable({ cols: cols, rows: panel, file: f.panel, help: hx, hint: !L }) : na(f.panel)) +
            "<h3>mRNAs at the resistant end of " + PNF_SLICES.join(", ") + (x.panel ? " that are not in the panel" : "") + "</h3>" +
            App.renderTable({ cols: tolCols, rows: rows, file: PNF_SLICES.map(function (k) { return f[k]; }), help: hx }) +
            '<p class="cap">' + esc("Resistant end: the first " + TOP_N + " mRNAs by rho and every mRNA with p_fwer < 0.05, per target. Descriptive: one " + (mpnst ? "model" : "specimen") + " cannot test tolerance. Read as expressed or not: TPM and CPM levels are not comparable, " +
            "and the within-sample percentile still carries the assay difference (in this sample a gene that is not detected has percentile " + S.zero_percentile +
            ", a gene at 1 " + lin + " " + S.percentile_of_1 + "). " +
            (mpnst ? "DepMap files MPNST under Peripheral Nervous System: the cohort percentile of a lineage-restricted gene mostly reflects the lineage." : "")) + "</p>";
        }));
      }
      return Promise.all(jobs);
    });
  };

  /* ================= 5. Drug response ================= */
  App.views.drugs = function (route, tok) {
    var D = DRUGS.indexOf(route.params.drug) >= 0 ? route.params.drug : "GPX4I";
    hold('<h1>Drug response</h1><p class="loading">loading</p>');
    var want = { anchors: T + "tolerance_anchors.csv", agr: T + "ctrp_anchor_agreement.csv", ex: T + "ctrp_expression.csv", dep: T + "ctrp_dependency.csv",
      thr: "data/drug_thresholds.csv", sets: T + "controls_ctrp_dependency.csv" };
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      var h = "<h1>Drug response</h1>", ag = Object.create(null);
      if (d.agr) d.agr.objs.forEach(function (r) { (ag[r.anchor] || (ag[r.anchor] = Object.create(null)))[r.drug] = r; });
      var nDep = d.dep && d.dep.objs.length ? d.dep.objs[0].n_genes : "";
      var thrG = threshold(d.thr, "GPX4I", "dependency"), thrE = threshold(d.thr, "erastin", "dependency");
      function cell(drug, k) { return function (a) { var r = ag[a.anchor] && ag[a.anchor][drug]; return r ? r[k] : ""; }; }
      function grey(drug, thr) { return function (a) { var r = ag[a.anchor] && ag[a.anchor][drug]; return r && below(r.rho_lines, thr) ? "dim" : ""; }; }
      h += "<h2>Dependency vs drug sensitivity, per target</h2>";
      if (!d.anchors || !d.agr) h += na(!d.anchors ? want.anchors : want.agr);
      else {
        var GG = "GPX4 inhibitors", GE = "erastin (less AUC range)", rankLabel = "rank" + (nDep ? " of " + nDep : "");
        h += App.renderTable({ cols: [
          { key: "anchor", label: "target", help: "drugs.target", html: function (a) { return link("target", a.anchor); } },
          { key: "_g1", group: GG, ghelp: "drugs.gG", label: "rho", cls: "n", help: "drugs.grho", text: cell("GPX4I", "rho_lines"), rowCls: grey("GPX4I", thrG) },
          { key: "_g2", group: GG, ghelp: "drugs.gG", label: rankLabel, cls: "n", help: "drugs.grank", text: cell("GPX4I", "rank_lines"), rowCls: grey("GPX4I", thrG) },
          { key: "_e1", group: GE, ghelp: "drugs.gE", label: "rho", cls: "n", help: "drugs.erho", text: cell("erastin", "rho_lines"), rowCls: grey("erastin", thrE) },
          { key: "_e2", group: GE, ghelp: "drugs.gE", label: rankLabel, cls: "n", help: "drugs.erank", text: cell("erastin", "rank_lines"), rowCls: grey("erastin", thrE) }
        ], groups: byLabel(d.anchors.objs, function (a) { return a.loss_is_ferroptosis; }), file: [want.agr, want.anchors, want.thr],
          help: { thr: thrOf(thrG), thrE: thrOf(thrE) }, hint: true });
        var cap = "rho over lines of -effect with -AUC (larger AUC = less sensitive): positive = the more dependent lines are the more drug-sensitive; rank 1 = most associated with sensitivity. " +
          "GPX4 inhibitors = mean z-scored AUC of RSL3, ML210 and ML162. ";
        if (thrG) cap += "Grey: " + passNote(thrG) + (thrE && thrE.threshold === "" ? "; erastin: no dependency has p_fwer < 0.05" : "") + ". ";
        cap += COMPOSITE_RANK;
        h += '<p class="cap">' + esc(cap) + "</p>";
        if (d.sets) {
          var sets = Object.create(null);
          d.sets.objs.forEach(function (r) { if (r.dependency === "GPX4" && r.drug === "GPX4I") sets[r.variant] = r; });
          if (sets.solid && sets.blood) {
            h += '<p class="cap">' + esc("GPX4 dependency vs GPX4 inhibitors by line set: solid rho " + sets.solid.rho + " (" + sets.solid.n_lines + " lines), blood rho " +
              sets.blood.rho + " (" + sets.blood.n_lines + " lines).") + "</p>" + App.fileNote(want.sets);
          }
        }
      }
      h += '<h2 id="drug-genes">mRNAs higher in the less drug-sensitive lines, by rho</h2><p class="opts">' + DRUGS.map(function (k) {
        return toggle(route, "drug", k === "GPX4I" ? null : k, DRUG_NAME[k], k === D);
      }).join(" ") + "</p>";
      if (!d.ex) h += na(want.ex);
      else {
        /* every row of the resistant end of this drug variable, by rank; p_fwer is a column and decides nothing here */
        var rows = d.ex.objs.filter(function (r) { return r.drug === D && num(r.rho) < 0; })
          .sort(function (x, y) { return num(x.rank_resistant) - num(y.rank_resistant); });
        var showAll = !!route.params.all, dcols = [
          { key: "rank_resistant", label: "rank", cls: "n", help: "dmrna.rank" },
          { key: "gene", label: "mRNA", help: "dmrna.gene", html: function (r) { return link("gene", r.gene); } }, { key: "rho", cls: "n", help: "dmrna.rho" },
          { key: "rho_general", label: "rho, general drug sensitivity removed", cls: "n", help: "dmrna.general" },
          { key: "rho_nrf2", label: "rho, NRF2 score removed", cls: "n", help: "dmrna.nrf2" },
          { key: "p_fwer", cls: "n", help: "dmrna.p", text: function (r) { return App.pFwer(r.p_fwer); } }
        ];
        var tail = rows.length > TOP_N ? '<tr class="more"><td colspan="' + dcols.length + '">' + toggle(route, "all", showAll ? null : "1",
          showAll ? "show the first " + TOP_N + " rows" : "show all rows (" + rows.length + ")", false) + "</td></tr>" +
          (showAll ? rows.slice(TOP_N).map(function (r) { return App.rowHTML(dcols, r, ""); }).join("") : "") : undefined;
        h += App.renderTable({ cols: dcols, rows: rows.slice(0, TOP_N), tail: tail, empty: "no row at this end", file: want.ex,
          help: { thrX: thrOf(threshold(d.thr, D, "expression")) }, hint: !(d.anchors && d.agr) });
      }
      h += '<p class="cap">x = -AUC. ' + esc(ONE_MEASUREMENT + "; erastin has less AUC range. First " + TOP_N + " rows by rank_resistant (1 = most negative rho); " +
        "the file lists the first 100 of each end, every row with p_fwer < 0.05 in either estimator and a list of named genes. " +
        "p_fwer = family-wise p over the expressed mRNAs, per drug variable; shown as a column, not used as a filter.") + "</p>";
      set(h);
    });
  };

  /* ================= 6. GJA1 ================= */
  var GJ_SEC = { targets: "GJA1 mRNA against each target", sets: "By gene set", dep: "Every gene dependency",
    mrna: "Other mRNAs against the same dependencies", checks: "Checks", reading: "Reading" };
  var GJ_W = 80, GJ_TICKS = [-0.4, 0, 0.2];
  function gjBar(key, help) {
    return { key: "_bar", labelHTML: App.axisSVG(App.AXIS.rhoGja1, GJ_W, GJ_TICKS), cls: "barc", help: help,
      html: function (r) { return App.rhoBar({ rho: r[key], axis: App.AXIS.rhoGja1, w: GJ_W }); } };
  }
  /* one row of a large table as {column: cell}, without building every row */
  function objRow(tab, r) {
    var o = {};
    tab.header.forEach(function (k, j) { o[k] = r[j] === undefined ? "" : r[j]; });
    return o;
  }
  function count(n) { return n.toLocaleString("en-US"); }

  App.views.gja1 = function (route, tok) {
    var H1 = "<h1>GJA1 (connexin 43) " + '<span class="dim">mRNA against gene dependency</span></h1>';
    hold(H1 + '<p class="loading">loading</p>');
    var want = { targets: GJ.targets, sets: GJ.sets, checks: GJ.checks, prog: GJ.prog, anchors: T + "tolerance_anchors.csv", gs: T + "gene_ranking.csv" };
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      var anchors = by(d.anchors, "anchor"), geneSet = by(d.gs, "gene"), tg = by(d.targets, "anchor"), sets = by(d.sets, "set");
      var P = "given the programme", PC = "given 10 expression PCs", AD = "adherent lines";
      /* the null |rho| of the targets (tolerance_anchors.csv), smallest to largest: the scale of the rho of this view */
      var nulAll = [], nulBy = Object.create(null);
      if (d.anchors) d.anchors.objs.forEach(function (x) { nulAll.push(x.anchor); nulBy[x.anchor] = x; });
      function comp(name) { return !!anchors[name] && anchors[name].kind === "composite"; }
      function rk(key) { return function (r) { return App.rankText(r[key]); }; }     /* a rank written "10.0" is shown as 10 */
      function sec(k, body) { return '<section id="sec-' + k + '" tabindex="-1"><h2>' + esc(GJ_SEC[k]) + "</h2>" + body + "</section>"; }
      var nProg = d.prog ? d.prog.rows.length : "";
      var h = H1 + "<p>Is the association of GJA1 mRNA with weaker dependency on enzymes that make small metabolites specific, or does it mark a cell state? " +
        "rho within lineage; negative = GJA1 mRNA higher in the lines that depend less.</p>" +
        '<p class="secnav">' + Object.keys(GJ_SEC).map(function (k) {
          return '<a href="' + App.buildRoute("gja1", "", { sec: k }) + '" data-scroll="sec-' + k + '">' + esc(GJ_SEC[k]) + "</a>";
        }).join(" ") + " " + link("gene", "GJA1", "mRNA lookup for GJA1") + "</p>";

      /* 2. the 58 targets, in the order of the file (most negative rho first) */
      h += sec("targets", !d.targets ? na(GJ.targets) : App.renderTable({ cls: "click", file: [GJ.targets].concat(d.anchors ? [want.anchors] : []),
        rowAttrs: function (r) { return ' data-href="' + App.buildRoute("target", r.anchor) + '"'; },
        help: { nulRange: cellRange(nulAll, nulBy, "null_max_q95"), nProg: nProg }, hint: true,
        rows: d.targets.objs, cols: [
          { key: "anchor", label: "target", help: "gj.target", html: function (r) { return comp(r.anchor) ? '<span title="composite: ' + esc(anchors[r.anchor].members) + '">' + link("target", r.anchor) + "</span>" : link("target", r.anchor); } },
          { key: "loss_is_ferroptosis", label: "loss is ferroptosis", help: "gj.label", html: function (r) { return App.chip(r.loss_is_ferroptosis); } },
          gjBar("rho", "gj.bar"),
          { key: "rho", label: "rho", cls: "n", help: "gj.rho" },
          { key: "rank", labelHTML: 'rank of GJA1 among the <span id="gja1-n1"></span>expressed mRNAs', cls: "n", help: "gj.rank", text: rk("rank") },
          { key: "rho_given_emt", label: "rho given the EMT score", cls: "n", help: "gj.emt" },
          { key: "rho_given_programme", group: P, ghelp: "gj.gP", label: "rho", cls: "n", help: "gj.prho" },
          { key: "rank_given_programme", group: P, ghelp: "gj.gP", label: "rank", cls: "n", help: "gj.prank", text: rk("rank_given_programme") },
          { key: "rho_given_pc10", group: PC, ghelp: "gj.gPC", label: "rho", cls: "n", help: "gj.pcrho" },
          { key: "rank_given_pc10", group: PC, ghelp: "gj.gPC", label: "rank", cls: "n", help: "gj.pcrank", text: rk("rank_given_pc10") },
          { key: "rho_programme_given_gja1", label: "programme given GJA1", cls: "n", help: "gj.prog" },
          { key: "rho_adherent", group: AD, ghelp: "gj.gAD", label: "rho", cls: "n", help: "gj.adrho" },
          { key: "n_adherent", group: AD, ghelp: "gj.gAD", label: "lines", cls: "n", help: "gj.adn" },
          { key: "effect_diff_within_lineage", label: "gene effect, high minus low third of GJA1", cls: "n", help: "gj.diff",
            html: function (r) { return esc(r.effect_diff_within_lineage) + (comp(r.anchor) ? dim(MZ) : ""); } }
        ] }) + '<p class="cap">' + esc("Order of the file: most negative rho first. Bar: rho, fixed axis. " +
        "Programme = mean z of the " + (nProg ? nProg + " " : "") + "expressed mRNAs most correlated with GJA1 within lineage, GJA1 left out (") + '<a href="' + esc(GJ.prog) + '">' + esc(GJ.prog) + "</a>" +
        esc("). Given = partialled out of both variables. Programme given GJA1 = the programme score against the dependency with GJA1 partialled out. " +
        "A rho that goes to 0 given the programme while programme given GJA1 stays negative belongs to the co-expressed programme, not to GJA1. " +
        "Last column: positive = weaker dependency in the lines with more GJA1 mRNA; for a composite the value is the " + MZ + ", not a gene effect.") + "</p>");

      /* 3. gene sets, in the order of the file */
      h += sec("sets", !d.sets ? na(GJ.sets) : App.renderTable({ file: GJ.sets, rows: d.sets.objs, hint: !d.targets, rowAttrs: function (r) { return /post hoc/.test(r["class"]) ? ' class="posthoc"' : ""; },
        cols: [
          { key: "set", label: "gene set", help: "gjs.set" },
          { key: "class", label: "class", help: "gjs.cls",
            html: function (r) { return /post hoc/.test(r["class"]) ? '<span class="chip chip-posthoc">' + esc(r["class"]) + "</span>" : esc(r["class"]); } },
          { key: "n_genes", label: "genes", cls: "n gl", help: "gjs.n",
            html: function (r) { return "<details><summary>" + esc(r.n_genes) + "</summary><div>" + esc(r.genes) + "</div></details>"; } },
          gjBar("mean_rho", "gjs.bar"),
          { key: "mean_rho", label: "mean rho", cls: "n", help: "gjs.rho" },
          { key: "mean_rho_given_programme", label: "given the programme", cls: "n", help: "gjs.prog" },
          { key: "mean_rho_adherent", label: "adherent lines", cls: "n", help: "gjs.adh" },
          { key: "mean_rho_suspension", label: "suspension lines", cls: "n", help: "gjs.sus" },
          { key: "mean_rho_programme_given_gja1", label: "programme given GJA1", cls: "n", help: "gjs.pgg" },
          { key: "gja1_rank_among_expressed", labelHTML: 'rank of GJA1 among the <span id="gja1-n2"></span>expressed mRNAs', cls: "n", help: "gjs.rank",
            text: rk("gja1_rank_among_expressed") }
        ] }) + '<p class="cap">' + esc("Order of the file. Class, fixed before the tables were read: shared = the product of the enzyme is a small molecule, so a neighbouring cell could supply it; " +
        "control = the product is part of the cell's own machinery; other = metabolic, product not expected to pass a gap junction. " +
        "Marked post hoc = added after the tables were read, on a reviewer's suggestion: producer = makes a small molecule; consumer = the enzymes that put that molecule on a macromolecule. " +
        "Summary = a union of sets, or all common-essential genes. A set keeps only the genes screened in every line. " +
        "PGD, HMGCR and DHODH suggested the question: the sets that hold them are not independent of it, and the row \"" + GJ_SHARED + "\" is the test. " +
        "Glutathione synthesis and amino acid synthesis cannot be read: all but one of their genes (ASNS) are dependencies of < 10% of lines " +
        "(Checks: shared genes with < 10% of lines dependent).") + "</p>");

      h += sec("dep", '<p class="loading">loading</p>') + sec("mrna", '<p class="loading">loading</p>');

      /* 6. checks, the table as it is */
      h += sec("checks", !d.checks ? na(GJ.checks) : App.renderTable({ file: GJ.checks, rows: d.checks.objs, cols: [
        { key: "check", label: "check", help: "gjc.check" }, { key: "n_lines", label: "lines", cls: "n", help: "gjc.n" },
        { key: "value", label: "value", cls: "n", help: "gjc.value" }, { key: "note", label: "note", cls: "wrap", help: "gjc.note" }] }) +
        '<p class="cap">The statin rows were added after the first tables were read (post hoc), like the producer and consumer sets.</p>');

      /* 7. reading: report section 13; the two rho are cells of gja1_targets.csv */
      var sephs2 = tg.SEPHS2, gpx4 = tg.GPX4;
      h += sec("reading", "<ul>" +
        "<li>Read as a property of the pooled screen format (correlations only: no co-culture, no perturbation of GJA1). The association is specific to GJA1, " +
        "seen in adherent lines and for the sets of enzymes whose product is a small molecule, not for the control sets, " +
        "and, in a post hoc test, absent when every cell is inhibited by a drug: what rescue of a knockout cell by neighbouring cells that keep the gene would give in a pooled screen.</li>" +
        "<li>Mechanism inferred, not tested. Transfer through gap junctions is the simplest mechanism; it was not tested, and the other connexins do not support it independently. " +
        "GJA1 is the strongest single mRNA, not the only predictor.</li>" +
        "<li>For the ferroptosis targets. GJA1 at the less dependent end of " + link("target", "TFRC") + " (iron uptake, class other: outside the shared sets), " +
        link("target", "DHFR") + " (not screened in every line: in no set), " + ["PGD", "HMGCR", "DHODH"].map(function (k) { return link("target", k); }).join(", ") +
        " is read as a property of the screen format: not tolerance, and not ferroptosis. Dependency on these enzymes is probably underestimated in adherent lines with high GJA1. " +
        (sephs2 && gpx4 ? link("target", "SEPHS2") + ' (a post hoc set) has the association (rho <span class="rd">' + esc(sephs2.rho) + "</span>, rank " + esc(App.rankText(sephs2.rank)) +
          "): its dependency may be partly rescued in the same way. " + link("target", "GPX4") +
          ' does not have it (rho <span class="rd">' + esc(gpx4.rho) + "</span>)." : "") + "</li></ul>" +
        '<p class="cap">Report section 13 and the Limits section (docs/report.md).</p>' + (d.targets ? App.fileNote(GJ.targets) : ""));
      set(h);

      function fill(id, html) { var el = document.getElementById(id); if (el) el.innerHTML = html; }
      /* 4. every gene dependency: the first rows of the file, the rows of the other end on request, one gene on request */
      var jobDep = App.load(GJ.dep).then(function (t) {
        if (stale(tok)) return;
        var h2 = "<h2>" + esc(GJ_SEC.dep) + "</h2>";
        if (!t) { fill("sec-dep", h2 + na(GJ.dep)); return; }
        var n = t.rows.length, other = !!route.params.other, q = (route.params.dep || "").trim();
        function objs(rows) { return rows.map(function (r) { return objRow(t, r); }); }
        var cols = [
          { key: "dependency", label: "dependency", help: "gjd.dep",
            html: function (r) { return geneSet[r.dependency] ? link("target", r.dependency) : esc(r.dependency); } },
          { key: "set", label: "gene set", help: "gjd.set" },
          { key: "common_essential", label: "common essential", help: "gjd.ce" },
          { key: "frac_dependent", label: "% lines dependent", cls: "n", help: "gjd.frac", text: function (r) { return App.fracPct(r.frac_dependent); } },
          gjBar("rho", "gjd.bar"),
          { key: "rho", label: "rho", cls: "n", help: "gjd.rho" },
          { key: "rank", label: "rank, of " + count(n), cls: "n", help: "gjd.rank", text: rk("rank") },
          { key: "rho_given_programme", label: "rho given the programme", cls: "n", help: "gjd.prog" },
          { key: "rho_adherent", label: "adherent lines", cls: "n", help: "gjd.adh" },
          { key: "rho_suspension", label: "suspension lines", cls: "n", help: "gjd.sus" }
        ], first = objs(t.rows.slice(0, TOP_N)), nCE = first.filter(function (r) { return App.isTrue(r.common_essential); }).length;
        /* how many of the rows shown first are common-essential: a count of the cells drawn, for the help of that column */
        var hx = { n: count(n), ceTop: first.length ? nCE + " of the first " + first.length + " rows" : "" };
        var tail = '<tr class="more"><td colspan="' + cols.length + '">' + toggle(route, "other", other ? null : "1",
          (other ? "hide" : "show") + " the " + TOP_N + " at the other end", false) + "</td></tr>";
        if (other) tail += objs(t.rows.slice(Math.max(TOP_N, n - TOP_N))).map(function (r) { return App.rowHTML(cols, r, ""); }).join("");
        var b = h2 + App.renderTable({ cols: cols, rows: first, tail: tail, file: GJ.dep, help: hx }) +
          '<p class="cap">' + esc("The " + count(n) + " genes screened in every line, most negative rho first (order of the file): the first " + TOP_N +
          " rows; the other end = the last " + TOP_N + " rows of the file (most positive rho: GJA1 mRNA higher in the lines that depend more). Bar: rho, fixed axis. " +
          "A dependency that is one of the " + (d.gs ? d.gs.rows.length + " " : "") + "gene-set genes of the Targets view links to its target page. " +
          "Exceptions (report section 13): ") + ["GUK1", "RRM1", "RRM2", "GGPS1"].map(function (g) {
            var p = Object.assign({}, route.params);
            delete p.sec; p.dep = g;
            return '<a href="' + App.buildRoute("gja1", "", p) + '">' + esc(g) + "</a>";
          }).join(", ") +
          esc(" make small molecules, are dependencies of nearly all lines and show nothing; a name shows its row.") + "</p>";
        b += '<p class="opts"><label for="gja1-q">one dependency</label> ' +
          '<input id="gja1-q" class="lk" type="search" data-key="dep" size="14" autocomplete="off" spellcheck="false" placeholder="gene symbol" value="' + esc(q) + '"></p>';
        if (q) {
          var di = t.idx.dependency, Q = q.toUpperCase();
          var hit = t.rows.filter(function (r) { return r[di] === q; });
          if (!hit.length) hit = t.rows.filter(function (r) { return r[di].toUpperCase() === Q; });
          b += hit.length ? App.renderTable({ cols: cols, rows: objs(hit), file: GJ.dep, help: hx, intro: false }) :
            '<p class="na">' + esc(q) + ": not among the " + count(n) + " genes screened in every line</p>";
        }
        fill("sec-dep", b);
      });

      /* 5. other mRNAs: the first rows of the file and the connexins */
      var jobRank = App.load(GJ.rank).then(function (t) {
        if (stale(tok)) return;
        var h2 = "<h2>" + esc(GJ_SEC.mrna) + "</h2>";
        if (!t) { fill("sec-mrna", h2 + na(GJ.rank)); return; }
        var n = t.rows.length, N = 20, ci = t.idx.is_connexin;
        ["gja1-n1", "gja1-n2"].forEach(function (i) { var el = document.getElementById(i); if (el) el.textContent = count(n) + " "; });
        function objs(rows) { return rows.map(function (r) { return objRow(t, r); }); }
        var nS = sets[GJ_SHARED] ? sets[GJ_SHARED].n_genes : "", nC = sets[GJ_CONTROL] ? sets[GJ_CONTROL].n_genes : "";
        var S = "shared sets", C = "control sets";
        fill("sec-mrna", h2 + App.renderTable({ file: GJ.rank, help: { n: count(n), nS: nS, nC: nC }, groups: [
          { label: "first " + N + " mRNAs by mean rho on the " + S, rows: objs(t.rows.slice(0, N)) },
          { label: "connexins", rows: objs(t.rows.filter(function (r) { return App.isTrue(r[ci]); })) }],
          cols: [
            { key: "gene", label: "mRNA", help: "gjm.gene", html: function (r) { return link("gene", r.gene); } },
            { key: "r_gja1", label: "r with GJA1", cls: "n", help: "gjm.r" },
            { key: "in_programme", label: "in programme", help: "gjm.inprog" },
            { key: "mean_rho_shared", label: "mean rho, " + S, cls: "n", help: "gjm.shared" },
            { key: "rank_shared", label: "rank, of " + count(n), cls: "n", help: "gjm.rank", text: rk("rank_shared") },
            { key: "mean_rho_control", label: "mean rho, " + C, cls: "n", help: "gjm.control" },
            { key: "contrast", label: "contrast", cls: "n", help: "gjm.contrast" },
            { key: "mean_rho_shared_given_pc10", group: PC, ghelp: "gjm.gPC", label: "mean rho, " + S, cls: "n", help: "gjm.pcshared" },
            { key: "rank_shared_given_pc10", group: PC, ghelp: "gjm.gPC", label: "rank", cls: "n", help: "gjm.pcrank", text: rk("rank_shared_given_pc10") },
            { key: "contrast_given_pc10", group: PC, ghelp: "gjm.gPC", label: "contrast", cls: "n", help: "gjm.pccontrast" }
          ] }) + '<p class="cap">' + esc("Every expressed mRNA in the place of GJA1, order of the file (rank on the " + S + "). " +
          "Shared sets = the " + (nS ? nS + " " : "") + "genes of the sets of class shared (the product is a small molecule) without PGD, HMGCR, DHODH, which suggested the question; control sets = the " +
          (nC ? nC + " " : "") + "genes of ribosome, proteasome and RNA polymerase II. Contrast = the first mean minus the second.") + "</p>");
      });
      return Promise.all([jobDep, jobRank]);
    });
  };

  /* ================= 7. ERBB3 ================= */
  var EB_SEC = { all: "ERBB3 and the comparison genes, all lines", prog: "The programme", lineage: "By lineage group", library: "By sgRNA library", drug: "Drug response",
    cal: "Calibration", checks: "Checks", reading: "Reading" };
  var EB_W = 80, EB_TICKS = [-0.4, 0, 0.4], EB_FIRST = 20, EB_MEMBERS = 10, EB_NAMES = 6;
  /* the subsets of erbb3_subsets.csv and the line sets of erbb3_drug.csv, as scripts/22_erbb3.py defines them */
  var EB_SUBSET = { all: "all cohort lines", avana_only: "Avana screens only", ky_screened: "at least one KY screen", ky_with_avana: "KY and Avana screens",
    ky_without_avana: "KY, no Avana screen", carcinoma: "carcinoma lineages", other: "other lineages", other_solid: "other, without lymphoid and myeloid",
    in_ctrp: "in the CTRP RNA set", not_in_ctrp: "not in the CTRP RNA set", expressed: "the gene is expressed, log2(TPM+1) >= 1",
    emt_low: "lowest third of the EMT score (epithelial)", emt_mid: "middle third of the EMT score", emt_high: "highest third of the EMT score (mesenchymal)" };
  var EB_GROUPS = ["carcinoma", "other", "other_solid"], EB_LIBRARY = ["avana_only", "ky_screened", "ky_with_avana", "ky_without_avana"];
  var EB_LINES = { with_crispr: "CTRP lines that are cohort lines: both read-outs", rna_set: "every CTRP line with RNA-seq and the drug",
    without_crispr: "CTRP lines without a CRISPR screen" };
  function ebBar(key, help) {
    return { key: "_bar", labelHTML: App.axisSVG(App.AXIS.rhoBoth, EB_W, EB_TICKS), cls: "barc", help: help,
      html: function (r) { return App.rhoBar({ rho: r[key], axis: App.AXIS.rhoBoth, w: EB_W }); } };
  }
  function distinctCells(tab, key) {
    var seen = Object.create(null), out = [];
    if (tab) tab.objs.forEach(function (r) { if (!(r[key] in seen)) { seen[r[key]] = 1; out.push(r[key]); } });
    return out;
  }
  function rd(cell) { return '<span class="rd">' + esc(cell) + "</span>"; }
  /* the smallest and the largest of some cells, as their cell text */
  function cellSpan(cells) {
    var c = cells.filter(function (x) { return x !== undefined && x !== "" && isFinite(num(x)); }).sort(function (a, b) { return num(a) - num(b); });
    return c.length ? rd(c[0]) + " to " + rd(c[c.length - 1]) : "";
  }

  /* The two limits Ming asked to have at the top of the ERBB3 view. Every number is a cell of erbb3_anchors, erbb3_drug or erbb3_checks. */
  function ebCaveats(d) {
    function a(anchor) { return d.A ? d.A.objs.filter(function (r) { return r.gene === "ERBB3" && r.anchor === anchor; })[0] : null; }
    var chk = Object.create(null);
    if (d.K) d.K.objs.forEach(function (r) { chk[r.check] = r; });
    function v(name) { return chk[name] ? esc(chk[name].value) : ""; }
    function n(name) { return chk[name] ? esc(App.rankText(chk[name].value)) : ""; }
    function nl(name) { return chk[name] ? esc(chk[name].n_lines) : ""; }
    var sec = a("SEC_AXIS"), gpx = a("GPX4");
    var drug = d.D ? d.D.objs.filter(function (r) { return r.gene === "ERBB3" && r.drug === "GPX4I" && r.lines === "with_crispr"; })[0] : null;
    var PNS = "all Peripheral Nervous System lines: ", NB = "Neuroblastoma lines: ", NST = "Nerve Sheath Tumor lines: ";
    var one = "<li><b>Direction only.</b> ERBB3 mRNA is higher in the lines that depend less" +
      (sec ? ": Sec axis rho " + esc(sec.rho) + " (rank " + esc(App.rankText(sec.rank)) + ")" : "") +
      (gpx ? ", GPX4 " + esc(gpx.rho) + " (rank " + esc(App.rankText(gpx.rank)) + ")" : "") +
      (drug ? ", GPX4 inhibitors " + esc(drug.rho) + " on the " + esc(drug.n_lines) + " lines with both read-outs" : "") +
      ". This is a correlation over cell lines. No gene was perturbed: whether changing ERBB3 changes the dependency was not tested.</li>";
    var two = !d.K ? "" : "<li><b>Peripheral Nervous System lineage: not informative for pNF or MPNST.</b> The sign is the opposite there (ERBB3 against the Sec axis " +
      v(PNS + "ERBB3 vs SEC_AXIS") + ", " + nl(PNS + "ERBB3 vs SEC_AXIS") + " lines), but " + nl(NB + "ERBB3 vs SEC_AXIS") + " of them are neuroblastoma lines, of which " +
      n(NB + "lines with ERBB3 log2(TPM+1) >= 1") + " express ERBB3 and " + n(NB + "lines with SOX10 log2(TPM+1) >= 1") + " express SOX10, and the value is " +
      v(PNS + "ERBB3 vs SEC_AXIS, given MYCN") + " when MYCN mRNA is adjusted for. Of the " + nl(NST + "lines with ERBB3 log2(TPM+1) >= 1") + " nerve sheath tumour lines " +
      n(NST + "lines with ERBB3 log2(TPM+1) >= 1") + " express ERBB3 (" + n(NST + "lines with SOX10 log2(TPM+1) >= 1") +
      " express SOX10): too few to rank. This lineage says nothing either way about Schwann-lineage cells.</li>";
    return '<div class="caveat"><p><b>Read these two limits first</b></p><ul>' + one + two + "</ul>" +
      '<p class="cap">Numbers: cells of ' + esc(EB.anchors) + ", " + esc(EB.drug) + " and " + esc(EB.checks) + " (expressed = log2(TPM+1) of 1 or more).</p></div>";
  }

  App.views.erbb3 = function (route, tok) {
    var H1 = '<h1>ERBB3 <span class="dim">mRNA and the EMT adjustment</span></h1>';
    hold(H1 + '<p class="loading">loading</p>');
    var want = { A: EB.anchors, S: EB.subsets, D: EB.drug, C: EB.cal, K: EB.checks, P: EB.prog, G: EB.pgenes, Z: EB.psize,
      anchors: T + "tolerance_anchors.csv", genes: "data/genes.json" };
    return App.need(want).then(function (d) {
      if (stale(tok)) return;
      var anchors = by(d.anchors, "anchor"), genes = distinctCells(d.A, "gene"), six = distinctCells(d.S, "anchor");
      var g = genes.indexOf(route.params.gene) >= 0 ? route.params.gene : "ERBB3", t = six.indexOf(route.params.t) >= 0 ? route.params.t : "SEC_AXIS";
      var nExpr = d.genes && d.genes.genes ? count(d.genes.genes.length) : "";
      function comp(name) { return !!anchors[name] && anchors[name].kind === "composite"; }
      function rk(key) { return function (r) { return App.rankText(r[key]); }; }     /* a rank written "10.0" is shown as 10 */
      function sec(k, body) { return '<section id="sec-' + k + '" tabindex="-1"><h2>' + esc(EB_SEC[k]) + "</h2>" + body + "</section>"; }
      function rows(tab, test) { return tab ? tab.objs.filter(test) : []; }
      function file(f) { return '<a href="' + esc(f) + '">' + esc(f) + "</a>"; }
      function geneLink(k) { return link("gene", k); }
      function subsetCell(r) { return esc(r.subset) + (EB_SUBSET[r.subset] ? dim(EB_SUBSET[r.subset]) : ""); }
      /* the programme genes of a gene on the cohort or in a lineage group, in the order of the file (most co-expressed first) */
      var members = Object.create(null);
      if (d.G) d.G.objs.forEach(function (r) { var k = r.gene + "|" + r.group; (members[k] = members[k] || []).push(r.member); });
      function names(gene, group, n) { return (members[gene + "|" + group] || []).slice(0, n).join(", "); }
      var nProg = members[g + "|cohort"] ? members[g + "|cohort"].length : "";
      var hx = { gene: g, n: nExpr, nProg: nProg }, hx4 = { n: nExpr, nProg: nProg };       /* hx4: a table whose rows are the genes */
      var E = "given the EMT score", EP = "given the epithelial part", M = "given the mesenchymal part", P = "given the programme", PC = "given 10 expression PCs";
      /* the gene given the state: every column of the first table; without the two parts of the score where the rows are the targets */
      function givenCols(full, gene) {
        function pair(group, ghelp, k, hr, hk) {
          return [{ key: "rho_given_" + k, group: group, ghelp: ghelp, label: "rho", cls: "n", help: hr },
            { key: "rank_given_" + k, group: group, ghelp: ghelp, label: "rank", cls: "n", help: hk, text: rk("rank_given_" + k) }];
        }
        var c = [ebBar("rho", "eb.bar"), { key: "rho", label: "rho", cls: "n", help: "eb.rho" },
          { key: "rank", label: "rank" + (nExpr ? ", of " + nExpr : ""), cls: "n", help: "eb.rank", text: rk("rank") }].concat(pair(E, "eb.gE", "emt", "eb.erho", "eb.erank"));
        if (full) c = c.concat(pair(EP, "eb.gEp", "epi", "eb.eprho", "eb.eprank"), pair(M, "eb.gM", "mes", "eb.mrho", "eb.mrank"));
        else c.push({ key: "rho_emt_given_gene", label: "EMT score given " + gene, cls: "n", help: "eb.egg" });
        c = c.concat(pair(P, "eb.gP", "programme", "eb.prho", "eb.prank"));
        if (full) c.push({ key: "rho_given_members", label: "given the " + (nProg ? nProg + " " : "") + "programme genes", cls: "n", help: "eb.members" });
        else c.push({ key: "rho_programme_given_gene", label: "programme given " + gene, cls: "n", help: "eb.pgg" });
        return c.concat(pair(PC, "eb.gPC", "pc10", "eb.pcrho", "eb.pcrank"));
      }
      function opts(label, key, all, cur, def) {
        return '<p class="opts"><span class="dim">' + esc(label) + "</span> " + all.map(function (k) { return toggle(route, key, k === def ? null : k, k, k === cur); }).join(" ") + "</p>";
      }
      var top = rows(d.A, function (r) { return r.gene === "ERBB3" && r.anchor === "SEC_AXIS"; })[0];
      var h = H1 + "<p>Is adjusting ERBB3 mRNA for the EMT score an over-adjustment? " +
        (top ? "For the Sec axis ERBB3 mRNA has rho " + esc(top.rho) + " (rank " + esc(App.rankText(top.rank)) + (nExpr ? " of " + nExpr : "") + ") and " + esc(top.rho_given_emt) +
          " when the EMT score is adjusted for. " : "") +
        "If ERBB3 is part of what the epithelial state does, that adjustment removes signal. Both directions are computed: the gene given the state, and the state given the gene. " +
        "Comparison genes: ESRP1 and CDH1 (epithelial genes of the EMT score) and AIFM2 (a known ferroptosis suppressor at the same end).</p>" +
        "<p>rho within lineage; negative = mRNA higher in the lines that depend less on the target.</p>" +
        ebCaveats(d) +
        '<p class="secnav">' + Object.keys(EB_SEC).map(function (k) {
          return '<a href="' + App.buildRoute("erbb3", "", { sec: k }) + '" data-scroll="sec-' + k + '">' + esc(EB_SEC[k]) + "</a>";
        }).join(" ") + " " + link("gene", "ERBB3", "mRNA lookup for ERBB3") + "</p>" +
        (genes.length ? opts("gene of the tables with one gene", "gene", genes, g, "ERBB3") : "") +
        (six.length ? opts("target of the tables with one target", "t", six, t, "SEC_AXIS") : "");

      /* 2. all lines: the genes against one target (both directions), then one gene against every target */
      var four = rows(d.A, function (r) { return r.anchor === t; }), mine = rows(d.A, function (r) { return r.gene === g; });
      var all = !!route.params.all, S1 = "EMT score", S2 = "epithelial part", S3 = "mesenchymal part", S4 = "programme", S5 = "AIFM2";
      var geneCol = { key: "gene", label: "mRNA", help: "eb.gene", html: function (r) { return geneLink(r.gene); } };
      var body = !d.A ? na(EB.anchors) :
        "<h3>" + esc("The genes against " + t + ": the gene, adjusted for the state") + "</h3>" +
        App.renderTable({ file: EB.anchors, rows: four, help: hx4, hint: true, cols: [geneCol].concat(givenCols(true)) }) +
        '<p class="cap">' + esc("Rows of the file with anchor = " + t + ", in its order. Bar: rho, fixed axis. Given = adjusted for: the covariate is regressed out of the mRNA and of the dependency. " +
          "EMT score = mean z of VIM, ZEB1, SNAI2, FN1 minus mean z of CDH1, EPCAM, GRHL2, ESRP1; for ESRP1 and CDH1 the gene itself is left out. " +
          "Programme = mean z of the " + (nProg ? nProg + " " : "") + "expressed mRNAs most co-expressed with the gene, the gene left out: one programme per gene. " +
          "Rank: among the expressed mRNAs, every mRNA with the same covariate, 1 = most negative rho.") + "</p>" +
        "<h3>" + esc("The genes against " + t + ": the state, adjusted for the gene") + "</h3>" +
        App.renderTable({ file: EB.anchors, rows: four, help: hx4, cols: [geneCol,
          { key: "r_gene_emt", label: "r of the gene with the EMT score", cls: "n", help: "ebs.rge" },
          { key: "rho_emt", group: S1, ghelp: "ebs.gS", label: "alone", cls: "n", help: "ebs.ealone" },
          { key: "rho_emt_given_gene", group: S1, ghelp: "ebs.gS", label: "given the gene", cls: "n", help: "ebs.egiven" },
          { key: "rho_epi", group: S2, ghelp: "ebs.gEp", label: "alone", cls: "n", help: "ebs.epalone" },
          { key: "rho_epi_given_gene", group: S2, ghelp: "ebs.gEp", label: "given the gene", cls: "n", help: "ebs.epgiven" },
          { key: "rho_mes", group: S3, ghelp: "ebs.gM", label: "alone", cls: "n", help: "ebs.malone" },
          { key: "rho_mes_given_gene", group: S3, ghelp: "ebs.gM", label: "given the gene", cls: "n", help: "ebs.mgiven" },
          { key: "rho_programme", group: S4, ghelp: "ebs.gP", label: "alone", cls: "n", help: "ebs.palone" },
          { key: "rho_programme_given_gene", group: S4, ghelp: "ebs.gP", label: "given the gene", cls: "n", help: "ebs.pgiven" },
          { key: "r_gene_programme", group: S4, ghelp: "ebs.gP", label: "r with the gene", cls: "n", help: "ebs.rgp" },
          { key: "r_programme_emt", label: "r of the programme with the EMT score", cls: "n", help: "ebs.rpe" },
          { key: "r_gene_aifm2", group: S5, ghelp: "ebs.gA", label: "r with the gene", cls: "n", help: "ebs.ra" },
          { key: "rho_given_aifm2", group: S5, ghelp: "ebs.gA", label: "gene given AIFM2", cls: "n", help: "ebs.ga" },
          { key: "rho_aifm2_given_gene", group: S5, ghelp: "ebs.gA", label: "AIFM2 given the gene", cls: "n", help: "ebs.ag" }] }) +
        '<p class="cap">' + esc("The same rows. Alone = the state variable against the dependency on " + t + ", in the place of the mRNA; given the gene = adjusted for the mRNA of the row. " +
          "A state that goes to 0 given the gene while the gene keeps its rho given the state: the gene accounts statistically for the rho of the state; the reverse: the state accounts for the rho of the gene; both keep part: not separable. " +
          "With the programme as the state, the first pattern is common among genes selected for a large rho (Calibration). " +
          "The AIFM2 columns are empty in the AIFM2 row.") + "</p>" +
        "<h3>" + esc(g + " against each target") + "</h3>" +
        App.renderTable({ cls: "click", file: EB.anchors, help: hx, rows: all ? mine : mine.slice(0, EB_FIRST),
          rowAttrs: function (r) { return ' data-href="' + App.buildRoute("target", r.anchor) + '"'; },
          tail: mine.length > EB_FIRST ? '<tr class="more"><td colspan="13">' + toggle(route, "all", all ? null : "1",
            all ? "show the first " + EB_FIRST + " rows" : "show all " + mine.length + " rows", false) + "</td></tr>" : "",
          cols: [{ key: "anchor", label: "target", help: "eb.target",
            html: function (r) { return comp(r.anchor) ? '<span title="composite: ' + esc(anchors[r.anchor].members) + '">' + link("target", r.anchor) + "</span>" : link("target", r.anchor); } },
            { key: "loss_is_ferroptosis", label: "loss is ferroptosis", help: "eb.label", html: function (r) { return App.chip(r.loss_is_ferroptosis); } }].concat(givenCols(false, g)) }) +
        '<p class="cap">' + esc("Rows of the file with gene = " + g + ", in its order: most negative rho first; the first " + EB_FIRST + " rows, then every row on request. " +
          "The lines are those screened for the target. The established targets (GPX4 and the selenocysteine genes) are one correlated axis: one result, not several.") + "</p>";
      h += sec("all", body);

      /* 3. the programme of the gene: its size, and its genes one at a time */
      var sizes = rows(d.Z, function (r) { return r.gene === g && r.anchor === t; }), mem = rows(d.P, function (r) { return r.gene === g && r.anchor === t; }), allMem = !!route.params.mem;
      h += sec("prog", (!d.Z ? na(EB.psize) :
        "<h3>" + esc("Size of the programme: " + g + " against " + t) + "</h3>" +
        App.renderTable({ file: EB.psize, rows: sizes, help: hx, cols: [
          { key: "n_genes", label: "genes in the programme", cls: "n", help: "ebp.n" },
          { key: "rho", label: "rho", cls: "n", help: "ebp.rho" },
          { key: "rho_given_programme", label: "rho given the programme", cls: "n", help: "ebp.given" },
          { key: "rho_programme", group: S4, ghelp: "ebs.gP", label: "alone", cls: "n", help: "ebs.palone" },
          { key: "rho_programme_given_gene", group: S4, ghelp: "ebs.gP", label: "given the gene", cls: "n", help: "ebs.pgiven" },
          { key: "r_gene_programme", group: S4, ghelp: "ebs.gP", label: "r with the gene", cls: "n", help: "ebs.rgp" }] }) +
        '<p class="cap">' + esc("The programme score from the first n mRNAs most co-expressed with " + g + ", for each n of the file. The other tables use the programme of " +
          (nProg ? nProg + " " : "") + "genes.") + "</p>") +
        (!d.P ? na(EB.prog) :
        "<h3>" + esc("The programme genes one at a time: " + g + " against " + t) + "</h3>" +
        App.renderTable({ file: EB.prog, rows: allMem ? mem : mem.slice(0, EB_MEMBERS), help: hx,
          tail: mem.length > EB_MEMBERS ? '<tr class="more"><td colspan="5">' + toggle(route, "mem", allMem ? null : "1",
            allMem ? "show the first " + EB_MEMBERS + " rows" : "show all " + mem.length + " rows", false) + "</td></tr>" : "",
          cols: [
            { key: "member", label: "programme gene", help: "ebm.member", html: function (r) { return geneLink(r.member); } },
            { key: "r_gene", label: "r with " + g, cls: "n", help: "ebm.r" },
            { key: "rho_member", label: "rho of the member", cls: "n", help: "ebm.rho" },
            { key: "rho_member_given_gene", label: "member given " + g, cls: "n", help: "ebm.mgg" },
            { key: "rho_gene_given_member", label: g + " given the member", cls: "n", help: "ebm.ggm" }] }) +
        '<p class="cap">' + esc("Order of the file: most co-expressed with " + g + " first. Each row adjusts for one programme gene only. The genes of every programme, on the cohort and in each lineage group: ") +
          file(EB.pgenes) + ".</p>"));

      /* 4. lineage groups, with the programme defined inside the group */
      var sub = Object.create(null), aifm2 = Object.create(null);
      rows(d.S, function (r) { return r.anchor === t; }).forEach(function (r) { if (r.gene === g) sub[r.subset] = r; if (r.gene === "AIFM2") aifm2[r.subset] = r; });
      function subs(list) { return list.map(function (k) { return sub[k]; }).filter(Boolean); }
      var GP = "programme defined in the group", CP = "cohort programme";
      h += sec("lineage", !d.S ? na(EB.subsets) : App.renderTable({ file: [EB.subsets].concat(d.G ? [EB.pgenes] : []), rows: subs(EB_GROUPS), help: hx, cols: [
        { key: "subset", label: "lines", cls: "wrap", help: "ebl.subset", html: subsetCell },
        { key: "n_lines", label: "n", cls: "n", help: "ebl.n" },
        ebBar("rho", "eb.bar"),
        { key: "rho", label: "rho", cls: "n", help: "ebl.rho" },
        { key: "rho_given_emt", label: "rho given the EMT score", cls: "n", help: "ebl.emt" },
        { key: "r_gene_emt", label: "r of " + g + " with the EMT score", cls: "n", help: "ebs.rge" },
        { key: "_first", group: GP, ghelp: "ebl.gG", label: "first genes", cls: "gl wrap", help: "ebl.first", html: function (r) {
          var m = members[g + "|" + r.subset] || [];
          return m.length ? "<details><summary>" + esc(m.slice(0, EB_NAMES).join(", ")) + "</summary><div>" + esc(m.join(", ")) + "</div></details>" : "";
        } },
        { key: "rho_given_gprogramme", group: GP, ghelp: "ebl.gG", label: "rho given the programme", cls: "n", help: "ebl.ggp" },
        { key: "rho_gprogramme", group: GP, ghelp: "ebl.gG", label: "programme alone", cls: "n", help: "ebl.gpalone" },
        { key: "rho_gprogramme_given_gene", group: GP, ghelp: "ebl.gG", label: "programme given " + g, cls: "n", help: "ebl.gpg" },
        { key: "r_gene_gprogramme", group: GP, ghelp: "ebl.gG", label: "r with " + g, cls: "n", help: "ebl.rgg" },
        { key: "rho_given_programme", group: CP, ghelp: "eb.gP", label: "rho given the programme", cls: "n", help: "eb.prho" },
        { key: "rho_programme_given_gene", group: CP, ghelp: "eb.gP", label: "programme given " + g, cls: "n", help: "eb.pgg" }] }) +
        '<p class="cap">' + esc(g + " against " + t + " inside each lineage group: lineage means and ranks are computed again inside the group. " +
          "Carcinoma = the epithelial lineages of the script; other = every other lineage; other_solid = other without Lymphoid and Myeloid. " +
          "First genes: the mRNAs most co-expressed with " + g + " inside the group, most co-expressed first; click for all of them. " +
          "Cohort programme = the programme defined on all lines, as in the tables above.") + "</p>");

      /* 5. sgRNA library; the other subsets of the file on request */
      var more = !!route.params.subsets;
      var groups = [{ label: "all lines", rows: subs(["all"]) }, { label: "sgRNA library of the screens of the line", rows: subs(EB_LIBRARY) }];
      if (more) groups.push({ label: "drug data", rows: subs(["in_ctrp", "not_in_ctrp"]) }, { label: "expression of the gene", rows: subs(["expressed"]) },
        { label: "thirds of the EMT score of the gene", rows: subs(["emt_low", "emt_mid", "emt_high"]) });
      var SA = "state alone";
      h += sec("library", !d.S ? na(EB.subsets) : App.renderTable({ file: EB.subsets, groups: groups, help: hx,
        tail: '<tr class="more"><td colspan="12">' + toggle(route, "subsets", more ? null : "1", more ? "hide the other subsets" : "show the other subsets of the file", false) + "</td></tr>",
        cols: [
          { key: "subset", label: "lines", cls: "wrap", help: "ebx.subset", html: subsetCell },
          { key: "n_lines", label: "n", cls: "n", help: "ebl.n" },
          ebBar("rho", "eb.bar"),
          { key: "rho", label: "rho", cls: "n", help: "ebx.rho" },
          { key: "rho_given_emt", label: "rho given the EMT score", cls: "n", help: "ebl.emt" },
          { key: "rho_given_programme", label: "rho given the programme", cls: "n", help: "eb.prho" },
          { key: "rho_emt", group: SA, ghelp: "ebx.gS", label: "EMT score", cls: "n", help: "ebs.ealone" },
          { key: "rho_programme", group: SA, ghelp: "ebx.gS", label: "programme", cls: "n", help: "ebs.palone" },
          { key: "rho_emt_given_gene", label: "EMT score given " + g, cls: "n", help: "eb.egg" },
          { key: "rho_programme_given_gene", label: "programme given " + g, cls: "n", help: "eb.pgg" },
          { key: "r_gene_emt", label: "r of " + g + " with the EMT score", cls: "n", help: "ebs.rge" },
          { key: "_aifm2", label: "AIFM2: rho", cls: "n", help: "ebx.aifm2", text: function (r) { return aifm2[r.subset] ? aifm2[r.subset].rho : ""; } }] }) +
        '<p class="cap">' + esc(g + " against " + t + " inside a subset of the cohort lines; lineage means and ranks are computed again inside the subset. " +
          "ky_screened = ky_with_avana and ky_without_avana together. The programme is the cohort programme. AIFM2: rho = the rho cell of the AIFM2 row of the same subset. " +
          "Difference between the Avana-only lines and each KY subset as a z: Checks. Whether the lines or the screens differ is not identified.") + "</p>");

      /* 6. drug response: the lines with both read-outs first */
      var drug = Object.create(null), cmp = Object.create(null), allSets = !!route.params.lines;
      if (d.D) d.D.objs.forEach(function (r) {
        if (r.gene === g) (drug[r.lines] = drug[r.lines] || []).push(r);
        if (r.gene === "CDH1" || r.gene === "AIFM2") cmp[r.gene + "|" + r.drug + "|" + r.lines] = r;
      });
      function other(gene, key) { return function (r) { var x = cmp[gene + "|" + r.drug + "|" + r.lines]; return x ? x[key] : ""; }; }
      var SX = "Sec axis (CRISPR), same lines", CG = "comparison genes";
      h += sec("drug", !d.D ? na(EB.drug) : App.renderTable({ file: EB.drug, help: hx,
        groups: (allSets ? ["with_crispr", "rna_set", "without_crispr"] : ["with_crispr"]).map(function (k) {
          return { labelHTML: esc(k) + dim(EB_LINES[k]), rows: drug[k] || [] };
        }),
        tail: '<tr class="more"><td colspan="14">' + toggle(route, "lines", allSets ? null : "1", allSets ? "hide the other line sets" : "show the other line sets of the file", false) + "</td></tr>",
        cols: [
          { key: "drug", label: "drug variable", help: "ebd.drug", text: function (r) { return DRUG_NAME[r.drug] || r.drug; } },
          { key: "n_lines", label: "n", cls: "n", help: "ebd.n" },
          ebBar("rho", "ebd.bar"),
          { key: "rho", label: "rho", cls: "n", help: "ebd.rho" },
          { key: "rho_given_emt", label: "rho given the EMT score", cls: "n", help: "ebl.emt" },
          { key: "rho_given_programme", label: "rho given the programme", cls: "n", help: "ebd.prog" },
          { key: "rho_programme_given_gene", label: "programme given " + g, cls: "n", help: "ebd.pgg" },
          { key: "sec_axis_rho", group: SX, ghelp: "ebd.gS", label: "rho", cls: "n", help: "ebd.srho" },
          { key: "sec_axis_rho_given_emt", group: SX, ghelp: "ebd.gS", label: "given the EMT score", cls: "n", help: "ebd.semt" },
          { key: "sec_axis_rho_given_programme", group: SX, ghelp: "ebd.gS", label: "given the programme", cls: "n", help: "ebd.sprog" },
          { key: "sec_axis_rho_programme_given_gene", group: SX, ghelp: "ebd.gS", label: "programme given " + g, cls: "n", help: "ebd.spgg" },
          { key: "r_drug_sec_axis", label: "r of the two read-outs", cls: "n", help: "ebd.rds" },
          { key: "_cdh1", group: CG, ghelp: "ebd.gC", label: "CDH1 given its programme", cls: "n", help: "ebd.cdh1", text: other("CDH1", "rho_given_programme") },
          { key: "_aifm2", group: CG, ghelp: "ebd.gC", label: "AIFM2: rho", cls: "n", help: "ebd.aifm2", text: other("AIFM2", "rho") }] }) +
        '<p class="cap">' + esc("Drug variable = the negative of the AUC (CTRP v2); GPX4 inhibitors = the mean over RSL3, ML210 and ML162. Negative rho = " + g +
          " mRNA higher in the less drug-sensitive lines: the direction of a negative rho in the CRISPR screen. Order of the file. " +
          "The programme genes are those defined on the cohort. Sec axis columns: the CRISPR read-out on exactly the lines of the row, so the two read-outs are compared on the same lines. " +
          "RSL3, ML210 and ML162 are one measurement.") + "</p>");

      /* 7. calibration: every gene with a large rho against the Sec axis, each against its own programme */
      var allCal = !!route.params.cal, cal = d.C ? d.C.objs : [], chk = by(d.K, "check");
      var calNote = d.K ? d.K.objs.filter(function (r) { return /^expressed genes with rho|^of those, kept/.test(r.check); }).map(function (r) {
        return r.check + ": " + App.rankText(r.value);
      }).join("; ") : "";
      h += sec("cal", !d.C ? na(EB.cal) : App.renderTable({ file: EB.cal, rows: allCal ? cal : cal.slice(0, EB_FIRST), help: hx4,
        tail: cal.length > EB_FIRST ? '<tr class="more"><td colspan="10">' + toggle(route, "cal", allCal ? null : "1",
          allCal ? "show the first " + EB_FIRST + " rows" : "show all " + cal.length + " rows", false) + "</td></tr>" : "",
        cols: [
          { key: "gene", label: "mRNA", help: "ebc.gene", html: function (r) { return geneLink(r.gene); } },
          ebBar("rho", "eb.bar"),
          { key: "rho", label: "rho", cls: "n", help: "ebc.rho" },
          { key: "rank", label: "rank" + (nExpr ? ", of " + nExpr : ""), cls: "n", help: "eb.rank", text: rk("rank") },
          { key: "rho_given_programme", label: "rho given its programme", cls: "n", help: "ebc.given" },
          { key: "kept", label: "kept", cls: "n", help: "ebc.kept" },
          { key: "rho_programme", group: S4, ghelp: "ebs.gP", label: "alone", cls: "n", help: "ebs.palone" },
          { key: "rho_programme_given_gene", group: S4, ghelp: "ebs.gP", label: "given the gene", cls: "n", help: "ebs.pgiven" },
          { key: "r_gene_programme", group: S4, ghelp: "ebs.gP", label: "r with the gene", cls: "n", help: "ebs.rgp" },
          { key: "first_members", label: "first programme genes", cls: "wrap", help: "ebc.first" }] }) +
        '<p class="cap">' + esc("Sec axis, all lines: every expressed mRNA of the file, most negative rho first, each against its own programme (the mRNAs most co-expressed with it). " +
          "Kept = rho given the programme divided by rho. How common is the pattern of ERBB3 (the gene keeps most of its rho, its programme keeps little given the gene) among genes selected for a large rho? " +
          (calNote ? "Checks: " + calNote + ". " : "") + "What is particular to ERBB3 is the contrast with CDH1 and ESRP1 in the first tables, not this pattern.") + "</p>");

      /* 8. checks, the table as it is */
      function ck(name) { return chk[name] ? App.rankText(chk[name].value) : ""; }
      var NB = "Neuroblastoma lines: lines with ", NS = "Nerve Sheath Tumor lines: lines with ", TPM = " log2(TPM+1) >= 1";
      var pns = chk[NB + "ERBB3" + TPM] && chk[NS + "ERBB3" + TPM] && chk[NB + "SOX10" + TPM] && chk[NS + "SOX10" + TPM];
      h += sec("checks", !d.K ? na(EB.checks) : App.renderTable({ file: EB.checks, rows: d.K.objs, cols: [
        { key: "check", label: "check", help: "ebk.check" }, { key: "n_lines", label: "lines", cls: "n", help: "ebk.n" },
        { key: "value", label: "value", cls: "n", help: "ebk.value" }] }) +
        '<p class="cap">' + esc("The value cells are those of the file: a count is written with a decimal. Sec axis rows: the rho of the Avana-only lines against the rho of a KY subset, as the difference of Fisher z over its standard error; negative for ERBB3 = more negative rho in the Avana-only lines. " +
          "Peripheral Nervous System rows: plain Spearman correlation of ERBB3 mRNA with the dependency over those lines only, not within lineage, alone and given SOX10 or MYCN mRNA. " +
          (pns ? ck(NB + "ERBB3" + TPM) + " of the " + chk[NB + "ERBB3" + TPM].n_lines + " neuroblastoma lines express ERBB3 and " + ck(NB + "SOX10" + TPM) + " SOX10; " +
            ck(NS + "ERBB3" + TPM) + " of the " + chk[NS + "ERBB3" + TPM].n_lines + " nerve sheath tumour lines express ERBB3 and " + ck(NS + "SOX10" + TPM) + " SOX10: " +
            "the lineage does not test ERBB3 in Schwann-lineage cells." : "")) + "</p>");

      /* 9. reading: the report subsection; every number is a cell of the tables above (ERBB3, the Sec axis) */
      function cellOf(tab, test) { return rows(tab, test)[0]; }
      function a4(gene) { return cellOf(d.A, function (r) { return r.gene === gene && r.anchor === "SEC_AXIS"; }); }
      function s4(gene, subset) { return cellOf(d.S, function (r) { return r.gene === gene && r.anchor === "SEC_AXIS" && r.subset === subset; }); }
      function p4(member) { return cellOf(d.P, function (r) { return r.gene === "ERBB3" && r.anchor === "SEC_AXIS" && r.member === member; }); }
      function d4(lines) { return cellOf(d.D, function (r) { return r.gene === "ERBB3" && r.drug === "GPX4I" && r.lines === lines; }); }
      function kept(r) { return cellSpan([r.rho_given_emt, r.rho_given_epi, r.rho_given_mes, r.rho_given_programme, r.rho_given_members, r.rho_given_pc10]); }
      function zOf(what, subset) { var r = chk["Sec axis, " + what + ": avana_only against " + subset + ", difference of Fisher z over its SE"]; return r ? r.value : ""; }
      var e = a4("ERBB3"), c1 = a4("CDH1"), e1 = a4("ESRP1"), li = [];
      var nP = members["ERBB3|cohort"] ? members["ERBB3|cohort"].length + " " : "";
      if (e) li.push("Sec axis, all lines. ERBB3 mRNA: rho " + rd(e.rho) + " (rank " + esc(App.rankText(e.rank)) + (nExpr ? " of " + nExpr : "") + "). Adjusted for the EMT score, for its epithelial or its mesenchymal part, for the programme of ERBB3, " +
        "for the " + nP + "programme genes as covariates or for 10 expression PCs, it keeps " + kept(e) + ". The unadjusted and the adjusted values are bounds: " +
        "the EMT-adjusted value (" + rd(e.rho_given_emt) + ") is one estimate in that range, not a corrected value.");
      if (c1 && e1) li.push("Under the same adjustments " + geneLink("CDH1") + " (rho " + rd(c1.rho) + ") is left with " + kept(c1) + " and " + geneLink("ESRP1") + " (rho " + rd(e1.rho) + ") with " + kept(e1) +
        ". ERBB3 has an association with weaker dependency on the selenocysteine genes that these epithelial genes of the EMT score do not have once the state is adjusted for.");
      if (e) li.push("ERBB3 accounts for the epithelial part of the EMT score (" + rd(e.rho_epi) + " alone, " + rd(e.rho_epi_given_gene) + " given ERBB3), not for the mesenchymal part (" +
        rd(e.rho_mes) + " alone, " + rd(e.rho_mes_given_gene) + " given ERBB3): the stronger dependency of lines with mesenchymal genes is separate from ERBB3.");
      var ca = s4("ERBB3", "carcinoma"), ot = s4("ERBB3", "other");
      if (ca && ot) li.push("Carcinoma lineages (" + rd(ca.n_lines) + " lines): the programme of ERBB3 is epithelial (" + esc(names("ERBB3", "carcinoma", 4)) + "); ERBB3 keeps " + rd(ca.rho_given_gprogramme) +
        " of " + rd(ca.rho) + " given it, the programme " + rd(ca.rho_gprogramme_given_gene) + " given ERBB3. Other lineages (" + rd(ot.n_lines) + " lines): ERBB3 is co-expressed with " +
        esc(names("ERBB3", "other", EB_NAMES)) + ", not with epithelial genes (r with the EMT score " + rd(ot.r_gene_emt) + "), so the EMT adjustment changes little (" + rd(ot.rho_given_emt) + " of " + rd(ot.rho) +
        "). Given the programme of those lines ERBB3 keeps " + rd(ot.rho_given_gprogramme) + " and the programme " + rd(ot.rho_gprogramme_given_gene) + " given ERBB3: not separable.");
      var m1 = p4("SACK1H"), m2 = p4("IQANK1");
      if (m1 && m2) li.push("Single co-expressed genes are not separable from ERBB3 either: given ERBB3, " + geneLink("SACK1H") + " and " + geneLink("IQANK1") + " keep " + rd(m1.rho_member_given_gene) + " and " +
        rd(m2.rho_member_given_gene) + "; given them, ERBB3 keeps " + rd(m1.rho_gene_given_member) + " and " + rd(m2.rho_gene_given_member) + ".");
      var av = s4("ERBB3", "avana_only"), both = s4("ERBB3", "ky_with_avana"), ky = s4("ERBB3", "ky_without_avana"), fa = s4("AIFM2", "avana_only"), fb = s4("AIFM2", "ky_with_avana");
      if (av && both && ky && fa && fb) li.push("sgRNA library: rho " + rd(both.rho) + " in the " + rd(both.n_lines) + " lines screened with both libraries, " + rd(av.rho) + " in the " + rd(av.n_lines) +
        " Avana-only lines (z " + rd(zOf("ERBB3", "ky_with_avana")) + "). The EMT score is weaker there too (" + rd(both.rho_emt) + " against " + rd(av.rho_emt) + "); AIFM2 is not (" + rd(fb.rho) + " against " + rd(fa.rho) +
        "). The " + rd(ky.n_lines) + " KY-only lines: " + rd(ky.rho) + " (z " + rd(zOf("ERBB3", "ky_without_avana")) + "; few lines). Whether the lines or the screens differ is not identified.");
      var dc = d4("with_crispr"), da = d4("rna_set"), dn = d4("without_crispr");
      if (dc && da && dn) li.push("Drug response, GPX4 inhibitors, the " + rd(dc.n_lines) + " lines with both read-outs: rho " + rd(dc.rho) + ", " + rd(dc.rho_given_programme) + " given the programme; the Sec axis on the same lines: " +
        rd(dc.sec_axis_rho) + " and " + rd(dc.sec_axis_rho_given_programme) + ". The two read-outs correlate at " + rd(dc.r_drug_sec_axis) + ". All " + rd(da.n_lines) + " CTRP lines: " + rd(da.rho) + "; the " + rd(dn.n_lines) +
        " lines without a CRISPR screen: " + rd(dn.rho) + ". Same direction as the CRISPR screen, smaller: the drug data neither contradict the CRISPR result nor confirm it.");
      li.push("Correlations over cell lines; no gene was perturbed. A perturbation is needed: ERBB3 knockdown, then RSL3 or ML210 with and without ferrostatin-1.");
      h += sec("reading", "<ul>" + li.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>" +
        '<p class="cap">Report section 10, ERBB3 and the EMT adjustment (docs/report.md). The numbers are cells of ' +
        [EB.anchors, EB.subsets, EB.prog, EB.drug, EB.checks].map(file).join(", ") + ": ERBB3 against the Sec axis, whatever the gene and target chosen above.</p>");
      set(h);
    });
  };

  /* ================= 8. About / data ================= */
  App.views.about = function (route, tok) {
    var files = [
      ["data/tables/<name>.csv", "result tables, complete (targets, anchors, drug response, controls, MPNST / pNF, GJA1, ERBB3)"],
      ["data/by_anchor/tolerance_expression/<ANCHOR>.csv", "both ends of one target: rho, ranks, p_fwer, rho with EMT / NRF2 removed (first 100 genes of each end and every gene with p_fwer < 0.05 in either estimator)"],
      ["data/by_anchor/tolerance_top/<ANCHOR>.csv", "the first 10 genes of each end, whatever their p_fwer, with the summary of their checks"],
      ["data/by_anchor/tolerance_checks/<ANCHOR>.csv", "those genes under each variant of the analysis and inside each lineage"],
      ["data/by_anchor/tolerance_reverse/<ANCHOR>.csv", "the mRNA against every dependency: rank of the target"],
      ["data/by_anchor/ctrp_tolerance_genes/<ANCHOR>.csv", "the same genes against the drug variables"],
      ["data/by_anchor/pnf_mpnst_ranked/<ANCHOR>.csv", "resistant end of one target, the first " + TOP_N + " mRNAs by rank and every mRNA with p_fwer < 0.05: expression in MPNST models and pNF specimens"],
      ["data/by_anchor/pnf_mpnst_lines/<ANCHOR>.csv", "those mRNAs per MPNST model and pNF-study specimen"],
      ["data/by_anchor/pnf_mpnst_ranked_sensitive/<ANCHOR>.csv", "sensitive end of one target, the first " + TOP_N + " mRNAs by rank: the same columns"],
      ["data/by_anchor/pnf_mpnst_lines_sensitive/<ANCHOR>.csv", "those mRNAs per MPNST model and pNF-study specimen"],
      ["data/by_anchor/pnf_mpnst_tolerance_all/<ANCHOR>.csv", "the mRNAs with p_fwer < 0.05 at the resistant end, every column of the MPNST / pNF table (not read by the page)"],
      ["data/tables/pnf_mpnst_lines.csv", "the targets and panel genes per MPNST model and pNF-study specimen"],
      ["data/by_target/cell_lines_by_target/<GENE>.csv", "the most and least dependent lines of one gene-set gene"],
      ["data/by_target/lineage_by_target/<GENE>.csv", "lineage enrichment in those two groups"],
      ["data/lines.csv", "one row per cohort line: lineage, disease, sgRNA library, CTRP AUCs"],
      ["data/effect.csv", "gene effect, lines x gene-set genes, and the three composites (mean z of members); 4 decimals"],
      ["data/effect_exceptions.csv", "the cells of effect.csv where the rounded text and the unrounded value disagree about gene effect < -0.5"],
      ["data/genes.json", "sorted symbols of the expressed genes; position / chunk_size gives the chunk"],
      ["data/gene_rho/<NNN>.csv", "rho of every expressed gene with every target and drug variable"],
      ["data/drug_rho.csv", "rho of every expressed gene with the five drug variables (the drug columns of gene_rho in one file)"],
      ["data/drug_thresholds.csv", "smallest |rho| with p_fwer < 0.05, per drug variable"],
      [GJ.targets, "GJA1 mRNA against the dependency on each target, with the cell-state adjustments"],
      [GJ.sets, "the same per gene set: small-molecule sets, controls, other, post hoc producer and consumer sets"],
      [GJ.dep, "GJA1 mRNA against every gene dependency, most negative rho first"],
      [GJ.rank, "every expressed mRNA against the same small-molecule and control sets"],
      [GJ.checks, "the mean rho of GJA1 under other strata and line subsets, matched gene sets, statins against knockout"],
      [GJ.prog, "the programme: the mRNAs most correlated with GJA1, and their correlation"],
      [EB.anchors, "ERBB3, AIFM2, ESRP1 and CDH1 mRNA against the dependency on each target: rho and rank, adjusted for the EMT score, its two parts, the programme and 10 expression PCs; the state given the gene"],
      [EB.subsets, "the same genes against the established targets inside subsets of the lines: sgRNA library, lineage group (with the programme defined in the group), CTRP, expression, thirds of the EMT score"],
      [EB.drug, "the same genes against the drug variables, with the Sec axis on the same lines"],
      [EB.cal, "every mRNA with a large negative rho against the Sec axis, each against its own programme"],
      [EB.checks, "Avana-only lines against the KY subsets (z); ERBB3 inside the Peripheral Nervous System lines; counts"],
      [EB.prog, "the programme genes of each gene one at a time, against the established targets"],
      [EB.pgenes, "the programme genes of each gene, on the cohort and in each lineage group"],
      [EB.psize, "the programme adjustment with programmes of other sizes"],
      ["data/datapackage.json", "index of every file: bytes, sha256, rows, source, definition of every column"],
      ["data/README.md", "the same dictionary, readable"],
      ["llms.txt", "entry file for an AI agent"]
    ];
    var h = "<h1>About / data</h1>" +
      "<p>DepMap Public 26Q3 CRISPR gene effect (Chronos) and expression for a ferroptosis gene set in conventional (2D) cell lines; " +
      "CTRP v2 response to RSL3, ML210, ML162 and erastin; expression of the targets and of the mRNAs at either end of each target (first 50 by rho; resistant end also every mRNA with p_fwer &lt; 0.05) in DepMap MPNST models and in the specimens of the pNF Cell Line Characterization data set; " +
      "GJA1 mRNA against every gene dependency; ERBB3 mRNA and the adjustment for the EMT score. " +
      "Methods and results: docs/report.md and README.md of the repository.</p>" +
      "<h2>Conventions</h2><ul>" +
      "<li>rho = Spearman within lineage (both variables centred on the lineage mean).</li>" +
      "<li>Positive rho = mRNA higher in the more dependent (or more drug-sensitive) lines. Resistant end = most negative rho = mRNA higher in the less dependent lines; sensitive end = most positive rho.</li>" +
      "<li>The mRNAs of each end of a target are listed by rho. p_fwer is a column, not a filter. In the report a tolerance gene of a target = resistant end (rho &lt; 0) and p_fwer &lt; 0.05 for that target.</li>" +
      "<li>Dependent = gene effect &lt; -0.5. Drug variable x = -AUC (larger AUC = less sensitive).</li>" +
      "<li>A composite (SEC_AXIS, SREBP_SCD_AXIS, LAT1_AXIS) is the mean z of its members' gene effects: not a gene effect, no dependency threshold.</li>" +
      "<li>Every target carries the label loss_is_ferroptosis (established / annotated suppressor / ambiguous / no). It is by annotation, not a result.</li>" +
      "<li>p_fwer = family-wise p from within-lineage shuffles, maximum |rho| over genes, per target or drug variable; its smallest possible value is shown as &lt;= 1e-4. " +
      "null |rho| (null_max_q95) = the 95th percentile of that maximum, the |rho| at which p_fwer is 0.05: the band of a bar. Grey marks a |rho| below it in the column " +
      "rho, EMT + NRF2 removed and in the mRNA lookup; no row is hidden or grey because of its p_fwer.</li>" +
      "<li>GJA1: negative rho = GJA1 mRNA higher in the lines that depend less. The association is read as a property of the pooled screen format, not as tolerance and not as ferroptosis; " +
      "transfer through gap junctions is inferred, not tested (correlations only); the gene sets marked post hoc and the statin test were added after the tables were read. " + link("gja1", "", GJA1_VIEW) + ".</li>" +
      "<li>ERBB3: negative rho = ERBB3 mRNA higher in the lines that depend less. Given = adjusted for (regressed out of the mRNA and of the dependency). The unadjusted rho and the rho adjusted for the EMT score " +
      "or for the programme are bounds, not a corrected value; correlations only, no perturbation. " + link("erbb3", "", ERBB3_VIEW) + ".</li>" +
      "<li>Cell text is printed as it is in the CSV file, except: the smallest p_fwer (9.999e-05) is shown as &lt;= 1e-4, a fraction of lines as a percentage (the decimal point moved, not rounded), " +
      "and a rank that a GJA1 table writes with a decimal (10.0) as 10 (the same in the ERBB3 tables). " +
      "Gene effect per line is the cell of data/effect.csv (4 decimals); other tables hold the same values with 4 significant digits.</li></ul>" +
      "<h2>Caveats</h2><ul>" +
      "<li>Correlation over cell lines; no gene was tested by perturbation. Lists are ordered by rho; a difference between neighbouring ranks is not a result.</li>" +
      "<li>The established targets (GPX4, SEPSECS, PSTK, EEFSEC, SEPHS2 and SEC_AXIS) are one correlated selenocysteine-GPX4 axis: one result, not several confirmations.</li>" +
      "<li>RSL3, ML210 and ML162 are one measurement. Erastin has less AUC range; no dependency has p_fwer &lt; 0.05 for it.</li>" +
      "<li>The GPX4 gene effect is more spread in KY-screened lines than in Avana-only lines, so they are over-represented at both ends. Least dependent is not the same as not dependent.</li>" +
      "<li>MPNST and pNF columns are descriptive. Two assays (TPM, CPM without length normalisation): read as expressed or not; levels are not comparable and percentiles still carry the assay difference. " +
      "Models and specimens are not independent (shared patients and tumours).</li>" +
      "<li>Variants of an analysis re-analyse the same lines; they are not replications.</li></ul>" +
      "<h2>For an AI agent</h2><p>Start at <a href=\"llms.txt\">llms.txt</a>. Index with a definition of every column: " +
      "<a href=\"data/datapackage.json\">data/datapackage.json</a>; the same for a reader: <a href=\"data/README.md\">data/README.md</a>. " +
      "All files are UTF-8 text (CSV with a header row, JSON), paths relative to this page.</p>" +
      App.renderTable({ cols: [{ key: "0", label: "file", html: function (r) {
        return /</.test(r[0]) ? "<code>" + esc(r[0]) + "</code>" : '<a href="' + esc(r[0]) + '"><code>' + esc(r[0]) + "</code></a>";
      } }, { key: "1", label: "content", cls: "wrap" }], rows: files, cls: "list", help: false }) +
      '<div id="about-pkg"></div>' +
      "<h2>Attribution</h2><ul>" +
      "<li>DepMap Public 26Q3, Broad Institute (CC BY 4.0).</li>" +
      "<li>CTRP v2, Cancer Therapeutics Response Portal (CTD2 expanded data set).</li>" +
      "<li>pNF Cell Line Characterization data set (Synapse syn22351884).</li></ul>";
    set(h);
    var el = document.getElementById("about-pkg");
    if (!route.params.index) {
      el.innerHTML = '<p class="opts">' + toggle(route, "index", "1", "show the export summary (reads data/datapackage.json)", false) + "</p>";
      return Promise.resolve();
    }
    return App.loadJSON("data/datapackage.json").then(function (p) {
      if (stale(tok)) return;
      if (!p) { el.innerHTML = na("data/datapackage.json"); return; }
      var bits = [];
      ["title", "source_commit", "source_dirty", "generator", "format"].forEach(function (k) {
        if (typeof p[k] === "string" || typeof p[k] === "number") bits.push([k, String(p[k])]);
        /* source files that differed from source_commit when the export was written */
        else if (k === "source_dirty" && Array.isArray(p[k])) bits.push([k, p[k].length ? p[k].map(String).join(", ") : "none"]);
      });
      if (p.resources && p.resources.length) bits.push(["files in the index", String(p.resources.length)]);
      (p.licenses || []).forEach(function (l) {
        if (l && typeof l === "object") bits.push(["licence", Object.keys(l).map(function (k) { return typeof l[k] === "string" ? l[k] : ""; }).filter(Boolean).join("; ")]);
        else if (typeof l === "string") bits.push(["licence", l]);
      });
      el.innerHTML = "<h2>Export</h2>" + (bits.length ? '<dl class="facts col">' + bits.map(function (b) {
        return "<div><dt>" + esc(b[0]) + "</dt><dd>" + esc(b[1]) + "</dd></div>";
      }).join("") + "</dl>" : "") + '<div class="tfoot">data/datapackage.json <a href="data/datapackage.json">json</a></div>';
    });
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
