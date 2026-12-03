#!/usr/bin/env python3
"""Enseignes des stations, reprises telles quelles de l'application Jauge.

    python3 _tools/prix-carburant/enseignes.py chemin/vers/LaJauge-iOS

Lit dans le dépôt de l'application :
  - la liste station → enseigne (StationIdentities, © les contributeurs d'OpenStreetMap, ODbL) ;
  - la liste des enseignes reconnues et de leurs autres écritures (StationBrand.all) ;
  - les logos (Assets.xcassets), les mêmes que dans l'application.
Écrit _tools/prix-carburant/enseignes.json et les logos dans assets/enseignes/.
Une station dont l'enseigne n'est pas reconnue par l'application n'en reçoit pas ici.
"""
import json, re, sys, unicodedata
from pathlib import Path
from PIL import Image

APP = Path(sys.argv[1])
HERE = Path(__file__).resolve().parent
SITE = HERE.parent.parent
SIZE = 120  # affiché à 34 px au plus : net sur tous les écrans

models = (APP / "LaJauge/Core/Models.swift").read_text(encoding="utf8")
design = (APP / "LaJauge/UI/DesignSystem.swift").read_text(encoding="utf8")


def key(value):  # StationBrand.key
    value = unicodedata.normalize("NFD", value)
    return "".join(c for c in value if not unicodedata.combining(c) and c.isalnum()).lower()


def fold(value):  # comparaison sans accents ni majuscules, caractère par caractère
    return "".join(c for c in unicodedata.normalize("NFD", value) if not unicodedata.combining(c)).lower()


def clean(value):  # StationIdentity.clean
    text = (value or "").strip()
    if not text or text.startswith("DELETE TAG") or len(text) > 160:
        return None
    generic = ["yes", "no", "none", "unknown", "independent", "independant", "stationservice", "station", "fuel"]
    return None if key(text) in generic else text


# ---- Les enseignes reconnues par l'application --------------------------------
start = models.index("static let all: [StationBrand] = [")
block = models[start:models.index("\n    ]", start)]
brands, by_alias = {}, {}
for m in re.finditer(r'\.init\(name: "([^"]+)", asset: (nil|"[^"]+"), aliases: \[(.*?)\](?:, parent: "([^"]+)")?\)', block):
    name, asset, aliases, parent = m.groups()
    brands[name] = {"name": name, "asset": None if asset == "nil" else asset.strip('"'),
                    "aliases": re.findall(r'"([^"]+)"', aliases), "parent": parent}
for b in brands.values():
    for alias in [b["name"]] + b["aliases"]:
        by_alias.setdefault(key(alias), b)
assert len(brands) > 40, "liste des enseignes introuvable dans Models.swift"

qualified = {}
for b in brands.values():
    if b["parent"]:
        for alias in {b["name"], *b["aliases"]}:
            qualified.setdefault(b["parent"], []).append((alias, b))
for rows in qualified.values():
    rows.sort(key=lambda r: (-len(r[0]), r[0]))


def match(value):
    value = clean(value)
    return by_alias.get(key(value)) if value else None


def qualified_brand(value, network):  # StationBrand.qualifiedName, l'enseigne seulement
    value = clean(value)
    if not value:
        return None
    for alias, brand in qualified.get(network["parent"] or network["name"], []):
        if len(fold(alias)) != len(alias) or not fold(value).startswith(fold(alias)) or len(value) <= len(alias):
            continue
        rest = value[len(alias):]
        if not (rest[0].isspace() or rest[0] in "-–—·:("):
            continue
        local = rest.strip().strip("-–—·:").strip()
        if not local or local[0] in "/;&+":
            continue
        other = match(local)
        if other and other is not brand:
            continue
        return brand
    return None


def station_brand(name, brand):  # StationIdentity.stationBrand
    network, named = match(brand), match(name)
    if not network:
        return named
    named = named or qualified_brand(name, network)
    return named if named and named["parent"] == network["name"] else network


# ---- Corrections vérifiées à la main dans l'application --------------------------
verified = {int(i): b for i, b in re.findall(r'(\d{6,}): Entry\(\s*brand: "([^"]+)"', models)}

# ---- Le logo du carré : le symbole seul pour les longs noms ---------------------
symbols = dict(re.findall(r'"([^"]+)": "(Brand\w+Symbol)"', design[design.index("pillSymbols = ["):design.index("let badgeSymbolBrands")]))
square = set(re.findall(r'"([^"]+)"', design[design.index("badgeSymbolBrands: Set<String> = ["):design.index("private static func badgeSymbol")]))


def slug(value):
    return re.sub(r"[^a-z0-9]+", "-", fold(value)).strip("-")


catalog = json.loads((APP / "LaJauge/Assets.xcassets/StationIdentities.dataset/stations.json").read_text(encoding="utf8"))
entries = next(v for v in catalog.values() if isinstance(v, list))
stations, used = {}, set()
for e in entries:
    b = station_brand(e.get("name"), verified.get(e["id"], e.get("brand")))
    if b:
        stations[str(e["id"])] = b["name"]
        used.add(b["name"])

out = SITE / "assets/enseignes"
out.mkdir(parents=True, exist_ok=True)
logos = {}
for name in sorted(used):
    asset = symbols[name] if name in square else brands[name]["asset"]
    if not asset or asset == "BrandSymbol":  # jamais l'ancien logo de Jauge
        continue
    folder = APP / f"LaJauge/Assets.xcassets/{asset}.imageset"
    source = next(iter(sorted(folder.glob("*.png")) + sorted(folder.glob("*.svg"))))
    file = slug(name) + source.suffix
    if source.suffix == ".svg":  # dessin vectoriel : repris tel quel
        (out / file).write_bytes(source.read_bytes())
    else:
        image = Image.open(source).convert("RGBA")
        image.thumbnail((SIZE, SIZE), Image.LANCZOS)
        image.save(out / file, optimize=True)
    logos[name] = file

(HERE / "enseignes.json").write_text(json.dumps({
    "source": "Application Jauge : StationIdentities (" + catalog.get("attribution", "") + ", " + catalog.get("license", "") + ", relevé du " + catalog.get("generatedAt", "")[:10] + ") et StationBrand.all",
    "logos": logos, "stations": stations}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
print(f"{len(stations)} stations avec une enseigne reconnue, {len(used)} enseignes, {len(logos)} logos.")
