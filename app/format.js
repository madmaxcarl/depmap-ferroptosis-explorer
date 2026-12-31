/* Cell formatting and hash routes. Plain script: extends globalThis.App; no imports. */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});

  App.esc = function (s) {
    return String(s === undefined || s === null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  };

  /* number of a cell; NaN for an empty cell */
  App.num = function (s) {
    return s === undefined || s === null || s === "" ? NaN : Number(s);
  };

  /* p_fwer: the smallest possible value is 1 / 10001 shuffles (cell text 9.999e-05) and is shown as "<= 1e-4";
     every other cell is printed as it is */
  App.P_FLOOR = 1.0001e-4;
  App.P_FLOOR_TEXT = "<= 1e-4";
  App.pFwer = function (s) {
    if (s === undefined || s === null || s === "") return "";
    var v = Number(s);
    return isFinite(v) && v <= App.P_FLOOR ? App.P_FLOOR_TEXT : String(s);
  };

  /* a fraction as a percentage by moving the decimal point of the cell text (no rounding): 0.8575 -> 85.75% */
  App.fracPct = function (s) {
    if (s === undefined || s === null || s === "") return "";
    var m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(String(s));
    if (!m) return String(s);
    var whole = m[2] || "0", dec = (m[3] || "") + "00";
    var digits = whole + dec.slice(0, 2), rest = dec.slice(2).replace(/0+$/, "");
    digits = digits.replace(/^0+(?=\d)/, "");
    return m[1] + digits + (rest ? "." + rest : "") + "%";
  };

  /* a rank that a table writes with a decimal ("10.0", scripts/19_gja1.py, scripts/22_erbb3.py) is shown as the integer ("10"); every other cell as it is */
  App.rankText = function (s) {
    if (s === undefined || s === null) return "";
    var m = /^(\d+)\.0$/.exec(String(s));
    return m ? m[1] : String(s);
  };

  App.isTrue = function (s) { return s === "True" || s === "true" || s === "TRUE"; };

  /* ---- routes: #/<view>/<arg>?<key>=<value>&... ; every part passes through encodeURIComponent ---- */
  App.VIEWS = ["targets", "target", "gene", "line", "drugs", "gja1", "erbb3", "methods", "about"];

  App.buildRoute = function (view, arg, params) {
    var h = "#/";
    if (view && view !== "targets") h += view;
    if (arg !== undefined && arg !== null && arg !== "") h += "/" + encodeURIComponent(arg);
    var q = [];
    if (params) {
      Object.keys(params).sort().forEach(function (k) {
        var v = params[k];
        if (v === undefined || v === null || v === "" || v === false) return;
        q.push(encodeURIComponent(k) + "=" + encodeURIComponent(v === true ? "1" : v));
      });
    }
    return h + (q.length ? "?" + q.join("&") : "");
  };

  function dec(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  App.parseRoute = function (hash) {
    var h = String(hash || "").replace(/^#/, "").replace(/^\//, "");
    var qi = h.indexOf("?"), path = qi < 0 ? h : h.slice(0, qi), query = qi < 0 ? "" : h.slice(qi + 1);
    var params = {};
    if (query) {
      query.split("&").forEach(function (kv) {
        if (!kv) return;
        var e = kv.indexOf("=");
        params[dec(e < 0 ? kv : kv.slice(0, e))] = e < 0 ? "1" : dec(kv.slice(e + 1));
      });
    }
    var si = path.indexOf("/"), view = dec(si < 0 ? path : path.slice(0, si)), arg = si < 0 ? "" : path.slice(si + 1);
    /* an argument is one encoded segment; a raw "/" typed by hand is kept as part of the name */
    arg = dec(arg);
    if (view === "") view = "targets";
    if (App.VIEWS.indexOf(view) < 0) return { view: "unknown", arg: view, params: params };
    return { view: view, arg: arg, params: params };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
