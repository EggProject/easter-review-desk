import { readFileSync } from "node:fs"
import { Schema } from "effect"

const bundle = Schema.Struct({
  entry: Schema.Literal("index.html"),
  files: Schema.Struct({
    "index.html": Schema.String,
    "style.css": Schema.String,
    "app.js": Schema.String,
  }),
})
const decode = Schema.decodeUnknownSync(Schema.Struct({
  reviews: Schema.Array(Schema.Struct({
    id: Schema.String,
    panes: Schema.optional(Schema.Array(Schema.Struct({ bundle }))),
    options: Schema.Array(Schema.Struct({ id: Schema.String, bundle: Schema.optional(bundle) })),
  })),
}))
const { reviews } = decode(JSON.parse(readFileSync(new URL("./prototype/snapshot.json", import.meta.url), "utf8")))
const variants = reviews.find((review) => review.id === "r-cart-layout-html")?.options
const layouts = {
  old: reviews.find((review) => review.id === "r-cart-old-new-html")?.panes?.[0]?.bundle,
  "summary-right": variants?.find((option) => option.id === "a")?.bundle,
  "summary-below": variants?.find((option) => option.id === "b")?.bundle,
  "summary-sticky": variants?.find((option) => option.id === "c")?.bundle,
}

export function cartBundle(layout: keyof typeof layouts) {
  const cart = layouts[layout]
  if (!cart?.files["index.html"].includes(`<body class="${layout}">`)) {
    throw new Error(`Missing cart layout: ${layout}`)
  }
  return cart
}
