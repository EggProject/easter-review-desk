# @easter-review-desk/ui-avatar

The shared avatar of the web application and the Chrome extension. It wraps
the headless `Avatar` of `effect/ui/kit`, keeps the picture loading, fallback
delay and fallback display, and gives the caller the decorated root, image and
fallback parts plus the static badge, group and group-count pieces of the
original component.

## Public entry

`@easter-review-desk/ui-avatar/avatar` exports:

- `Avatar`: call it with the parent's `h` and an options object with the kit
  `props` (`src`, `srcSet`, `sizes`, `crossOrigin`, `referrerPolicy`,
  `fallbackDelay`), `size` (`"default"`, `"sm"` or `"lg"`, defaulting to
  `"default"`), optional `class` on the root, optional `key` when several
  avatars share a parent, and a `view` callback.
- `AvatarParts`: the parts the `view` callback receives: `root`, `image`,
  `fallback` and `imageLoadingStatus`. `root` and `fallback` take an `h.span`
  builder; `image` takes an `h.img` builder and returns `undefined` until the
  picture loads. The parts carry `data-slot` values `avatar`, `avatar-image`
  and `avatar-fallback`, and the root carries `data-size`.
- `AvatarBadge`, `AvatarGroup` and `AvatarGroupCount`: stateless `h`-first view
  functions returning builders the caller chains and fills, with `data-slot`
  values `avatar-badge`, `avatar-group` and `avatar-group-count`.
- `AvatarSize` and `AvatarProps` schema and type exports.

```ts
Avatar(h, {
  props: { src: "/ada.png" },
  size: "lg",
  view: (avatar) =>
    avatar.root(h.span).children(
      avatar.image(h.img.attr("alt", "Ada Lovelace")),
      avatar.fallback(h.span)?.children("AL"),
      AvatarBadge(h).children("online")
    )
})
```

The caller supplies the alt text, initials, icons and every other label or
message-bearing child. The kit keeps the image request, loading status and
fallback delay; the stylesheet only gives the original avatar sizes, ring,
fallback, badge and group layout.

## Styles

`@easter-review-desk/ui-avatar/avatar.css` holds the scoped
`.review-desk-avatar*` rules with the active theme's CSS variables. It keeps
the default, small and large root sizes, the dark-mode overlay blend, the
fallback typography, the badge sizes per avatar size and the group overlap and
count sizing. The integrator loads it after the active theme; no TypeScript
file imports CSS.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`
and `HtmlLocator` on the real avatar. They cover every size, the fallback
content and its message, the hidden image while loading, the badge and the
group pieces. Run the focused test from this package with
`mise exec -- bun run test`.
