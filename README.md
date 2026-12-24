# Ferroptosis dependencies in DepMap: results explorer

Site: https://madmaxcarl.github.io/depmap-ferroptosis-explorer/

This site reads DepMap Public 26Q3 CRISPR screens for a ferroptosis gene set. For each target (a gene, or a composite such as the selenocysteine axis around GPX4) it shows which cell lines depend on it and which mRNAs are higher in the lines that depend less or more, ranked by within-lineage Spearman correlation. Each mRNA is also shown against response to GPX4 inhibitors (CTRP v2) and by its expression in MPNST models and plexiform neurofibroma (pNF) specimens. A separate view covers GJA1 (connexin 43), whose mRNA goes with weaker dependency on enzymes that make small metabolites. Everything here is correlation across cell lines; nothing was tested by perturbation.

- Page: `index.html`, `app/`. Plain HTML and JavaScript, no build step.
- Data: `data/` (CSV and JSON; index and column definitions in `data/datapackage.json` and `data/README.md`). For an AI reader: start with `llms.txt`.
- Generated from the analysis repository at commit 1097d0a. Do not edit here.
