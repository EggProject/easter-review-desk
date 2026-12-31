import { useEffect, useRef, useState, type RefObject } from "react"
import type { Passage } from "@easter-review-desk/domain-schemas/mark"
import type { TextSide, WordDiff } from "@easter-review-desk/review-state/lib/text-view"
import {
  markButtonPlace,
  sideText,
  trimmedPassage,
} from "@easter-review-desk/review-state/lib/text-view-passage"

function textPlace(node: Node, offset: number): [Node, number] | null {
  if (node.nodeType === Node.TEXT_NODE) return [node, offset]
  if (node.nodeType !== Node.ELEMENT_NODE || !node.childNodes.length) return null
  const atEnd = offset >= node.childNodes.length
  let child: Node | null = node.childNodes.item(
    atEnd ? node.childNodes.length - 1 : offset
  )
  while (child && child.nodeType !== Node.TEXT_NODE) {
    child = atEnd ? child.lastChild : child.firstChild
  }
  if (!child) return null
  return [child, atEnd ? (child.textContent?.length ?? 0) : 0]
}

function badgeBoundary(badge: Element, root: HTMLElement): number | null {
  let previous: HTMLElement | undefined
  for (const segment of root.querySelectorAll<HTMLElement>("[data-start]")) {
    if (
      badge.compareDocumentPosition(segment) & Node.DOCUMENT_POSITION_FOLLOWING
    )
      return Number(segment.dataset.start)
    previous = segment
  }
  if (!previous) return null
  return Number(previous.dataset.start) + previous.textContent.length
}

function readEnd(node: Node, offset: number, root: HTMLElement): number | null {
  const place = textPlace(node, offset)
  if (!place || !root.contains(place[0])) return null
  const element = place[0].parentElement
  const badge = element?.closest('[data-slot="badge"]')
  if (badge) {
    if (node.nodeType === Node.ELEMENT_NODE) return badgeBoundary(badge, root)
    return null
  }
  const segment = element?.closest<HTMLElement>("[data-start]")
  if (!segment || !root.contains(segment)) return null
  return Number(segment.dataset.start) + place[1]
}

type Place = ReturnType<typeof markButtonPlace>

export function usePassageSelection(
  parts: WordDiff,
  active: boolean,
  hostRef: RefObject<HTMLElement | null>
) {
  const beforeRef = useRef<HTMLParagraphElement>(null)
  const afterRef = useRef<HTMLParagraphElement>(null)
  const [picked, setPicked] = useState<{
    passage: Passage
    place: Place | null
  } | null>(null)
  function setSelection(passage: Passage | null, place: Place | null = null) {
    setPicked(passage && { passage, place })
  }
  const before = sideText(parts, "before")
  const after = sideText(parts, "after")
  useEffect(() => {
    function update() {
      if (!active) return
      const selected = document.getSelection()
      if (
        !selected ||
        selected.isCollapsed ||
        !selected.anchorNode ||
        !selected.focusNode
      ) {
        setSelection(null)
        return
      }
      for (const [side, root, text] of [
        ["before", beforeRef.current, before],
        ["after", afterRef.current, after],
      ] as const satisfies readonly (readonly [
        TextSide,
        HTMLParagraphElement | null,
        string,
      ])[]) {
        if (!root) continue
        const start = readEnd(selected.anchorNode, selected.anchorOffset, root)
        const end = readEnd(selected.focusNode, selected.focusOffset, root)
        if (start !== null && end !== null) {
          const host = hostRef.current?.getBoundingClientRect()
          const box = selected.getRangeAt(0).getBoundingClientRect()
          setSelection(
            trimmedPassage(text, side, start, end),
            host ? markButtonPlace(box, host) : null
          )
          return
        }
      }
      setSelection(null)
    }
    document.addEventListener("selectionchange", update)
    return () => {
      document.removeEventListener("selectionchange", update)
    }
  }, [active, before, after, hostRef])
  return {
    beforeRef,
    afterRef,
    selection: picked?.passage ?? null,
    place: picked?.place ?? null,
    setSelection,
  }
}
