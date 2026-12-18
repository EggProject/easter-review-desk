import { isDeepStrictEqual } from "node:util"
import { expect, type Page } from "@playwright/test"
interface StoredMarker {
  readonly n: number
  readonly author: "agent" | "user"
  readonly frameId?: string | undefined
  readonly note: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly color?: string | undefined
  readonly shape?: string | undefined
}

interface Stored {
  readonly frames: readonly { readonly id: string; readonly verdict?: string | undefined; readonly note?: string | undefined }[]
  readonly markers: readonly StoredMarker[]
}

export const badgeSelector = "h1 ~ div > [data-slot=\"badge\"]:nth-child(3)"

export type Pictures = readonly {
  readonly id: string
  readonly alt: string
  readonly width: number
  readonly height: number
  readonly svg: string
  readonly png: string
}[]

export function mismatches(expected: Readonly<Record<string, unknown>>, actual: Readonly<Record<string, unknown>>) {
  return Object.keys(expected).filter((key) => !isDeepStrictEqual(expected[key], actual[key]))
}

export async function readArtwork(page: Page) {
  return page.locator("img").evaluateAll((nodes) => Promise.all(nodes.map(async (node) => {
    if (!(node instanceof HTMLImageElement)) throw new Error("Expected an image")
    await node.decode()
    const response = await fetch(node.currentSrc)
    if (!response.ok) throw new Error("Missing batch image")
    const bytes = new Uint8Array(await response.arrayBuffer())
    const { x, y, width, height } = node.getBoundingClientRect()
    const { objectFit, objectPosition, width: cssWidth, height: cssHeight } = getComputedStyle(node)
    return {
      alt: node.alt, thumbnail: node.closest("button")?.getAttribute("aria-label") ?? null, width: node.naturalWidth, height: node.naturalHeight, data: bytes.toBase64(),
      layout: { x, y, width, height, objectFit, objectPosition, cssWidth, cssHeight },
    }
  })))
}

export type Artwork = Awaited<ReturnType<typeof readArtwork>>

export function identify(images: Artwork, pictures: Pictures, side: "svg" | "png") {
  return images.map(({ alt, thumbnail, width, height, data }) => {
    const match = pictures.find((picture) => data !== "" && picture[side] === data)
    if (!match) throw new Error(`Unmapped batch image ${alt}`)
    if (thumbnail === null ? alt !== match.alt : alt !== "" || thumbnail !== match.alt + " nagyítása") throw new Error(`Misplaced batch image ${alt} shows ${match.alt}`)
    if (width !== match.width || height !== match.height) throw new Error(`Wrong natural size of batch image ${match.id}`)
    return match.id
  })
}

export async function artworkIds(page: Page, pictures: Pictures, side: "svg" | "png") {
  return identify(await readArtwork(page), pictures, side)
}

export async function reflowBatch(page: Page, id: string, pictures: Pictures, issues: readonly { key: string; title: string }[]) {
  const before = await readArtwork(page)
  const sources = identify(before, pictures, "svg")
  await page.evaluate(({ badgeSelector, id, issues, uris }) => {
    const badges = document.querySelectorAll(badgeSelector)
    if (badges.length !== 1) throw new Error("Missing session badge")
    badges.forEach((element) => { element.textContent = id })
    for (const span of document.querySelectorAll('[data-sidebar="menu-button"] > span')) {
      const issue = issues.find(({ key, title }) => span.textContent === key + " " + title)
      if (issue) span.textContent = issue.key
    }
    const images = [...document.images]
    if (images.length !== uris.length) throw new Error("Missing batch artwork")
    images.forEach((image, index) => { image.src = uris[index] ?? "" })
  }, {
    badgeSelector, id, issues,
    uris: sources.map((source) => "data:image/png;base64," + (pictures.find((picture) => picture.id === source)?.png ?? "")),
  })
  const after = await readArtwork(page)
  expect(identify(after, pictures, "png")).toEqual(sources)
  expect(after.map(({ layout }) => layout)).toEqual(before.map(({ layout }) => layout))
}

export function storedFacts(review: Stored) {
  const pick = ({ n, author, frameId, note, x, y, w, h, color, shape }: StoredMarker) =>
    ({ n, author, frameId, note, x, y, w, h, color, shape })
  return {
    agent: review.markers.filter((marker) => marker.author === "agent").map(pick),
    user: review.markers.filter((marker) => marker.author === "user").map(pick),
    verdicts: Object.fromEntries(review.frames.filter((frame) => frame.verdict).map((frame) => [frame.id, [frame.verdict, frame.note]])),
  }
}
