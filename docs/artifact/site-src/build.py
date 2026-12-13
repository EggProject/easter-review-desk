"""Assembles site/index.html from the page fragments. Usage: python3 -I build.py <root>"""
import html
import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1])
src = root / "site-src"
# (group, id, menu label) in reading order; each id has pages/<id>.html holding the section body.
PAGES = [
    ("Miért", "attekintes", "Áttekintés"),
    ("Miért", "meres", "Amit mértünk"),
    ("Miért", "kovetelmenyek", "Követelmények"),
    ("Mit", "user-storyk", "User storyk"),
    ("Mit", "prototipus", "Prototípus"),
    ("Mit", "kepernyok", "Képernyők"),
    ("Mit", "jelolesek", "Jelölések"),
    ("Mit", "rendezes", "Rendezés és keresés"),
    ("Hogyan", "architektura", "Architektúra"),
    ("Hogyan", "bovitmeny", "Bővítmény"),
    ("Hogyan", "eszkozok", "MCP eszközök"),
    ("Hogyan", "folyamatok", "Folyamatok"),
    ("Hogyan", "skill", "Vékony skill"),
    ("Háttér", "shadcn", "shadcn elemek"),
    ("Háttér", "elozmenyek", "Előzmények"),
    ("Háttér", "nyitott", "Nyitott döntések"),
    ("Háttér", "forrasok", "Források"),
]
nav, group = [], None
for g, pid, label in PAGES:
    if g != group:
        if group is not None:
            nav.append("</ol>")
        nav.append(f'<p class="grp">{g}</p><ol>')
        group = g
    nav.append(f'<li><a href="#{pid}">{label}</a></li>')
nav.append("</ol>")
sections = []
for i, (_, pid, label) in enumerate(PAGES):
    body = (src / "pages" / f"{pid}.html").read_text(encoding="utf-8").strip()
    prev_link = f'<a href="#{PAGES[i-1][1]}">← {PAGES[i-1][2]}</a>' if i else "<span></span>"
    next_link = f'<a href="#{PAGES[i+1][1]}">{PAGES[i+1][2]} →</a>' if i + 1 < len(PAGES) else "<span></span>"
    sections.append(f'<section id="{pid}">\n{body}\n<div class="pager">{prev_link}{next_link}</div>\n</section>')
shell = (src / "shell.html").read_text(encoding="utf-8")
out = shell.replace("<!--NAV-->", "\n".join(nav)).replace("<!--SECTIONS-->", "\n".join(sections))
# Diagrams live in diagrams.md so the mermaid linter checks the same text that gets published.
diagrams = dict(re.findall(r"^## (\S+)\n+```mermaid\n(.*?)```", (src / "diagrams.md").read_text(encoding="utf-8"), re.S | re.M))
def diagram(match):
    name = match.group(1)
    if name not in diagrams:
        sys.exit(f"unknown diagram {name}")
    used.add(name)
    return f'<div class="diagram"><pre class="mermaid">{html.escape(diagrams[name].strip(), quote=False)}</pre></div>'
used = set()
out = re.sub(r"<!--DIAGRAM:([\w-]+)-->", diagram, out)
unused = sorted(set(diagrams) - used)
if unused:
    sys.exit(f"diagrams never placed: {unused}")
bad = re.findall(r"[—]| – ", out)
if bad:
    sys.exit(f"forbidden dash found {len(bad)} times")
(root / "site" / "index.html").write_text(out, encoding="utf-8")
print(len(PAGES), "pages,", len(out), "bytes")
