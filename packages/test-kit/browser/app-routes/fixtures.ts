import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { file, type UploadFile } from "@easter-review-desk/test-fixtures/browser/app-routes/api"

const serverFolder = fileURLToPath(new URL("../../../../apps/server", import.meta.url))
const mediaFolder = new URL("../../fixtures/prototype/media/", import.meta.url)
const encoder = new TextEncoder()
const pictureCache = new Map<string, Promise<Uint8Array>>()
const decodeBase64List = Schema.decodeUnknownSync(Schema.Array(Schema.String))

export const acceptOption = {
  id: "ok",
  label: "Rendben van",
  description: "Elfogadjuk ebben a formában.",
  recommended: true,
} as const

export function png(width: number, color: number): Promise<Uint8Array> {
  const key = `${String(width)}:${String(color)}`
  const cached = pictureCache.get(key)
  if (cached !== undefined) return cached
  const script = `
import sharp from "sharp"
const specs = JSON.parse(process.env.PICTURES)
const output = []
for (const { width, color } of specs) {
  const height = Math.max(24, Math.round(width * 0.6))
  output.push((await sharp({
    create: { width, height, channels: 3, background: { r: color, g: 90, b: 140 } },
  }).png().toBuffer()).toString("base64"))
}
console.log(JSON.stringify(output))
`
  const promise = Promise.resolve().then(() => {
    const output = execFileSync("bun", ["-e", script], {
      cwd: serverFolder,
      env: { ...process.env, PICTURES: JSON.stringify([{ width, color }]) },
      encoding: "utf8",
    })
    const [encoded] = decodeBase64List(JSON.parse(output.trim()))
    if (encoded === undefined) throw new Error("no PNG bytes were generated")
    return new Uint8Array(Buffer.from(encoded, "base64"))
  })
  pictureCache.set(key, promise)
  return promise
}

async function videoBytes(): Promise<Uint8Array> {
  return new Uint8Array(await readFile(new URL("recording.mp4", mediaFolder)))
}

function page(label: string, button: string): string {
  return `<!doctype html>
<html lang="hu"><meta charset="utf-8"><title>${label}</title>
<body><h1>${label}</h1><button id="action" type="button">${button}</button><p id="count">0</p>
<script>let n = 0; const button = document.getElementById("action"); button.addEventListener("click", () => { n += 1; document.getElementById("count").textContent = String(n) }); document.body.setAttribute("data-action-ready", "true")</script>
</body></html>`
}

export interface FixtureItem {
  readonly meta: UploadMeta
  readonly files: readonly UploadFile[]
}

export function textItem(options: {
  readonly title: string
  readonly question: string
  readonly sessionId?: string
  readonly issueKey?: string
  readonly before?: { readonly label: string; readonly text: string }
  readonly after?: { readonly label: string; readonly text: string }
  readonly choices?: UploadMeta["options"]
  readonly reviewId?: string
}): FixtureItem {
  return {
    meta: {
      sessionId: options.sessionId ?? "s-route-a",
      title: options.title,
      question: options.question,
      kind: "text",
      issueKey: options.issueKey ?? "ROUTE-1",
      page: "Terméklap",
      tags: ["szoveg"],
      before: options.before ?? { label: "Előtte", text: "A régi tájékoztató szövege." },
      after: options.after ?? { label: "Utána", text: "Az új tájékoztató szövege." },
      ...(options.choices === undefined ? {} : { options: options.choices }),
      ...(options.reviewId === undefined ? {} : { reviewId: options.reviewId }),
    },
    files: [],
  }
}

export async function pairItem(options: {
  readonly title: string
  readonly question: string
  readonly kind?: "before-after" | "spec-vs-result" | "reference-vs-ours"
  readonly labels?: readonly [string, string]
  readonly colors?: readonly [number, number]
  readonly sessionId?: string
  readonly issueKey?: string
  readonly reviewId?: string
  readonly choices?: UploadMeta["options"]
}): Promise<FixtureItem> {
  const [firstColor, secondColor] = options.colors ?? [10, 20]
  const oldBytes = await png(390, firstColor)
  const newBytes = await png(390, secondColor)
  const [beforeLabel, afterLabel] = options.labels ?? ["Előtte", "Utána"]
  return {
    meta: {
      sessionId: options.sessionId ?? "s-route-a",
      title: options.title,
      question: options.question,
      kind: options.kind ?? "before-after",
      issueKey: options.issueKey ?? "ROUTE-2",
      page: "Terméklap",
      tags: ["keppar"],
      sides: [
        { id: "a", label: beforeLabel, images: [{ path: "elotte.png", width: 390, commit: "old-commit" }] },
        { id: "b", label: afterLabel, images: [{ path: "utana.png", width: 390, commit: "new-commit" }] },
      ],
      ...(options.choices === undefined ? {} : { options: options.choices }),
      ...(options.reviewId === undefined ? {} : { reviewId: options.reviewId }),
    },
    files: [
      file("elotte.png", oldBytes, "image/png"),
      file("utana.png", newBytes, "image/png"),
    ],
  }
}

