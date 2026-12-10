"""Builds the web fonts of the concept from the OFL sources (fontsource packages):
a static Fraunces display cut (weight 500, opsz 96, SOFT 60, WONK 0), Inter and JetBrains Mono
as shipped (variable, latin). Run: python3 fontbuild.py <fontsource node_modules> <out dir>"""
import os
import shutil
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

root, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)

src = f"{root}/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2"
font = TTFont(src)
print([(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in font["fvar"].axes])
static = instancer.instantiateVariableFont(font, {"opsz": 96, "SOFT": 60, "WONK": 0, "wght": 500})
static.flavor = "woff2"
static.save(f"{out}/fraunces-display-500-latin.woff2")

for pkg, name, target in [
    ("inter", "inter-latin-wght-normal.woff2", "inter-var-latin.woff2"),
    ("jetbrains-mono", "jetbrains-mono-latin-wght-normal.woff2", "jetbrains-mono-var-latin.woff2"),
]:
    shutil.copy(f"{root}/@fontsource-variable/{pkg}/files/{name}", f"{out}/{target}")

for name in sorted(os.listdir(out)):
    print(name, os.path.getsize(f"{out}/{name}"))
