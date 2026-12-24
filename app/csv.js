/* CSV reading and writing (RFC 4180). Plain script: defines globalThis.App; no imports. */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});

  /* text -> array of rows, each an array of cell strings. Cell text is never altered. */
  App.parseCSVRows = function (text) {
    var rows = [], row = [], cell = "", i = 0, n = text.length, c, quoted = false, any = false;
    if (n && text.charCodeAt(0) === 0xfeff) i = 1;
    for (; i < n; i++) {
      c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else cell += c;
      } else if (c === '"' && cell === "") {
        quoted = true; any = true;
      } else if (c === ",") {
        row.push(cell); cell = ""; any = true;
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = ""; any = false;
      } else { cell += c; any = true; }
    }
    if (any || cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };

  /* text -> table {header, rows (arrays), idx {column: position}, objs (array of {column: cell})}.
     idx has no prototype: a name such as "constructor" is not a column. */
  App.parseCSV = function (text) {
    var all = App.parseCSVRows(text), header = all.length ? all[0] : [], idx = Object.create(null), objs = null, j;
    for (j = 0; j < header.length; j++) idx[header[j]] = j;
    var tab = { header: header, rows: all.slice(1), idx: idx };
    Object.defineProperty(tab, "objs", {
      enumerable: false,
      get: function () {
        if (!objs) {
          objs = tab.rows.map(function (r) {
            var o = {}, k;
            for (k = 0; k < header.length; k++) o[header[k]] = r[k] === undefined ? "" : r[k];
            return o;
          });
        }
        return objs;
      }
    });
    return tab;
  };

  /* one cell, quoted only where needed (the rule of Python's csv.QUOTE_MINIMAL) */
  App.csvCell = function (s) {
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };

  /* rows -> text with LF line ends; parseCSVRows(toCSV(rows)) gives the rows back */
  App.toCSV = function (rows) {
    return rows.map(function (r) { return r.map(App.csvCell).join(","); }).join("\n") + "\n";
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
