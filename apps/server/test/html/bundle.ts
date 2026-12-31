import { Effect } from "effect"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"

export const title = "Sample order review"
export const question = "Does the cart show the fabric swatch?"
export const styles = `
  * { box-sizing: border-box }
  body { margin: 0; background: #f3f4f6; color: #222; font: 1rem/1.5 system-ui, sans-serif }
  header { padding: .75rem 4vw; background: #0d9488; color: white; font-size: 1.375rem; font-weight: 700 }
  main { max-width: 76rem; margin-inline: auto; padding: 1rem 4vw 2rem }
  .cart { display: grid; grid-template-columns: 2fr 1fr; gap: .75rem }
  .card { padding: 1rem; border-radius: .75rem; background: white }
  h1, h2 { margin: 0 0 .75rem }
  img { display: block; width: min(100%, 390px); height: 96px; object-fit: cover; border-radius: .5rem }
  button { border: 0; border-radius: .5rem; padding: .5rem .75rem; background: #e6eee8; cursor: pointer }
`

export const script = `
  const quantity = document.querySelector("[data-quantity]");
  document.querySelector("button")?.addEventListener("click", () => {
    quantity.textContent = String(Number(quantity.textContent) + 1);
  });
`

const startProbe = `
  const first = document.documentElement.dataset;
  first.annotationLayers = String(document.querySelectorAll("desk-marks-layer").length);
  first.bootstrapElements = String(document.querySelectorAll("script[data-desk-frame]").length);
  first.visibleSignalSources = JSON.stringify([location.href, document.documentElement.outerHTML,
    Object.keys(window), Object.getOwnPropertyNames(window)
      .map((key) => Object.getOwnPropertyDescriptor(window, key)?.value)
      .filter((value) => typeof value === "string")]);
`

const isolationProbe = (deskOrigin: string, reviewId: string) => `
  (async () => {
    const desk = ${JSON.stringify(deskOrigin)};
    const id = ${JSON.stringify(reviewId)};
    const bytes = await fetch(desk + "/fixture/state/" + id)
      .then((response) => response.text()).catch(() => "");
    const action = desk + "/api/reviews/" + id + "/decisions";
    const body = JSON.stringify({ outcome: "accepted-with-changes", note: "Isolation fixture" });
    const simple = await fetch(action, { method: "POST", mode: "no-cors", body });
    const json = await fetch(action, { method: "POST", headers: { "content-type": "application/json" }, body })
      .then((response) => response.ok).catch(() => false);
    Object.assign(document.documentElement.dataset, {
      readableBytes: String(bytes.length), simpleResponse: simple.type, simpleAccepted: String(simple.ok),
      jsonAccepted: String(json), documentOrigin: self.origin,
    });
  })();
`

export const entryPage = (probe = "") => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Cart</title>
<script>${startProbe}</script><link rel="stylesheet" href="style.css"></head>
<body><header>Storefront</header><main><h1>Cart</h1><div class="cart">
<section class="card"><h2>Linen apron</h2><img src="assets/fabric.png" alt="Fabric swatch">
<p>Quantity <span data-quantity>1</span></p><button type="button">Add one</button></section>
<section class="card"><h2>Order summary</h2><a href="details/second.html">Delivery details</a></section>
</div></main><script src="app.js"></script><script>${probe}</script></body></html>`

export const quotedSystemPage = `<!doctype html SYSTEM "x><script>
  const earlyLayers = document.querySelectorAll("desk-marks-layer").length;
  const earlyBootstraps = document.querySelectorAll("script[data-desk-frame]").length;
  document.documentElement.dataset.earlyLayers = String(earlyLayers);
  document.documentElement.dataset.earlyBootstraps = String(earlyBootstraps);
  window.early = 1;
</script>">
<html lang="en"><head><meta charset="utf-8"><title>Quoted system</title></head>
<body><h1>Quoted system</h1></body></html>`

export const bogusCommentPage = `<?xml version="1.0"?>
<!x>
</1>
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Bogus comment</title></head>
<body><h1>Bogus comment</h1></body></html>`

export const secondPagePreamble = "<!-- <html> -->\n<!doctype html>"
export const secondPage = `${secondPagePreamble}
<html lang="en"><head><meta charset="utf-8"><title>Delivery details</title>
<script>${startProbe}</script><link rel="stylesheet" href="../style.css"></head>
<body><header>Storefront</header><main><h1>Delivery details</h1>
<section class="card"><p>Standard delivery · 2 business days</p><a href="../index.html">Back to cart</a></section>
</main></body></html>`

export const uploadBundle = Effect.fnUntraced(function* (
  folder: string, desk: string, options: { cookie?: string; reviewId?: string; probeReviewId?: string } = {},
) {
  const { reviewId, probeReviewId } = options
  const image = yield* picture(390, 24)
  const html = entryPage(probeReviewId === undefined ? "" : isolationProbe(desk, probeReviewId))
  const zip = yield* zipFile(folder, [
    member("index.html", Buffer.from(html)),
    member("details/second.html", Buffer.from(secondPage)),
    member("details/quoted-system.html", Buffer.from(quotedSystemPage)),
    member("details/bogus-comment.html", Buffer.from(bogusCommentPage)),
    member("style.css", Buffer.from(styles)),
    member("app.js", Buffer.from(script)),
    member("assets/fabric.png", image),
    member("assets/order notes.txt", Buffer.from("Ready to ship.")),
  ])
  const request = (path: string, init?: RequestInit) => Effect.promise(() => {
    const headers = new Headers(init?.headers)
    if (options.cookie) headers.set("cookie", options.cookie)
    return fetch(new URL(path, desk), { ...init, headers })
  })
  const uploadMeta = {
    ...base, title, question, ...(reviewId === undefined ? {} : { reviewId }), kind: "html",
    html: { flavor: "mockup", widths: [390, 1280], states: [{ label: "Cart", folder: ".", entry: "index.html" }] },
  }
  return { ...yield* upload(request, form(uploadMeta, ["cart.zip", zip]), "HTML fixture upload"), html, image }
})
