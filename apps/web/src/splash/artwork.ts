import { round } from "./geometry/math.ts"
import type { Vector } from "./geometry/space.ts"
import { BLEED, type Screen } from "./screen.ts"

// The width of the drawing in its own units.
const WIDTH = 538

// The splash's own drawing, as the print of the sheet.
export function createArtwork(splash: HTMLElement, shadow: ShadowRoot) {
  const colorOf = (name: string) => getComputedStyle(splash).getPropertyValue(name).trim()
  const channelsOf = (name: string): Vector => {
    const color = colorOf(name), channel = (start: number) => parseInt(color.slice(start, start + 2), 16)
    return [channel(1), channel(3), channel(5)]
  }

  return {
    paperColor(): Vector {
      const [red, green, blue] = channelsOf("--brand-paper")
      return [red / 255, green / 255, blue / 255]
    },
    // At device resolution, with the resting gold line.
    async print({ width, height, ratio }: Screen) {
      const canvas = document.createElement("canvas"), context = canvas.getContext("2d"), frame = shadow.querySelector(".f")
      if (!context || !frame) throw new Error()
      canvas.width = round((width + 2 * BLEED) * ratio)
      canvas.height = round((height + 2 * BLEED) * ratio)
      context.fillStyle = colorOf("--brand-background")
      context.fillRect(0, 0, canvas.width, canvas.height)
      // The browser paints the artwork from a whole CSS pixel, with its exact size. Do the same.
      const box = frame.getBoundingClientRect(), x = (round(box.left) + BLEED) * ratio, y = (round(box.top) + BLEED) * ratio
      const parts = [...shadow.querySelectorAll("#r,#d,.m,.p")].map(part => part.outerHTML).join("").replace(/var\((.+?)\)/g, (_, name: string) => colorOf(name))
      const sizeOf = (width: number, height: number) => `width="${String(width)}" height="${String(height)}"`
      const placed = `<svg x="${String(x)}" y="${String(y)}" ${sizeOf(box.width * ratio, box.height * ratio)} viewBox="0 0 538 128">${parts}</svg>`
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${sizeOf(canvas.width, canvas.height)}>${placed}</svg>`)}`
      await image.decode()
      context.drawImage(image, 0, 0)
      const unit = box.width * ratio / WIDTH
      context.setTransform(unit, 0, 0, unit, x, y)
      return context
    },
    // Stops the gold line and gives the print the height and the color that it has right now, so the crumple can start in the
    // middle of its move and nothing jumps. Returns whether the print changed: between two moves it already shows the line.
    copyLine(context: CanvasRenderingContext2D) {
      const part = shadow.querySelector(".p"), line = part?.querySelector("rect")?.getBBox()
      if (!part || !line) return false
      part.getAnimations().find(animation => animation.effect?.getTiming().iterations === Infinity)?.pause()
      const { transform, filter } = getComputedStyle(part), share = new DOMMatrix(transform).d, gray = parseFloat(filter.slice(10)) || 0
      if (share === 1 && !gray) return false
      const { x, y, width, height } = line, middle = y + height / 2, [red, green, blue] = channelsOf("--brand-gold")
      context.fillStyle = colorOf("--brand-background")
      context.fillRect(x - 1, y - 1, width + 2, height + 2)
      const light = 0.2126 * red + 0.7152 * green + 0.0722 * blue
      const mixed = [red, green, blue].reduce((color, value) => color * 256 + round(value + (light - value) * gray), 1)
      context.fillStyle = "#" + mixed.toString(16).slice(1)
      context.beginPath()
      context.roundRect(x, middle - height * share / 2, width, height * share, { x: width / 2, y: width / 2 * share })
      context.fill()
      return true
    },
  }
}