export async function singleItem(options: {
  readonly title: string
  readonly question: string
  readonly color?: number
  readonly sessionId?: string
  readonly issueKey?: string
}): Promise<FixtureItem> {
  const bytes = await png(390, options.color ?? 70)
  return {
    meta: {
      sessionId: options.sessionId ?? "s-route-a",
      title: options.title,
      question: options.question,
      kind: "single",
      issueKey: options.issueKey ?? "ROUTE-3",
      page: "Kategóriamenü",
      tags: ["mobil"],
      sides: [{ id: "a", label: "Mostani állapot", images: [{ path: "mobil.png", width: 390, commit: "single-commit" }] }],
    },
    files: [file("mobil.png", bytes, "image/png")],
  }
}

async function variantsItem(options: {
  readonly title: string
  readonly question: string
  readonly reviewId?: string
}): Promise<FixtureItem> {
  const current = await png(390, 80)
  const first = await png(390, 90)
  const second = await png(390, 100)
  return {
    meta: {
      sessionId: "s-route-a",
      title: options.title,
      question: options.question,
      kind: "variants",
      issueKey: "ROUTE-4",
      page: "Körhinta",
      tags: ["valtozatok"],
      current: { path: "current.png", width: 390, commit: "variants-current" },
      options: [
        { id: "a", label: "Alsó nyilak", description: "A nyilak a kártyasor alatt állnak.", recommended: true, image: { path: "option-a.png", width: 390, commit: "variants-a" } },
        { id: "b", label: "Cím melletti nyilak", description: "A nyilak a cím mellett kapnak helyet.", recommended: false, image: { path: "option-b.png", width: 390, commit: "variants-b" } },
      ],
      ...(options.reviewId === undefined ? {} : { reviewId: options.reviewId }),
    },
    files: [
      file("current.png", current, "image/png"),
      file("option-a.png", first, "image/png"),
      file("option-b.png", second, "image/png"),
    ],
  }
}

async function videoItem(options: {
  readonly title: string
  readonly question: string
}): Promise<FixtureItem> {
  return {
    meta: {
      sessionId: "s-route-a",
      title: options.title,
      question: options.question,
      kind: "video",
      issueKey: "ROUTE-5",
      page: "Terméklista",
      tags: ["video"],
      src: "recording.mp4",
    },
    files: [file("recording.mp4", await videoBytes(), "video/mp4")],
  }
}

export async function batchItem(options: {
  readonly title: string
  readonly question: string
  readonly reviewId?: string
}): Promise<FixtureItem> {
  const first = await png(390, 110)
  const second = await png(390, 120)
  return {
    meta: {
      sessionId: "s-route-a",
      title: options.title,
      question: options.question,
      kind: "batch",
      issueKey: "ROUTE-6",
      page: "Admin oldalak",
      tags: ["sorozat"],
      frames: [
        { id: "frame-01", page: "Vezérlőpult", image: { path: "f1.png", width: 390, commit: "batch-1" } },
        { id: "frame-02", page: "Termékek", image: { path: "f2.png", width: 390, commit: "batch-2" } },
      ],
      ...(options.reviewId === undefined ? {} : { reviewId: options.reviewId }),
    },
    files: [file("f1.png", first, "image/png"), file("f2.png", second, "image/png")],
  }
}

function htmlItem(options: {
  readonly title: string
  readonly question: string
  readonly reviewId?: string
  readonly labels?: readonly [string, string]
  readonly contents?: readonly [string, string]
  readonly choices?: UploadMeta["options"]
}): FixtureItem {
  const [oldContent, newContent] = options.contents ?? [
    page("Rendelések régi", "Rendelés megnyitása"),
    page("Rendelések új", "Új rendelés"),
  ]
  const [oldLabel, newLabel] = options.labels ?? ["Régi", "Új"]
  return {
    meta: {
      sessionId: "s-route-a",
      title: options.title,
      question: options.question,
      kind: "html",
      issueKey: "ROUTE-7",
      page: "Rendelések",
      tags: ["html"],
      html: {
        flavor: "mockup",
        widths: [390, 1280],
        states: [
          { label: oldLabel, folder: "old", entry: "index.html" },
          { label: newLabel, folder: "new", entry: "index.html" },
        ],
      },
      ...(options.choices === undefined ? {} : { options: options.choices }),
      ...(options.reviewId === undefined ? {} : { reviewId: options.reviewId }),
    },
    files: [
      file("old/index.html", encoder.encode(oldContent), "text/html"),
      file("new/index.html", encoder.encode(newContent), "text/html"),
    ],
  }
}

