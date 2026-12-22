import type { Locator } from "@playwright/test"

/** Swaps the sources of the shown pictures: a constructed fault the artwork check has to notice. */
export async function replaceArtwork(images: Locator, sources: readonly string[]) {
  await images.evaluateAll((nodes, sources) => {
    if (nodes.length !== sources.length) throw new Error("Missing artwork")
    nodes.forEach((node, index) => {
      const source = sources[index]
      if (!(node instanceof HTMLImageElement) || !source) throw new Error("Missing image source")
      node.src = source
    })
  }, sources)
}
