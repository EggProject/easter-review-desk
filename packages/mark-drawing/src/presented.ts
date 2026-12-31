// An animation frame runs before its pixels reach the screen. Element Timing reports a new
// text after the frame that first paints it is presented. Chrome may never report a text in
// a part of a frame that is scrolled out of sight, so it goes where the reader has pressed.
export function afterPresentation(x: number, y: number, presented: () => void) {
  const signal = document.createElement("desk-marks-presented")
  signal.setAttribute("elementtiming", "desk-marks-presented")
  signal.setAttribute("aria-hidden", "true")
  function style(declarations: Record<string, string>) {
    for (const [property, value] of Object.entries(declarations)) signal.style.setProperty(property, value, "important")
  }
  // "all" keeps the page's styles off the text. The shadow keeps Chrome from skipping it as
  // fully transparent.
  style({
    all: "initial", position: "fixed", font: "1px/1 sans-serif", color: "transparent",
    "text-shadow": "0 0 transparent", "pointer-events": "none",
  })
  signal.textContent = "."
  const observer = new PerformanceObserver((list) => {
    if (!list.getEntries().some((entry) => "element" in entry && entry.element === signal)) return
    observer.disconnect()
    signal.remove()
    presented()
  })
  observer.observe({ type: "element" })
  document.documentElement.appendChild(signal)
  // A transformed or zoomed root moves and scales fixed boxes, so two known places are measured.
  function placed(left: number, top: number) {
    style({ left: `${String(left)}px`, top: `${String(top)}px` })
    return signal.getBoundingClientRect()
  }
  const zero = placed(0, 0)
  const hundred = placed(100, 100)
  placed((x - zero.left) * 100 / (hundred.left - zero.left), (y - zero.top) * 100 / (hundred.top - zero.top))
}
