document.body.dataset.loaded = "yes"

const supplied = new URLSearchParams(window.location.search).get("desk")
if (supplied !== null) {
  document.body.dataset.desksupplied = supplied
}

const counter = document.querySelector("#cart-count")
if (counter) {
  let clicks = 0
  counter.addEventListener("click", () => {
    clicks += 1
    document.body.dataset.cartClicks = String(clicks)
  })
}

const plus = document.querySelector("#cart-plus")
if (counter && plus) {
  let count = Number(counter.textContent ?? "0")
  plus.addEventListener("click", () => {
    count += 1
    counter.textContent = String(count)
  })
}
