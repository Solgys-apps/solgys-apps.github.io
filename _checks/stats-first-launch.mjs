// Règle de contrôle de la page des statistiques : la phrase « Plus grosse perte »
// du premier lancement nomme le vrai écran quitté, sur tout le parcours.
// Lancer : node _checks/stats-first-launch.mjs
// (Jekyll ne publie pas les dossiers qui commencent par « _ ».)
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../lajauge/stats/index.html", import.meta.url), "utf8");
const start = page.indexOf("  function firstLaunchLoss(C) {");
if (start < 0) { console.error("ÉCHEC : firstLaunchLoss introuvable dans la page."); process.exit(1); }
const end = page.indexOf("\n  }\n", start);
const firstLaunchLoss = new Function(page.slice(start, end + 4) + "\nreturn firstLaunchLoss;")();

const cases = [
  { what: "Le 2/12 : un iPhone voit le résultat, puis quitte", want: "Résultat affiché", points: 100,
    n: { welcome: 1, fuel: 1, location: 1, search: 1, reveal: 1, full: 0 } },
  { what: "Quitte pendant la recherche", want: "Recherche lancée", points: 100,
    n: { welcome: 1, fuel: 1, location: 1, search: 1, reveal: 0, full: 0 } },
  { what: "« Passer à la carte » n’est pas une perte", want: null,
    n: { welcome: 1, fuel: 1, location: 1, search: 1, reveal: 0, search_skip: 1, full: 1 } },
  { what: "Quitte sur « Voulez-vous être prévenu ? »", want: "Voulez-vous être prévenu ?", points: 100,
    n: { welcome: 1, fuel: 1, location: 1, search: 1, reveal: 1, reveal_keep: 1, notify: 1, full: 0 } },
  { what: "Quitte sur « Dans quelle ville ? »", want: "Dans quelle ville ?", points: 50,
    n: { welcome: 2, fuel: 2, location: 2, city: 1, full: 1 } },
  { what: "Ancienne version sans recherche : quitte sur la question du lieu", want: "Question lieu", points: 50,
    n: { welcome: 2, fuel: 2, location: 2, full: 1 } },
  { what: "Versions mélangées : 1.6 quitte sur le lieu (3), 1.9 sur le résultat (1)", want: "Question lieu", points: 30,
    n: { welcome: 10, fuel: 10, location: 10, search: 2, reveal: 2, reveal_keep: 1, notify: 1, notify_yes: 1, full: 6 } },
  { what: "Quitte sur la question du carburant", want: "Question carburant", points: 50,
    n: { welcome: 2, fuel: 2, location: 1, full: 1 } },
  { what: "Tout le monde va au bout", want: null,
    n: { welcome: 3, fuel: 3, location: 3, search: 3, reveal: 3, reveal_keep: 2, reveal_map: 1, notify: 3, notify_yes: 2, notify_no: 1, full: 3 } },
];
const metric = { welcome: "onboarding.step_welcome", fuel: "onboarding.step_fuel", location: "onboarding.step_location",
  city: "onboarding.step_city", city_picked: "onboarding.city_picked", search: "onboarding.step_search",
  reveal: "onboarding.step_reveal", search_skip: "onboarding.search_skip", search_timeout: "onboarding.search_timeout",
  reveal_keep: "onboarding.reveal_keep", reveal_map: "onboarding.reveal_map", notify: "onboarding.step_notify",
  notify_yes: "onboarding.notify_yes", notify_no: "onboarding.notify_no", full: "onboarding.step_full" };

let failed = 0;
for (const c of cases) {
  const counts = {};
  for (const [k, v] of Object.entries(c.n)) counts[metric[k]] = v;
  const got = firstLaunchLoss((m) => counts[m] || 0).worst;
  const ok = c.want === null ? got === null : got && got.name === c.want && got.points === c.points;
  if (!ok) failed++;
  console.log((ok ? "OK    " : "ÉCHEC ") + c.what + " → attendu " + (c.want ? "« " + c.want + " » −" + c.points : "aucune perte") +
    ", obtenu " + (got ? "« " + got.name + " » −" + got.points : "aucune perte"));
}
console.log(failed ? failed + " échec(s)." : "Tout est bon.");
process.exit(failed ? 1 : 0);
