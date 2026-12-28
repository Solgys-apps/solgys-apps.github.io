// Règle de contrôle de la page des statistiques : l'état des notifications
// envoyées par le serveur se lit sans connaître un seul nom technique.
// Lancer : node _checks/stats-notifications.mjs
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../lajauge/stats/index.html", import.meta.url), "utf8");
const start = page.indexOf("  function healthItems(h) {");
if (start < 0) { console.error("ÉCHEC : healthItems introuvable dans la page."); process.exit(1); }
const end = page.indexOf("\n  }\n", start);
const helpers = `const NB = "\\u00a0", NN = "\\u202f", DB_LIMIT_BYTES = 8e9, fmt = String, cap = (s) => s, dec1 = String, when = String, ratio = (a, b) => a + "/" + b,
  instant = (v) => v ? new Date(v) : null, nw = (n, one, many) => n + " " + (n > 1 ? many : one), cents = String;`;
const healthItems = new Function(helpers + page.slice(start, end + 4) + "\nreturn healthItems;")();
const item = (n) => healthItems({ notifications: n }).find((i) => i.key === "notifications");

const base = { ok: true, problems: [], import_minutes: 3, tick_minutes: 0, waiting: 0, oldest_minutes: 0, retrying: 0, sent_24h: 12 };
const cases = [
  ["tout va bien", base, "good", "Tout part", "12 envoyées en 24\u00a0h. Aucune en retard."],
  ["le réveil est arrêté", { ...base, ok: false, problems: ["tick"], tick_minutes: 200 }, "bad", "Envoi arrêté depuis 3\u00a0h", "12 envoyées en 24\u00a0h."],
  ["Apple ne répond pas", { ...base, ok: false, problems: ["push"], waiting: 4, oldest_minutes: 25 }, "bad", "4 en retard", "12 envoyées en 24\u00a0h. La plus ancienne attend depuis 25\u00a0min."],
];
let failed = 0;
for (const [what, n, level, pill, text] of cases) {
  const i = item(n) || {};
  if (i.level !== level || i.pill !== pill || i.text !== text) { failed++; console.error("ÉCHEC : " + what, i); }
}
if (item(undefined)) { failed++; console.error("ÉCHEC : un serveur qui ne l’envoie pas encore n’affiche rien"); }
if (failed) process.exit(1);
console.log("Tout est bon : " + (cases.length + 1) + " cas.");
