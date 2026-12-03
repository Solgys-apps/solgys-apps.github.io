// Contrôle des pages « Prix des carburants » et du référencement du site.
// Lancer : node _checks/prix-carburant.mjs
// (Jekyll ne publie pas les dossiers qui commencent par « _ ».)
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const J = createRequire(import.meta.url)("../assets/prix-carburant.js");
const SITE = "https://solgys-apps.github.io/";
const BANNER = '<meta name="apple-itunes-app" content="app-id=6819886839">';
let failed = 0, done = 0;
const check = (ok, what) => { done++; if (!ok) { failed++; console.error("ÉCHEC : " + what); } };

// ---- 1. Les règles de prix ---------------------------------------------------
const now = Date.parse("2026-12-03T20:00:00Z");
const day = (n) => new Date(now - n * 86400000).toISOString();
const rec = (o) => ({ id: 1, cp: "33700", adresse: "1 RUE DE L'EXEMPLE", ville: "Mérignac", geom: { lat: 44.8, lon: -0.6 }, ...o });
{
  const st = J.station(rec({ gazole_prix: 1.7, gazole_maj: day(2), e10_prix: 1.8, e10_maj: day(31), sp98_prix: 1.9, sp98_maj: day(1),
    e85_prix: 0.001, e85_maj: day(1), gplc_prix: 9.999, gplc_maj: day(1), carburants_rupture_temporaire: "SP98;E85" }), now);
  check(st.p.gazole && st.p.gazole[0] === 1.7, "un prix de 2 jours doit être gardé");
  check(!st.p.e10, "un prix de 31 jours ne doit pas être montré");
  check(!st.p.sp98, "un carburant en rupture ne doit pas être montré");
  check(!st.p.e85 && !st.p.gplc, "un prix impossible (0,001 € ou 9,999 €) ne doit pas être montré");
  check(st.a === "1 Rue de l’Exemple", "adresse en capitales remise en forme : " + st.a);
}
{
  const list = [1.9, 1.7, 1.8].map((v, i) => J.station(rec({ id: i + 1, gazole_prix: v, gazole_maj: day(1) }), now));
  const S = J.stats(list);
  check(S.gazole.min === 1.7 && S.gazole.max === 1.9 && S.gazole.avg === 1.8 && S.gazole.best.id === 2, "moins cher, plus cher et moyenne");
  const html = J.renderCity({ name: "Mérignac", a: "à Mérignac" }, list, [], now);
  check(html.includes("3 stations affichent leurs prix à Mérignac"), "phrase d’introduction d’une ville");
  check(html.includes("10,00\u00a0€ sur un plein de 50\u00a0litres"), "écart sur un plein : (1,9 − 1,7) × 50 = 10 €");
  check(html.includes("10\u00a0centimes sous la moyenne"), "écart avec la moyenne : 1,8 − 1,7 = 10 centimes");
  check(J.renderCity({ name: "X", a: "à X" }, [J.station(rec({}), now)], [], now) === "", "sans aucun prix valable, rien n’est écrit");
}
check(J.eur(1.6289999) === "1,629\u00a0€" && J.cents(0.009) === "0,9\u00a0centime" && J.cents(0.12) === "12\u00a0centimes", "écriture des prix et des centimes");

// ---- 2. Les pages écrites ------------------------------------------------------
const pages = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith("_") || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (name === "index.html") pages.push(full);
  }
})(ROOT);
const prix = pages.filter((p) => p.includes(join("lajauge", "prix-carburant")));
check(prix.length > 900, `pages « Prix des carburants » : ${prix.length} trouvées, plus de 900 attendues`);

const broken = new Set(), noBanner = [], badHead = [], stale = [], dupes = [];
for (const file of pages) {
  const html = readFileSync(file, "utf8");
  const rel = file.slice(ROOT.length + 1);
  const isPrix = prix.includes(file);
  if (!html.includes(BANNER) && !/name="robots" content="noindex/.test(html)) noBanner.push(rel);
  if (!isPrix) continue;
  const url = SITE + rel.replace(/index\.html$/, "").split("\\").join("/");
  if ((html.match(/<h1[ >]/g) || []).length !== 1 || !html.includes(`<link rel="canonical" href="${url}">`) ||
      !/<meta name="description" content="[^"]{60,}">/.test(html) || !/<title>[^<]{20,}<\/title>/.test(html)) badHead.push(rel);
  for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|data:)/.test(href)) continue;
    let target = resolve(dirname(file), href);
    if (href.endsWith("/")) target = join(target, "index.html");
    if (!existsSync(target)) broken.add(`${rel} → ${href}`);
  }
  const ctx = /<script type="application\/json" id="jp-ctx">(.*?)<\/script>/s.exec(html);
  if (ctx) {
    const c = JSON.parse(ctx[1]);
    if (c.type === "city") {
      if (new Set(c.ids).size !== c.ids.length || c.ids.length < 3 || c.near.some((id) => c.ids.includes(id))) dupes.push(rel);
      if ((html.match(/<li class="jp-st"/g) || []).length < c.ids.length) stale.push(rel);
    }
  } else if (rel !== join("lajauge", "prix-carburant", "index.html")) stale.push(rel);
}
check(!noBanner.length, `bannière Apple absente de : ${noBanner.slice(0, 6).join(", ")}${noBanner.length > 6 ? "…" : ""}`);
check(!badHead.length, `titre, description, adresse officielle ou titre H1 incorrects : ${badHead.slice(0, 5).join(", ")}`);
check(!broken.size, `${broken.size} lien(s) interne(s) cassé(s), par exemple : ${[...broken].slice(0, 5).join(" ; ")}`);
check(!dupes.length, `villes avec moins de 3 stations ou une station comptée deux fois : ${dupes.slice(0, 5).join(", ")}`);
check(!stale.length, `pages sans leurs stations : ${stale.slice(0, 5).join(", ")}`);

// ---- 3. Le plan du site et robots.txt -------------------------------------------
const robots = existsSync(join(ROOT, "robots.txt")) ? readFileSync(join(ROOT, "robots.txt"), "utf8") : "";
check(robots.includes(`Sitemap: ${SITE}sitemap.xml`), "robots.txt doit donner l’adresse du plan du site");
check(!/^Disallow: \/\s*$/m.test(robots), "robots.txt ne doit pas fermer le site à Google");
const map = existsSync(join(ROOT, "sitemap.xml")) ? readFileSync(join(ROOT, "sitemap.xml"), "utf8") : "";
const locs = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check(locs.length === new Set(locs).size && locs.length > 900, `sitemap.xml : ${locs.length} adresses, sans doublon, plus de 900 attendues`);
const missing = locs.filter((u) => !u.startsWith(SITE) || !existsSync(join(ROOT, u.slice(SITE.length), "index.html")));
check(!missing.length, `sitemap.xml cite des pages qui n’existent pas : ${missing.slice(0, 5).join(", ")}`);
const listed = new Set(locs);
const unlisted = prix.map((f) => SITE + f.slice(ROOT.length + 1).replace(/index\.html$/, "").split("\\").join("/")).filter((u) => !listed.has(u));
check(!unlisted.length, `pages absentes de sitemap.xml : ${unlisted.slice(0, 5).join(", ")}`);
check(!locs.some((u) => u.includes("/stats/")), "la page des statistiques ne doit pas être dans sitemap.xml");

console.log(failed ? `${failed} contrôle(s) en échec sur ${done}.` : `Tout est bon : ${done} contrôles, ${pages.length} pages lues.`);
process.exit(failed ? 1 : 0);
