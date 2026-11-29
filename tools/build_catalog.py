"""Builds src/catalog/catalog.json (Brand > Material > Type > Colour).

Sources:
  - Bambu Lab: Bambu Studio's official colour list (resources/profiles/BBL/filament/filaments_color_codes.json in
    github.com/bambulab/BambuStudio), plus extra RFID variant ids seen on real tags (raw output of
    tools/build_bambu_catalog.py run on github.com/queengooborg/Bambu-Lab-RFID-Library).
  - Other brands: research/<brand>.json files (see README) — optional; brands without a file fall back to
    src/catalog/brands.ts at runtime.

Usage: python3 tools/build_catalog.py <filaments_color_codes.json> <bambu_raw.json> <research_dir|-> src/catalog/catalog.json
"""
import json, os, re, sys

codes_file, raw_file, research_dir, out_file = sys.argv[1:5]

# ---------- Bambu Lab ----------
GROUP_ORDER = ["PLA", "PETG", "ASA/ABS", "TPU", "PC", "PA/PET", "PPS", "Support"]
TYPE_ORDER = ["PLA Basic", "PLA Basic Gradient", "PLA Matte", "PLA Silk+", "PLA Tough+", "PLA Translucent", "PLA Pure", "PLA Palette", "PLA Lite",
              "PLA Silk", "PLA Silk Multi-Color", "PLA Galaxy", "PLA Sparkle", "PLA Metal", "PLA Marble", "PLA Glow", "PLA Wood", "PLA Dynamic",
              "PLA Tough", "PLA Aero", "PLA-CF", "PETG HF", "PETG Basic", "PETG Translucent", "PETG Matte", "PETG-CF",
              "ABS", "ASA", "ABS-GF", "ASA Aero", "ASA-CF", "TPU for AMS", "TPU 95A HF", "TPU 95A", "TPU 90A", "TPU 85A",
              "TPU 75A (2.85mm)", "PC", "PC FR", "PA6-CF", "PA6-GF", "PAHT-CF", "PPA-CF", "PET-CF", "PPS-CF",
              "Support for PLA/PETG", "Support for PLA", "Support for PA/PET", "Support for ABS", "PVA"]

def bambu_group(t):
    if t.startswith("PLA"): return "PLA"
    if t.startswith("PETG"): return "PETG"
    if t.startswith(("ABS", "ASA")): return "ASA/ABS"
    if t.startswith("TPU"): return "TPU"
    if t.startswith("PC"): return "PC"
    if t.startswith(("PA", "PPA", "PET-")): return "PA/PET"
    if t.startswith("PPS"): return "PPS"
    return "Support"

def short_label(full, group):
    """'PLA Basic' under PLA -> 'Basic'; keeps full names where stripping would read badly."""
    if group in ("PLA", "PETG", "TPU") and full.startswith(group + " "):
        rest = full[len(group) + 1:]
        if rest and not rest[0].islower():
            return rest
    return full

official = json.load(open(codes_file))["data"]
raw = json.load(open(raw_file))
RAW_ALIASES = {"Blue Grey": "Blue Gray", "Translucent Clear": "Clear"}
lib_variants = {}
for r in raw:
    mat = {"PETG CF": "PETG-CF", "Support for PA-PET": "Support for PA/PET", "Support for PLA-PETG": "Support for PLA/PETG"}.get(r["material"], r["material"])
    lib_variants.setdefault((mat, RAW_ALIASES.get(r["color"], r["color"]).lower()), set()).update(r["variants"])

types = {}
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
    entry = types.setdefault(t, {"b": "Bambu Lab", "m": bambu_group(t), "t": short_label(t, bambu_group(t)), "n": t, "colors": []})
    if not any(c["c"].lower() == name.lower() for c in entry["colors"]):
        entry["colors"].append(col)

out = []
for t in sorted(types, key=lambda t: (GROUP_ORDER.index(types[t]["m"]), TYPE_ORDER.index(t) if t in TYPE_ORDER else 999, t)):
    e = types[t]
    e["colors"].sort(key=lambda c: c["c"])
    out.append(e)

# ---------- researched brands ----------
if research_dir != "-" and os.path.isdir(research_dir):
    for f in sorted(os.listdir(research_dir)):
        if not f.endswith(".json"): continue
        d = json.load(open(os.path.join(research_dir, f)))
        for m in d.get("materials", []):
            for t in m.get("types", []):
                cols, seen = [], set()
                for c in t.get("colors", []):
                    n = c["name"].strip()
                    if not n or n.lower() in seen: continue
                    seen.add(n.lower())
                    h = (c.get("hex") or "#888888").upper()
                    if not re.fullmatch(r"#[0-9A-F]{6}", h): h = "#888888"
                    col = {"c": n, "h": h}
                    if c.get("hex2") and re.fullmatch(r"#[0-9A-Fa-f]{6}", c["hex2"]): col["h2"] = c["hex2"].upper()
                    if c.get("hexEstimated"): col["est"] = 1
                    cols.append(col)
                if cols:
                    out.append({"b": d["brand"], "m": m["material"], "t": t["type"], "n": t.get("fullName") or t["type"], "colors": cols})

json.dump(out, open(out_file, "w"), separators=(",", ":"), ensure_ascii=False)
from collections import Counter
print(len(out), "types;", sum(len(e["colors"]) for e in out), "colours;", dict(Counter(e["b"] for e in out)))
