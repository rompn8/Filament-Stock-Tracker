"""Builds src/catalog/catalog.json — the Brand > Material > Type > Colour menus.

Sources
  Bambu Lab  Bambu Studio's official colour list:
             github.com/bambulab/BambuStudio  resources/profiles/BBL/filament/filaments_color_codes.json
             plus extra RFID variant ids seen on real tags (raw output of tools/build_bambu_catalog.py run on
             github.com/queengooborg/Bambu-Lab-RFID-Library).
  Others     Open Filament Database (MIT): github.com/OpenFilamentCollective/open-filament-database  data/<brand>/
  Extras     research/*.json — colours found on brand websites that the database lacks, and brands it doesn't
             have (e.g. 3D Fillies). Shape: {brand, materials:[{material, types:[{type, fullName, colors:[{name, hex,
             hexEstimated}]}]}]}

Usage
  python3 tools/build_catalog.py --bambu-codes filaments_color_codes.json --bambu-raw raw.json \
      --ofd open-filament-database/data --research research_dir --out src/catalog/catalog.json
"""
import argparse, glob, json, os, re
from collections import Counter

ap = argparse.ArgumentParser()
ap.add_argument("--bambu-codes", required=True)
ap.add_argument("--bambu-raw", required=True)
ap.add_argument("--ofd")
ap.add_argument("--research")
ap.add_argument("--out", required=True)
args = ap.parse_args()

HEX = re.compile(r"#[0-9A-F]{6}")
out = []

# ======================= Shop links (Open Filament Database purchase_links) =======================
from urllib.parse import urlparse, urlencode, parse_qsl, urlunparse
RESELLERS = {"3djake", "amazon", "amazon_de", "3deksperten", "beehive", "amolen_amazon"}


def shop_url(variant_dir):
    """Best link for one colour: the brand's own shop, 1 kg / 1.75 mm first."""
    try:
        sizes = json.load(open(os.path.join(variant_dir, "sizes.json")))
    except Exception:
        return None
    links = []
    for sz in sizes:
        pref = 0 if (sz.get("filament_weight") == 1000 and sz.get("diameter") == 1.75) else 1
        for l in sz.get("purchase_links") or []:
            if l.get("url", "").startswith("https://"):
                links.append((1 if l.get("store_id") in RESELLERS else 0, pref, l["url"]))
    return sorted(links)[0][2] if links else None


def ids_for(variant_dir):
    """Barcode numbers (EAN) and the brand's article number for one colour."""
    try:
        sizes = json.load(open(os.path.join(variant_dir, "sizes.json")))
    except Exception:
        return [], None
    eans = sorted({str(sz["ean"]).strip() for sz in sizes if sz.get("ean")})
    art = next((str(sz["article_number"]).strip() for sz in sizes if sz.get("article_number")), None)
    return eans, art


def product_page(url):
    """Same product page without a colour pre-selected (for colours that have no link of their own)."""
    u = urlparse(url)
    q = [(k, v) for k, v in parse_qsl(u.query) if k.lower() not in ("variant", "id", "color", "colour")]
    return urlunparse(u._replace(query=urlencode(q), fragment=""))


def brand_home(folder):
    try:
        w = json.load(open(os.path.join(args.ofd, folder, "brand.json"))).get("website")
        w = w[0] if isinstance(w, list) else w
        return w if w and w.startswith("http") else None
    except Exception:
        return None


bambu_links = {}
bambu_eans = {}
if args.ofd:
    for f in glob.glob(os.path.join(args.ofd, "bambu_lab", "*", "*", "filament.json")):
        line = json.load(open(f))["name"].strip()
        for vf in glob.glob(os.path.join(os.path.dirname(f), "*", "variant.json")):
            v = json.load(open(vf))
            u = shop_url(os.path.dirname(vf))
            key = re.sub(r"[^a-z0-9]", "", (v.get("name") or "").lower().replace("grey", "gray"))
            if u and v.get("name"):
                bambu_links[(line.lower(), key)] = u
                bambu_links.setdefault(("*", key, line.lower()), u)
            eans, _ = ids_for(os.path.dirname(vf))
            if eans and v.get("name"):
                bambu_eans[(line.lower(), key)] = eans

