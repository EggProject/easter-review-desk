import { useEffect } from "react"

export function AppReady() {
  useEffect(() => {
    const splash = document.getElementById("splash")
    if (!splash) return
    // React may run effects before paint. Leave a frame for the committed screen to render.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => splash.dispatchEvent(new Event("app-ready")))
    })
    return () => { cancelAnimationFrame(frame) }
  }, [])
  return null
}
