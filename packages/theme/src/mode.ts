export const darkQuery = "(prefers-color-scheme: dark)"

// The extension can open before it has a preference. Keep a fixed boot mode
// in that case, even if the operating system changes while the panel is open.
export function followSystemMode() {
  const root = document.documentElement
  if (root.dataset.systemMode === undefined) return
  const media = window.matchMedia(darkQuery)
  function apply() {
    root.dataset.mode = media.matches ? "dark" : "light"
  }
  media.addEventListener("change", apply)
  apply()
  return () => {
    media.removeEventListener("change", apply)
  }
}
