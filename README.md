# Ferroptosis dependencies in DepMap: results explorer

Site: https://madmaxcarl.github.io/depmap-ferroptosis-explorer/

**Which cancer cell lines need a ferroptosis gene, and what is different about the ones that do not?**

- Pick a gene from the list (a target).
- You get two gene lists: genes expressed higher in the cell lines that do not need the target, and genes expressed higher in the lines that do.
- Each listed gene also shows whether it is expressed in MPNST and plexiform neurofibroma (pNF) cells, and whether GPX4-inhibitor drugs agree.

Data: DepMap CRISPR knockout screens and CTRP drug response. These are correlations across cell lines, not experiments.

- Page: `index.html`, `app/`. Plain HTML and JavaScript, no build step.
- Data: `data/` (CSV and JSON; index and column definitions in `data/datapackage.json` and `data/README.md`). For an AI reader: start with `llms.txt`.
- Generated from the analysis repository at commit f9f84b8. Do not edit here.
