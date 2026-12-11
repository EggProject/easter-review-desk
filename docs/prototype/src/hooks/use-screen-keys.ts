import { useEffect, useRef } from "react"
export function useScreenKeys(keys: Record<string, () => void>) {
  const current = useRef(keys)
  useEffect(() => {
    current.current = keys
  }, [keys])
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, button, [contenteditable], [role="menu"], [role="listbox"], [role="radiogroup"], [role="tablist"]'
        )
      )
        return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
        return
      const entry = Object.entries(current.current).find(
        ([key]) => key.toLowerCase() === event.key.toLowerCase()
      )
      if (entry) {
        event.preventDefault()
        entry[1]()
      }
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
  }, [])
}
