/* Pages « Prix des carburants » de Jauge.
   Le même code écrit les pages (Node, _tools/prix-carburant/build.js) et remet
   les prix à jour dans le navigateur, depuis le flux officiel de l’État. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.JaugePrix = api; api.start(root.document); }
})(this, function () {
  "use strict";

  var API = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records";
  // clé du flux, nom affiché, nom dans la liste des ruptures
  var FUELS = [
    { k: "gazole", n: "Gazole", le: "le gazole", r: "gazole" },
    { k: "e10", n: "SP95-E10", le: "le SP95-E10", r: "e10" },
    { k: "sp98", n: "SP98", le: "le SP98", r: "sp98" },
    { k: "sp95", n: "SP95", le: "le SP95", r: "sp95" },
    { k: "e85", n: "E85", le: "l’E85", r: "e85" },
    { k: "gplc", n: "GPLc", le: "le GPLc", r: "gplc" }
  ];
  var MAX_AGE = 30 * 24 * 3600 * 1000; // un prix de plus de 30 jours n’est pas montré
  var MIN = 0.4, MAX = 3.5;            // en dehors : erreur de saisie, prix ignoré
  var FIELDS = ["id", "cp", "adresse", "ville", "geom", "carburants_rupture_temporaire", "horaires_automate_24_24"]
    .concat(FUELS.map(function (f) { return f.k + "_prix"; }), FUELS.map(function (f) { return f.k + "_maj"; }));

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function num(v, d) { return v.toFixed(d).replace(".", ","); }
  function eur(v) { return num(v, 3) + " €"; }
  function cents(diff) {
    var c = Math.round(Math.abs(diff) * 1000) / 10;
    return num(c, c % 1 ? 1 : 0) + " centime" + (c >= 2 ? "s" : "");
  }
  var dLong = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
  var dShort = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function first(s) { return s.replace(/^1 /, "1er "); }
  function dateLong(ms) { return first(dLong.format(new Date(ms))); }
  function dateShort(ms) { return first(dShort.format(new Date(ms))); }

  // Adresse du flux, souvent tout en capitales : remise en forme sans rien inventer.
  var SMALL = ["de", "du", "des", "la", "le", "les", "et", "à", "a", "au", "aux", "sur", "sous", "en"];
  var UPPER = ["rn", "rd", "cd", "zac", "za", "zi", "cc", "bp", "zae"];
  function capital(w) {
    return w.split("-").map(function (x, i) {
      return i > 0 && SMALL.indexOf(x) > -1 ? x : x.charAt(0).toUpperCase() + x.slice(1);
    }).join("-");
  }
  function tidy(a) {
    a = String(a || "").replace(/\s+/g, " ").trim();
    if (!a || (a !== a.toUpperCase() && a !== a.toLowerCase())) return a;
    return a.toLowerCase().split(" ").map(function (w, i) {
      if (/\d/.test(w) || UPPER.indexOf(w) > -1) return w.toUpperCase();
      if (i > 0 && SMALL.indexOf(w) > -1) return w;
      var m = /^([dl])['’](.+)$/.exec(w);
      if (m) return (i > 0 ? m[1] : m[1].toUpperCase()) + "’" + capital(m[2]);
      return capital(w);
    }).join(" ");
  }

  // Une fiche du flux → une station avec seulement ses prix valables.
  function station(rec, now) {
    var g = rec.geom || {};
    var st = { id: +rec.id, a: tidy(rec.adresse), v: rec.ville || "", cp: String(rec.cp || ""), lat: g.lat, lon: g.lon,
      h24: rec.horaires_automate_24_24 === "Oui", p: {} };
    var out = String(rec.carburants_rupture_temporaire || "").toLowerCase().split(/[;,]\s*/);
    FUELS.forEach(function (f) {
      var v = rec[f.k + "_prix"], d = Date.parse(rec[f.k + "_maj"]);
      if (typeof v !== "number" || !(v >= MIN && v <= MAX) || isNaN(d)) return;
      if (out.indexOf(f.r) > -1 || now - d > MAX_AGE) return;
      st.p[f.k] = [v, d];
    });
    return st;
  }
  function hasPrice(st) { for (var k in st.p) return true; return false; }

  // Par carburant : nombre de stations, moyenne, moins cher, plus cher.
  function stats(list) {
    var out = {};
    FUELS.forEach(function (f) {
      var rows = list.filter(function (s) { return s.p[f.k]; });
      if (!rows.length) return;
      rows.sort(function (a, b) { return a.p[f.k][0] - b.p[f.k][0] || b.p[f.k][1] - a.p[f.k][1] || a.id - b.id; });
      var sum = 0; rows.forEach(function (s) { sum += s.p[f.k][0]; });
      out[f.k] = { n: rows.length, avg: Math.round(sum / rows.length * 1000) / 1000,
        min: rows[0].p[f.k][0], max: rows[rows.length - 1].p[f.k][0], best: rows[0], rows: rows };
    });
    return out;
  }
  function mainFuel(S) { for (var i = 0; i < FUELS.length; i++) if (S[FUELS[i].k]) return FUELS[i]; return null; }
  function byFuel(list, k) {
    return list.slice().sort(function (a, b) {
      var x = a.p[k], y = b.p[k];
      if (!x || !y) return (x ? 0 : 1) - (y ? 0 : 1) || a.id - b.id;
      return x[0] - y[0] || y[1] - x[1] || a.id - b.id;
    });
  }

  // L’enseigne d’une station : ctx.b[id] donne sa place dans ctx.brands = [[nom, fichier du logo]].
  function brander(ctx) {
    var marks = ctx.brands || [], of = ctx.b || {}, base = ctx.lg || "";
    return function (st) {
      var m = marks[of[st.id]];
      return m ? { n: m[0], src: m[1] ? base + m[1] : "" } : null;
    };
  }
  var PUMP = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14M3 20h12M6.5 8h5v3.5h-5zM14 11h1.5a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V9l-2.5-2.5"/></svg>';
  function logo(b) {
    return '<span class="jp-logo">' + (b && b.src ? '<img src="' + esc(b.src) + '" alt="" width="34" height="34" loading="lazy">' : PUMP) + "</span>";
  }
  // « TotalEnergies, 243 avenue de la Marne » ou, sans enseigne, l’adresse seule.
  function label(st, b) { return (b ? b.n + (st.a ? ", " : "") : "") + (st.a || (b ? "" : "station")); }

  function chips(S, on) {
    var h = '<div class="jp-chips" role="group" aria-label="Classer par carburant">';
    FUELS.forEach(function (f) {
      if (S[f.k]) h += '<button type="button" data-fuel="' + f.k + '" aria-pressed="' + (f.k === on) + '">' + f.n + "</button>";
    });
    return h + "</div>";
  }
  // Une station : adresse, prix de chaque carburant, itinéraire.
  // opt.S : les statistiques qui disent quel prix est le moins cher ; opt.town(st) : la ville à écrire ;
  // opt.brand(st) : l’enseigne, si elle est connue.
  function row(st, on, opt) {
    var dates = [], data = "", pills = "";
    FUELS.forEach(function (f) {
      var p = st.p[f.k];
      if (!p) return;
      dates.push(p[1]);
      data += " data-" + f.k + '="' + p[0].toFixed(3) + '"';
      var best = opt.S && opt.S[f.k] && opt.S[f.k].min === p[0];
      pills += '<span class="jp-p' + (f.k === on ? " on" : "") + (best ? " best" : "") + '" data-k="' + f.k + '" title="Relevé le ' +
        esc(dateShort(p[1])) + '"><i>' + f.n + "</i><b>" + num(p[0], 3) + "</b></span>";
    });
    var lo = Math.min.apply(null, dates), hi = Math.max.apply(null, dates);
    var when = dateShort(lo) === dateShort(hi) ? "relevé le " + dateShort(hi) : "relevés du " + dateShort(lo) + " au " + dateShort(hi);
    var town = opt.town ? opt.town(st) : esc(st.cp + " " + st.v);
    var mark = opt.brand ? opt.brand(st) : null;
    return '<li class="jp-st"' + data + ">" + logo(mark) + '<div class="jp-ad"><b>' + esc(mark ? mark.n : st.a || "Station-service") + "</b>" +
      (mark && st.a ? "<span>" + esc(st.a) + "</span>" : "") + "<span>" + town + (st.h24 ? " · Automate 24\u00a0h/24" : "") + " · " + when +
      '</span></div><div class="jp-pp">' + pills +
      (st.lat && st.lon ? '<a class="jp-go" href="https://maps.apple.com/?daddr=' + st.lat + "," + st.lon +
        '" rel="nofollow noopener" aria-label="Itinéraire vers ' + esc(label(st, mark) || "la station") + '">Itinéraire</a>' : "") + "</div></li>";
  }
  function list(rows, on, opt) {
    return '<ol class="jp-list" data-fuel="' + on + '">' + rows.map(function (s) { return row(s, on, opt); }).join("") + "</ol>";
  }
  // Les cartes « le moins cher » : une par carburant vendu.
  function bestCards(S, where, town, brand) {
    var h = '<div class="jp-best">';
    FUELS.forEach(function (f) {
      var s = S[f.k];
      if (!s) return;
      var gap = s.n > 1 ? s.avg - s.min : 0;
      var mark = brand ? brand(s.best) : null, place = town ? town(s.best) : "";
      h += '<div class="jp-card">' + logo(mark) + '<span class="jp-fuel">' + f.n + '</span><strong class="jp-price">' + num(s.min, 3) +
        '<small>\u00a0€/L</small></strong><span class="jp-who">' + esc(mark ? mark.n : s.best.a || "Station-service") + "</span>" +
        '<span class="jp-where">' + (mark ? esc(s.best.a) + (s.best.a && place ? " · " : "") : "") + place + "</span>" +
        '<span class="jp-gap">' + (gap >= 0.0005 ? "−" + cents(gap) + " sous la moyenne " + where : s.n > 1 ? "Même prix dans toutes les stations" : "Une seule station en vend") + "</span></div>";
    });
    return h + "</div>";
  }

  // ---- Page d’une ville -------------------------------------------------
  // ctx : { name, a: "à Mérignac", cp: {id: "33700"} } ; inside / near : stations.
  function renderCity(ctx, inside, near, now) {
    inside = inside.filter(hasPrice); near = (near || []).filter(hasPrice);
    var S = stats(inside), f = mainFuel(S);
    if (!f) return "";
    var s = S[f.k], n = inside.length, brand = brander(ctx);
    var h = '<p class="jp-lead">Au ' + dateLong(now) + ", " + (n > 1 ? n + " stations affichent" : "une station affiche") +
      " leurs prix " + esc(ctx.a) + ". " + cap(f.le) + " le moins cher est à <strong>" + eur(s.min) + "</strong> le litre (" + esc(label(s.best, brand(s.best))) + ")";
    if (s.n > 1 && s.avg - s.min >= 0.0005) h += ", soit " + cents(s.avg - s.min) + " sous la moyenne de la ville";
    h += ".";
    if (s.n > 1 && s.max - s.min >= 0.0005) {
      h += " Entre la station la moins chère et la plus chère, l’écart est de " + cents(s.max - s.min) +
        " par litre : <strong>" + num((s.max - s.min) * 50, 2) + " € sur un plein de 50 litres</strong>.";
    }
    h += "</p>";
    h += "<h2>Le moins cher " + esc(ctx.a) + "</h2>" + bestCards(S, "de la ville", null, brand);
    var town = function (st) { return esc(st.cp + " " + ctx.name); };
    h += '<h2 id="stations">Toutes les stations ' + esc(ctx.a) + "</h2>" +
      '<p class="jp-note">Prix en euros par litre. Le prix le moins cher de la ville est en jaune.</p>' +
      chips(S, f.k) + list(byFuel(inside, f.k), f.k, { S: S, town: town, brand: brand });
    if (near.length) {
      var N = stats(near), nf = N[f.k] ? f : mainFuel(N);
      var towns = ctx.towns || {};
      h += "<h2>Autour de " + esc(ctx.name) + "</h2>" +
        '<p class="jp-note">Les stations les moins chères à moins de 10 km, hors de la commune.</p>' +
        list(byFuel(near, nf.k).slice(0, 6), nf.k, { town: function (st) { return townLink(towns[st.id], st); }, brand: brand });
    }
    return h;
  }
  // towns[id] = [nom, lien ou ""] ; sinon la ville telle que le flux l’écrit.
  function townLink(t, st) {
    if (!t) return esc(st.cp + " " + tidy(st.v));
    return t[1] ? '<a href="' + esc(t[1]) + '">' + esc(t[0]) + "</a>" : esc(t[0]);
  }

  // ---- Page d’un département --------------------------------------------
  // ctx : { name, de: "de la Gironde", fr: {gazole: 1.7, …}, towns: {id: [nom, lien]} }
  function renderDept(ctx, all, now) {
    all = all.filter(hasPrice);
    var S = stats(all), f = mainFuel(S);
    if (!f) return "";
    var towns = ctx.towns || {}, town = function (st) { return townLink(towns[st.id], st); };
    var s = S[f.k], fr = ctx.fr || {}, brand = brander(ctx), top = brand(s.best);
    var h = '<p class="jp-lead">Au ' + dateLong(now) + ", " + f.le + " coûte en moyenne <strong>" + eur(s.avg) +
      "</strong> le litre dans le département " + esc(ctx.de) + " (" + s.n + " stations)";
    if (fr[f.k]) {
      var d = s.avg - fr[f.k];
      h += Math.abs(d) < 0.0005 ? ", comme la moyenne de la France" : ", soit " + cents(d) + (d < 0 ? " de moins" : " de plus") + " que la moyenne de la France";
    }
    h += ". La station la moins chère est à " + eur(s.min) + " (" + esc((top ? top.n + ", " : "") + townText(towns[s.best.id], s.best)) + ").</p>";
    h += "<h2>Le moins cher du département</h2>" + bestCards(S, "du département", function (st) { return esc(townText(towns[st.id], st)); }, brand);
    h += '<h2 id="stations">Les 10 stations les moins chères</h2>' +
      '<p class="jp-note">Prix en euros par litre. Choisissez votre carburant.</p>' + chips(S, f.k);
    FUELS.forEach(function (x) {
      if (!S[x.k]) return;
      h += '<div class="jp-top" data-top="' + x.k + '"' + (x.k === f.k ? "" : " hidden") + "><h3>" + x.n + "</h3>" +
        list(S[x.k].rows.slice(0, 10), x.k, { S: S, town: town, brand: brand }) + "</div>";
    });
    return h;
  }
  function townText(t, st) { return t ? t[0] : tidy(st.v); }

  // ---- Dans le navigateur ------------------------------------------------
  function get(params) {
    var q = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
    return fetch(API + "?" + q).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function byIds(ids) {
    var jobs = [];
    for (var i = 0; i < ids.length; i += 90) {
      jobs.push(get({ select: FIELDS.join(","), where: "id in (" + ids.slice(i, i + 90).join(",") + ")", limit: 100 }));
    }
    return Promise.all(jobs).then(function (pages) {
      return pages.reduce(function (a, p) { return a.concat(p.results || []); }, []);
    });
  }
  function byDept(code) {
    var q = { select: FIELDS.join(","), where: 'code_departement="' + code + '"', order_by: "id", limit: 100 };
    return get(q).then(function (p) {
      var jobs = [];
      for (var o = 100; o < p.total_count; o += 100) jobs.push(get(Object.assign({ offset: o }, q)));
      return Promise.all(jobs).then(function (more) {
        return more.reduce(function (a, m) { return a.concat(m.results || []); }, p.results || []);
      });
    });
  }
  // Classer une liste par carburant, sans rien recharger.
  function sortBy(live, k) {
    live.querySelectorAll(".jp-chips button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.fuel === k)); });
    var tops = live.querySelectorAll(".jp-top");
    if (tops.length) { tops.forEach(function (t) { t.hidden = t.dataset.top !== k; }); return; }
    var ol = live.querySelector("#stations ~ .jp-list");
    if (!ol) return;
    var items = Array.prototype.slice.call(ol.children);
    items.sort(function (a, b) {
      var x = parseFloat(a.dataset[k]), y = parseFloat(b.dataset[k]);
      return (isNaN(x) ? 9 : x) - (isNaN(y) ? 9 : y);
    }).forEach(function (li) {
      li.classList.toggle("off", !li.dataset[k]);
      li.querySelectorAll(".jp-p").forEach(function (p) { p.classList.toggle("on", p.dataset.k === k); });
      ol.appendChild(li);
    });
  }
  function start(doc) {
    var box = doc && doc.getElementById("jp-ctx"), live = doc && doc.getElementById("jp-live");
    if (!box || !live) return;
    var ctx = JSON.parse(box.textContent), fresh = doc.getElementById("jp-fresh");
    live.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(".jp-chips button");
      if (b) sortBy(live, b.dataset.fuel);
    });
    if (typeof fetch !== "function") return;
    var now = Date.now(), job;
    if (ctx.type === "city") {
      job = byIds(ctx.ids.concat(ctx.near || [])).then(function (recs) {
        var inside = [], near = [];
        recs.forEach(function (r) {
          var st = station(r, now);
          (ctx.ids.indexOf(st.id) > -1 ? inside : near).push(st);
        });
        return renderCity(ctx, inside, near, now);
      });
    } else if (ctx.type === "dept") {
      job = byDept(ctx.code).then(function (recs) {
        return renderDept(ctx, recs.map(function (r) { return station(r, now); }), now);
      });
    } else return;
    job.then(function (html) {
      if (!html) return;
      live.innerHTML = html;
      if (fresh) fresh.textContent = "Prix à jour : lus à l’instant dans le fichier officiel de l’État.";
    }).catch(function () { /* la page garde ses prix datés */ });
  }

  return { FUELS: FUELS, FIELDS: FIELDS, MAX_AGE: MAX_AGE, esc: esc, num: num, eur: eur, cents: cents, dateLong: dateLong,
    dateShort: dateShort, tidy: tidy, station: station, hasPrice: hasPrice, stats: stats, mainFuel: mainFuel,
    renderCity: renderCity, renderDept: renderDept, start: start };
});
