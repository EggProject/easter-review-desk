const rows = document.querySelectorAll("[data-price]")
const total = document.querySelector("[data-total]")

function formatPrice(amount) {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " Ft"
}

function updateTotals() {
  let sum = 0
  for (const row of document.querySelectorAll("[data-price]")) {
    const quantity = Number(row.querySelector("[data-quantity]").textContent)
    const rowTotal = Number(row.dataset.price) * quantity
    row.querySelector("[data-row-total]").textContent = formatPrice(rowTotal)
    sum += rowTotal
  }
  total.textContent = formatPrice(sum)
}

for (const row of rows) {
  const quantity = row.querySelector("[data-quantity]")
  for (const button of row.querySelectorAll("[data-step]")) {
    button.addEventListener("click", () => {
      const next = Number(quantity.textContent) + Number(button.dataset.step)
      if (next === 0) {
        row.remove()
      } else {
        quantity.textContent = String(next)
      }
      updateTotals()
    })
  }
}
