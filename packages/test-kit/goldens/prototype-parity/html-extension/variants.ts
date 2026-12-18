// html-valtozatok.png: issue lines 470 and 510. The prototype's three cart layouts, each a mockup card with its own frame.
export const variantsScene = {
  filename: "html-valtozatok.png",
  key: "r-cart-layout-html",
  session: "s-w22",
  sessionName: "munkás 22",
  recommended: 0,
  // The body class each option's bundle sets (docs/prototype/src/lib/sample-data.ts, buildCartLayoutHtml).
  layouts: ["summary-right", "summary-below", "summary-sticky"],
  // Measured on the prototype: the session label glyphs that the checking prototype swaps for the session ID.
  rectangles: [{ x: 1081, y: 218, width: 124, height: 17 }],
} as const

export const dialogWidths = [390, 768, 1280] as const
