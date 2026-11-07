#!/usr/bin/env python3
"""Bundle BLACKTOP BRAWL into one self-contained HTML file.

  python3 tools/bundle.py dist/blacktop-brawl.html            # Three.js inlined (works offline)
  python3 tools/bundle.py out.html --cdn                       # Three.js from jsDelivr instead
  python3 tools/bundle.py out.html --cdn --fragment            # no <html>/<head>/<body> wrapper
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.159.0/build/three.min.js"


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    out, cdn, fragment = Path(args[0]), "--cdn" in sys.argv, "--fragment" in sys.argv
    html = (ROOT / "index.html").read_text()
    css = (ROOT / "css/style.css").read_text()
    head = re.search(r"<head>(.*)</head>", html, re.S).group(1)
    body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
    scripts = re.findall(r'<script src="([^"]+)"></script>', body)
    body = re.sub(r'\s*<script src="[^"]+"></script>', "", body)
    head = head.replace('<link rel="stylesheet" href="css/style.css">', "<style>\n" + css + "\n</style>")
    js_parts = []
    lib = ""
    for src in scripts:
        code = (ROOT / src).read_text()
        if src.endswith("three.min.js"):
            lib = f'<script src="{THREE_CDN}"></script>' if cdn else "<script>\n" + code.replace("</script", "<\\/script") + "\n</script>"
        else:
            js_parts.append(f"/* ---- {src} ---- */\n" + code.replace("</script", "<\\/script"))
    game = "<script>\n" + "\n".join(js_parts) + "\n</script>"
    if fragment:
        # title first so hosts that scan the top of the file find it
        title = re.search(r"<title>.*?</title>", head).group(0)
        head = title + "\n" + head.replace(title, "")
        head = re.sub(r'\s*<meta charset="utf-8">', "", head)
        doc = head.strip() + "\n" + body.strip() + "\n" + lib + "\n" + game + "\n"
    else:
        doc = f'<!DOCTYPE html>\n<html lang="en">\n<head>{head}</head>\n<body>{body}\n{lib}\n{game}\n</body>\n</html>\n'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc)
    print(f"wrote {out} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