# ======================= Bambu Lab (official) =======================
GROUP_ORDER = ["PLA", "PETG", "ASA/ABS", "TPU", "PC", "PA/PET", "PPS", "Support"]
TYPE_ORDER = ["PLA Basic", "PLA Basic Gradient", "PLA Matte", "PLA Silk+", "PLA Tough+", "PLA Translucent", "PLA Pure",
              "PLA Palette", "PLA Lite", "PLA Silk", "PLA Silk Multi-Color", "PLA Galaxy", "PLA Sparkle", "PLA Metal",
              "PLA Marble", "PLA Glow", "PLA Wood", "PLA Dynamic", "PLA Tough", "PLA Aero", "PLA-CF", "PETG HF",
              "PETG Basic", "PETG Translucent", "PETG Matte", "PETG-CF", "ABS", "ASA", "ABS-GF", "ASA Aero", "ASA-CF",
              "TPU for AMS", "TPU 95A HF", "TPU 95A", "TPU 90A", "TPU 85A", "TPU 75A (2.85mm)", "PC", "PC FR", "PA6-CF",
              "PA6-GF", "PAHT-CF", "PPA-CF", "PET-CF", "PPS-CF", "Support for PLA/PETG", "Support for PLA",
              "Support for PA/PET", "Support for ABS", "PVA"]


def bambu_group(t):
    if t.startswith("PLA"): return "PLA"
    if t.startswith("PETG"): return "PETG"
    if t.startswith(("ABS", "ASA")): return "ASA/ABS"
    if t.startswith("TPU"): return "TPU"
    if t.startswith("PC"): return "PC"
    if t.startswith(("PA", "PPA", "PET-")): return "PA/PET"
    if t.startswith("PPS"): return "PPS"
    return "Support"


def bambu_label(full, group):
    if group in ("PLA", "PETG", "TPU") and full.startswith(group + " "):
        rest = full[len(group) + 1:]
        if rest and not rest[0].islower():
            return rest
    return full


official = json.load(open(args.bambu_codes))["data"]
raw = json.load(open(args.bambu_raw))
RAW_ALIASES = {"Blue Grey": "Blue Gray", "Translucent Clear": "Clear"}
RAW_MAT = {"PETG CF": "PETG-CF", "Support for PA-PET": "Support for PA/PET", "Support for PLA-PETG": "Support for PLA/PETG", "Support for PLA (New Version)": "Support for PLA", "Support for PLA/PETG": "Support for PLA/PETG", "Support for PA/PET": "Support for PA/PET"}
lib_variants = {}
for r in raw:
    mat = RAW_MAT.get(r["material"], r["material"])
    lib_variants.setdefault((mat, RAW_ALIASES.get(r["color"], r["color"]).lower()), set()).update(r["variants"])

btypes = {}
for x in official:
    t = x["fila_type"]
    # Bambu's store sells these as their own lines; the slicer list files them under the base type.
    if x["fila_color_type"] != "单色" and t in ("PLA Basic", "PLA Silk"):
        t = {"PLA Basic": "PLA Basic Gradient", "PLA Silk": "PLA Silk Multi-Color"}[t]
    name = x["fila_color_name"]["en"].strip()
    hexes = [h[:7].upper() for h in x["fila_color"]]
    short_id = x["fila_id"][2:] if x["fila_id"].startswith("GF") else x["fila_id"]
    variants = {f"{short_id}-{x['color_code']}"} | lib_variants.get((x["fila_type"], name.lower()), set()) | lib_variants.get((t, name.lower()), set())
    col = {"c": name, "h": hexes[0]}
    if len(hexes) > 1: col["h2"] = hexes[1]
    if x.get("fila_color_code"): col["code"] = x["fila_color_code"]
    col["v"] = sorted(variants)
    col["id"] = x["fila_id"]
    link = bambu_links.get((t.lower(), re.sub(r"[^a-z0-9]", "", name.lower().replace("grey", "gray")))) \
        or bambu_links.get((x["fila_type"].lower(), re.sub(r"[^a-z0-9]", "", name.lower().replace("grey", "gray"))))
    if link: col["u"] = link
    eans = bambu_eans.get((t.lower(), re.sub(r"[^a-z0-9]", "", name.lower().replace("grey", "gray")))) \
        or bambu_eans.get((x["fila_type"].lower(), re.sub(r"[^a-z0-9]", "", name.lower().replace("grey", "gray"))))
    if eans: col["e"] = eans
    g = bambu_group(t)
    e = btypes.setdefault(t, {"b": "Bambu Lab", "m": g, "t": bambu_label(t, g), "n": t, "colors": []})
    if not any(c["c"].lower() == name.lower() for c in e["colors"]):
        e["colors"].append(col)
