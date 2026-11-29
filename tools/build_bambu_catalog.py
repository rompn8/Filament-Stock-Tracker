import json, os, re, sys, collections, glob
root = sys.argv[1]
# filament codes from README tables
codes = {}
mat = None
for line in open(os.path.join(root, "README.md"), encoding="utf-8"):
    m = re.match(r"^#### \[(.+?)\]", line)
    if m: mat = m.group(1); continue
    m = re.match(r"^\|\s*\[(.+?)\]\(.*?\)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|", line)
    if m and mat: codes[(mat, m.group(1))] = (m.group(2), m.group(3))
    m2 = re.match(r"^\|\s*([^\[|][^|]*?)\s*\|\s*(\d{5})\s*\|\s*([^|]*?)\s*\|", line)
    if m2 and mat and not m: codes[(mat, m2.group(1))] = (m2.group(2), m2.group(3))
out = collections.OrderedDict()
for f in sorted(glob.glob(os.path.join(root, "*/*/*/*/*-dump.json"))):
    parts = f[len(root):].strip("/").split("/")
    cat, material, color = parts[0], parts[1], parts[2]
    try: b = json.load(open(f))["blocks"]
    except Exception: continue
    def blk(i): return bytes.fromhex(b.get(str(i), "00"*16).replace("?", "0"))
    variant = blk(1)[0:8].split(b"\0")[0].decode("ascii", "ignore").strip()
    matid = blk(1)[8:16].split(b"\0")[0].decode("ascii", "ignore").strip()
    ftype = blk(2).split(b"\0")[0].decode("ascii", "ignore").strip()
    dtype = blk(4).split(b"\0")[0].decode("ascii", "ignore").strip()
    rgba = blk(5)[0:4].hex().upper()
    b16 = blk(16)
    hex2 = b16[4:8][::-1].hex().upper() if b16[0:2] == b"\x02\x00" and int.from_bytes(b16[2:4], "little") == 2 else None
    key = (material, color)
    e = out.setdefault(key, {"category": cat, "material": material, "color": color, "variants": collections.Counter(), "materialIds": collections.Counter(), "types": collections.Counter(), "hex": collections.Counter(), "hex2": collections.Counter()})
    if variant: e["variants"][variant] += 1
    if matid: e["materialIds"][matid] += 1
    e["types"][(ftype, dtype)] += 1
    e["hex"][rgba[:6]] += 1
    if hex2: e["hex2"][hex2[:6]] += 1
res = []
for (material, color), e in out.items():
    code = codes.get((material, color), ("", ""))[0]
    res.append({
        "category": e["category"], "material": material, "color": color,
        "code": code if re.fullmatch(r"\d{5}", code or "") else "",
        "variants": sorted(e["variants"]), "materialId": e["materialIds"].most_common(1)[0][0] if e["materialIds"] else "",
        "tagType": e["types"].most_common(1)[0][0][0], "tagDetail": e["types"].most_common(1)[0][0][1],
        "hex": e["hex"].most_common(1)[0][0], "hex2": e["hex2"].most_common(1)[0][0] if e["hex2"] else None,
    })
# also include README rows with no dumps
have = {(r["material"], r["color"]) for r in res}
for (material, color), (code, var) in codes.items():
    if (material, color) not in have and re.fullmatch(r"\d{5}", code or ""):
        res.append({"category": "", "material": material, "color": color, "code": code, "variants": [v.strip() for v in var.split("/") if v.strip() and v.strip() not in ("?", "-")], "materialId": "", "tagType": "", "tagDetail": "", "hex": None, "hex2": None})
json.dump(res, open(sys.argv[2], "w"), indent=1)
print(len(res), "entries;", sum(1 for r in res if r["hex"] is None), "without hex")
