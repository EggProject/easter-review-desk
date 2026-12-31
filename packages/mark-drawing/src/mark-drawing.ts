import { isColor, palette } from "./palette.ts"

export function createMarkLayer(overlay: { zIndex: number; shadowMode: ShadowRootMode }) {
  const layer = document.createElement("desk-marks-layer")
  layer.style.cssText =
    `position:fixed;inset:0;pointer-events:none;z-index:${String(overlay.zIndex)}`
  const shadow = layer.attachShadow({ mode: overlay.shadowMode })
  document.documentElement.appendChild(layer)

  function box(
    rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
    selected: boolean,
    dashed: boolean,
    number?: number,
    color?: string
  ) {
    const tone = color && isColor(color) ? palette[color] : palette.blue
    const node = document.createElement("div")
    node.style.cssText = `position:fixed;box-sizing:border-box;left:${String(rect.left)}px;top:${String(rect.top)}px;width:${String(rect.width)}px;height:${String(rect.height)}px;border:${selected ? "3" : "2"}px ${dashed ? "dashed" : "solid"} ${tone.value};`
    if (number !== undefined) {
      const badge = document.createElement("span")
      badge.textContent = String(number)
      badge.style.cssText = `position:absolute;left:-2px;top:-2px;transform:translate(-50%,-50%);border-radius:50%;background:${tone.value};color:${tone.foreground};font: bold 12px sans-serif;min-width:20px;height:20px;display:grid;place-items:center`
      node.appendChild(badge)
    }
    shadow.appendChild(node)
  }

  return { layer, box, clear: () => { shadow.replaceChildren() } }
}