# Older colours seen on real tags but no longer in Bambu's list: keep them so old spools are still recognised.
norm_c = lambda n: re.sub(r"[^a-z0-9]", "", n.lower().replace("grey", "gray"))
seen_ids = {}
for e in btypes.values():
    for c in e["colors"]:
        seen_ids.setdefault(e["n"], c["id"])
for r in raw:
    if not r["hex"] or not r["variants"]:
        continue
    t = RAW_MAT.get(r["material"], r["material"])
    name = RAW_ALIASES.get(r["color"], r["color"])
    e = btypes.get(t)
    if e is None:
        g = bambu_group(t)
        e = btypes[t] = {"b": "Bambu Lab", "m": g, "t": bambu_label(t, g), "n": t, "colors": []}
    if any(norm_c(c["c"]) == norm_c(name) for c in e["colors"]):
        continue
    col = {"c": name, "h": "#" + r["hex"].upper()}
    if r.get("hex2"): col["h2"] = "#" + r["hex2"].upper()
    if r.get("code"): col["code"] = r["code"]
    col["v"] = sorted(r["variants"])
    col["id"] = r["materialId"] or seen_ids.get(t, "")
    col["old"] = 1
    e["colors"].append(col)

for t in sorted(btypes, key=lambda t: (GROUP_ORDER.index(btypes[t]["m"]), TYPE_ORDER.index(t) if t in TYPE_ORDER else 999, t)):
    btypes[t]["colors"].sort(key=lambda c: c["c"])
    out.append(btypes[t])

# ======================= Other brands =======================
# Display name -> database folders (sub-brands merged) and a prefix for lines from sub-brand folders.
BRANDS = [
    ("Siddament", [("siddament", "")]),
    ("eSUN", [("esun_3d", "")]),
    ("Polymaker", [("polymaker", ""), ("panchroma", "Panchroma"), ("polylite", "PolyLite")]),
    ("Elegoo", [("elegoo", "")]),
    ("Sunlu", [("sunlu", "")]),
    ("Creality", [("creality", "")]),
    ("Anycubic", [("anycubic", "")]),
    ("3D Fillies", []),
    ("Jayo", [("jayo", "")]),
    ("Overture", [("overture", "")]),
    ("Prusament", [("prusament", "")]),
    ("Kingroon", [("kingroon", "")]),
    ("Flashforge", [("flashforge", "")]),
    ("Hatchbox", [("hatchbox", "")]),
    ("Protopasta", [("protopasta", "")]),
    ("Ziro", [("ziro_3d", "")]),
]
MATERIAL_GROUP = {"PA6": "Nylon", "PA11": "Nylon", "PA12": "Nylon", "PPA": "Nylon", "TPE": "TPU", "PVA": "Support"}
MATERIAL_ORDER = ["PLA", "PETG", "ABS", "ASA", "TPU", "PCTG", "PC", "Nylon", "PET", "CPE", "PVB", "PP", "PPS", "PEI",
                  "PEEK", "PCL", "HIPS", "Support", "Other"]
KEEP_FULL = {"CF", "GF", "HS", "LW", "ST", "FR", "+", "PRO"}


def guess_material(name):
    n = name.upper()
    for pat, m in [(r"PETG", "PETG"), (r"PCTG", "PCTG"), (r"PLA", "PLA"), (r"ASA", "ASA"), (r"ABS", "ABS"),
                   (r"TPU|TPE|\b\d{2}[AD]\b", "TPU"), (r"\bPC\b|PC-|^PCCF|^PC\s?CF", "PC"), (r"NYLON|\bPA\d*|PAHT|PPA", "Nylon"),
                   (r"PVA|SUPPORT|BVOH", "Support"), (r"\bPET\b|PET-", "PET"), (r"\bPP\b|PP-", "PP")]:
        if re.search(pat, n):
            return m
    return "Other"


