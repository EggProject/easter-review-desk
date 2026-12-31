import { measureBall } from "./flight/ball.ts"
import { buildFlight, type Flight } from "./flight/flight.ts"
import { playState } from "./flight/play-state.ts"
import { max, min, round } from "./geometry/math.ts"
import type { Vector } from "./geometry/space.ts"
import type { CrumpledSheet } from "./paper/crumpled-sheet.ts"
import { createRenderer } from "./renderer/renderer.ts"
import { BLEED, readScreen } from "./screen.ts"
import { releaseMs } from "./settings.ts"

// The canvas in front of the page, on which the crumple plays in the size of the screen.
export function createStage(root: HTMLElement, sheet: CrumpledSheet, print: HTMLCanvasElement, paperColor: Vector) {
  const canvas = document.createElement("canvas"), ball = measureBall(sheet.positions.subarray(-1.5 * sheet.points.length))
  canvas.ariaHidden = "true"
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;pointer-events:none"
  const layout = (): { flight: Flight, scale: number } => {
    const { width, height, ratio } = readScreen()
    canvas.width = round(width * ratio)
    canvas.height = round(height * ratio)
    // CSS pixels per world unit. After a resize the original sheet keeps covering the screen.
    const unit = max((width + 2 * BLEED) / sheet.width, (height + 2 * BLEED) / sheet.height)
    return { flight: buildFlight({ halfWidth: width / unit / 2, halfHeight: height / unit / 2 }, ball), scale: unit * ratio }
  }
  let { flight, scale } = layout(), shown = 0
  const renderer = createRenderer(canvas, sheet, print, paperColor, scale)
  const draw = (milliseconds: number) => {
    shown = milliseconds
    const state = playState(flight, ball, milliseconds), { shake } = state, side = min(innerWidth, innerHeight)
    canvas.style.transform = root.style.transform = shake
      ? `translate(${(shake.x * side).toFixed(2)}px,${(-shake.y * side).toFixed(2)}px) scale(${shake.scale.toFixed(5)})` : ""
    renderer.draw(state, scale)
  }
  const resize = () => {
    ({ flight, scale } = layout())
    draw(shown)
  }

  return {
    draw,
    duration: () => releaseMs + flight.duration,
    refreshPrint: renderer.refreshPrint,
    isLost: renderer.isLost,
    open() {
      document.body.append(canvas)
      addEventListener("resize", resize)
    },
    close() {
      removeEventListener("resize", resize)
      renderer.release()
      canvas.remove()
      root.style.transform = ""
    },
  }
}
export type Stage = ReturnType<typeof createStage>
