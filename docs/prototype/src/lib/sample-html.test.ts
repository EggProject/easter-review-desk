import { expect, it } from "vitest"
import { sampleBundle } from "./sample-html"

function stepButton(step: string) {
  let onClick: () => void = () => {
    throw new Error("Missing click listener")
  }
  return {
    dataset: { step },
    addEventListener(event: string, handler: () => void) {
      if (event === "click") onClick = handler
    },
    click() {
      onClick()
    },
  }
}

function cartRow(price: string, count: string, subtotal: string) {
  const plus = stepButton("1")
  const minus = stepButton("-1")
  const elements = {
    "[data-quantity]": { textContent: count },
    "[data-row-total]": { textContent: subtotal },
  }
  return {
    dataset: { price },
    plus,
    minus,
    removed: false,
    querySelector(selector: keyof typeof elements) {
      return elements[selector]
    },
    querySelectorAll(selector: string) {
      return selector === "[data-step]" ? [minus, plus] : []
    },
    remove() {
      this.removed = true
    },
  }
}

function sampleCart(count: string, subtotal: string, cartTotal: string) {
  const mug = cartRow("3490", count, subtotal)
  const apron = cartRow("8990", "1", "8 990 Ft")
  const total = { textContent: cartTotal }
  const page = {
    querySelector(selector: string) {
      return selector === "[data-total]" ? total : null
    },
    querySelectorAll(selector: string) {
      return selector === "[data-price]"
        ? [mug, apron].filter((row) => !row.removed)
        : []
    },
  }
  const bundle = sampleBundle({
    id: "cart",
    flavor: "prototype",
    layout: "summary-right",
  })
  new Function("document", bundle.files["app.js"])(page)
  return { mug, apron, total, page }
}

it("raises the quantity, row total and cart total on plus", () => {
  const { mug, apron, total } = sampleCart("1", "3 490 Ft", "12 480 Ft")
  mug.plus.click()
  expect(mug.querySelector("[data-quantity]").textContent).toBe("2")
  expect(mug.querySelector("[data-row-total]").textContent).toBe("6 980 Ft")
  expect(apron.querySelector("[data-row-total]").textContent).toBe("8 990 Ft")
  expect(total.textContent).toBe("15 970 Ft")
})

it("lowers the quantity, row total and cart total on minus", () => {
  const { mug, apron, total } = sampleCart("2", "6 980 Ft", "15 970 Ft")
  mug.minus.click()
  expect(mug.querySelector("[data-quantity]").textContent).toBe("1")
  expect(mug.querySelector("[data-row-total]").textContent).toBe("3 490 Ft")
  expect(apron.querySelector("[data-row-total]").textContent).toBe("8 990 Ft")
  expect(total.textContent).toBe("12 480 Ft")
})

it("removes the row and reduces the cart total on minus at quantity one", () => {
  const { mug, apron, total, page } = sampleCart("1", "3 490 Ft", "12 480 Ft")
  mug.minus.click()
  expect(page.querySelectorAll("[data-price]")).toEqual([apron])
  expect(total.textContent).toBe("8 990 Ft")
})
