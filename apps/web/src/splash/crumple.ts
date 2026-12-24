import { createArtwork } from "./artwork.ts"
import { crumpleInWorker } from "./crumple-in-worker.ts"
import { abs } from "./geometry/math.ts"
import type { CrumpledSheet } from "./paper/crumpled-sheet.ts"
import { BLEED, readScreen } from "./screen.ts"
import { createStage, type Stage } from "./stage.ts"

const nextFrame = () => new Promise<number>(resolve => { requestAnimationFrame(resolve) })

// Prepares the crumple while the application loads, so the ready signal only has to show the first frame.
// script: the text of the script that simulates when it runs in a worker.
export function createCrumple(splash: HTMLElement, shadow: ShadowRoot, root: HTMLElement, script: string) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)"), artwork = createArtwork(splash, shadow)
  let crumpled: { sheet: CrumpledSheet, shape: number } | undefined
  let prepared: { stage: Stage, print: CanvasRenderingContext2D, screen: string } | undefined
  const screenNow = () => Object.values(readScreen()).join()
  const release = () => {
    prepared?.stage.close()
    prepared = undefined
  }
  // Without the crumple the splash fades.
  const giveUp = (error: unknown) => {
    console.warn("The splash fades instead of crumpling.", error)
    release()
  }
  const prepare = async () => {
    if (reduced.matches || !("WebGL2RenderingContext" in window)) return
    try {
      while (!crumpled || abs(innerWidth / innerHeight / crumpled.shape - 1) > 0.01) {
        const { width, height } = readScreen()
        crumpled = { sheet: await crumpleInWorker(script, (width + 2 * BLEED) / (height + 2 * BLEED), reduced), shape: width / height }
      }
      const screen = screenNow(), print = await artwork.print(readScreen())
      // A canvas never gets a second context, so every preparation has its own.
      const stage = createStage(root, crumpled.sheet, print.canvas, artwork.paperColor())
      prepared = { stage, print, screen }
      stage.draw(0)
    } catch (error) { giveUp(error) }
  }
  const ready = prepare()

  return {
    release,
    // Shows the first frame above the splash. False when only the fade is possible.
    async takeOver() {
      await ready
      while (prepared && prepared.screen !== screenNow()) {
        release()
        await prepare()
      }
      if (reduced.matches) release()
      if (!prepared) return false
      try {
        const { stage, print } = prepared
        if (artwork.copyLine(print)) stage.refreshPrint()
        stage.draw(0)
        stage.open()
        return true
      } catch (error) {
        giveUp(error)
        return false
      }
    },
    async play() {
      if (!prepared) return
      const { stage } = prepared, start = await nextFrame()
      for (let frame = 0; !stage.isLost() && !reduced.matches; frame++) {
        const time = await nextFrame() - start
        if (time >= stage.duration()) return
        stage.draw(time)
        // By now the sheet is surely on the screen, so the splash underneath can go.
        if (frame === 1) splash.style.display = "none"
      }
    },
  }
}
export type Crumple = ReturnType<typeof createCrumple>
