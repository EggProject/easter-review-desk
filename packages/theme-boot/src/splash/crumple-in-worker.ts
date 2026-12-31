import { isCrumpledSheet, type CrumpledSheet } from "./paper/crumpled-sheet.ts"

// Runs the script, which simulates when it has no document, in a worker of its own. The simulation takes seconds of
// processor time, which would stop the opening on the main thread. A change of `reduced` ends it at once.
export async function crumpleInWorker(script: string, aspect: number, reduced: MediaQueryList): Promise<CrumpledSheet> {
  const address = URL.createObjectURL(new Blob([script], { type: "text/javascript" }))
  let worker: Worker | undefined
  try {
    const running = worker = new Worker(address)
    const sheet = await new Promise<unknown>((resolve, reject) => {
      running.onmessage = ({ data }) => { resolve(data) }
      running.onerror = reduced.onchange = reject
      // Chrome has no attribute for this event.
      running.addEventListener("messageerror", reject)
      running.postMessage(aspect)
    })
    if (!isCrumpledSheet(sheet)) throw new TypeError()
    return sheet
  } finally {
    reduced.onchange = null
    worker?.terminate()
    URL.revokeObjectURL(address)
  }
}
