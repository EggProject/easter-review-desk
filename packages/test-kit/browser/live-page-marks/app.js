document.body.dataset.loaded = "yes"

const counter = document.querySelector("#cart-count")
if (counter) {
  let clicks = 0
  counter.addEventListener("click", () => {
    clicks += 1
    document.body.dataset.cartClicks = String(clicks)
  })
}
