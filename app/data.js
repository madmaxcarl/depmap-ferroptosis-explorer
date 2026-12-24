/* Same-origin loading of the files under data/, with a cache of the files that were found. A missing file resolves to null.
   Extends globalThis.App. */
(function (root) {
  "use strict";
  var App = root.App || (root.App = {});
  var cache = {};
  App.cache = cache;
  App.fetched = [];   /* paths requested so far (for the tests and for debugging) */

  /* "no-cache": the browser asks the server every time (a 304 is cheap), so a re-export is never read from its cache */
  var FETCH = { credentials: "same-origin", cache: "no-cache" };

  /* a request that failed is dropped from the cache: the next view asks again (the server may be back) */
  function keepIfFound(key, p) {
    p.then(function (v) { if (v === null && cache[key] === p) delete cache[key]; });
    return p;
  }

  function get(path, as) {
    var key = as + ":" + path;
    if (!cache[key]) {
      App.fetched.push(path);
      cache[key] = keepIfFound(key, fetch(path, FETCH).then(function (r) {
        if (!r.ok) return null;
        return r.text().then(function (t) {
          if (as === "json") { try { return JSON.parse(t); } catch (e) { return null; } }
          if (as === "csv") return App.parseCSV(t);
          return t;
        });
      }).catch(function () { return null; }));
    }
    return cache[key];
  }

  App.load = function (path) { return get(path, "csv"); };
  App.loadJSON = function (path) { return get(path, "json"); };
  App.loadText = function (path) { return get(path, "text"); };

  /* {name: path} -> promise of {name: table or null} */
  App.need = function (spec) {
    var keys = Object.keys(spec);
    return Promise.all(keys.map(function (k) {
      var p = spec[k];
      return /\.json$/.test(p) ? App.loadJSON(p) : App.load(p);
    })).then(function (vals) {
      var o = {};
      keys.forEach(function (k, i) { o[k] = vals[i]; });
      return o;
    });
  };

  /* Header and first rows of a large CSV: reads the first chunk of the response and stops the transfer.
     Used where one cell of a large table is needed (n_genes of ctrp_dependency.csv). */
  App.loadHead = function (path) {
    var key = "head:" + path;
    if (cache["csv:" + path]) return cache["csv:" + path];
    if (!cache[key]) {
      App.fetched.push(path + " (first chunk)");
      cache[key] = keepIfFound(key, fetch(path, FETCH).then(function (r) {
        if (!r.ok) return null;
        if (!r.body || !r.body.getReader) return r.text().then(App.parseCSV);
        var reader = r.body.getReader(), dec = new TextDecoder("utf-8"), text = "";
        function step() {
          return reader.read().then(function (x) {
            if (x.value) text += dec.decode(x.value, { stream: true });
            var lines = text.split("\n");
            if (x.done || lines.length > 3) {
              if (!x.done) { reader.cancel().catch(function () {}); lines.pop(); }
              return App.parseCSV(lines.slice(0, 3).join("\n"));
            }
            return step();
          });
        }
        return step();
      }).catch(function () { return null; }));
    }
    return cache[key];
  };

  if (typeof module !== "undefined" && module.exports) module.exports = App;
})(typeof globalThis !== "undefined" ? globalThis : this);
