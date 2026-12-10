"""Builds the app's web fonts (src/fonts/) from their sources under the SIL Open Font License.

- fraunces-display-500-latin.woff2: one static cut of Fraunces for titles (weight 500, optical
  size 96, SOFT 60, WONK 0), instanced from the variable font with fontTools;
- inter-var-latin.woff2 and jetbrains-mono-var-latin.woff2: Inter and JetBrains Mono as
  shipped (variable weight, Latin subset).

The sources are the fontsource packages, which are not dependencies of the app; the generated
files are checked in. To build them again (see docs/design/README.md):

    cd "$(mktemp -d)"
    npm install --no-save @fontsource-variable/inter @fontsource-variable/fraunces \\
        @fontsource-variable/jetbrains-mono
    pip install fonttools brotli
    python3 <repo>/frontend/scripts/fontbuild.py node_modules <repo>/frontend/src/fonts
"""

import os
import shutil
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer


def main(modules: str, out: str) -> None:
    os.makedirs(out, exist_ok=True)

    source = f"{modules}/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2"
    font = TTFont(source)
    print([(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in font["fvar"].axes])
    display = instancer.instantiateVariableFont(
        font, {"opsz": 96, "SOFT": 60, "WONK": 0, "wght": 500}
    )
    display.flavor = "woff2"
    display.save(f"{out}/fraunces-display-500-latin.woff2")

    for package, name, target in [
        ("inter", "inter-latin-wght-normal.woff2", "inter-var-latin.woff2"),
        (
            "jetbrains-mono",
            "jetbrains-mono-latin-wght-normal.woff2",
            "jetbrains-mono-var-latin.woff2",
        ),
    ]:
        shutil.copy(f"{modules}/@fontsource-variable/{package}/files/{name}", f"{out}/{target}")

    for name in sorted(os.listdir(out)):
        print(name, os.path.getsize(f"{out}/{name}"))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python3 fontbuild.py <node_modules with the fontsource packages> <out dir>")
    main(sys.argv[1], sys.argv[2])
