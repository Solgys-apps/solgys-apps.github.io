#!/usr/bin/env node
// Écrit les pages « Prix des carburants » : France, départements, villes,
// plus sitemap.xml. Voir README.md (« Pages Prix des carburants »).
//
//   node _tools/prix-carburant/build.js --stations chemin/vers/export.json
//
// L’export vient du flux officiel (commande dans le README). Rien n’est envoyé.
"use strict";
const fs = require("fs");
const path = require("path");
const J = require("../../assets/prix-carburant.js");

const ROOT = path.resolve(__dirname, "../..");
const SITE = "https://solgys-apps.github.io";
const BASE = "lajauge/prix-carburant";
const STORE = "https://apps.apple.com/fr/app/jauge-prix-carburant/id6819886839";
const APP_ID = "6819886839";
const MIN_STATIONS = 3;   // une ville a sa page à partir de 3 stations avec un prix valable
const NEAR_KM = 10;

const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf("--" + name); return i > -1 ? args[i + 1] : null; };
const file = arg("stations");
if (!file) { console.error("Il manque --stations <export.json>."); process.exit(1); }
const now = arg("now") ? Date.parse(arg("now")) : fs.statSync(file).mtimeMs;
const OUT = path.resolve(ROOT, arg("out") || ".");

// ---- Communes et départements (noms officiels) ---------------------------
const geo = JSON.parse(fs.readFileSync(path.join(__dirname, "communes.json"), "utf8"));
const nice = (s) => s.replace(/'/g, "’");
const DE = ["de ", "d’", "du ", "de la ", "des ", "de l’"];
const depts = new Map(geo.departements.map(([code, nom, tl]) =>
  [code, { code, nom: nice(nom), de: DE[tl] + nice(nom), slug: slug(nom), all: [], towns: [] }]));
const communes = geo.communes.map(([code, nom, dep, cps, pop, tl]) => ({ code, nom: nice(nom), dep, cps, pop, tl, n: norm(nom), st: [] }));
const byCp = new Map(), byDep = new Map();
for (const c of communes) {
  for (const cp of c.cps) { if (!byCp.has(cp)) byCp.set(cp, []); byCp.get(cp).push(c); }
  if (!byDep.has(c.dep)) byDep.set(c.dep, []);
  byDep.get(c.dep).push(c);
}

// Enseignes reprises de l’application (voir enseignes.py) : seulement celles qu’elle reconnaît.
const marks = JSON.parse(fs.readFileSync(path.join(__dirname, "enseignes.json"), "utf8"));
function brandCtx(list, up) {
  const brands = [], at = new Map(), b = {};
  for (const s of list) {
    const name = marks.stations[s.id];
    if (!name) continue;
    if (!at.has(name)) { at.set(name, brands.length); brands.push([name, marks.logos[name] || ""]); }
    b[s.id] = at.get(name);
  }
  return { lg: up + "assets/enseignes/", brands, b };
}

function slug(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/æ/g, "ae").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function norm(s) {
  s = String(s || "").replace(/œ/gi, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  s = s.replace(/\bCEDEX\b.*/, "").replace(/[^A-Z]+/g, " ").replace(/\bSTE\b/g, "SAINTE").replace(/\bST\b/g, "SAINT");
  return s.trim().split(/\s+/).join(" ");
}
function alike(a, b) { // 1 = identiques
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}
// La commune d’une station : code postal + nom, sinon le plus ressemblant, sinon le département.
function commune(rec) {
  const cp = String(rec.cp || "").padStart(5, "0"), n = norm(rec.ville);
  const cands = byCp.get(cp) || [];
  for (const c of cands) if (c.n === n) return c;
  for (const [big, pref] of [["PARIS", "75"], ["LYON", "6900"], ["MARSEILLE", "130"]]) {
    if (cp.startsWith(pref) && n.startsWith(big)) return communes.find((c) => c.n === big && c.dep === cp.slice(0, 2));
  }
  if (cands.length) {
    const best = cands.slice().sort((a, b) => alike(b.n, n) - alike(a.n, n))[0];
    if (cands.length === 1 || alike(best.n, n) >= 0.8) return best;
  }
  const dep = cp.startsWith("20") ? (+cp < 20200 ? "2A" : "2B") : cp.slice(0, 2);
  return (byDep.get(dep) || []).find((c) => c.n === n) || null;
}
const aVille = (c) => c.tl === 2 && /^Le /.test(c.nom) ? "au " + c.nom.slice(3)
  : c.tl === 4 && /^Les /.test(c.nom) ? "aux " + c.nom.slice(4) : "à " + c.nom;

// ---- Lecture des stations ------------------------------------------------
const records = JSON.parse(fs.readFileSync(file, "utf8"));
const all = [];
let lost = 0;
for (const rec of records) {
  const st = J.station(rec, now);
  if (!J.hasPrice(st)) continue;
  st.c = commune(rec);
  if (!st.c) lost++;
  else st.c.st.push(st);
  const d = depts.get(String(rec.code_departement));
  if (d) d.all.push(st);
  all.push(st);
}
const FR = J.stats(all);
const frAvg = {};
for (const f of J.FUELS) if (FR[f.k]) frAvg[f.k] = FR[f.k].avg;

const towns = communes.filter((c) => c.st.length >= MIN_STATIONS && depts.has(c.dep));
for (const c of towns) {
  c.lat = c.st.reduce((s, x) => s + x.lat, 0) / c.st.length;
  c.lon = c.st.reduce((s, x) => s + x.lon, 0) / c.st.length;
  c.d = depts.get(c.dep);
  c.slug = slug(c.nom);
  if (c.d.towns.some((o) => o.slug === c.slug)) c.slug += "-" + c.code;
  c.d.towns.push(c);
  c.url = `${BASE}/${c.d.slug}/${c.slug}/`;
}
function km(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180, x = (bLon - aLon) * r * Math.cos((aLat + bLat) / 2 * r), y = (bLat - aLat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

// ---- Gabarit commun --------------------------------------------------------
const esc = J.esc;
const today = J.dateLong(now);
const written = new Set();
function write(rel, html) {
  const full = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, html);
  written.add(path.resolve(full));
}
function page(o) {
  const up = "../".repeat(o.url.split("/").filter(Boolean).length); // vers la racine du site
  const here = `${SITE}/${o.url}`;
  const crumbs = [["Accueil", up], ...o.crumbs];
  const ld = { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name,
      item: href === null ? here : new URL(href, here).href })) };
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}">
<meta name="apple-itunes-app" content="app-id=${APP_ID}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#F7F4EE" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#14120F" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="${here}">
<link rel="icon" type="image/png" sizes="32x32" href="${up}assets/icons/jauge-32.png">
<link rel="apple-touch-icon" href="${up}assets/icons/jauge-180.png">
<meta property="og:type" content="website">
<meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="Solgys Apps">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.desc)}">
<meta property="og:url" content="${here}">
<meta property="og:image" content="${SITE}/assets/og/jauge.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="${up}assets/fonts/fraunces-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}assets/jauge-pages.css">
<link rel="stylesheet" href="${up}assets/prix-carburant.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<div class="wrap wide">
<header class="bar" id="top"><a class="wm" href="${up}" aria-label="Jauge, accueil"><img src="${up}lajauge/brand-wordmark.png" alt="Jauge" width="660" height="235"></a><nav aria-label="Navigation"><a href="${up}${BASE}/"${o.crumbs.length === 1 ? ' aria-current="page"' : ""}>Prix des carburants</a><a href="${up}lajauge/support/">Assistance</a><a href="${up}lajauge/privacy/">Confidentialité</a><a class="get" href="${STORE}" aria-label="Télécharger Jauge dans l’App Store">Télécharger</a></nav></header>
</div>
<div class="wrap">
<nav class="jp-crumbs" aria-label="Fil d’Ariane">${o.crumbs.map(([name, href]) => href === null ? `<span aria-current="page">${esc(name)}</span>` : `<a href="${href}">${esc(name)}</a>`).join("<i>›</i>")}</nav>
<h1>${esc(o.h1)}</h1>
<p class="jp-fresh" id="jp-fresh">Prix relevés le ${today} dans le fichier officiel de l’État.</p>
<main>
${o.body}
<p class="jp-src">Source&#8239;: «&#8239;Prix des carburants en France&#8239;», fichier public de l’État (<a href="https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/" rel="noopener">data.economie.gouv.fr</a>), Licence Ouverte 2.0. Les stations déclarent elles-mêmes leurs prix. ${o.ctx ? "À l’ouverture, cette page relit ce fichier directement sur le site de l’État. Enseignes&#8239;: ©&nbsp;les contributeurs d’<a href=\"https://www.openstreetmap.org/copyright\" rel=\"noopener\">OpenStreetMap</a>. Les logos appartiennent à leurs propriétaires et servent seulement à reconnaître les stations. " : ""}Seul le prix affiché à la pompe fait foi.</p>
</main>
<footer><p>© 2026 Solgys Apps. Jauge couvre la France. Seul le prix affiché à la pompe fait foi. Aucun partenariat avec les enseignes.</p><nav aria-label="Liens utiles"><a href="${up}${BASE}/">Prix des carburants</a><a href="${up}lajauge/support/">Assistance</a><a href="${up}lajauge/privacy/">Confidentialité</a><a href="${up}lajauge/support/#contact">Contact</a></nav></footer>
</div>
${o.ctx ? `<script type="application/json" id="jp-ctx">${JSON.stringify(o.ctx).replace(/</g, "\\u003c")}</script>\n<script src="${up}assets/prix-carburant.js" defer></script>\n` : ""}</body>
</html>
`;
}
const cta = (up) => `<section class="jp-cta" aria-label="L’application Jauge"><div><h2>Le bon prix près de vous, vérifié sur place.</h2><p>Sur iPhone, Jauge montre la station la moins chère autour de vous, vous dit si c’est le bon moment pour faire le plein et vous prévient quand le prix baisse. Gratuit, sans compte.</p></div><a class="jp-badge" href="${STORE}"><img src="${up}assets/app-store-badge-fr.svg" width="171" height="54" alt="Télécharger Jauge dans l’App Store"></a></section>`;
const faq = (items) => `<div class="faq">${items.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>`;
const Q_SOURCE = ["D’où viennent ces prix&#8239;?", "Du fichier public «&#8239;Prix des carburants en France&#8239;», publié par l’État sur data.economie.gouv.fr. Les stations y déclarent elles-mêmes leurs prix. Seul le prix affiché à la pompe fait foi."];
const Q_FRESH = ["Les prix sont-ils à jour&#8239;?", "La page relit le fichier officiel à chaque ouverture. Un prix de plus de 30 jours n’est pas affiché, ni un carburant déclaré en rupture."];
const Q_BRAND = ["Pourquoi certaines stations n’ont-elles pas d’enseigne&#8239;?", "Le fichier officiel donne l’adresse de chaque station, pas son enseigne. Les enseignes viennent d’OpenStreetMap, une carte libre. Quand une station n’y est pas reconnue, la page écrit seulement son adresse."];
const price = (v) => v ? J.num(v, 3) + "&nbsp;€" : "–";
// Tableau de moyennes : colonnes = [titre, statistiques ou moyennes].
function averages(cols, caption) {
  const val = (src, k) => src[k] && typeof src[k] === "object" ? src[k].avg : src[k];
  const rows = J.FUELS.filter((f) => val(cols[0][1], f.k)).map((f) =>
    `<tr><th scope="row">${f.n}</th>${cols.map(([, src]) => `<td>${price(val(src, f.k))}</td>`).join("")}</tr>`).join("");
  return `<div class="jp-scroll"><table class="jp-table"><caption>${caption}</caption><thead><tr><th scope="col">Carburant</th>${cols.map(([t]) => `<th scope="col">${esc(t)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---- Pages des villes ------------------------------------------------------
for (const c of towns) {
  const up = "../../../../";
  const mine = new Set(c.st.map((s) => s.id));
  const S = J.stats(c.st), f = J.mainFuel(S);
  const around = all.filter((s) => !mine.has(s.id) && s.p[f.k] && km(c.lat, c.lon, s.lat, s.lon) <= NEAR_KM)
    .sort((a, b) => a.p[f.k][0] - b.p[f.k][0] || a.id - b.id).slice(0, 12);
  const nearTowns = {};
  for (const s of around) if (s.c) nearTowns[s.id] = [s.c.nom, s.c.url ? up + s.c.url : ""];
  const ctx = { type: "city", name: c.nom, a: aVille(c), ids: c.st.map((s) => s.id), near: around.map((s) => s.id), towns: nearTowns,
    ...brandCtx(c.st.concat(around), up) };
  const next = towns.filter((o) => o !== c).map((o) => [km(c.lat, c.lon, o.lat, o.lon), o])
    .filter(([d]) => d <= 40).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, o]) => o);
  const dS = J.stats(c.d.all);
  const sold = J.FUELS.filter((x) => S[x.k]).map((x) => x.n.replace(/^Gazole$/, "gazole"));
  const body = `<div id="jp-live">${J.renderCity(ctx, c.st, around, now)}</div>
${cta(up)}
<h2>${esc(c.nom)}, le département et la France</h2>
${averages([[c.nom, S], [c.d.nom, dS], ["France", frAvg]], `Prix moyens d’un litre, calculés le ${today}.`)}
${next.length ? `<h2>Villes voisines</h2>\n<ul class="jp-links">${next.map((o) => `<li><a href="${up}${o.url}">${esc(o.nom)}</a></li>`).join("")}<li><a href="../">Tout le département</a></li></ul>` : ""}
<h2>Questions fréquentes</h2>
${faq([Q_SOURCE, Q_FRESH, Q_BRAND, [`Comment être prévenu quand le prix baisse ${esc(aVille(c))}&#8239;?`, "Avec l’application Jauge, sur iPhone&#8239;: ouvrez une station et touchez «&#8239;Me prévenir&#8239;». Une alerte de prix est offerte."]])}`;
  write(c.url + "index.html", page({
    url: c.url, ctx, body,
    title: `Prix des carburants ${aVille(c)} (${c.dep}) : ${sold.slice(0, 2).join(", ")} – Jauge`,
    desc: `Les stations-service les moins chères ${aVille(c)} : prix officiels (${sold.join(", ")}) de ${c.st.length} stations, relus à chaque visite dans le fichier de l’État.`,
    h1: `Prix des carburants ${aVille(c)}`,
    crumbs: [["Prix des carburants", "../../"], [c.d.nom, "../"], [c.nom, null]],
  }));
}

// ---- Pages des départements ------------------------------------------------
const live = [...depts.values()].filter((d) => d.all.length).sort((a, b) => a.code.localeCompare(b.code));
for (const d of live) {
  const up = "../../../";
  d.url = `${BASE}/${d.slug}/`;
  d.S = J.stats(d.all);
  const map = {};
  for (const s of d.all) if (s.c) map[s.id] = [s.c.nom, s.c.url ? up + s.c.url : ""];
  const ctx = { type: "dept", code: d.code, name: d.nom, de: d.de, fr: frAvg, towns: map, ...brandCtx(d.all, up) };
  const list = d.towns.slice().sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const body = `<div id="jp-live">${J.renderDept(ctx, d.all, now)}</div>
${cta(up)}
<h2>${esc(d.nom)} et la France</h2>
${averages([[d.nom, d.S], ["France", frAvg]], `Prix moyens d’un litre, calculés le ${today}.`)}
${list.length ? `<h2>Les prix ville par ville</h2>\n<ul class="jp-links">${list.map((c) => `<li><a href="${c.slug}/">${esc(c.nom)}</a> <span>${c.st.length} stations</span></li>`).join("")}</ul>` : ""}
<p class="jp-more"><a href="../">Tous les départements</a></p>
<h2>Questions fréquentes</h2>
${faq([Q_SOURCE, Q_FRESH, Q_BRAND])}`;
  write(d.url + "index.html", page({
    url: d.url, ctx, body,
    title: `Prix des carburants : ${d.nom} (${d.code}) – Jauge`,
    desc: `Prix du gazole, du SP95-E10, du SP98 et de l’E85 dans le département ${d.de} : moyennes, stations les moins chères et prix ville par ville, d’après le fichier officiel de l’État.`,
    h1: `Prix des carburants\u00a0: ${d.nom}`,
    crumbs: [["Prix des carburants", "../"], [d.nom, null]],
  }));
}

// ---- Page France -------------------------------------------------------------
{
  const up = "../../";
  const main = J.FUELS.filter((f) => FR[f.k]);
  const cols = ["gazole", "e10", "sp98"].filter((k) => FR[k]);
  const name = (k) => J.FUELS.find((f) => f.k === k).n;
  const big = towns.slice().sort((a, b) => b.pop - a.pop).slice(0, 40);
  const lead = `Au ${today}, d’après les prix officiels de ${all.length.toLocaleString("fr-FR").replace(/\s/g, "&#8239;")} stations&#8239;: ` +
    "le litre coûte en moyenne " + main.slice(0, 3).map((f) => `<strong>${price(FR[f.k].avg)}</strong> pour ${f.le}`).join(", ").replace(/, ([^,]*)$/, " et $1") + ".";
  const body = `<p class="jp-lead">${lead}</p>
<h2>Prix moyens en France</h2>
<div class="jp-scroll"><table class="jp-table"><caption>Prix d’un litre, calculés le ${today}.</caption><thead><tr><th scope="col">Carburant</th><th scope="col">Moyenne</th><th scope="col">Le moins cher</th></tr></thead><tbody>${main.map((f) => `<tr><th scope="row">${f.n}</th><td>${price(FR[f.k].avg)}</td><td>${price(FR[f.k].min)}</td></tr>`).join("")}</tbody></table></div>
${cta(up)}
<h2 id="departements">Les prix par département</h2>
<p class="jp-note">Prix moyen d’un litre. Touchez un département pour voir ses stations les moins chères.</p>
<div class="jp-scroll"><table class="jp-table jp-depts"><thead><tr><th scope="col">Département</th>${cols.map((k) => `<th scope="col">${name(k)}</th>`).join("")}</tr></thead><tbody>${live.map((d) => `<tr><th scope="row"><a href="${d.slug}/">${esc(d.nom)}</a> <span>${d.code}</span></th>${cols.map((k) => `<td>${price(d.S[k] && d.S[k].avg)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<h2 id="villes">Les grandes villes</h2>
<ul class="jp-links">${big.map((c) => `<li><a href="${c.d.slug}/${c.slug}/">${esc(c.nom)}</a></li>`).join("")}</ul>
<h2>Questions fréquentes</h2>
${faq([Q_SOURCE, ["Les prix sont-ils à jour&#8239;?", `Les moyennes de cette page sont calculées le ${today}. Les pages des départements et des villes relisent le fichier officiel à chaque ouverture. Un prix de plus de 30 jours n’est pas compté, ni un carburant déclaré en rupture.`], Q_BRAND])}`;
  write(`${BASE}/index.html`, page({
    url: `${BASE}/`, body,
    title: "Prix des carburants en France, par département et par ville – Jauge",
    desc: "Prix du gazole, du SP95-E10, du SP98 et de l’E85 en France : moyennes, prix par département et stations les moins chères ville par ville, d’après le fichier officiel de l’État.",
    h1: "Prix des carburants en France",
    crumbs: [["Prix des carburants", null]],
  }));
}

// ---- Plan du site ------------------------------------------------------------
{
  const day = new Date(now).toISOString().slice(0, 10);
  const fixed = ["", "lajauge/support/", "lajauge/privacy/", "lajauge/jeu-concours/", "roule-boule/support/", "roule-boule/privacy/"].filter((u) => fs.existsSync(path.join(ROOT, u, "index.html")));
  const urls = [...fixed.map((u) => [u, null]), [`${BASE}/`, day], ...live.map((d) => [d.url, day]), ...towns.map((c) => [c.url, day])];
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(([u, d]) => `<url><loc>${SITE}/${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ""}</url>`).join("\n") + "\n</urlset>\n");
}

// ---- Pages qui n’existent plus : écartées, jamais effacées -------------------
const aside = path.join(__dirname, "ecartes", new Date(now).toISOString().slice(0, 10));
let moved = 0;
(function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name === "index.html" && !written.has(path.resolve(full))) {
      const to = path.join(aside, path.relative(path.join(OUT, BASE), full));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(full, to);
      moved++;
    }
  }
})(path.join(OUT, BASE));

console.log(`Relevé du ${today} : ${all.length} stations avec un prix valable (${lost} sans commune reconnue).`);
console.log(`Pages écrites : 1 France, ${live.length} départements, ${towns.length} villes. sitemap.xml : fait.`);
if (moved) console.log(`${moved} ancienne(s) page(s) écartée(s) dans ${path.relative(ROOT, aside)}.`);