export async function nineKindFixtures(): Promise<readonly {
  readonly name: string
  readonly title: string
  readonly question: string
  readonly kind: UploadMeta["kind"]
  readonly item: FixtureItem
}[]> {
  const items = [
    { name: "before-after", title: "Előtte és utána: terméklap", question: "Az új elrendezés megfelel?", kind: "before-after" as const, item: await pairItem({ title: "Előtte és utána: terméklap", question: "Az új elrendezés megfelel?", issueKey: "KIND-1", sessionId: "s-kind-1", choices: [acceptOption] }) },
    { name: "spec-vs-result", title: "Terv és megvalósítás: pénztár", question: "A terv és a megvalósítás egyezik?", kind: "spec-vs-result" as const, item: await pairItem({ title: "Terv és megvalósítás: pénztár", question: "A terv és a megvalósítás egyezik?", kind: "spec-vs-result", labels: ["Terv", "Megvalósítás"], colors: [30, 40], issueKey: "KIND-2", sessionId: "s-kind-2", choices: [acceptOption] }) },
    { name: "reference-vs-ours", title: "Referencia és a miénk: kosár", question: "Kövessük a referencia kosarat?", kind: "reference-vs-ours" as const, item: await pairItem({ title: "Referencia és a miénk: kosár", question: "Kövessük a referencia kosarat?", kind: "reference-vs-ours", labels: ["Referencia", "A miénk"], colors: [50, 60], issueKey: "KIND-3", sessionId: "s-kind-3", choices: [acceptOption] }) },
    { name: "single", title: "Egy kép: mobilmenü", question: "Megfelel a mobil kategóriamenü?", kind: "single" as const, item: await singleItem({ title: "Egy kép: mobilmenü", question: "Megfelel a mobil kategóriamenü?", color: 70, issueKey: "KIND-4", sessionId: "s-kind-4" }) },
    { name: "variants", title: "Változatok: lapozó nyíl", question: "Melyik lapozó elhelyezés jó?", kind: "variants" as const, item: await variantsItem({ title: "Változatok: lapozó nyíl", question: "Melyik lapozó elhelyezés jó?" }) },
    { name: "text", title: "Szöveg: szállítási díj", question: "A díjak szövege egyértelmű?", kind: "text" as const, item: textItem({ title: "Szöveg: szállítási díj", question: "A díjak szövege egyértelmű?", before: { label: "Előtte", text: "A szállítási díj 990 Ft." }, after: { label: "Utána", text: "A szállítási díj 1 290 Ft." }, issueKey: "KIND-5", sessionId: "s-kind-5", choices: [acceptOption] }) },
    { name: "video", title: "Videó: betöltési helyőrző", question: "Maradhat így a betöltés?", kind: "video" as const, item: await videoItem({ title: "Videó: betöltési helyőrző", question: "Maradhat így a betöltés?" }) },
    { name: "batch", title: "Sorozat: admin oldalak", question: "Rendben vannak az admin oldalak?", kind: "batch" as const, item: await batchItem({ title: "Sorozat: admin oldalak", question: "Rendben vannak az admin oldalak?" }) },
    { name: "html", title: "HTML: rendelések", question: "Így működjön az új kosárgomb?", kind: "html" as const, item: htmlItem({ title: "HTML: rendelések", question: "Így működjön az új kosárgomb?", choices: [acceptOption] }) },
  ]
  return items
}

export function archivePairItem(round: 1 | 2, reviewId?: string): Promise<FixtureItem> {
  const question = round === 1 ? "Elfogadod az első kör képpárját?" : "Az új képpár megfelelő?"
  return pairItem({
    title: "Archivált képpár",
    question,
    colors: round === 1 ? [200, 210] : [220, 230],
    issueKey: "ARCHIVE-1",
    sessionId: "s-archive",
    choices: [acceptOption],
    ...(reviewId === undefined ? {} : { reviewId }),
  })
}

export function archiveHtmlItem(round: 1 | 2, reviewId?: string): FixtureItem {
  const question = round === 1 ? "Elfogadod az első kör HTML oldalát?" : "Az új HTML oldal megfelelő?"
  const oldPage = page(`Első kör régi ${String(round)}`, "Első gomb")
  const newPage = page(`Első kör új ${String(round)}`, "Új gomb")
  return htmlItem({
    title: "Archivált HTML",
    question,
    contents: [oldPage, newPage],
    choices: [acceptOption],
    ...(reviewId === undefined ? {} : { reviewId }),
  })
}
