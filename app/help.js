/* Help for every column header of every table: what the number is, how to read large and small, which column to read first.
   Plain script: extends globalThis.App; no imports. One place for the texts: a column object names its entry (help: "<table>.<column>").

   An entry is {role, column, what, read} or a function of a small context object that returns one.
     role    "main" (the number to read first in its table) | "check" (asks whether the main number survives an adjustment,
             a subset of the lines or another data set) | "context" (names, counts, descriptive columns) | "group" (a header over columns)
     column  the file column(s) the cells print, as named in data/README.md and data/datapackage.json
     what    one sentence: what the number is
     read    one or two sentences: what large and small (or negative and positive) mean, and the scale to judge it against
     label   optional: the name of a header that has no text (a bar axis)
     on      optional, role check: what it is a check on, when that is not the main column of the table
     as      optional, role check: the words after the name, in the place of "check on ..."
     name    optional: the name of the header in the readout, when two headers of a table have the same label
   No result and no threshold is typed here. A value comes from the context (c), which the view fills from the data it has loaded;
   a sentence that needs a value that is not there is left out. Context fields (all optional):
     comp      true: the target is a composite (mean z of members, not a gene effect)
     sens      true: the sensitive end of a target (positive rho)
     nul       null |rho| of the target (null_max_q95)             nulRange  smallest and largest null |rho| over the targets
     nExpr     number of expressed mRNAs                           n         number of rows ranked in the table
     thr       smallest |rho| with p_fwer < 0.05, dependency against GPX4 inhibitors; "" = no row passes
     thrE      the same for erastin                                thrX      the same for an mRNA against the drug variable shown
     zeroM, zeroP   percentile of a gene that is not detected, in the MPNST models / the pNF specimens
     zero, one, lin, unit   the same for one sample; percentile of a gene at 1 TPM or CPM; "TPM" or "CPM"; the unit of the value
     nProg     number of programme genes                           nS, nC    genes of the shared sets / the control sets
     ceTop     how many of the rows shown first are common-essential ("k of the first n rows")
     gene      the gene of an ERBB3 table that holds one gene (without it the rows are the genes)
   name: optional, the name of the header in its readout when the label alone does not tell two columns apart */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});
  var H = Object.create(null);
  App.HELP = H;

  /* the tables, by the first part of a key */
  App.HELP_TABLES = {
    targets: "Targets", tol: "Target, a. mRNA against dependency", top: "Checks of one mRNA: summary", "var": "Checks of one mRNA: variants of the analysis",
    lin: "Checks of one mRNA: inside each lineage", rev: "Checks of one mRNA: reverse", ctl: "Checks of one mRNA: controls",
    strip: "Target, b. Cell lines: lineage chart", cl: "Target, b. Cell lines: most and least dependent lines", agr: "Target, c. Drug response",
    ns: "Target that is not a selective dependency: MPNST models and pNF specimens", gene: "mRNA lookup: against the dependency on each target",
    gdrug: "mRNA lookup: against drug response", line: "Cell line: dependencies", lx: "Cell line or specimen: expression",
    drugs: "Drug response: dependency vs drug sensitivity", dmrna: "Drug response: mRNAs", gj: "GJA1: against each target", gjs: "GJA1: by gene set",
    gjd: "GJA1: every gene dependency", gjm: "GJA1: other mRNAs", gjc: "GJA1: checks",
    eb: "ERBB3: the gene, adjusted for the state", ebs: "ERBB3: the state, adjusted for the gene", ebp: "ERBB3: size of the programme", ebm: "ERBB3: programme genes",
    ebl: "ERBB3: by lineage group", ebx: "ERBB3: by sgRNA library and other subsets", ebd: "ERBB3: drug response", ebc: "ERBB3: calibration", ebk: "ERBB3: checks"
  };

  function has(v) { return v !== undefined && v !== null && v !== ""; }
  function dep() { return String(App.DEP === undefined ? -0.5 : App.DEP); }                    /* dependent: gene effect below this */
  function floor() { return App.P_FLOOR_TEXT || "the smallest value"; }
  function val(v, before, after) { return has(v) ? (before || "") + v + (after || "") : ""; }

  /* every rho: values centred on the lineage of the line, ranked, correlated: a line is only compared with lines of its own lineage */
  var LIN = ", lines compared within their own lineage.";
  function SP(x, y) { return "Spearman correlation of " + x + " with " + y + LIN; }
  var SHUF = "shuffled data";
  var SCALE = "0 = no effect; -1 = the median effect of common-essential genes";
  var PCT = "0 to 100; higher = among the more highly expressed genes of the sample.";
  var PCT0 = "0 to 100; higher = among the more highly expressed genes.";
  var UNADJ = "(single test, unadjusted)";
  var COMPARE = "the value to compare rho with";
  var ROW = "rho of the row";
  function depOn(c) { return c.comp ? "dependency on the composite (the negative of its mean z)" : "dependency on the target (the negative of its gene effect)"; }
  function grey(thr, what) {
    return thr === "" ? " Grey = no " + (what || "dependency") + " has p_fwer below 0.05." : val(thr, " Grey = |rho| below ", ", the smallest |rho| with p_fwer below 0.05.");
  }
  var LABEL = {
    role: "context", column: "loss_is_ferroptosis",
    what: "Whether loss of the target is expected to cause ferroptosis: a label from annotation, not a result.",
    read: "Established = GPX4 or the selenocysteine machinery it needs; annotated suppressor = FerrDb suppressor; " +
      "ambiguous = FerrDb driver and suppressor; no = driver, marker, unclassified or not annotated. A composite is labelled from its members."
  };
  /* a correlation over lines is not a functional equivalence: "as expected if", and the negative case */
  function DRUG_POS(like) {
    return "Positive = more dependent lines are more drug-sensitive, as expected if loss of the target acts like " + like + "; negative = less sensitive.";
  }
  function pFwer(what) {
    return function () {
      return { role: "check", column: "p_fwer",
        what: "p of rho corrected for testing every expressed mRNA (family-wise), from shuffling the " + what + " among lines of the same lineage.",
        read: "Small = " + SHUF + " rarely give any mRNA a |rho| this large. " + floor() + " = the smallest value possible. Rows are not filtered by it." };
    };
  }

  /* ---------------- Targets ---------------- */
  H["targets.name"] = { role: "context", column: "anchor (tolerance_anchors.csv); gene (gene_ranking.csv)",
    what: "Gene, or composite of co-dependent genes, whose loss is scored in the CRISPR screens.",
    read: "Click the row for its page. A composite lists its members; its value is the mean z of the members, not a gene effect." };
  H["targets.label"] = LABEL;
  H["targets.frac"] = function () {
    return { role: "main", column: "frac_dependent",
      what: "Percentage of the cohort cell lines that depend on the target (gene effect below " + dep() + ").",
      read: "Near 100 = needed by almost every line; near 0 = by almost none. In between, dependent and non-dependent lines can be compared. Composite: mean over its members." };
  };
  H["targets.mean"] = { role: "context", column: "mean_effect",
    what: "Mean Chronos gene effect of the target over the cohort lines.",
    read: SCALE + ". More negative = stronger dependency on average. Empty for a composite." };
  H["targets.bar"] = function () {
    return { role: "context", column: ["p05", "median", "p95"], label: "bar: spread of the gene effect",
      what: "Gene effect over the cohort lines: line from the 5th to the 95th percentile, mark at the median.",
      read: "Fixed axis, so rows compare. Left = stronger dependency. Dashed line at " + dep() + ": a line is dependent below it. A long line = the lines differ a lot. Empty for a composite." };
  };
  H["targets.g"] = { role: "group", column: "ctrp_anchor_agreement.csv, drug GPX4I",
    what: "Do the lines that depend on the target also respond to GPX4 inhibitors (RSL3, ML210, ML162; CTRP v2)?",
    read: "Two columns: the correlation over cell lines and its rank among all screened genes. A check from a second data set." };
  H["targets.grho"] = function (c) {
    return { role: "check", as: "check against drug response", column: "rho_lines",
      what: SP("dependency on the target", "sensitivity to GPX4 inhibitors"),
      read: DRUG_POS("GPX4 inhibition") + " Near 0 = unrelated." + grey(c.thr) };
  };
  H["targets.grank"] = { role: "check", as: "check against drug response", column: "rank_lines",
    what: "Rank of the target among all screened gene dependencies by that correlation.",
    read: "1 = the dependency most associated with GPX4-inhibitor sensitivity; the header gives the number of genes ranked. A composite takes the rank it would have among the genes." };
  H["targets.md"] = function () {
    return { role: "context", column: ["mpnst_n_dependent", "mpnst_n_with_effect"],
      what: "Number of the CRISPR-screened MPNST models that depend on the target (gene effect below " + dep() + ").",
      read: "More models = the dependency is also seen in MPNST. Descriptive: too few models to test anything. Empty for a composite." };
  };
  H["targets.me"] = { role: "context", column: "mpnst_n_expressed",
    what: "Number of the DepMap MPNST models that express the target's mRNA (TPM of 1 or more).",
    read: "Read as expressed or not, not as a level. All models = the target is expressed in MPNST; 0 = below 1 TPM in every model. Empty for a composite." };

  /* ---------------- Target, a. mRNA against dependency ---------------- */
  H["tol.rank"] = function (c) {
    return { role: "context", column: c.sens ? "rank_sensitive" : "rank_resistant",
      what: "Position of the mRNA when the " + val(c.nExpr, "", " ") + "expressed mRNAs are ordered by rho for this target.",
      read: "1 = the most " + (c.sens ? "positive" : "negative") + " rho: the mRNA most associated with " + (c.sens ? "stronger" : "weaker") +
        " dependency. Neighbouring ranks differ little in rho: their order is not a result." };
  };
  H["tol.gene"] = { role: "context", column: ["gene", "is_member"],
    what: "Gene whose mRNA level (RNA-seq of the cohort lines) is correlated with dependency on the target.",
    read: "The name opens the mRNA against all targets; + or a click on the row opens the checks of this association. Own mRNA = the target itself or a member." };
  H["tol.bar"] = function (c) {
    return { role: "context", column: ["rho", "rho_emt_nrf2", "null_max_q95"], label: "bar: rho",
      what: "The rho of the next column drawn on a fixed axis, the same for every target.",
      read: "Longer bar = stronger association. Shaded band = |rho| below the null |rho|" + val(c.nul, " (", ")") +
        ", which shuffled data also reach. Tick = rho with the EMT and NRF2 scores removed." };
  };
  H["tol.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: SP("this mRNA", depOn(c)),
      read: (c.sens ? "Positive = mRNA higher in the more dependent lines (sensitive end); negative = higher in the lines that depend less on the target." :
        "Negative = mRNA higher in the lines that depend less on the target (resistant end); positive = higher in the more dependent lines.") +
        val(c.nul, " Shuffled data reach |rho| ", "; a larger |rho| has p_fwer below 0.05.") };
  };
  H["tol.emt"] = function (c) {
    return { role: "check", column: "rho_emt_nrf2",
      what: "The same rho adjusted for the EMT score and the NRF2 score (both regressed out of the two variables).",
      read: "Close to rho = not explained by epithelial-mesenchymal state or NRF2 activity. Much nearer 0 = the mRNA mostly follows those states. " +
        "Grey = |rho| below what " + SHUF + " reach" + val(c.nul, " (", ")") + "." };
  };
  H["tol.p"] = pFwer("dependency");
  H["tol.drug"] = function (c) {
    return { role: "check", column: "drug_GPX4I (data/drug_rho.csv)",
      what: SP("the same mRNA", "sensitivity to GPX4 inhibitors (the negative of the AUC)"),
      read: (c.sens ? "Positive = mRNA higher in the more drug-sensitive lines." : "Negative = mRNA higher in the less drug-sensitive lines.") +
        " Same sign as rho = the drug data (CTRP v2) agree with the knockout data." + grey(c.thrX, "mRNA") };
  };
  function sqFile(c) { return c.sens ? "pnf_mpnst_lines_sensitive" : "pnf_mpnst_lines"; }
  H["tol.mpnst"] = function (c) {
    return { role: "context", column: "expressed (" + sqFile(c) + "); mpnst_n_expressed",
      what: "One square per DepMap MPNST model: filled when the mRNA is expressed (TPM of 1 or more).",
      read: "More filled squares = expressed in more models. Descriptive: it says whether the gene is expressed in MPNST, not what it does there. Point at a square for the model." };
  };
  H["tol.wpm"] = function (c) {
    return { role: "context", column: "wp_mpnst", name: "percentile in sample, MPNST models",
      what: "Median, over the MPNST models, of the mRNA's percentile among all genes of the same sample.",
      read: PCT0 + val(c.zeroM, " Not detected = ", " depending on the model, not 0.") + " Compare with the pNF column with care: TPM against CPM." };
  };
  H["tol.pnf"] = function (c) {
    return { role: "context", column: "expressed (" + sqFile(c) + "); pnf_n_expressed; found_in_pnf; pnf_lookup",
      what: "One square per pNF NF1-/- specimen: filled when the mRNA is expressed (CPM of 1 or more).",
      read: "More filled squares = expressed in more specimens. Descriptive. Text in place of squares = no value matched in the pNF table " +
        "(point at the text for the reason); it does not say not expressed." };
  };
  H["tol.wpp"] = function (c) {
    return { role: "context", column: "wp_pnf", name: "percentile in sample, pNF specimens",
      what: "Median, over the pNF NF1-/- specimens, of the mRNA's percentile among all genes of the same sample.",
      read: PCT0 + val(c.zeroP, " Not detected = ", " depending on the specimen, not 0.") + " Compare with the MPNST column with care: CPM is not length-normalised, TPM is." };
  };

  /* ---------------- checks of one mRNA (the opened row) ---------------- */
  H["top.gene"] = { role: "context", column: "gene",
    what: "Gene whose mRNA is correlated with dependency on the target.",
    read: "One of the first mRNAs of an end of the target, the target's own mRNA left out." };
  H["top.end"] = { role: "context", column: "end",
    what: "The end of the target's list the mRNA is at.",
    read: "Resistant = negative rho, mRNA higher in the less dependent lines; sensitive = positive rho, higher in the more dependent lines." };
  H["top.rho"] = { role: "main", column: "rho",
    what: SP("this mRNA", "dependency on the target"),
    read: "Negative = mRNA higher in the lines that depend less on the target; positive = higher in the more dependent lines. " +
      "Compare |rho| with what " + SHUF + " reach for the target (its null |rho|)." };
  H["top.rank"] = { role: "context", column: "rank",
    what: "Rank of rho from the mRNA's own end among the expressed mRNAs.",
    read: "1 = the most extreme rho at that end. The target's own mRNA is ranked but not listed, so the listed ranks can skip a number." };
  H["top.p"] = pFwer("dependency");
  H["top.gV"] = { role: "group", column: "n_variants_same_sign, n_variants_p05_same_sign, n_variants",
    what: "The association recomputed with one thing changed: a finer grouping of the lines, a subset of them, or an added covariate.",
    read: "The variants re-analyse the same cell lines: sensitivity checks of one association, not replications." };
  H["top.same"] = { role: "main", column: "n_variants_same_sign",
    what: "Number of variants in which rho keeps the sign it has in the main analysis.",
    read: "Equal to the total in this group (column 'of') = the direction never flips. Fewer = the sign changes in some variant; the variants table shows which." };
  H["top.samep"] = { role: "check", on: "same sign", column: "n_variants_p05_same_sign",
    what: "Number of variants in which rho keeps its sign and has p below 0.05 " + UNADJ + ".",
    read: "Equal to the total in this group (column 'of') = seen in every variant. Fewer is often a small subset of lines that loses power, not a lost association." };
  H["top.of"] = { role: "context", column: "n_variants",
    what: "Number of variants computed for this mRNA, the main analysis not counted.",
    read: "The denominator of the two columns before it. Smaller for a gene or target without copy-number data." };
  H["top.gW"] = { role: "group", column: "weakest_variant, rho_weakest, p_weakest",
    what: "The variant in which the association is weakest: smallest |rho| in the main direction, or the most opposite.",
    read: "The worst case. It is not necessarily a variant with p above 0.05." };
  H["top.wname"] = { role: "context", column: "weakest_variant",
    what: "Name of that variant.",
    read: "A line subset (ky_screened, adherent_only), a finer grouping (lineage_x_library, primary_disease), a covariate (partial_emt_nrf2), or " +
      "without_top20_influential: the lines that contribute most left out, weaker by construction. The variants table lists them all." };
  H["top.wrho"] = { role: "check", on: ROW, column: "rho_weakest",
    what: "rho of the mRNA in that variant.",
    read: "Same sign and similar size as rho of the row = the association survives its weakest variant. Opposite sign = it does not." };
  H["top.wp"] = { role: "check", on: ROW, column: "p_weakest",
    what: "p of that rho " + UNADJ + ".",
    read: "Small = still distinguishable from 0 in the weakest variant. Not family-wise: do not compare it with p_fwer." };
  H["top.gL"] = { role: "group", column: "n_variants_500_p05_same_sign, n_variants_500",
    what: "The same count over the variants computed on many lines only (the header gives the minimum).",
    read: "Leaves out the small subsets, where p below 0.05 needs a larger |rho|." };
  H["top.l500p"] = { role: "check", on: ROW, column: "n_variants_500_p05_same_sign",
    what: "Among those variants, how many keep the sign of rho with p below 0.05.",
    read: "Equal to the next column (of) = the association is seen in every variant that has enough lines." };
  H["top.l500"] = { role: "context", column: "n_variants_500",
    what: "Number of variants with that many lines.",
    read: "The denominator of the column before it." };
  H["top.gP"] = { role: "group", column: "rho_pns, p_pns",
    what: "The association inside Peripheral Nervous System, the lineage where DepMap files the MPNST models.",
    read: "Few lines (the lineage table gives the number): too few to support or contradict a single gene." };
  H["top.pns"] = { role: "check", on: ROW, column: "rho_pns",
    what: "Spearman rho of the mRNA with dependency on the target among the Peripheral Nervous System lines only.",
    read: "Same sign as rho of the row = the direction is also seen in this lineage. With so few lines another sign is weak evidence. Computed for the first mRNAs of an end only." };
  H["top.ppns"] = { role: "check", on: ROW, column: "p_pns",
    what: "p of that rho " + UNADJ + ".",
    read: "A large p here mostly reflects the small number of lines." };
  H["top.gR"] = { role: "group", column: "reverse_rank, reverse_n_genes",
    what: "The reverse question: among all screened genes, is the target the dependency most associated with this mRNA?",
    read: "A specific association puts the target near rank 1. Many other dependencies before it = the mRNA marks a general cell state." };
  H["top.rev"] = { role: "check", on: ROW, column: "reverse_rank",
    what: "Rank of the target among all gene dependencies correlated with this mRNA, counted from the mRNA's end.",
    read: "1 = the target is the dependency most associated with this mRNA. Large = many other dependencies are more associated. Composite: the worst rank of its members." };
  H["top.revn"] = { role: "context", column: "reverse_n_genes",
    what: "Number of gene dependencies ranked.",
    read: "The denominator of the rank before it: the genes screened in every cohort line, plus the target when it is not one of them." };

  H["var.name"] = { role: "context", column: "name (section variant)",
    what: "The variant of the analysis: a finer grouping of the lines, a subset of them, or an added covariate.",
    read: "lineage = the main analysis. partial_ = adjusted for a covariate; _only, _screened = line subsets; lineage_x_ = a finer grouping; " +
      "_lines = the lines with copy number, nothing removed; without_top20_influential = the most influential lines left out." };
  H["var.n"] = { role: "context", column: "n_lines",
    what: "Number of cell lines the variant is computed on.",
    read: "Fewer lines = less power: p above 0.05 in a small subset does not say that the association is absent." };
  H["var.rho"] = { role: "main", column: "rho",
    what: "rho of the mRNA with dependency on the target under this variant.",
    read: "Negative = mRNA higher in the less dependent lines, as everywhere. Close to the first row (lineage) = the association does not depend on that choice." };
  H["var.p"] = { role: "check", column: "p",
    what: "p of that rho, for this one mRNA and variant.",
    read: "Not family-wise: it does not account for the many mRNAs tested. Use it to compare variants, not to call a gene." };

  H["lin.name"] = { role: "context", column: "name (section by_lineage)",
    what: "A lineage with enough lines to compute the correlation inside it alone.",
    read: "Computed for the first mRNAs of each end only: the other rows have no lineage table." };
  H["lin.n"] = { role: "context", column: "n_lines",
    what: "Number of cell lines of that lineage.",
    read: "A rho from few lines is unstable." };
  H["lin.rho"] = { role: "main", column: "rho",
    what: "Spearman rho of the mRNA with dependency on the target inside that lineage alone.",
    read: "Negative = mRNA higher in the less dependent lines of that lineage. The same sign in most lineages = the association is not carried by one lineage." };

  H["rev.member"] = { role: "context", column: "member",
    what: "The target, or one member of the composite.",
    read: "A composite has one row per member." };
  H["rev.rho"] = { role: "context", column: "rho_member",
    what: "rho of this mRNA with dependency on that gene.",
    read: "For a single target it is rho of the row. Negative = mRNA higher in the lines that depend less on the gene." };
  H["rev.rank"] = { role: "main", column: "rank_member",
    what: "Rank of that gene among all gene dependencies correlated with this mRNA, from the mRNA's end.",
    read: "1 = it is the dependency most associated with this mRNA: a specific association. Large = many other dependencies come first: the mRNA marks a general cell state." };
  H["rev.n"] = { role: "context", column: "n_genes",
    what: "Number of gene dependencies ranked.",
    read: "The denominator of the rank before it: the genes screened in every cohort line, plus the target when it is not one of them." };
  H["rev.top5"] = { role: "context", column: "top5",
    what: "The gene dependencies most associated with this mRNA at that end, with their rho.",
    read: "The target or genes of its pathway among them = the association is specific to that pathway." };

  H["ctl.gS"] = { role: "group", column: "rho_avana_only, rho_ky_screened, z_ky_vs_avana",
    what: "The association in the lines screened with the Avana library only and in the lines with a KY-library screen.",
    read: "The library is a batch variable of the gene effect. Similar rho in both = no sign of a library effect. " +
      "Most KY-screened lines also have an Avana screen: the two sets are not two libraries." };
  H["ctl.avana"] = { role: "check", on: ROW, column: "rho_avana_only",
    what: "rho of the mRNA with dependency on the target in the lines screened with Avana only.",
    read: "Most lines are Avana-only, so it is usually close to rho of the row." };
  H["ctl.ky"] = { role: "check", on: ROW, column: "rho_ky_screened",
    what: "The same rho in the lines with at least one KY-library screen.",
    read: "Fewer lines, so less precise. Same sign and similar size as the Avana-only value = no sign of a library effect." };
  H["ctl.z"] = { role: "check", on: ROW, column: "z_ky_vs_avana",
    what: "Fisher z of the difference between the two rho (KY-screened minus Avana-only).",
    read: "A standard normal z. Positive = rho less negative in the KY-screened lines. Little power: a z near 0 does not show that the two rho are equal. " +
      "Not corrected for the many rows." };
  H["ctl.gM"] = { role: "group", column: "r_gene_target_mrna, rho_given_target_mrna",
    what: "Is the association explained by how much of the target's own mRNA the lines express?",
    read: "Read the pair: the adjusted rho can differ from rho of the row only when the two mRNAs are correlated." };
  H["ctl.rgt"] = { role: "context", column: "r_gene_target_mrna",
    what: "Correlation of this mRNA with the target's own mRNA" + LIN.slice(0, -1) + " (composite: mean z of its members' mRNA).",
    read: "Positive = co-expressed with the target. Near 0 = the next column repeats rho of the row and is not a control." };
  H["ctl.rgiven"] = { role: "main", column: "rho_given_target_mrna",
    what: "rho of the mRNA with dependency on the target, with the target's own mRNA as covariate.",
    read: "Close to rho of the row = not explained by expression of the target. Much nearer 0 = the mRNA follows the target's expression." };
  H["ctl.gC"] = { role: "group", column: "coexpressed_higher_gene, r_coexpressed, rho_given_higher_gene",
    what: "Can this mRNA be separated from the higher-ranked mRNA it is most co-expressed with?",
    read: "Many mRNAs of one end belong to one expression programme; this shows whether two of them carry separate information." };
  H["ctl.hgene"] = { role: "context", column: "coexpressed_higher_gene",
    what: "The mRNA with a better rank for this target that is most co-expressed with this one.",
    read: "Empty for the first mRNA of the list, which has none above it." };
  H["ctl.rco"] = { role: "context", column: "r_coexpressed",
    what: "Correlation of the two mRNAs" + LIN,
    read: "Near 1 = nearly the same expression pattern. Near 0 = nothing to adjust for: the next column then repeats rho of the row." };
  H["ctl.rhigh"] = { role: "main", column: "rho_given_higher_gene",
    what: "rho of the mRNA with dependency on the target, with that other mRNA as covariate.",
    read: "Near 0 = the two genes cannot be separated (one programme), not that this one is secondary. Close to rho of the row = independent of the other gene." };

  /* ---------------- Target, b. Cell lines ---------------- */
  H["strip.lin"] = { role: "context", column: "OncotreeLineage (data/lines.csv)",
    what: "Lineage of the cell lines of the row.",
    read: "Rows are ordered by the median of the lineage, the most dependent first. Every rho of this site compares lines within their own lineage, " +
      "so a lineage difference cannot produce it." };
  H["strip.axis"] = function (c) {
    return c.comp ? { role: "main", column: "the composite (data/effect.csv)", label: "mean z of members, per cell line",
      what: "One dot per cell line: the mean over the members of their gene effects, z-scored over the cohort.",
      read: "A z scale, not a gene effect: 0 = the cohort mean, left = more dependent than average. No dependency threshold applies. Ringed dots = screened MPNST models." } :
      { role: "main", column: "the target (data/effect.csv)", label: "gene effect, per cell line",
        what: "One dot per cell line: the Chronos gene effect of the target in that line.",
        read: SCALE + "; left = stronger dependency. Dashed line at " + dep() + ": dependent below it. Ringed dots = screened MPNST models." };
  };
  H["cl.name"] = { role: "context", column: "StrippedCellLineName (data/lines.csv)",
    what: "DepMap cell line; the name opens its page.",
    read: "The page lists every target for the line and, for an MPNST model, its expression." };
  H["cl.lin"] = { role: "context", column: "OncotreeLineage",
    what: "Lineage of the line.",
    read: "rho compares lines of the same lineage only. One lineage filling a list = the dependency follows the lineage." };
  H["cl.dis"] = { role: "context", column: "OncotreePrimaryDisease",
    what: "Oncotree primary disease of the line.",
    read: "Finer than the lineage: it shows which tumour types fill each end." };
  H["cl.lib"] = { role: "context", column: "library",
    what: "sgRNA library of the line's CRISPR screens: Avana only, Avana + KY, KY only, CD only or other.",
    read: "A batch variable of the gene effect. One library filling a list = the order partly follows the library." };
  H["cl.cell"] = function (c) {
    return c.comp ? { role: "main", column: "the composite (data/effect.csv)",
      what: "Mean over the members of their gene effects, z-scored over the cohort lines.",
      read: "A z scale: 0 = the cohort mean; more negative = more dependent than average. Not a gene effect: no dependency threshold applies." } :
      { role: "main", column: "the target (data/effect.csv)",
        what: "Chronos gene effect of the target in the line.",
        read: SCALE + ". More negative = stronger dependency; below " + dep() + " the line counts as dependent." };
  };
  H["cl.gauc"] = { role: "group", column: "auc_RSL3, auc_ML210 (data/lines.csv)",
    what: "Area under the dose-response curve of two GPX4 inhibitors in the line (CTRP v2).",
    read: "Larger = less sensitive. Empty = the line is not in CTRP, or the compound was not measured in it." };
  H["cl.rsl3"] = { role: "context", column: "auc_RSL3",
    what: "Area under the dose-response curve of RSL3 in the line.",
    read: "Smaller = more sensitive to RSL3. One line shows nothing by itself: the association over all lines is in c. Drug response." };
  H["cl.ml210"] = { role: "context", column: "auc_ML210",
    what: "Area under the dose-response curve of ML210 in the line.",
    read: "Smaller = more sensitive to ML210. One line shows nothing by itself: the association over all lines is in c. Drug response." };

  /* ---------------- Target, c. Drug response ---------------- */
  H["agr.anchor"] = { role: "context", column: "anchor",
    what: "Target gene or composite.",
    read: "One row per target and drug variable." };
  H["agr.drug"] = { role: "context", column: "drug",
    what: "The drug response used: GPX4 inhibitors (mean z-scored AUC of RSL3, ML210, ML162), erastin, or one compound.",
    read: "RSL3, ML210 and ML162 inhibit GPX4 and count as one measurement. Erastin inhibits system xc- and has less AUC range." };
  H["agr.n"] = { role: "context", column: "n_lines",
    what: "Cell lines with both a CRISPR screen and the drug response.",
    read: "The lines the correlation is computed on. Fewer lines = a less precise rho." };
  H["agr.rho"] = function (c) {
    return { role: "main", column: "rho_lines",
      what: SP(c.comp ? "dependency on the composite" : "dependency on the target", "sensitivity to the drug"),
      read: DRUG_POS("the drug") + val(c.thr, " GPX4 inhibitors: p_fwer below 0.05 from |rho| ", ".") +
        (c.thrE === "" ? " Erastin: no dependency has p_fwer below 0.05." : val(c.thrE, " Erastin: from |rho| ", ".")) };
  };
  H["agr.rank"] = { role: "context", column: "rank_lines",
    what: "Rank of the target among all screened gene dependencies by that correlation, from the positive end.",
    read: "1 = the dependency most associated with sensitivity to the drug. The header gives the number of genes ranked. " +
      "A composite takes the rank it would have among the genes." };
  H["agr.prof"] = { role: "check", column: "rho_profiles",
    what: "Correlation, over all expressed mRNAs, of their rho with the dependency and their rho with the drug response.",
    read: "Positive = the mRNAs that mark weaker dependency also mark weaker drug response. Any two such profiles share cell state: read it only against the next column." };
  H["agr.pct"] = { role: "check", column: "profile_percentile_other",
    what: "Percentage of the other CTRP single agents whose profile agrees less with the target's than this drug's does.",
    read: "0 to 100. Near 100 = this drug resembles loss of the target more than almost any other compound; near 50 = like a typical compound; " +
      "near 0 = less than almost any." };
  H["agr.nother"] = { role: "context", column: "n_other_single_agents",
    what: "Number of other single agents in that comparison.",
    read: "CTRP compounds that are neither a mixture nor one of the ferroptosis inducers (RSL3, ML210, ML162, erastin)." };

  /* ---------------- a gene-set gene that is not a selective dependency ---------------- */
  H["ns.kind"] = { role: "context", column: "kind",
    what: "Kind of row: single target, member of a composite, not selective, or composite.",
    read: "Not selective = too few or too many lines depend on the gene to compare dependent with non-dependent lines." };
  H["ns.frac"] = function () {
    return { role: "main", column: "frac_dependent",
      what: "Fraction of the cohort lines that depend on the gene (gene effect below " + dep() + ").",
      read: "0 to 1. Near 0 or near 1 = no contrast between lines, which is why the gene has no mRNA analysis." };
  };
  H["ns.md"] = function () {
    return { role: "context", column: "mpnst_n_dependent",
      what: "Number of the screened MPNST models that depend on the gene (gene effect below " + dep() + ").",
      read: "Compare with the next column, the number of models screened. Descriptive: too few models to test anything." };
  };
  H["ns.mn"] = { role: "context", column: "mpnst_n_with_effect",
    what: "Number of MPNST models with a CRISPR screen for the gene.",
    read: "The denominator of the column before it." };
  H["ns.meff"] = { role: "context", column: "mpnst_effect_median",
    what: "Median Chronos gene effect over the screened MPNST models.",
    read: SCALE + "; more negative = stronger dependency." };
  H["ns.me"] = { role: "context", column: "mpnst_n_expressed",
    what: "Number of the DepMap MPNST models that express the mRNA (TPM of 1 or more).",
    read: "Read as expressed or not. All models = expressed in MPNST; 0 = below 1 TPM in every model." };
  H["ns.mmed"] = { role: "context", column: "mpnst_median",
    what: "Median expression over the MPNST models, as log2(TPM+1).",
    read: "1 or more = expressed (TPM of 1). Not comparable with the pNF median, which is CPM." };
  H["ns.pe"] = { role: "context", column: "pnf_n_expressed",
    what: "Number of the pNF NF1-/- specimens that express the mRNA (CPM of 1 or more).",
    read: "Read as expressed or not. Empty = the gene is not in the pNF table." };
  H["ns.pmed"] = { role: "context", column: "pnf_median",
    what: "Median expression over the pNF NF1-/- specimens, as log2(CPM+1).",
    read: "1 or more = expressed (CPM of 1). CPM is not length-normalised: not comparable with the MPNST median." };
  H["ns.wpm"] = { role: "context", column: "wp_mpnst",
    what: "Median, over the MPNST models, of the mRNA's percentile among all genes of the same sample.",
    read: PCT + " A gene that is not detected is not at 0. Compare with the pNF column with care (TPM against CPM)." };
  H["ns.wpp"] = { role: "context", column: "wp_pnf",
    what: "Median, over the pNF NF1-/- specimens, of the mRNA's percentile among all genes of the same sample.",
    read: PCT + " A gene that is not detected is not at 0. Compare with the MPNST column with care (CPM against TPM)." };
  H["ns.cls"] = { role: "context", column: "expression_class",
    what: "Expressed in both, MPNST only, pNF only or neither, by the two medians.",
    read: "Cut at 1 TPM and 1 CPM. Descriptive: the two assays differ, so read it as present or absent." };

  /* ---------------- mRNA lookup ---------------- */
  H["gene.target"] = { role: "context", column: "anchor (tolerance_anchors.csv)",
    what: "Target gene or composite; the name opens its page.",
    read: "Grouped by the loss-is-ferroptosis label. The established targets are one correlated axis: one result, not several." };
  H["gene.bar"] = { role: "context", column: "the target's column (data/gene_rho); null_max_q95", label: "bar: rho",
    what: "The rho of the next column on a fixed axis, negative to the left, positive to the right.",
    read: "Left = mRNA higher in the less dependent lines. Shaded band = |rho| below the null |rho| of that target; a bar inside it is grey." };
  H["gene.rho"] = { role: "main", column: "the target's column (data/gene_rho)",
    what: SP("this mRNA", "dependency on the target of the row"),
    read: "Negative = this mRNA is higher in the lines that depend less on that target; positive = higher in the more dependent lines. " +
      "Compare |rho| with the next column, what " + SHUF + " reach." };
  H["gene.nul"] = { role: "check", as: COMPARE, column: "null_max_q95",
    what: "The |rho| that shuffled data reach for that target; above it p_fwer is below 0.05.",
    read: "|rho| above it = beyond what chance gives over all expressed mRNAs. Below it (grey bar) = not distinguishable from shuffled data." };
  H["gene.rank"] = function (c) {
    return { role: "context", column: "rank_resistant or rank_sensitive (by_anchor/tolerance_expression)",
      what: "Rank of this mRNA among the " + val(c.nExpr, "", " ") + "expressed mRNAs for that target, from the end it is at.",
      read: "1 = the most extreme rho at that end (resistant = negative rho, sensitive = positive). Empty = the mRNA is not among the mRNAs listed at either end on that target's page." };
  };
  H["gene.p"] = function () {
    var h = pFwer("dependency")();
    h.column = "p_fwer (by_anchor/tolerance_expression)";
    h.read = "Small = " + SHUF + " rarely give any mRNA a |rho| this large. " + floor() + " = the smallest value possible. " +
      "Empty = the mRNA is not listed at either end on that target's page.";
    return h;
  };
  H["gdrug.drug"] = { role: "context", column: "the drug_ columns (data/gene_rho)",
    what: "The drug response used: GPX4 inhibitors (mean z-scored AUC of RSL3, ML210, ML162), erastin, or one compound.",
    read: "RSL3, ML210 and ML162 inhibit GPX4 and count as one measurement. Erastin inhibits system xc- and has less AUC range." };
  H["gdrug.bar"] = { role: "context", column: "the drug_ columns (data/gene_rho); threshold (data/drug_thresholds.csv)", label: "bar: rho",
    what: "The rho of the next column on a fixed axis, negative to the left, positive to the right.",
    read: "Left = mRNA higher in the less drug-sensitive lines. Shaded band = |rho| below the value of the last column; a bar inside it is grey." };
  H["gdrug.rho"] = { role: "main", column: "the drug_ columns (data/gene_rho)",
    what: SP("this mRNA", "sensitivity to the drug (the negative of the AUC)"),
    read: "Negative = this mRNA is higher in the less drug-sensitive lines; positive = higher in the more sensitive lines. Compare |rho| with the next column." };
  H["gdrug.thr"] = { role: "check", as: COMPARE, column: "threshold (data/drug_thresholds.csv)",
    what: "The smallest |rho| among the mRNAs with p_fwer below 0.05 for that drug variable.",
    read: "|rho| at or above it = beyond what shuffled data give. Below it the bar is grey. A display aid read from the result table." };

  /* ---------------- cell line ---------------- */
  H["line.target"] = { role: "context", column: "the columns of data/effect.csv",
    what: "Target gene or composite; the name opens its page.",
    read: "Grouped by the loss-is-ferroptosis label, which is by annotation and not a result." };
  H["line.cell"] = { role: "main", column: "the target's column (data/effect.csv)",
    what: "Chronos gene effect of each target in this cell line; for a composite, the mean z-scored gene effect of its members.",
    read: SCALE + "; more negative = this line depends more on the target. A composite is on a z scale (0 = the cohort mean)." };
  H["line.dep"] = function () {
    return { role: "context", column: "derived from data/effect.csv; dependent (data/effect_exceptions.csv)",
      what: "Whether the line counts as dependent on the target: gene effect below " + dep() + ".",
      read: "True or False, decided on the value before rounding. Empty for a composite, which has no threshold." };
  };
  H["line.bar"] = function () {
    return { role: "context", column: "the target's column (data/effect.csv)", label: "bar: gene effect",
      what: "The gene effect of the row as a mark on a fixed axis.",
      read: "Left = stronger dependency. Dashed line at " + dep() + ": dependent below it. An open mark at the edge is beyond the axis. No mark for a composite." };
  };
  H["line.cp"] = { role: "context", column: "cohort_percentile (pnf_mpnst_dependency.csv)",
    what: "Place of this line's gene effect among the cohort lines screened for the target.",
    read: "0 to 100. Low = more dependent than most lines; 50 = a typical line; high = less dependent than most." };
  H["lx.gene"] = { role: "context", column: "gene",
    what: "Gene whose mRNA is measured in this sample; the name opens the mRNA lookup.",
    read: "The first table: targets and panel genes. The second: mRNAs at the resistant end of the targets named there." };
  H["lx.value"] = { role: "context", column: ["value", "unit"],
    what: "Expression of the mRNA in this sample, in the unit of the header.",
    read: "log2(TPM+1) for a DepMap model, log2(CPM+1) for a pNF-study specimen; 1 = one TPM or CPM. The two units are not comparable." };
  H["lx.linear"] = { role: "context", column: "linear",
    what: "The same value on the linear scale (TPM or CPM).",
    read: "1 or more = expressed. CPM is not length-normalised, so a CPM is not a TPM." };
  H["lx.expr"] = { role: "main", column: "expressed",
    what: "Whether the mRNA is expressed in this sample: TPM or CPM of 1 or more.",
    read: "True or False. This is the reading to rely on: levels are not comparable between the two assays, presence is." };
  H["lx.wsp"] = function (c) {
    return { role: "context", column: "within_sample_percentile",
      what: "Place of the mRNA among all genes of this sample, by expression.",
      read: PCT + (has(c.zero) && has(c.one) ? " In this sample a gene that is not detected is at " + c.zero + ", a gene at 1 " + (c.lin || "TPM or CPM") + " at " + c.one + "." : "") };
  };
  H["lx.cp"] = { role: "context", column: "cohort_percentile",
    what: "Place of this sample's level among the cohort cell lines, for the same mRNA.",
    read: "0 to 100; high = more than in most cohort lines. For a lineage-restricted gene it mostly reflects the lineage. pNF specimens: another assay, no value." };
  H["lx.of"] = { role: "context", column: "the file the row comes from (by_anchor/pnf_mpnst_lines)",
    what: "The targets at whose resistant end the mRNA is listed.",
    read: "Resistant end = mRNA higher in the lines that depend less on that target. The name opens the target page." };

  /* ---------------- Drug response ---------------- */
  H["drugs.target"] = { role: "context", column: "anchor",
    what: "Target gene or composite; the name opens its page.",
    read: "Grouped by the loss-is-ferroptosis label, which is by annotation and not a result." };
  H["drugs.gG"] = { role: "group", column: "ctrp_anchor_agreement.csv, drug GPX4I",
    what: "Mean z-scored AUC of RSL3, ML210 and ML162 (CTRP v2), with the sign reversed: high = sensitive.",
    read: "The three compounds inhibit GPX4 and count as one measurement." };
  H["drugs.grho"] = function (c) {
    return { role: "main", column: "rho_lines",
      what: SP("dependency on the target", "sensitivity to GPX4 inhibitors"),
      read: DRUG_POS("GPX4 inhibition") + " Near 0 = unrelated." + grey(c.thr) };
  };
  H["drugs.grank"] = { role: "context", column: "rank_lines",
    what: "Rank of the target among all screened gene dependencies by that correlation, from the positive end.",
    read: "1 = the dependency most associated with GPX4-inhibitor sensitivity. A composite takes the rank it would have among the genes." };
  H["drugs.gE"] = { role: "group", column: "ctrp_anchor_agreement.csv, drug erastin",
    what: "AUC of erastin, an inhibitor of system xc- (CTRP v2), with the sign reversed: high = sensitive.",
    read: "A second ferroptosis inducer with another target. It has less AUC range (many lines near the top of the scale), " +
      "and its correlations with the dependencies are smaller." };
  H["drugs.erho"] = function (c) {
    return { role: "check", column: "rho_lines",
      what: "The same correlation with sensitivity to erastin in the place of the GPX4 inhibitors.",
      read: "Positive = the more dependent lines are the more erastin-sensitive. Near 0 = unrelated." + grey(c.thrE) };
  };
  H["drugs.erank"] = { role: "context", column: "rank_lines",
    what: "Rank of the target among all screened gene dependencies by the correlation with erastin sensitivity.",
    read: "1 = the dependency most associated with erastin sensitivity." };
  H["dmrna.rank"] = function () {
    return { role: "context", column: "rank_resistant",
      what: "Position of the mRNA when the expressed mRNAs are ordered by rho for this drug variable.",
      read: "1 = the most negative rho: the mRNA most associated with a weaker drug response. Neighbouring ranks differ little in rho." };
  };
  H["dmrna.gene"] = { role: "context", column: "gene",
    what: "Gene whose mRNA level is correlated with the drug response; the name opens the mRNA lookup.",
    read: "The lookup shows the same mRNA against every target and every drug variable." };
  H["dmrna.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: SP("this mRNA", "sensitivity to the drug (the negative of the AUC)"),
      read: "Negative = mRNA higher in the less drug-sensitive lines." +
        (c.thrX === "" ? " No mRNA has p_fwer below 0.05 for this drug variable." : val(c.thrX, " Compare |rho| with ", ", the smallest |rho| with p_fwer below 0.05 for this drug variable.")) };
  };
  H["dmrna.general"] = { role: "check", column: "rho_general",
    what: "The same rho adjusted for the line's overall drug sensitivity (mean z-scored AUC over many compounds).",
    read: "Close to rho = specific to this drug. Much nearer 0 = the mRNA marks lines that resist drugs in general." };
  H["dmrna.nrf2"] = { role: "check", column: "rho_nrf2",
    what: "The same rho adjusted for the NRF2 score (mean z of NQO1, GCLM, SRXN1, TXNRD1, AKR1C1).",
    read: "Close to rho = not explained by NRF2 activity. Much nearer 0 = the mRNA follows the NRF2 programme." };
  H["dmrna.p"] = pFwer("drug response");

  /* ---------------- GJA1 ---------------- */
  var GJ_NEG = "Negative = lines with more GJA1 mRNA depend less on ";
  /* report section 13 and the Limits section: the reading of the association, and that it is inferred */
  var GJ_READ = " Read as rescue by neighbouring cells in the pooled screen (not tested), not as tolerance.";
  var PROG = "the programme score (mean of the mRNAs most co-expressed with GJA1)";
  H["gj.target"] = { role: "context", column: "anchor",
    what: "Target gene or composite; the row opens its page.",
    read: "Order of the file: the most negative rho first." };
  H["gj.label"] = LABEL;
  H["gj.bar"] = { role: "context", column: "rho", label: "bar: rho",
    what: "The rho of the next column on a fixed axis, the same in every table of this view.",
    read: "A bar to the left = negative rho: more GJA1 mRNA, weaker dependency. Longer = stronger association." };
  H["gj.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: SP("GJA1 mRNA", "dependency on the target"),
      read: GJ_NEG + "the target; positive = they depend more." + val(c.nulRange, " Shuffled data reach |rho| ", ".") + GJ_READ };
  };
  H["gj.rank"] = { role: "context", column: "rank",
    what: "Position of GJA1 when the expressed mRNAs are ordered by rho for this target.",
    read: "1 = GJA1 is the mRNA most associated with weaker dependency on the target. Larger = other mRNAs have a more negative rho; " +
      "near the last = GJA1 is at the more dependent end." };
  H["gj.emt"] = { role: "check", column: "rho_given_emt",
    what: "The same rho adjusted for the EMT score (the score regressed out of GJA1 mRNA and of the dependency).",
    read: "Close to rho = not explained by epithelial-mesenchymal state. Nearer 0 = GJA1 partly marks mesenchymal lines." };
  H["gj.gP"] = function (c) {
    return { role: "group", column: "rho_given_programme, rank_given_programme",
      what: "Adjusted for the programme score: mean z of the " + val(c.nProg, "", " ") + "mRNAs most co-expressed with GJA1, GJA1 left out.",
      read: "A strict adjustment: the score is defined from GJA1, so it removes whatever GJA1 shares with its co-expressed genes." };
  };
  H["gj.prho"] = { role: "check", column: "rho_given_programme",
    what: "rho of GJA1 mRNA with the dependency, adjusted for " + PROG + ".",
    read: "Still negative = GJA1 carries information beyond its co-expressed genes. Near 0 while programme given GJA1 stays negative = the association belongs to the programme." };
  H["gj.prank"] = { role: "check", column: "rank_given_programme",
    what: "Rank of GJA1 among the expressed mRNAs when each is adjusted for the programme score.",
    read: "1 = GJA1 is still the mRNA most associated with weaker dependency. Large = the adjustment removes what set GJA1 apart." };
  H["gj.gPC"] = { role: "group", column: "the columns ending _given_pc10",
    what: "Adjusted for the first 10 principal components of the expression matrix (regressed out of both variables).",
    read: "Removes broad differences in cell state between lines, without using GJA1 to define them." };
  H["gj.pcrho"] = { role: "check", column: "rho_given_pc10",
    what: "rho of GJA1 mRNA with the dependency, adjusted for those principal components.",
    read: "Still negative = not explained by the main axes of expression variation. Near 0 = the association follows broad cell state." };
  H["gj.pcrank"] = { role: "check", column: "rank_given_pc10",
    what: "Rank of GJA1 among the expressed mRNAs when each is adjusted for the 10 principal components.",
    read: "1 = GJA1 is still the mRNA most associated with weaker dependency. Large = other mRNAs come first after the adjustment." };
  H["gj.prog"] = { role: "check", column: "rho_programme_given_gja1",
    what: "rho of " + PROG + " with the dependency, adjusted for GJA1 mRNA.",
    read: "Near 0 = the co-expressed genes add nothing beyond GJA1. Clearly negative = the programme, not GJA1 alone, carries the association." };
  H["gj.gAD"] = { role: "group", column: "rho_adherent, n_adherent",
    what: "The association in the lines with adherent growth only.",
    read: "If neighbouring cells supply the product (inferred, not tested), the association should be present in adherent lines and absent in suspension lines." };
  H["gj.adrho"] = { role: "check", column: "rho_adherent",
    what: "rho of GJA1 mRNA with the dependency in the adherent lines only.",
    read: "Close to rho in most rows, because most lines are adherent. It shows that the association is present in adherent lines; " +
      "the comparison with suspension lines is in the gene-set and dependency tables." };
  H["gj.adn"] = { role: "context", column: "n_adherent",
    what: "Number of adherent lines screened for the target.",
    read: "The lines behind the rho before it." };
  H["gj.diff"] = { role: "context", column: "effect_diff_within_lineage",
    what: "Mean gene effect of the third of lines with most GJA1 mRNA minus the third with least, both relative to lineage.",
    read: "Positive = lines with more GJA1 mRNA depend less (the same direction as a negative rho). In units of gene effect; composite: mean z of members." };

  H["gjs.set"] = { role: "context", column: "set",
    what: "A set of enzymes or of subunits of a complex; the rho of their dependencies are averaged.",
    read: "Rows named shared, control or all are summaries over several sets." };
  H["gjs.cls"] = { role: "context", column: "class",
    what: "What the genes of the set make: shared, control, other, producer, consumer, or a summary.",
    read: "Shared = a small molecule that a neighbouring cell could supply; control = part of the cell's own machinery. Post hoc = added after the tables were read." };
  H["gjs.n"] = { role: "context", column: ["n_genes", "genes"],
    what: "Number of genes of the set that are screened in every line.",
    read: "Click the number for the list. A mean over few genes is less stable." };
  H["gjs.bar"] = { role: "context", column: "mean_rho", label: "bar: mean rho",
    what: "The mean rho of the next column on the fixed axis of this view.",
    read: "A bar to the left = negative: more GJA1 mRNA, weaker dependency on the genes of the set." };
  H["gjs.rho"] = { role: "main", column: "mean_rho",
    what: "Mean, over the genes of the set, of the rho of GJA1 mRNA with dependency on each gene.",
    read: GJ_NEG + "the genes of the set. Expected for the shared and not the control sets if neighbouring cells rescue knockout cells " +
      "in the pooled screen (not tested)." };
  H["gjs.prog"] = { role: "check", column: "mean_rho_given_programme",
    what: "The same mean adjusted for " + PROG + ".",
    read: "Still negative = GJA1 carries information beyond its co-expressed genes. Near 0 = GJA1 cannot be separated from them. " +
      "Read with programme given GJA1: the association belongs to the programme only if that column stays negative." };
  H["gjs.adh"] = { role: "check", column: "mean_rho_adherent",
    what: "The same mean in the adherent lines only.",
    read: "Close to the mean rho of all lines, because most lines are adherent. Read it against the suspension column." };
  H["gjs.sus"] = { role: "check", column: "mean_rho_suspension",
    what: "The same mean in the suspension lines only.",
    read: "Near 0 is expected if the association needs cell contact. Few lines, most of them lymphoid or myeloid." };
  H["gjs.pgg"] = { role: "check", column: "mean_rho_programme_given_gja1",
    what: "The same mean for " + PROG + ", adjusted for GJA1 mRNA.",
    read: "Near 0 = the co-expressed genes add nothing beyond GJA1. Clearly negative = the programme carries part of the association." };
  H["gjs.rank"] = { role: "context", column: "gja1_rank_among_expressed",
    what: "Every expressed mRNA gets the same mean over the set; this is the rank of GJA1 among them.",
    read: "1 = GJA1 has the most negative mean of all mRNAs for this set. Near the middle = not particular to GJA1. " +
      "Near the last = one of the most positive means: more GJA1 mRNA, stronger dependency." };

  H["gjd.dep"] = { role: "context", column: "dependency",
    what: "The gene whose knockout is scored.",
    read: "A gene-set gene of the Targets view links to its target page." };
  H["gjd.set"] = { role: "context", column: "set",
    what: "The gene set of this view that lists the gene, with its class.",
    read: "Empty = in no set. Shared = the product is a small molecule; control = part of the cell's own machinery." };
  H["gjd.ce"] = function (c) {
    return { role: "context", column: "common_essential",
      what: "Whether the gene is on the DepMap list of common-essential genes.",
      read: "True = a dependency of most lines (DepMap list). The gene effect still differs between lines" + val(c.ceTop, ": ", " here are common-essential") + "." };
  };
  H["gjd.frac"] = function () {
    return { role: "context", column: "frac_dependent",
      what: "Percentage of the cohort lines that depend on the gene (gene effect below " + dep() + ").",
      read: "Near 0 = few dependent lines: the shared genes with few dependent lines show no association (Checks). A high percentage does not prevent one." };
  };
  H["gjd.bar"] = { role: "context", column: "rho", label: "bar: rho",
    what: "The rho of the next column on the fixed axis of this view.",
    read: "A bar to the left = negative rho: more GJA1 mRNA, weaker dependency. Longer = stronger association." };
  H["gjd.rho"] = { role: "main", column: "rho",
    what: SP("GJA1 mRNA", "dependency on the gene"),
    read: GJ_NEG + "the gene; positive = they depend more. Ordered by it." + GJ_READ };
  H["gjd.rank"] = function (c) {
    return { role: "context", column: "rank",
      what: "Position of the gene when the " + val(c.n, "", " ") + "dependencies are ordered by rho.",
      read: "1 = the most negative rho: the dependency most associated with more GJA1 mRNA in the less dependent lines. The last ranks = the most positive rho." };
  };
  H["gjd.prog"] = { role: "check", column: "rho_given_programme",
    what: "The same rho adjusted for " + PROG + ".",
    read: "Still negative = GJA1 carries information beyond its co-expressed genes. Near 0 = GJA1 cannot be separated from its co-expressed genes for this dependency." };
  H["gjd.adh"] = { role: "check", column: "rho_adherent",
    what: "The same rho in the adherent lines only.",
    read: "Close to rho, because most lines are adherent. Read it against the suspension column." };
  H["gjd.sus"] = { role: "check", column: "rho_suspension",
    what: "The same rho in the suspension lines only.",
    read: "Near 0 is expected if the association needs cell contact. Few lines, most of them lymphoid or myeloid." };

  H["gjm.gene"] = { role: "context", column: "gene",
    what: "An expressed mRNA put in the place of GJA1; the name opens the mRNA lookup.",
    read: "The question of the table: is GJA1 the only mRNA with this association?" };
  H["gjm.r"] = { role: "context", column: "r_gja1",
    what: "Correlation of the mRNA with GJA1 mRNA" + LIN,
    read: "Near 1 = co-expressed with GJA1 (1 for GJA1 itself). A high value explains why an mRNA ranks near GJA1." };
  H["gjm.inprog"] = { role: "context", column: "in_programme",
    what: "Whether the mRNA is one of the programme genes, the mRNAs most co-expressed with GJA1.",
    read: "True = the mRNA is part of the score that the given-the-programme columns remove." };
  H["gjm.shared"] = function (c) {
    return { role: "main", column: "mean_rho_shared",
      what: "Mean rho of the mRNA with dependency on the " + val(c.nS, "", " ") + "genes of the shared sets (the product is a small molecule).",
      read: "Negative = lines with more of this mRNA depend less on those enzymes. The table is ordered by it: compare each mRNA with the GJA1 row." };
  };
  H["gjm.rank"] = function (c) {
    return { role: "context", column: "rank_shared",
      what: "Position of the mRNA when the " + val(c.n, "", " ") + "expressed mRNAs are ordered by that mean.",
      read: "1 = the most negative mean on the shared sets." };
  };
  H["gjm.control"] = function (c) {
    return { role: "check", column: "mean_rho_control",
      what: "The same mean over the " + val(c.nC, "", " ") + "genes of the control sets (ribosome, proteasome, RNA polymerase II).",
      read: "Near 0 is expected if neighbouring cells rescue knockout cells: they cannot supply these products. As negative as the shared mean = a general effect, not a specific one." };
  };
  H["gjm.contrast"] = { role: "check", column: "contrast",
    what: "Mean rho on the shared sets minus mean rho on the control sets.",
    read: "Negative = stronger for the shared sets than for the controls: specific to enzymes with a small-molecule product. Near 0 = not specific." };
  H["gjm.gPC"] = H["gj.gPC"];
  H["gjm.pcshared"] = { role: "check", column: "mean_rho_shared_given_pc10",
    what: "The mean rho on the shared sets, adjusted for those principal components.",
    read: "Still negative = not explained by broad cell state. Near 0 = the association follows the main axes of expression variation." };
  H["gjm.pcrank"] = { role: "check", column: "rank_shared_given_pc10",
    what: "Rank of the mRNA by that adjusted mean among the expressed mRNAs.",
    read: "1 = the most negative adjusted mean. An mRNA that keeps a small rank is not explained by broad cell state." };
  H["gjm.pccontrast"] = { role: "check", column: "contrast_given_pc10",
    what: "The contrast (shared minus control), adjusted for those principal components.",
    read: "Negative = still specific to the shared sets after the adjustment. Near 0 = not specific." };

  H["gjc.check"] = { role: "context", column: "check",
    what: "What was computed: the mean rho in other lines or with another grouping of the lines; matched gene sets; the statin test.",
    read: "A mean rho row repeats the main number with one thing changed. The statin rows compare drug inhibition with knockout of the same enzymes." };
  H["gjc.n"] = { role: "context", column: "n_lines",
    what: "Number of cell lines the value is computed on.",
    read: "Fewer lines = a less precise value." };
  H["gjc.value"] = { role: "main", column: "value",
    what: "The result of the check named in the first column: a correlation, a mean rho, a difference, a count or a z.",
    read: "Mean rho: negative = GJA1 mRNA higher in the less dependent lines; compare with the first mean rho row. " +
      "Statin rows: sensitivity = the negative of the AUC. z: negative = shared genes below the matched sets." };
  H["gjc.note"] = { role: "context", column: "note",
    what: "What the row needs to be read.",
    read: "The number of genes, the lineage left out, how the matched sets were drawn, or the bootstrap interval over lines." };

  /* ---------------- ERBB3 ---------------- */
  /* c.gene: the gene of a table with one gene; without it the rows are the genes */
  function EG(c) { return has(c.gene) ? c.gene : "the gene"; }
  function EM(c) { return has(c.gene) ? c.gene + " mRNA" : "the mRNA"; }
  var E_DEP = "the dependency", E_LESS = "Negative = mRNA higher in the lines that depend less";
  var E_STILL = "Still negative = part of the rho remains after the co-expressed genes are adjusted for.";
  H["eb.gene"] = { role: "context", column: "gene",
    what: "ERBB3 or a comparison gene; the name opens its mRNA lookup.",
    read: "ESRP1 and CDH1 are epithelial genes of the EMT score. AIFM2 is a known ferroptosis suppressor at the same end." };
  H["eb.target"] = { role: "context", column: "anchor",
    what: "Target gene or composite; the row opens its page.",
    read: "Order of the file: the most negative rho first." };
  H["eb.label"] = LABEL;
  H["eb.bar"] = { role: "context", column: "rho", label: "bar: rho",
    what: "The rho of the next column on a fixed axis, the same in every table of this view.",
    read: "A bar to the left = negative rho: more mRNA, weaker dependency. Longer = stronger association." };
  H["eb.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: SP(EM(c), "dependency on the target"),
      read: E_LESS + " on the target; positive = higher in the lines that depend more. Unadjusted: one bound of the association." };
  };
  H["eb.rank"] = function (c) {
    return { role: "context", column: "rank",
      what: "Position of " + EG(c) + " when the " + val(c.n, "", " ") + "expressed mRNAs are ordered by rho.",
      read: "1 = the mRNA most associated with weaker dependency. Larger = other mRNAs have a more negative rho." };
  };
  function eRank(col, what) {
    return function (c) {
      return { role: "check", column: col,
        what: "Rank of " + EG(c) + " among the expressed mRNAs when every mRNA is adjusted for " + what + ".",
        read: "1 = still the mRNA most associated with weaker dependency. Large = other mRNAs come first after the adjustment." };
    };
  }
  H["eb.gE"] = { role: "group", column: "rho_given_emt, rank_given_emt",
    what: "Adjusted for the EMT score: mean z of VIM, ZEB1, SNAI2, FN1 minus mean z of CDH1, EPCAM, GRHL2, ESRP1.",
    read: "The score is regressed out of the mRNA and of the dependency. For ESRP1 and CDH1 the gene itself is left out of the score." };
  H["eb.erho"] = function (c) {
    return { role: "check", column: "rho_given_emt",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for the EMT score.",
      read: "Close to rho = not explained by the EMT score. Near 0 = the association follows the score. " +
        "If the gene is part of the epithelial state this removes signal: the other bound." };
  };
  H["eb.erank"] = eRank("rank_given_emt", "the EMT score");
  H["eb.gEp"] = { role: "group", column: "rho_given_epi, rank_given_epi",
    what: "Adjusted for the epithelial part of the EMT score: mean z of CDH1, EPCAM, GRHL2, ESRP1.",
    read: "Removes what the mRNA shares with the epithelial genes only. For ESRP1 and CDH1 the gene itself is left out." };
  H["eb.eprho"] = function (c) {
    return { role: "check", column: "rho_given_epi",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for the epithelial part of the score.",
      read: "Close to rho = not explained by the epithelial genes of the score. Near 0 = the association follows them." };
  };
  H["eb.eprank"] = eRank("rank_given_epi", "the epithelial part of the score");
  H["eb.gM"] = { role: "group", column: "rho_given_mes, rank_given_mes",
    what: "Adjusted for the mesenchymal part of the EMT score: mean z of VIM, ZEB1, SNAI2, FN1.",
    read: "Removes what the mRNA shares with the mesenchymal genes only." };
  H["eb.mrho"] = function (c) {
    return { role: "check", column: "rho_given_mes",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for the mesenchymal part of the score.",
      read: "Close to rho = not explained by the mesenchymal genes of the score. Near 0 = the association follows them." };
  };
  H["eb.mrank"] = eRank("rank_given_mes", "the mesenchymal part of the score");
  H["eb.gP"] = function (c) {
    return { role: "group", column: "the columns with given_programme or programme_given_gene",
      what: "Adjusted for the programme score: mean z of the " + val(c.nProg, "", " ") + "mRNAs most co-expressed with the gene, the gene left out.",
      read: "A strict adjustment: the score is defined from the gene, so it removes whatever the gene shares with its co-expressed genes." };
  };
  H["eb.prho"] = function (c) {
    return { role: "check", column: "rho_given_programme",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for its programme score.",
      read: E_STILL + " Near 0 while programme given the gene stays negative = the programme accounts for the rho of the gene." };
  };
  H["eb.prank"] = eRank("rank_given_programme", "the programme score of that gene");
  H["eb.members"] = { role: "check", column: "rho_given_members",
    what: "The same rho with the programme genes as separate covariates, not as one score.",
    read: "Stricter than the programme score. Still negative = not explained by any linear combination of the co-expressed genes. Near 0 = not separable from them." };
  H["eb.gPC"] = { role: "group", column: "rho_given_pc10, rank_given_pc10",
    what: "Adjusted for the first 10 principal components of the expression matrix (regressed out of both variables).",
    read: "Removes broad differences in cell state between lines, without using the gene to define them." };
  H["eb.pcrho"] = function (c) {
    return { role: "check", column: "rho_given_pc10",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for those principal components.",
      read: "Still negative = not explained by the main axes of expression variation. Near 0 = the association follows broad cell state." };
  };
  H["eb.pcrank"] = eRank("rank_given_pc10", "the 10 principal components");
  /* the state given the gene: a check where the rows are targets or subsets, the number to read where the rows are the genes */
  function eStateGiven(role, name) {
    return function (c) {
      return { role: role, column: "rho_emt_given_gene", name: name,
        what: "rho of the EMT score with " + E_DEP + ", adjusted for " + EM(c) + ".",
        read: "Close to the score alone = the gene does not account for the score. Near 0 = it does; " +
          "adjusting the gene for the score may then remove signal: both rho are bounds." };
    };
  }
  function eProgGiven(role, name) {
    return function (c) {
      return { role: role, column: "rho_programme_given_gene", name: name,
        what: "rho of the programme score with " + E_DEP + ", adjusted for " + EM(c) + ".",
        read: "Near 0 = the co-expressed genes add nothing beyond the gene. Staying negative = part of the rho of the programme remains after the gene is adjusted for." };
    };
  }
  H["eb.egg"] = eStateGiven("check");
  H["eb.pgg"] = eProgGiven("check");

  H["ebs.rge"] = function (c) {
    return { role: "context", column: "r_gene_emt",
      what: "Correlation of " + EM(c) + " with the EMT score" + LIN,
      read: "Negative = higher in epithelial lines. Near -1 or 1 = the score predicts most of the mRNA: little of its variation is left for rho given the score." };
  };
  H["ebs.gS"] = { role: "group", column: "rho_emt, rho_emt_given_gene",
    what: "The EMT score in the place of the mRNA: its rho with the dependency, alone and adjusted for the gene.",
    read: "Positive = lines with a more mesenchymal score depend more on the target. The reverse direction of the gene given the score." };
  H["ebs.ealone"] = { role: "context", column: "rho_emt",
    what: "rho of the EMT score with the dependency.",
    read: "Positive = lines with a more mesenchymal score depend more. The value to compare the score given the gene with." };
  H["ebs.egiven"] = eStateGiven("main", "given the gene (EMT score)");
  H["ebs.gEp"] = { role: "group", column: "rho_epi, rho_epi_given_gene",
    what: "The epithelial part of the EMT score in the place of the mRNA, alone and adjusted for the gene.",
    read: "Negative = lines with more of the epithelial genes depend less on the target." };
  H["ebs.epalone"] = { role: "context", column: "rho_epi",
    what: "rho of the epithelial part of the score with the dependency.",
    read: "Negative = lines with more of the epithelial genes depend less. The value to compare the next column with." };
  H["ebs.epgiven"] = function (c) {
    return { role: "context", column: "rho_epi_given_gene",
      what: "rho of the epithelial part of the score with " + E_DEP + ", adjusted for " + EM(c) + ".",
      read: "Near 0 = the gene accounts for what the epithelial genes show. Staying negative = the epithelial genes carry an association without the gene." };
  };
  H["ebs.gM"] = { role: "group", column: "rho_mes, rho_mes_given_gene",
    what: "The mesenchymal part of the EMT score in the place of the mRNA, alone and adjusted for the gene.",
    read: "Positive = lines with more of the mesenchymal genes depend more on the target." };
  H["ebs.malone"] = { role: "context", column: "rho_mes",
    what: "rho of the mesenchymal part of the score with the dependency.",
    read: "Positive = lines with more of the mesenchymal genes depend more. The value to compare the next column with." };
  H["ebs.mgiven"] = function (c) {
    return { role: "context", column: "rho_mes_given_gene",
      what: "rho of the mesenchymal part of the score with " + E_DEP + ", adjusted for " + EM(c) + ".",
      read: "Close to the part alone = the stronger dependency of lines with mesenchymal genes is separate from the gene. Near 0 = the gene accounts for it." };
  };
  H["ebs.gP"] = { role: "group", column: "rho_programme, rho_programme_given_gene, r_gene_programme",
    what: "The programme score of the gene in the place of the mRNA, alone and adjusted for the gene.",
    read: "Programme = mean z of the mRNAs most co-expressed with the gene, the gene left out. Negative = lines with more of it depend less." };
  H["ebs.palone"] = { role: "context", column: "rho_programme",
    what: "rho of the programme score with the dependency.",
    read: "Negative = lines with more of the programme depend less. The value to compare the programme given the gene with." };
  H["ebs.pgiven"] = eProgGiven("main", "given the gene (programme)");
  H["ebs.rgp"] = { role: "context", column: "r_gene_programme",
    what: "Correlation of the mRNA with its programme score" + LIN,
    read: "Near 1 = the programme predicts most of the mRNA: little of its variation is left for rho given the programme." };
  H["ebs.rpe"] = { role: "context", column: "r_programme_emt",
    what: "Correlation of the programme score of the gene with the EMT score" + LIN,
    read: "Near -1 = the programme score and the EMT score measure the same variation. Near 0 = a programme that the EMT score does not describe." };
  H["ebs.gA"] = { role: "group", column: "r_gene_aifm2, rho_given_aifm2, rho_aifm2_given_gene",
    what: "The gene and AIFM2 mRNA, a known ferroptosis suppressor at the same end, each adjusted for the other.",
    read: "Both keep their rho = two separate associations. Empty in the AIFM2 row." };
  H["ebs.ra"] = { role: "context", column: "r_gene_aifm2",
    what: "Correlation of the mRNA with AIFM2 mRNA" + LIN,
    read: "Near 0 = the two mRNAs vary independently over the lines." };
  H["ebs.ga"] = { role: "context", column: "rho_given_aifm2",
    what: "rho of the mRNA with the dependency, adjusted for AIFM2 mRNA.",
    read: "Close to the rho of the row in the first table = not explained by AIFM2." };
  H["ebs.ag"] = { role: "context", column: "rho_aifm2_given_gene",
    what: "rho of AIFM2 mRNA with the dependency, adjusted for the mRNA of the row.",
    read: "Close to the rho of the AIFM2 row in the first table = AIFM2 is not explained by the gene." };

  H["ebp.n"] = { role: "context", column: "n_genes",
    what: "Number of co-expressed mRNAs averaged into the programme score.",
    read: "One row is the programme of the other tables. A result that changes with this number depends on how the programme is defined." };
  H["ebp.rho"] = function (c) {
    return { role: "context", column: "rho",
      what: "The unadjusted rho of " + EM(c) + " for this target, the same in every row.",
      read: "The value to compare rho given the programme with." };
  };
  H["ebp.given"] = function (c) {
    return { role: "main", column: "rho_given_programme",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for a programme score of this size.",
      read: E_STILL + " Similar in every row = the result does not depend on the size of the programme." };
  };

  H["ebm.member"] = function (c) {
    return { role: "context", column: "member",
      what: "One of the programme genes of " + EG(c) + "; the name opens its mRNA lookup.",
      read: "Order of the file: the most co-expressed first." };
  };
  H["ebm.r"] = function (c) {
    return { role: "context", column: "r_gene",
      what: "Correlation of the member mRNA with " + EM(c) + LIN,
      read: "Near 1 = closely co-expressed: the two are hard to tell apart." };
  };
  H["ebm.rho"] = { role: "context", column: "rho_member",
    what: "rho of the member mRNA with the dependency on the target.",
    read: E_LESS + ": the member alone shows the association." };
  H["ebm.mgg"] = function (c) {
    return { role: "check", column: "rho_member_given_gene",
      what: "rho of the member mRNA with " + E_DEP + ", adjusted for " + EM(c) + ".",
      read: "Near 0 = the gene accounts for the member. Staying negative while the gene also keeps part = the two are not separable." };
  };
  H["ebm.ggm"] = function (c) {
    return { role: "main", column: "rho_gene_given_member",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for this one member.",
      read: "Still negative = part of the rho remains after this member is adjusted for. Near 0 = this member accounts for the gene." };
  };

  H["ebl.subset"] = { role: "context", column: "subset",
    what: "A lineage group of the cohort lines; the correlation is computed again inside it.",
    read: "Carcinoma = the epithelial lineages; other = every other lineage; other_solid = other without lymphoid and myeloid lines." };
  H["ebl.n"] = { role: "context", column: "n_lines",
    what: "Number of cohort lines in the row.",
    read: "Fewer lines = a less precise rho." };
  H["ebl.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: "Spearman correlation of " + EM(c) + " with dependency on the target, inside the group of lines.",
      read: E_LESS + ". Similar in the groups = the association is not limited to epithelial lineages." };
  };
  H["ebl.emt"] = { role: "check", column: "rho_given_emt",
    what: "The same rho adjusted for the EMT score.",
    read: "Close to rho = not explained by the EMT score in these lines. Near 0 = the association follows the score." };
  H["ebl.gG"] = { role: "group", column: "the columns with gprogramme; member of erbb3_programme_genes.csv",
    what: "The programme defined again on the lines of the group: the mRNAs most co-expressed with the gene there.",
    read: "Its first genes say which cell state the gene goes with in the group." };
  H["ebl.first"] = { role: "context", column: "member (erbb3_programme_genes.csv)",
    what: "The first programme genes of the group, most co-expressed first; click for all of them.",
    read: "Epithelial genes = the gene goes with the epithelial state there. Other genes = another programme, which the EMT score does not describe." };
  H["ebl.ggp"] = function (c) {
    return { role: "check", column: "rho_given_gprogramme",
      what: "rho of " + EM(c) + " with " + E_DEP + ", adjusted for the programme of the group.",
      read: E_STILL + " Read it with the programme given the gene." };
  };
  H["ebl.gpalone"] = { role: "context", column: "rho_gprogramme",
    what: "rho of the programme score of the group with the dependency.",
    read: "Negative = lines with more of the programme depend less. The value to compare the next column with." };
  H["ebl.gpg"] = function (c) {
    return { role: "check", column: "rho_gprogramme_given_gene",
      what: "rho of the programme of the group with " + E_DEP + ", adjusted for " + EM(c) + ".",
      read: "Near 0 = the programme adds nothing beyond the gene. Staying negative while the gene also keeps part = gene and programme are not separable." };
  };
  H["ebl.rgg"] = function (c) {
    return { role: "context", column: "r_gene_gprogramme",
      what: "Correlation of " + EM(c) + " with the programme score of the group, inside the group.",
      read: "Near 1 = the programme predicts most of the mRNA: little of its variation is left after the adjustment." };
  };

  H["ebx.subset"] = { role: "context", column: "subset",
    what: "A subset of the cohort lines; the correlation is computed again inside it.",
    read: "Avana only = every screen of the line used the Avana library. KY = at least one screen used the KY library." };
  H["ebx.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: "Spearman correlation of " + EM(c) + " with dependency on the target, inside the subset of lines.",
      read: E_LESS + ". Much nearer 0 in one subset than in the others = the association is weak in those lines." };
  };
  H["ebx.gS"] = { role: "group", column: "rho_emt, rho_programme",
    what: "The EMT score and the programme score against the dependency, without the gene.",
    read: "Weaker in the same subset as the gene = the whole epithelial-mesenchymal association is weaker there, not the gene alone." };
  H["ebx.aifm2"] = { role: "check", column: "rho (the AIFM2 row of the same subset)",
    what: "The rho of AIFM2 mRNA in the same lines, for comparison.",
    read: "Similar in every subset = the subset does not weaken every association. Negative = AIFM2 mRNA higher in the lines that depend less." };

  H["ebd.drug"] = { role: "context", column: "drug",
    what: "The drug variable: one GPX4 inhibitor, the mean of the GPX4 inhibitors, or erastin.",
    read: "RSL3, ML210 and ML162 are one measurement. The variable is the negative of the AUC: larger = more drug-sensitive." };
  H["ebd.n"] = { role: "context", column: "n_lines",
    what: "Number of lines with the drug measured, in the line set of the row.",
    read: "Fewer lines = a less precise rho." };
  H["ebd.bar"] = { role: "context", column: "rho", label: "bar: rho",
    what: "The rho of the next column on the fixed axis of this view.",
    read: "A bar to the left = negative rho: more mRNA, less drug-sensitive lines. Longer = stronger association." };
  H["ebd.rho"] = function (c) {
    return { role: "main", column: "rho",
      what: "Spearman correlation of " + EM(c) + " with drug sensitivity (the negative of the AUC)" + LIN,
      read: "Negative = mRNA higher in the less drug-sensitive lines: the direction of a negative rho in the CRISPR screen. Compare with the Sec axis columns." };
  };
  H["ebd.prog"] = { role: "check", column: "rho_given_programme",
    what: "The same rho adjusted for the programme score of the gene (programme genes as defined on the cohort).",
    read: E_STILL + " Near 0 = not separable from them in the drug data." };
  H["ebd.pgg"] = function (c) {
    return { role: "check", column: "rho_programme_given_gene",
      what: "rho of the programme score with drug sensitivity, adjusted for " + EM(c) + ".",
      read: "Near 0 = the co-expressed genes add nothing beyond the gene. Staying negative = part of the rho of the programme remains after the gene is adjusted for." };
  };
  H["ebd.gS"] = { role: "group", column: "sec_axis_rho, sec_axis_rho_given_emt, sec_axis_rho_given_programme, sec_axis_rho_programme_given_gene",
    what: "The same columns for the Sec axis of the CRISPR screen, on exactly the lines of the row.",
    read: "The comparison for the drug columns: the same lines, the other read-out. Empty where the lines have no CRISPR screen." };
  H["ebd.srho"] = function (c) {
    return { role: "context", column: "sec_axis_rho",
      what: "rho of " + EM(c) + " with dependency on the Sec axis, on the lines of the row.",
      read: E_LESS + ". The value to compare the drug rho of the row with." };
  };
  H["ebd.semt"] = { role: "context", column: "sec_axis_rho_given_emt",
    what: "That rho adjusted for the EMT score.",
    read: "The value to compare the drug rho given the EMT score with." };
  H["ebd.sprog"] = { role: "context", column: "sec_axis_rho_given_programme",
    what: "That rho adjusted for the programme score of the gene.",
    read: "The value to compare the drug rho given the programme with." };
  H["ebd.spgg"] = { role: "context", column: "sec_axis_rho_programme_given_gene",
    what: "rho of the programme score with dependency on the Sec axis, adjusted for the mRNA.",
    read: "Near 0 = the co-expressed genes add nothing beyond the gene in the CRISPR read-out of these lines." };
  H["ebd.rds"] = { role: "context", column: "r_drug_sec_axis",
    what: "Correlation of drug sensitivity with dependency on the Sec axis" + LIN,
    read: "Positive = more dependent lines are more drug-sensitive. Far below 1 = the two read-outs agree only in part, which limits what the drug data can confirm." };
  H["ebd.gC"] = { role: "group", column: "rho_given_programme (CDH1 rows), rho (AIFM2 rows)",
    what: "Two cells of the rows of other genes, for the same drug variable and lines.",
    read: "CDH1 = an epithelial gene of the EMT score. AIFM2 = a known ferroptosis suppressor." };
  H["ebd.cdh1"] = { role: "check", column: "rho_given_programme (the CDH1 row)",
    what: "rho of CDH1 mRNA with drug sensitivity, adjusted for the programme score of CDH1.",
    read: "What an epithelial gene of the EMT score keeps after the adjustment: the value to compare rho given the programme with." };
  H["ebd.aifm2"] = { role: "check", column: "rho (the AIFM2 row)",
    what: "rho of AIFM2 mRNA with drug sensitivity, unadjusted.",
    read: "Negative = AIFM2 mRNA higher in the less drug-sensitive lines: the size of a known association in the same lines." };

  H["ebc.gene"] = { role: "context", column: "gene",
    what: "An expressed mRNA with a large negative rho against the Sec axis; the name opens its mRNA lookup.",
    read: "Every gene of the list is set against its own programme, as ERBB3 is. Order of the file: most negative rho first." };
  H["ebc.rho"] = { role: "context", column: "rho",
    what: SP("the mRNA", "dependency on the Sec axis"),
    read: E_LESS + ". The file lists every expressed mRNA at or below its cut-off." };
  H["ebc.given"] = { role: "context", column: "rho_given_programme",
    what: "rho of the mRNA with the dependency, adjusted for its own programme score.",
    read: "The numerator of kept. " + E_STILL + " Near 0 = not separable from them." };
  H["ebc.kept"] = { role: "main", column: "kept",
    what: "rho given the programme divided by rho: the share of the association left after the adjustment.",
    read: "Near 1 = nothing removed; near 0 = all removed. Genes selected for a large rho often keep most of it: compare ERBB3 with the other rows." };
  H["ebc.first"] = { role: "context", column: "first_members",
    what: "The first programme genes of the gene of the row, most co-expressed first.",
    read: "They say which programme the gene goes with. Genes of one programme appear in each other's lists." };

  H["ebk.check"] = { role: "context", column: "check",
    what: "What was computed: a comparison of two line subsets, a correlation inside Peripheral Nervous System lines, or a count.",
    read: "Fisher z rows compare the Avana-only lines with a KY subset. Peripheral Nervous System rows: Spearman correlation over those lines only." };
  H["ebk.n"] = { role: "context", column: "n_lines",
    what: "Number of cell lines the value is computed on.",
    read: "Fewer lines = a less precise value. For a z: the lines of the two subsets together." };
  H["ebk.value"] = { role: "main", column: "value",
    what: "The result of the check named in the first column: a z, a correlation or a count.",
    read: "z = the difference between two subsets over its standard error: far from 0 = the subsets differ. " +
      "Correlation: negative = mRNA higher in the lines that depend less." };

  /* ---------------- lookup and readout text ---------------- */
  App.ROLES = ["main", "check", "context", "group"];

  /* the entry of a key for a context, with every field as text; null when there is none */
  App.helpFor = function (key, ctx) {
    var e = key ? H[key] : null;
    if (!e) return null;
    if (typeof e === "function") e = e(ctx || {});
    var col = [].concat(e.column || []).join(", ");
    return { key: key, role: e.role, column: col, plural: /[,;]| or /.test(col),
      what: e.what, read: e.read, label: e.label || "", on: e.on || "", as: e.as || "", name: e.name || "" };
  };

  /* the lines of the readout of one header: name and role, what, read, file column.
     label: the name of the header as drawn; main: the name(s) of the main column(s) of its table */
  App.helpLines = function (h, label, main) {
    var name = label || h.label, first = name;
    if (h.role === "main") first = name + ": read this first";
    else if (h.role === "check") first = name + ": " + (h.as || "check on " + (h.on || main || "the main column"));
    return [first, h.what, h.read, (h.plural ? "file columns: " : "file column: ") + h.column];
  };

  /* the one line above a table, from the roles of its columns; hint: with the sentence that says where the help is (once per page) */
  App.HELP_HINT = "Point at or tap a column header for its meaning.";
  App.helpIntro = function (mains, hasCheck, hasContext, hint) {
    if (!mains.length) return "";
    return "Read " + mains.join(" and ") + " first; the other columns are " +
      (hasCheck && hasContext ? "checks or context" : hasCheck ? "checks" : "context") + "." + (hint ? " " + App.HELP_HINT : "");
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
