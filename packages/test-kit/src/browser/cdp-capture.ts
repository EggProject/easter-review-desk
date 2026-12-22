interface CaptureTarget {
  evaluate(expression: string): Promise<unknown>
  screenshot(): Promise<Buffer>
}

// A CDP-attached extension panel cannot use Playwright's page screenshot options.
const prepareCapture = `(async () => {
  for (const element of document.querySelectorAll("input,textarea,[contenteditable]")) {
    element.style.setProperty("caret-color", "transparent", "important")
  }
  for (const animation of document.getAnimations()) {
    if (animation.effect?.getComputedTiming().endTime === Infinity) animation.cancel()
    else animation.finish()
  }
  await Promise.all([...document.images].map(image => image.decode()))
  await document.fonts.ready
})()`

export async function captureStable(target: CaptureTarget, attempts: number): Promise<Buffer> {
  if (!Number.isSafeInteger(attempts) || attempts < 2) throw new RangeError("At least two captures are required")
  await target.evaluate(prepareCapture)
  let previous = await target.screenshot()
  for (let index = 1; index < attempts; index++) {
    const next = await target.screenshot()
    if (next.equals(previous)) return next
    previous = next
  }
  throw new Error(`No consecutive CDP screenshots matched in ${String(attempts)} captures`)
}
