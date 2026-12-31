import { reviewsRoutes, uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"
import { member, withArchiveFolder } from "@easter-review-desk/test-fixtures/server/uploads/archive/fixtures"
import { writeZip } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
import { CART_VARIANTS, variantBundleFiles } from "../html-variants/samples.ts"
import { SAMPLE_SPECS } from "../html-viewer/samples.ts"

function anchorPage() {
  const entry = fileURLToPath(new URL("../../../mark-engine/test/html-anchor/serve.ts", import.meta.url))
  const result = Bun.spawnSync([process.execPath, entry, "--render"])
  if (!result.success) throw new Error(result.stderr.toString())
  return result.stdout
}

const reference = (name: string) => Bun.file(new URL(`../extension-capture/${name}`, import.meta.url))
const decodeUpload = Schema.decodeUnknownSync(Schema.Struct({ reviewId: Schema.String }))
const bundle = (folder: string, label: string) => ({ folder, label, entry: "index.html" })
const mark = (n: number, selector: string, note: string) => ({
  n, author: "agent", sideId: "a", width: 390, x: 0, y: 0, w: 1, h: 1,
  anchor: { selector, text: "" }, note,
})

async function upload(origin: string, title: string, fields: object, files: readonly { path: string; content: Uint8Array }[]) {
  const archive = await Effect.runPromise(withArchiveFolder(({ zip }) => Effect.gen(function* () {
    yield* writeZip(zip, files.map(({ path, content }) => member(path, Buffer.from(content))))
    return yield* Effect.promise(() => Bun.file(zip).arrayBuffer())
  })))
  const body = new FormData()
  body.set("meta", JSON.stringify({
    sessionId: "cart-review", title, question: "Átlátható a kosár?", issueKey: "KOSAR",
    page: "Kosár", tags: ["html"], ...fields,
  }))
  body.set("file", new Blob([archive], { type: "application/zip" }), "cart.zip")
  const response = await fetch(new URL(`${reviewsRoutes.upload}/`, origin), { method: "POST", headers: { [uploadHeader.name]: uploadHeader.value }, body })
  if (!response.ok) throw new Error(await response.text())
  return decodeUpload(await response.json()).reviewId
}

export async function uploadBundles(origin: string) {
  const [html, css, script] = await Promise.all([reference("index.html").text(), reference("style.css").text(), reference("app.js").bytes()])
  const pair = SAMPLE_SPECS.find((spec) => spec.reviewId === "r-cart-old-new-html")
  if (!pair) throw new Error("Missing two-state cart fixture")
  const widths = [390, 768, 1280]
  return {
    scroll: await upload(origin, "Kosár terméklistával", {
      kind: "html", html: { flavor: "prototype", widths, states: [bundle(".", "Kosár")] },
      markers: [
        { ...mark(1, "h1", "Lila agentjelölés"), color: "purple" },
        mark(2, "header", "Alapértelmezett agentjelölés"),
        { ...mark(3, "#row-mug", "Piros agentjelölés"), color: "red" },
        { ...mark(4, "#row-apron", "Zöld agentjelölés"), color: "green" },
        { ...mark(5, "#row-board", "Sárga agentjelölés"), color: "yellow" },
      ],
    }, [
      { path: "index.html", content: Buffer.from(html) },
      { path: "style.css", content: Buffer.from(css) },
      { path: "app.js", content: script },
    ]),
    pair: await upload(origin, pair.title, {
      kind: "html", html: { flavor: pair.flavor, widths: pair.widths,
        states: pair.panes.map(({ folder, label }) => bundle(folder, label)) },
    }, pair.panes.flatMap((pane) => pane.files)),
    anchors: await upload(origin, "Rögzített és ragadós sáv", {
      kind: "html", html: { flavor: "mockup", widths, states: [bundle(".", "Görgethető oldal")] },
    }, [{ path: "index.html", content: anchorPage() }]),
    variants: await upload(origin, "Kosár változatai", {
      kind: "variants",
      options: CART_VARIANTS.map(({ id, label, description, recommended }) => ({
        id, label, description, recommended, bundle: { flavor: "mockup", widths, states: [bundle(id, label)] },
      })),
    }, CART_VARIANTS.flatMap(variantBundleFiles)),
  }
}
