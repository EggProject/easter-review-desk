function reviewFields(review) {
  const { id, title, status } = review ?? {}
  if (typeof id !== "string" || typeof title !== "string" || typeof status !== "string") {
    throw new Error("Missing review ID, title or status")
  }
  return { id, title, status }
}

function consumer(name) {
  const template = document.getElementById("consumer")
  const panel = template.content.firstElementChild.cloneNode(true)
  panel.setAttribute("aria-label", name)
  panel.querySelector("h2").textContent = name
  const button = panel.querySelector("button")
  const connection = panel.querySelector('[role="status"]')
  const counters = panel.querySelector("output")
  const rows = panel.querySelector("tbody")
  document.querySelector(".consumers").append(panel)

  const reviews = new Map()
  let decisions = 0
  let snapshots = 0
  let source

  function render() {
    const items = [...reviews.values()].sort((a, b) => a.id.localeCompare(b.id))
    const waiting = items.filter(({ status }) => status === "waiting-user").length
    const reviewLabel = items.length === 1 ? "review" : "reviews"
    const decisionLabel = decisions === 1 ? "decision" : "decisions"
    counters.textContent = `${items.length} ${reviewLabel} · ${waiting} waiting · ${decisions} ${decisionLabel}`
    rows.replaceChildren(...items.map(({ id, title, status }) => {
      const row = document.createElement("tr")
      for (const field of [id, title, status]) row.insertCell().textContent = field
      return row
    }))
  }

  function connect() {
    connection.textContent = "Connecting"
    button.textContent = "Disconnect"
    const stream = new EventSource("/api/events")
    source = stream
    stream.onmessage = ({ data }) => {
      try {
        const event = JSON.parse(data)
        if (event?.kind === "snapshot" && Array.isArray(event.state?.reviews) && Array.isArray(event.state?.decisions)) {
          const items = event.state.reviews.map(reviewFields)
          reviews.clear()
          for (const item of items) reviews.set(item.id, item)
          decisions = event.state.decisions.length
          snapshots += 1
          connection.textContent = `Connected · snapshot ${snapshots}`
        } else if (event?.kind === "review") {
          const item = reviewFields(event.review)
          reviews.set(item.id, item)
          connection.textContent = "Connected · live review update"
        } else {
          throw new Error(`Unexpected stream message: ${data}`)
        }
        render()
      } catch (error) {
        stream.close()
        connection.textContent = String(error)
      }
    }
    stream.onerror = () => { connection.textContent = "Connection interrupted" }
  }

  button.addEventListener("click", () => {
    if (source !== undefined) {
      source.close()
      source = undefined
      connection.textContent = "Disconnected"
      button.textContent = "Reconnect"
    } else {
      connect()
    }
  })
  connect()
}

consumer("Consumer A")
consumer("Consumer B")
