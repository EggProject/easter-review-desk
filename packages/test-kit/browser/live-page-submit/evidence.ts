import { suite as screen } from "../submissions/config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import type { BrowserContext, Page } from "@playwright/test"
import { captureEmulatedPage } from "./harness.ts"
import type { Panel } from "./panel.ts"

export const evidenceRoot = new URL("../../../../docs/evidence/", import.meta.url)

function dataUrl(picture: Buffer): string {
  return `data:image/png;base64,${picture.toString("base64")}`
}

interface PairShots {
  readonly page: Buffer
  readonly panel: Buffer
}

export async function pairShots(page: Page, panel: Panel): Promise<PairShots> {
  return {
    page: await captureEmulatedPage(page),
    panel: await panel.screenshot(),
  }
}

export async function composeEvidence(
  evidenceFolder: URL,
  context: BrowserContext,
  shots: PairShots,
  options: {
    readonly width: number
    readonly height: number
    readonly panelWidth: number
    readonly filename: string
  },
): Promise<void> {
  const composer = await context.newPage()
  try {
    await composer.setViewportSize({ width: options.width, height: options.height })
    await composer.setContent(
      "<style>html,body{margin:0;background:#dfe4ea;overflow:hidden}body{display:flex;align-items:flex-start}" +
        "img{display:block;height:auto}#panel{position:relative;overflow:hidden}</style>" +
        '<img id="page"><div id="panel"><img id="panel-image"></div>',
    )
    await composer.evaluate(
      ({ pageSource, panelSource, width, height, panelWidth }) => {
        const pageImage = document.querySelector<HTMLImageElement>("#page")
        const panelImage = document.querySelector<HTMLImageElement>("#panel-image")
        const panelBox = document.querySelector<HTMLDivElement>("#panel")
        if (!pageImage || !panelImage || !panelBox) throw new Error("evidence images missing")
        pageImage.src = pageSource
        panelImage.src = panelSource
        pageImage.style.width = `${String(width - panelWidth)}px`
        panelBox.style.width = `${String(panelWidth)}px`
        panelBox.style.height = `${String(height)}px`
        panelImage.style.width = `${String(panelWidth)}px`
      },
      {
        pageSource: dataUrl(shots.page),
        panelSource: dataUrl(shots.panel),
        width: options.width,
        height: options.height,
        panelWidth: options.panelWidth,
      },
    )
    await composer.evaluate(async () => {
      await Promise.all([...document.images].map(image => image.decode()))
      if (![...document.images].every(image => image.complete && image.naturalWidth > 0)) throw new Error("Incomplete image")
    })
    await mkdir(fileURLToPath(evidenceFolder), { recursive: true })
    await composer.screenshot({ path: fileURLToPath(new URL(options.filename, evidenceFolder)), animations: screen.animations })
  } finally {
    await composer.close()
  }
}

export async function savePageEvidence(evidenceFolder: URL, page: Page, filename: string): Promise<void> {
  await mkdir(fileURLToPath(evidenceFolder), { recursive: true })
  await page.screenshot({
    path: fileURLToPath(new URL(filename, evidenceFolder)),
    animations: screen.animations,
  })
}
