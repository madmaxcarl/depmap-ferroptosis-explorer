# Ferroptosis dependencies in DepMap: results explorer

Site: https://madmaxcarl.github.io/depmap-ferroptosis-explorer/

**Which cancer cell lines depend on a ferroptosis gene for viability, and what distinguishes the lines that do not?**

- Pick a gene from the list (a target).
- You get two gene lists: mRNAs higher in the less dependent lines (knockout costs little viability), and mRNAs higher in the more dependent lines.
- Each listed mRNA also shows whether it is expressed in MPNST and plexiform neurofibroma (pNF) cells, and whether sensitivity to GPX4 inhibitors agrees.

Data: DepMap CRISPR knockout screens and CTRP drug response. These are correlations across cell lines, not experiments.

- Page: `index.html`, `app/`. Plain HTML and JavaScript, no build step.
- Data: `data/` (CSV and JSON; index and column definitions in `data/datapackage.json` and `data/README.md`). For an AI reader: start with `llms.txt`.
- Generated from the analysis repository at commit f9f84b8. Do not edit here.
