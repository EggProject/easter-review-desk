# @easter-review-desk/ui-archived-thumbnail

The archived picture preview of a decision shared by the web application and
the Chrome extension. It replaces the React `ArchivedThumbnail` and keeps the
picture's full-width rounded appearance. The component has no translations,
starts no network request, reports no error and has no Chrome dependency.

## Public entry

`@easter-review-desk/ui-archived-thumbnail/archived-thumbnail` exports:

- `ArchivedThumbnailSvg`: `{ source, url }`, both nonempty strings. The caller
  fetches the archived SVG bytes, creates an `image/svg+xml` object URL and
  supplies it together with the shot source it belongs to.
- `ArchivedThumbnailProps`: `{ shot, alt, svg? }`. `shot` is the domain
  `Shot`, `alt` is the caller's already translated screenshot label and `svg`
  is the optional object URL entry.
- `ArchivedThumbnail(h, props)`: an `h`-first view function. It returns an
  image builder or `undefined`.

A shot whose source does not end in `.svg` (compared without regard to case)
renders directly with the shot source. An SVG shot renders nothing until the
caller supplies an `svg` whose `source` equals the shot source; a URL prepared
for a different shot is ignored. The caller revokes a replaced object URL and
reports a failed fetch itself.

The image carries class `review-desk-archived-thumbnail`, `src` and `alt`.

## Styles

`@easter-review-desk/ui-archived-thumbnail/archived-thumbnail.css` holds the
scoped styles: block display, full width and the theme's medium corner radius.
The integrator loads it after the active theme; no TypeScript file imports
CSS. Selectors stay within the package's own class and use only active theme
variables.

## Usage

```ts
ArchivedThumbnail(h, {
  shot,
  alt: screenshotLabel(shot.width),
  svg: shot.src.toLowerCase().endsWith(".svg")
    ? preparedSvgFor(shot.src)
    : undefined
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator` and `TestHost` on the real component. They cover a
raster source, an SVG source without a URL, a stale URL for another source,
the current and replaced object URL, case-insensitive SVG detection and the
schema. Run the focused test from this package with
`mise exec -- bun run test`.
