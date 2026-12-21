export async function prepareSession() {
  const destination = document.querySelector<HTMLMetaElement>('meta[name="review-desk-html-origin"]')
  if (!destination) return "ready"
  try {
    const ticket = await fetch("/api/html-ticket", { method: "POST", redirect: "error" })
    if (ticket.status === 401) return "signed-out"
    if (!ticket.ok) return "error"
    const target = new URL("/html/.session", destination.content || location.origin)
    const result = await fetch(target, {
      method: "POST", credentials: "include", redirect: "error", body: await ticket.text(),
    })
    return result.status === 204 ? "ready" : "error"
  } catch {
    return "error"
  }
}
