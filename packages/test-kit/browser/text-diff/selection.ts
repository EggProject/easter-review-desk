import type { suite } from "./config.ts"

export function isAboveSelection(
  button: { readonly x: number, readonly y: number, readonly width: number, readonly height: number },
  selection: { readonly top: number, readonly left: number, readonly right: number },
  { buttonTolerancePx }: typeof suite,
): boolean {
  const centre = button.x + button.width / 2
  const target = (selection.left + selection.right) / 2
  return button.y + button.height <= selection.top + buttonTolerancePx &&
    Math.abs(centre - target) <= buttonTolerancePx
}
