"""Turns the raw extraction (tools/build_bambu_catalog.py) into src/catalog/bambu.json.

Usage: python3 tools/build_bambu_catalog.py <Bambu-Lab-RFID-Library dir> raw.json
       python3 tools/finalize_bambu_catalog.py raw.json src/catalog/bambu.json
"""
import json, sys, re

RENAME = {"PETG CF": "PETG-CF", "Support for PA/PET": "Support for PA-PET",
          "Support for PLA/PETG": "Support for PLA-PETG", "Support for PLA (New Version)": "Support for PLA-PETG"}
# Same colour spelled two ways in the source library.
SAME = {("PLA Basic", "Blue Grey"): "Blue Gray", ("PETG Translucent", "Translucent Clear"): "Clear"}
DISPLAY = {"Support for PA-PET": "Support for PA/PET", "Support for PLA-PETG": "Support for PLA/PETG"}
# Rough order of how often people buy them, so menus show the common ones first.
ORDER = ["PLA Basic", "PLA Matte", "PETG HF", "PLA Silk+", "PLA Tough+", "PETG Basic", "PETG Translucent", "TPU for AMS",
         "ABS", "ASA", "PLA Lite", "PLA Basic Gradient", "PLA Silk Multi-Color", "PLA Translucent", "PLA Galaxy",
         "PLA Sparkle", "PLA Metal", "PLA Marble", "PLA Glow", "PLA Wood", "PLA-CF", "PETG-CF", "PETG Matte", "PLA Tough",
         "PLA Silk", "PLA Pure", "PLA Aero", "ASA Aero", "ASA-CF", "ABS-GF", "PA6-GF", "PAHT-CF", "PC", "PC FR",
         "Support for PLA-PETG", "Support for PA-PET", "Support for ABS", "PVA"]
NAME_HEX = {"black": "000000", "white": "FFFFFF", "gray": "8E9089", "grey": "8E9089", "dark gray": "545454",
            "light gray": "D1D3D5", "titan gray": "5F6367", "red": "C12E1F", "brick red": "9F332A", "blue": "0A2989",
            "indigo blue": "324585", "royal blue": "2842AD", "green": "00AE42", "pine green": "3C6E4A",
            "malachite green": "16B08E", "yellow": "F4EE2A", "orange": "FF6A13", "purple": "5E43B7",
            "violet purple": "583061", "brown": "9D432C", "cocoa brown": "6F5034", "beige": "F7E6DE", "mint": "A5DAB7",
            "nature": "F0EAD8", "natural": "F0EAD8"}

raw = json.load(open(sys.argv[1]))
merged = {}
for r in raw:
    mat = RENAME.get(r["material"], r["material"])
    color = SAME.get((mat, r["color"]), r["color"])
    k = (mat, color)
    e = merged.get(k)
    if not e:
        merged[k] = e = {"m": mat, "c": color, "h": None, "h2": None, "code": "", "v": [], "id": ""}
    e["h"] = e["h"] or r["hex"]
    e["h2"] = e["h2"] or r["hex2"]
    e["code"] = e["code"] or r["code"]
    e["v"] = sorted(set(e["v"]) | set(r["variants"]))
    e["id"] = e["id"] or r["materialId"]
ids = {}
for e in merged.values():
    if e["id"]:
        ids.setdefault(e["m"], e["id"])
for e in merged.values():
    e["id"] = e["id"] or ids.get(e["m"], "")
    if not e["h"]:
        e["h"] = NAME_HEX.get(e["c"].lower()) or next((x["h"] for x in merged.values() if x["c"] == e["c"] and x["h"]), "888888")
out = []
for e in sorted(merged.values(), key=lambda e: (ORDER.index(e["m"]) if e["m"] in ORDER else 99, e["m"], e["c"])):
    e["m"] = DISPLAY.get(e["m"], e["m"])
    e["h"] = "#" + e["h"].upper()
    if e["h2"]:
        e["h2"] = "#" + e["h2"].upper()
    else:
        del e["h2"]
    if not e["code"]:
        del e["code"]
    out.append(e)
json.dump(out, open(sys.argv[2], "w"), separators=(",", ":"))
print(len(out), "colours in", len({e["m"] for e in out}), "types")
