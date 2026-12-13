# Review Desk plan pages: conventions

The plan of Review Desk as one static page with a menu: one menu item shows one page. Open
`site/index.html` in Chrome to read it. The same folder is what gets published as the artifact.

## Layout

- `site-src/pages/<id>.html`: the body of one page. `site-src/build.py` lists the pages and their
  menu labels in reading order.
- `site-src/diagrams.md`: every mermaid diagram, placed in a page with `<!--DIAGRAM:<name>-->`.
- `site-src/shell.html`: the frame of the page (styles, menu, page switching).
- `site/index.html`: built, never edited by hand.
- `site/img/`: the screenshots the pages show.
- `site/proto/index.html`: a copy of `docs/prototype/dist/index.html`, shown in a frame on the
  prototype page. Copy it again after the prototype is rebuilt.

## Build

```
python3 -I docs/artifact/site-src/build.py docs/artifact
```

The build stops when a diagram is unknown or never placed, and when the text holds a forbidden dash.

## Rules of the text

- The pages are Hungarian. They state what is true of the plan, not how it was discussed: no
  quoted words of the owner, no sentence that retells who said or asked what.
- The source of a statement is a short label (`kérted`, `döntötted`, `mértük`, `mi találtuk ki`,
  `ellenőrizetlen`).
- The skill text on the skill page is English and is the valid one. The Hungarian text under it
  is its translation for checking, and changes together with it.
