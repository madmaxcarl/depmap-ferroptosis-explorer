/* Router, search box, hover readouts (marks and column headers), row expansion. Browser only. Extends globalThis.App. */
(function (root) {
  "use strict";
  var App = root.App, esc = App.esc;
  var tip, search, list, lastKey = null, tipMark = null, tipHead = null, tipKb = false, touchShown = null, hlMarks = [], hlId = null, rowTimer = null;
  var TITLE = "Ferroptosis dependencies, DepMap";

  /* scroll position of every history entry of this page load, so that Back returns to the row that was left */
  var H = root.history && root.history.replaceState ? root.history : null;
  var boot = Date.now().toString(36), entry = 0, cur = null, pos = Object.create(null), restoring = false;

  function byId(id) { return document.getElementById(id); }

  /* ---- router ---- */
  App.navTok = 0;
  function route() {
    var r = App.parseRoute(location.hash), key = r.view + "/" + r.arg, first = lastKey === null, same = key === lastKey;
    var y = window.scrollY, st = H ? H.state : null, back = !!(st && typeof st.k === "string" && st.k in pos);
    /* the window is still where the entry being left was (a page that is not being rendered gets no scroll event) */
    if (cur !== null && !restoring) pos[cur] = y;
    if (back) { cur = st.k; y = pos[cur]; }          /* back or forward to an entry seen before */
    else {
      cur = boot + ":" + (++entry);
      pos[cur] = same ? y : 0;
      if (H) { try { H.replaceState({ k: cur }, ""); } catch (e) { H = null; } }
    }
    lastKey = key;
    var tok = ++App.navTok;
    var ae = document.activeElement, wasToggle = !!(ae && ae.classList && ae.classList.contains("tg"));
    var lookupId = ae && ae.classList && ae.classList.contains("lk") ? ae.id : "";
    hideTip();
    var nav = document.querySelectorAll("#top nav a");
    for (var i = 0; i < nav.length; i++) {
      var on = nav[i].getAttribute("data-view") === r.view || (nav[i].getAttribute("data-view") === "targets" && r.view === "target");
      if (on) nav[i].setAttribute("aria-current", "page"); else nav[i].removeAttribute("aria-current");
    }
    App.keep = same;
    var fn = App.views[r.view];
    var vt = { gja1: "GJA1 - ", erbb3: "ERBB3 - ", methods: "Methods - " };
    document.title = (fn && r.arg ? r.arg + " - " : fn ? (vt[r.view] || "") : "Not available - ") + TITLE;
    if (!fn) {
      restoring = false;
      byId("view").innerHTML = "<h1>Not available</h1><p class=\"na\">no view named " + esc(r.arg || r.view) + '. <a href="#/">Targets</a></p>';
      window.scrollTo(0, 0);
      return;
    }
    /* a new view starts at the top, at once: a view that finishes later never moves the window of the next one */
    restoring = same || back;
    if (!restoring) window.scrollTo(0, 0);
    var p;
    try { p = fn(r, tok); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(function () {
      if (tok !== App.navTok) return;                /* the user has left this view */
      restoring = false;
      var v = byId("view"), el;
      if (same || back) window.scrollTo(0, y);
      else if (r.params.sec && (el = byId("sec-" + r.params.sec)) && el.scrollIntoView) { measureTop(); el.scrollIntoView({ block: "start" }); }
      if (same && wasToggle) {
        /* the toggle that was used is drawn again: keep the keyboard on it */
        var tg = v.querySelectorAll ? v.querySelectorAll("a.tg") : [];
        for (var j = 0; j < tg.length; j++) if (tg[j].getAttribute("href") === location.hash) { tg[j].focus({ preventScroll: true }); break; }
      } else if (same && lookupId && (el = byId(lookupId)) && el.focus) el.focus({ preventScroll: true });   /* the lookup box that was used is drawn again */
      else if (!same && !first && v.focus) v.focus({ preventScroll: true });
    }).catch(function (e) {
      if (tok !== App.navTok) return;
      restoring = false;
      byId("view").innerHTML = "<h1>Not available</h1><p class=\"na\">this view could not be drawn (" + esc(e && e.message ? e.message : e) + ")</p>";
    });
    if (same) window.scrollTo(0, y);
  }

  /* ---- readout: for a mark that stands for one line or specimen, and for a column header with help ---- */
  /* Where the readout goes: {x, y} of its top left corner in the window. r: rectangle of the element pointed at; tw, th: size of the
     readout; W, H: size of the window. Under the element; above it when there is no room under it; beside it when there is room
     neither under nor above. Always inside the window, and never over the element when one of the three places has room.
     o.above: above the element first (the help of a column header: the numbers under the header stay in view), under it when there is
     no room above; o.top: height of the bar that stays at the top of the window, which a readout placed above does not cover. */
  App.tipPlace = function (r, tw, th, W, H, o) {
    var g = 8, e = 6, maxX = Math.max(e, W - tw - e), maxY = Math.max(e, H - th - e);
    var x = Math.min(maxX, Math.max(e, r.left + r.width / 2 - tw / 2)), y;
    var under = r.bottom + g + th <= H - e, over = r.top - g - th >= e + ((o && o.top) || 0);
    if (o && o.above ? over : !under && over) y = r.top - g - th;
    else if (under) y = r.bottom + g;
    else {
      y = Math.min(maxY, Math.max(e, r.top));
      if (r.right + g + tw <= W - e) x = r.right + g;
      else if (r.left - g - tw >= e) x = r.left - g - tw;
    }
    return { x: x, y: y };
  };
  function placeTip(m, above) {
    var r = m.getBoundingClientRect(), de = document.documentElement, bar = above ? byId("top") : null;
    var p = App.tipPlace(r, tip.offsetWidth, tip.offsetHeight, (de && de.clientWidth) || window.innerWidth, window.innerHeight,
      above ? { above: true, top: (bar && bar.offsetHeight) || 0 } : null);
    tip.style.left = p.x + "px";
    tip.style.top = p.y + "px";
  }
  /* the same line is outlined in every row; nothing is outlined until a mark is pointed at */
  function setHl(id) {
    if (id === hlId) return;
    hlMarks.forEach(function (x) { x.classList.remove("hl"); });
    hlId = id;
    hlMarks = id === null ? [] : Array.prototype.slice.call(document.querySelectorAll('.m[data-line="' + id.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"]'));
    hlMarks.forEach(function (x) { x.classList.add("hl"); });
  }
  function showTip(m, byKeyboard) {
    var box = m.closest("[data-src]"), id = m.getAttribute("data-line");
    if (!box) return;
    tipHead = null;
    tipMark = m;
    tipKb = !!byKeyboard;
    var lines = App.tipFor(box.getAttribute("data-src"), id).filter(function (s) { return s !== "" && s !== undefined && s !== null; });
    tip.className = "";
    tip.removeAttribute("aria-hidden");
    tip.innerHTML = lines.map(function (s, i) { return (i ? "<span>" : "<b>") + esc(s) + (i ? "</span>" : "</b>"); }).join("");
    tip.hidden = false;
    placeTip(m);
    setHl(id);
    var c = document.querySelector(".m.cur");
    if (c) c.classList.remove("cur");
    m.classList.add("cur");
  }
  /* The help of a column header (th[data-help]): the lines that the table renderer wrote for it (its aria-describedby element),
     shown at once. A screen reader has them as the description of the header, so the readout itself is hidden from it. */
  function headOf(t) { return t && t.closest ? t.closest("th[data-help]") : null; }
  function showHelp(th, byKeyboard) {
    var d = byId(th.getAttribute("aria-describedby"));
    if (!d) return;
    if (tipMark) hideTip();
    tipHead = th;
    tipKb = !!byKeyboard;
    tip.className = "help";
    tip.setAttribute("aria-hidden", "true");
    tip.innerHTML = d.innerHTML;
    tip.hidden = false;
    placeTip(th, true);
  }
  function hideTip() {
    if (!tip) return;
    tip.hidden = true;
    setHl(null);
    tipMark = null;
    tipHead = null;
    var c = document.querySelector(".m.cur");
    if (c) c.classList.remove("cur");
  }
  function markOf(t) { return t && t.closest ? t.closest(".m[data-line]") : null; }
  function goLine(id) { location.hash = App.buildRoute("line", id); }

  function onKeyMarks(e) {
    var box = e.target.closest ? e.target.closest(".marks") : null;
    if (!box || e.target !== box) return;
    var ms = box.querySelectorAll(".m[data-line]");
    if (!ms.length) return;
    var i = Array.prototype.indexOf.call(ms, box.querySelector(".m.cur"));
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      if (box.classList.contains("strip")) {
        /* dots are drawn in order of the value, the marked ones last: move by position */
        var arr = Array.prototype.slice.call(ms).sort(function (a, b) { return a.cx.baseVal.value - b.cx.baseVal.value; });
        var j = arr.indexOf(box.querySelector(".m.cur"));
        j = j < 0 ? 0 : Math.min(arr.length - 1, Math.max(0, j + (e.key === "ArrowRight" ? 1 : -1)));
        showTip(arr[j], true);
      } else {
        i = i < 0 ? 0 : Math.min(ms.length - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)));
        showTip(ms[i], true);
      }
      e.preventDefault();
    } else if (e.key === "Enter" && i >= 0) {
      goLine(ms[i].getAttribute("data-line"));
      e.preventDefault();
    } else if (e.key === "Escape") hideTip();
  }

  /* ---- rows that open their checks ---- */
  function toggleEvidence(tr) {
    var btn = tr.querySelector("button.exp"), next = tr.nextElementSibling;
    if (next && next.classList.contains("evr")) {
      next.parentNode.removeChild(next);
      if (btn) { btn.textContent = "+"; btn.setAttribute("aria-expanded", "false"); }
      return;
    }
    var row = document.createElement("tr");
    row.className = "evr";
    row.innerHTML = '<td colspan="' + tr.children.length + '"><p class="loading">loading</p></td>';
    tr.parentNode.insertBefore(row, tr.nextSibling);
    if (btn) { btn.textContent = "-"; btn.setAttribute("aria-expanded", "true"); }
    App.evidence(tr.getAttribute("data-anchor"), tr.getAttribute("data-gene"), tr.getAttribute("data-end")).then(function (html) {
      row.firstChild.innerHTML = html;
    }).catch(function () { row.firstChild.innerHTML = '<p class="na">not available</p>'; });
  }
  function selecting() {
    var s = window.getSelection ? window.getSelection() : null;
    return !!(s && !s.isCollapsed && String(s));
  }

  /* ---- search ---- */
  var idx = null, results = [], sel = -1;
  /* the entries of the search box, from the tables it reads: targets, gene-set genes, lines and specimens, the views with a name, mRNAs */
  App.searchItems = function (d) {
    var items = [], seen = Object.create(null), sample = Object.create(null), stripped = Object.create(null);
    function add(text, kind, view, arg, alt) { items.push({ t: text, u: text.toUpperCase(), a: alt ? alt.toUpperCase() : "", k: kind, h: App.buildRoute(view, arg) }); }
    if (d.anchors) d.anchors.objs.forEach(function (a) { seen[a.anchor] = 1; add(a.anchor, "target, loss is ferroptosis: " + a.loss_is_ferroptosis, "target", a.anchor, a.kind === "composite" ? a.members : ""); });
    if (d.rank) d.rank.objs.forEach(function (g) { if (!seen[g.gene]) add(g.gene, "gene-set gene, not a selective dependency", "target", g.gene); });
    add("GJA1 view", "GJA1 mRNA against every gene dependency", "gja1", "", "GJA1 CONNEXIN");
    add("ERBB3 view", "ERBB3 mRNA and the adjustment for the EMT score", "erbb3", "", "ERBB3 HER3 EMT");
    if (d.lines) d.lines.objs.forEach(function (l) { stripped[l.ModelID] = l.StrippedCellLineName; });
    /* a screened MPNST model is also a cohort line: listed once, found by either name */
    if (d.samples) d.samples.objs.forEach(function (s) { sample[s.id] = 1; add(s.line, groupOf(s), "line", s.id, s.id + (stripped[s.id] ? " " + stripped[s.id] : "")); });
    if (d.lines) d.lines.objs.forEach(function (l) { if (!sample[l.ModelID]) add(l.StrippedCellLineName, "cell line, " + l.OncotreeLineage, "line", l.ModelID, l.ModelID); });
    if (d.genes && d.genes.genes) d.genes.genes.forEach(function (g) { add(g, "mRNA", "gene", g); });
    return items;
  };
  /* the entries shown for a typed text: exact names first, then names that start with it, then names that contain it; 12 at most */
  App.searchMatch = function (items, q) {
    var Q = q.toUpperCase(), N = norm(q), exact = [], pre = [], sub = [], i, it;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.u === Q || it.a === Q || (it.a && it.a.split(" ").indexOf(Q) >= 0)) exact.push(it);
      else if (pre.length < 12 && (it.u.indexOf(Q) === 0 || (N && norm(it.u).indexOf(N) === 0))) pre.push(it);
      else if (sub.length < 12 && (it.u.indexOf(Q) > 0 || (it.a && it.a.indexOf(Q) >= 0))) sub.push(it);
    }
    return exact.concat(pre, sub).slice(0, 12);
  };
  function buildIndex() {
    if (idx) return idx;
    idx = App.need({ genes: "data/genes.json", lines: "data/lines.csv", anchors: "data/tables/tolerance_anchors.csv",
      rank: "data/tables/gene_ranking.csv", samples: "data/tables/pnf_mpnst_samples.csv" }).then(App.searchItems);
    /* without a data file only the two view entries are there: the next search asks again */
    idx.then(function (items) { if (items.length < 3) idx = null; });
    return idx;
  }
  function groupOf(s) {
    return s.dataset === "DepMap MPNST" ? "MPNST model" + (App.isTrue(s.has_crispr) ? ", CRISPR-screened" : "") : "pNF-study specimen, " + s.group;
  }
  function norm(s) { return s.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function runSearch() {
    var q = search.value.trim();
    if (!q) { closeList(); return; }
    buildIndex().then(function (items) {
      if (search.value.trim() !== q) return;
      results = App.searchMatch(items, q);
      sel = results.length ? 0 : -1;
      drawList(q);
    });
  }
  function drawList(q) {
    if (!results.length) {
      list.innerHTML = '<li class="none" role="option" aria-disabled="true">no target, mRNA, cell line or view matches ' + esc(q) + "</li>";
    } else {
      list.innerHTML = results.map(function (r, i) {
        return '<li role="option" id="sr' + i + '"' + (i === sel ? ' aria-selected="true"' : "") + ' data-i="' + i + '"><span>' + esc(r.t) + '</span> <span class="dim">' + esc(r.k) + "</span></li>";
      }).join("");
    }
    list.hidden = false;
    search.setAttribute("aria-expanded", "true");
    if (sel >= 0) search.setAttribute("aria-activedescendant", "sr" + sel); else search.removeAttribute("aria-activedescendant");
  }
  function closeList() {
    list.hidden = true; results = []; sel = -1;
    search.setAttribute("aria-expanded", "false");
    search.removeAttribute("aria-activedescendant");
  }
  function pick(i) {
    var r = results[i];
    if (!r) return;
    search.value = "";
    closeList();
    location.hash = r.h;
  }

  /* the header is sticky and wraps in a narrow window: its measured height is the offset of every scroll target */
  function measureTop() {
    var t = byId("top"), de = document.documentElement;
    if (t && t.offsetHeight && de && de.style && de.style.setProperty) de.style.setProperty("--top", t.offsetHeight + "px");
  }

  function init() {
    tip = byId("tip");
    search = byId("q");
    list = byId("qlist");

    if (H && "scrollRestoration" in H) { try { H.scrollRestoration = "manual"; } catch (e) { /* the page restores the position itself */ } }
    window.addEventListener("hashchange", route);
    window.addEventListener("resize", measureTop);
    measureTop();
    if (location.protocol === "file:") {
      byId("note").hidden = false;
    }

    document.addEventListener("mouseover", function (e) {
      var m = markOf(e.target), hh = m ? null : headOf(e.target);
      if (m) showTip(m, false);
      else if (hh) { if (hh !== tipHead) showHelp(hh, false); }
      else if (tipHead) { if (!(tipKb && document.activeElement === tipHead)) hideTip(); }      /* a header reached with the keyboard keeps its help */
      else if (tipMark && !(document.activeElement && document.activeElement.classList.contains("marks"))) hideTip();
    });
    /* the pointer leaves the window straight from a header or a mark: no mouseover follows, so the readout is hidden here
       (a readout shown from the keyboard stays, as it does when the pointer moves elsewhere on the page) */
    var de = document.documentElement;
    if (de && de.addEventListener) de.addEventListener("mouseleave", function () {
      var a = document.activeElement;
      if (tipHead) { if (!(tipKb && a === tipHead)) hideTip(); }
      else if (tipMark && !(a && a.classList && a.classList.contains("marks"))) hideTip();
    });
    document.addEventListener("pointerdown", function (e) {
      var m = markOf(e.target), hh = m ? null : headOf(e.target);
      touchShown = null;
      if (e.pointerType !== "touch") return;
      if (m) { if (tipMark !== m) { showTip(m, false); touchShown = m; } }
      else if (hh) showHelp(hh, false);          /* a tap on a header shows its help; a tap elsewhere hides it */
      else hideTip();
    });
    document.addEventListener("focusin", function (e) {
      var t = e.target;
      if (t.classList && t.classList.contains("marks") && !t.querySelector(".m.cur")) {
        var first = t.querySelector(".m[data-line]");
        if (first && !t.matches(":hover")) showTip(first, true);
      } else if (t.matches && t.matches("th[data-help]")) {
        var kb = true;
        try { kb = t.matches(":focus-visible"); } catch (x) { /* an older browser: treated as the keyboard */ }
        if (kb || t !== tipHead) showHelp(t, kb);
      }
    });
    document.addEventListener("focusout", function (e) {
      if (e.target.classList && e.target.classList.contains("marks")) hideTip();
      else if (e.target === tipHead) hideTip();
    });
    document.addEventListener("keydown", onKeyMarks);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && tipHead) hideTip(); });
    document.addEventListener("scroll", function () {
      if (!restoring && cur !== null) pos[cur] = window.scrollY;
      var a = document.activeElement;
      if (tipHead) {
        /* the page or the table has moved: the help of a focused header follows it, a hover readout goes */
        if (tipKb && a === tipHead) placeTip(tipHead, true); else hideTip();
        return;
      }
      if (!tipMark) return;
      /* a readout shown from the keyboard follows its mark (focus itself scrolls the group into view); a hover readout goes */
      if (tipKb && a && a.contains && a.contains(tipMark)) placeTip(tipMark); else hideTip();
    }, true);

    document.addEventListener("click", function (e) {
      var t = e.target, m = markOf(t);
      if (m) {
        if (touchShown === m) { touchShown = null; return; }   /* first tap shows the readout, the second opens the line */
        goLine(m.getAttribute("data-line"));
        return;
      }
      var sc = t.closest("a[data-scroll]");
      if (sc && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button)) {
        var el = byId(sc.getAttribute("data-scroll"));
        if (el) { measureTop(); el.scrollIntoView({ block: "start" }); if (el.focus) el.focus({ preventScroll: true }); }
        e.preventDefault();
        return;
      }
      if (t.closest("a, input, select")) return;
      /* a double click or a drag selects text: it does not open or leave anything */
      clearTimeout(rowTimer);
      if (e.detail > 1 || selecting()) return;
      var xr = t.closest("tr.xr");
      if (xr && !t.closest(".marks")) { toggleEvidence(xr); return; }
      var tr = t.closest("tr[data-href]");
      if (tr && !t.closest("button")) {
        var href = tr.getAttribute("data-href");
        rowTimer = setTimeout(function () { if (!selecting()) location.hash = href; }, 220);   /* waits for a possible second click */
      }
    });

    /* a lookup box of a view (input.lk, data-key): the typed text becomes an option of the route */
    function lookup(inp) {
      var r = App.parseRoute(location.hash), p = Object.assign({}, r.params), v = inp.value.trim();
      delete p.sec;
      if (v) p[inp.getAttribute("data-key")] = v; else delete p[inp.getAttribute("data-key")];
      location.hash = App.buildRoute(r.view, r.arg, p);
    }
    function isLookup(t) { return !!(t && t.classList && t.classList.contains("lk")); }
    document.addEventListener("change", function (e) { if (isLookup(e.target)) lookup(e.target); });
    document.addEventListener("keydown", function (e) { if (e.key === "Enter" && isLookup(e.target)) { lookup(e.target); e.preventDefault(); } });

    search.addEventListener("focus", function () { buildIndex(); });
    search.addEventListener("input", runSearch);
    search.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!results.length) return;
        sel = (sel + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length;
        drawList(search.value);
        e.preventDefault();
      } else if (e.key === "Enter") {
        if (sel >= 0) pick(sel);
        else if (search.value.trim()) buildIndex().then(runSearch);
        e.preventDefault();
      } else if (e.key === "Escape") closeList();
    });
    search.addEventListener("blur", function () { setTimeout(closeList, 150); });
    list.addEventListener("mousedown", function (e) {
      var li = e.target.closest("li[data-i]");
      if (li) { e.preventDefault(); pick(Number(li.getAttribute("data-i"))); }
    });

    route();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(typeof globalThis !== "undefined" ? globalThis : this);