def label_for(full, material):
    """'Matte PLA' under PLA -> 'Matte'; 'PLA' -> 'Standard'; keeps 'PLA+', 'PLA-CF'."""
    if full.lower() == material.lower():
        return "Standard"
    m = re.escape(material)
    rest = re.sub(rf"(^|[\s-]){m}($|[\s-])", " ", full, count=1, flags=re.I)
    rest = re.sub(r"\s+", " ", rest).strip(" -")
    if not rest or rest == full.strip():
        return full if rest else "Standard"
    if rest.upper() in KEEP_FULL or len(rest) <= 2:
        return full
    return rest


def tidy_line(name, brand, prefix):
    n = name.replace("™", "").replace("®", "").strip()
    n = re.sub(r"\s+V\d$", "", n)                     # Siddament "PLA V2" -> "PLA"
    for word in (brand, "ESUN", "eSUN", "Jayo", "Polymaker"):
        n = re.sub(rf"^{re.escape(word)}\s+", "", n, flags=re.I)
    if prefix and prefix.lower() not in n.lower():
        n = f"{prefix} {n}"
    return re.sub(r"\s+", " ", n).strip()


def line_key(name):
    return " ".join(sorted(re.sub(r"[^a-z0-9+]+", " ", name.lower()).split()))


def color_hexes(v):
    h = v.get("color_hex")
    hs = h if isinstance(h, list) else [h]
    hs = [x.upper() for x in hs if isinstance(x, str) and HEX.fullmatch(x.upper())]
    return hs


lines = {}  # (brand, material, key) -> {"names": Counter, "colors": {lower name: col}}
dropped = Counter()


def add_line(brand, material, name, cols):
    k = (brand, material, line_key(name))
    e = lines.setdefault(k, {"names": Counter(), "colors": {}})
    e["names"][name] += max(1, len(cols))
    for c in cols:
        have = e["colors"].setdefault(c["c"].lower(), c)
        for key in ("u", "e", "a"):  # V1/V2 duplicates: keep links and codes from whichever has them
            if key in c and key not in have:
                have[key] = c[key]


if args.ofd:
    for brand, folders in BRANDS:
        for folder, prefix in folders:
            for f in glob.glob(os.path.join(args.ofd, folder, "*", "*", "filament.json")):
                mat_dir = f.split(os.sep)[-3]
                d = json.load(open(f))
                cols = []
                for vf in sorted(glob.glob(os.path.join(os.path.dirname(f), "*", "variant.json"))):
                    v = json.load(open(vf))
                    if v.get("discontinued"):
                        dropped[brand] += 1
                        continue
                    hs = color_hexes(v)
                    if not v.get("name") or not hs:
                        continue
                    col = {"c": v["name"].strip(), "h": hs[0]}
                    if len(hs) > 1: col["h2"] = hs[1]
                    link = shop_url(os.path.dirname(vf))
                    if link: col["u"] = link
                    eans, art = ids_for(os.path.dirname(vf))
                    if eans: col["e"] = eans
                    if art: col["a"] = art
                    cols.append(col)
                if cols:
                    add_line(brand, MATERIAL_GROUP.get(mat_dir, mat_dir), tidy_line(d["name"], brand, prefix), cols)

# Website research: extra colours/lines, and brands the database doesn't have.
if args.research and os.path.isdir(args.research):
    for f in sorted(glob.glob(os.path.join(args.research, "*.json"))):
        d = json.load(open(f))
        brand = next((b for b, _ in BRANDS if b.lower() == d["brand"].lower()), d["brand"])
        for m in d.get("materials", []):
            for t in m.get("types", []):
                full = tidy_line(t.get("fullName") or t["type"], brand, "")
                material = MATERIAL_GROUP.get(m["material"], m["material"])
                if material not in MATERIAL_ORDER or material in ("Carbon Filled", "Glass Filled"):
                    material = guess_material(full)
                cols = []
                for c in t.get("colors", []):
                    if c.get("discontinued") or not c.get("name"): continue
                    h = (c.get("hex") or "").upper()
                    name = re.sub(r"\s+(PLA|PETG)?\s*V\d$", "", c["name"].strip())
                    col = {"c": name, "h": h if HEX.fullmatch(h) else "#888888"}
                    if c.get("hexEstimated") or not HEX.fullmatch(h): col["est"] = 1
                    cols.append(col)
                if cols:
                    # Attach to an existing line with the same name under any material, else create.
                    existing = next((k for k in lines if k[0] == brand and k[2] == line_key(full)), None)
                    add_line(brand, existing[1] if existing else material, full, cols)

brand_order = [b for b, _ in BRANDS]
for (brand, material, _), e in sorted(
    lines.items(),
    key=lambda kv: (
        brand_order.index(kv[0][0]) if kv[0][0] in brand_order else 99,
        kv[0][0],
        MATERIAL_ORDER.index(kv[0][1]) if kv[0][1] in MATERIAL_ORDER else 98,
        kv[0][1],
        0 if kv[0][2] == line_key(kv[0][1]) else 1,   # the plain line first
        -len(kv[1]["colors"]),
    ),
):
    full = e["names"].most_common(1)[0][0]
    cols = sorted(e["colors"].values(), key=lambda c: c["c"].lower())
    out.append({"b": brand, "m": material, "t": label_for(full, material), "n": full, "colors": cols})

# Line page = a colour's link without the colour selected; else the brand's website.
HOMES = {"Bambu Lab": "https://store.bambulab.com/collections/filament", "3D Fillies": "https://3dfillies.com/"}
if args.ofd:
    for brand, folders in BRANDS:
        if folders and brand not in HOMES:
            HOMES[brand] = brand_home(folders[0][0])
# 3D Fillies product pages (from the research sources; the database doesn't cover the brand).
FILLIES = {"PLA+": "https://3dfillies.com/plaplus-filament-175mm-1kg.html", "PLA+Silk": "https://3dfillies.com/plasilk-filament-175mm-1kg.html",
           "PLA Matte": "https://3dfillies.com/pla-matte-1-75mm.html", "PLA Chromatic": "https://3dfillies.com/chromatic-pla-1kg.html",
           "PLAsteel": "https://3dfillies.com/plasteel-filament-175mm-1kg", "PETG": "https://3dfillies.com/petg-filament-175mm-1kg.html",
           "ABS": "https://3dfillies.com/abs-filament-175mm-1kg.html", "Nylon": "https://3dfillies.com/nylon-1-75mm-1kg-black"}
# Shop search for colours without their own link: Shopify stores answer /search?q=…
SEARCH = {"3D Fillies": "https://3dfillies.com/catalogsearch/result/?q="}
for brand in {e["b"] for e in out}:
    origins = Counter(urlparse(c["u"]).scheme + "://" + urlparse(c["u"]).netloc for e in out if e["b"] == brand for c in e["colors"]
                      if c.get("u") and "/products/" in c["u"] and urlparse(c["u"]).netloc not in ("www.amazon.com", "www.amazon.co.uk", "www.3djake.com"))
    if origins and brand not in SEARCH:
        SEARCH[brand] = origins.most_common(1)[0][0] + "/search?q="
for e in out:
    first = next((c["u"] for c in e["colors"] if c.get("u")), None)
    lu = product_page(first) if first else (FILLIES.get(e["n"]) if e["b"] == "3D Fillies" else None) or HOMES.get(e["b"])
    if lu: e["lu"] = lu
    if SEARCH.get(e["b"]): e["sq"] = SEARCH[e["b"]]
print("shop search:", {b: v for b, v in sorted(SEARCH.items())})
linked = sum(1 for e in out for c in e["colors"] if c.get("u"))
print("barcodes:", sum(1 for e in out for c in e["colors"] if c.get("e")), "colours with EANs;",
      sum(1 for e in out for c in e["colors"] if c.get("a")), "with article numbers")
print(f"shop links: {linked} colours with their own page; {sum(1 for e in out if e.get('lu'))}/{len(out)} lines with a page")

json.dump(out, open(args.out, "w"), separators=(",", ":"), ensure_ascii=False)
per = Counter()
for e in out:
    per[e["b"]] += len(e["colors"])
print(f"{len(out)} lines, {sum(per.values())} colours")
for b, n in per.items():
    print(f"  {b}: {sum(1 for e in out if e['b'] == b)} lines, {n} colours")
if dropped:
    print("discontinued colours left out:", dict(dropped))
