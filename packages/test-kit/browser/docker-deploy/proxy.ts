import { once } from "node:events"
import { connect, createServer, type Socket } from "node:net"
import { config } from "@easter-review-desk/browser-harness/config"

// Keep the OS-assigned port bound while Docker starts and across the app restart.
export async function forward(host: string) {
  const sockets = new Set<Socket>()
  const server = createServer((client) => {
    const upstream = connect(port, host)
    for (const socket of [client, upstream]) {
      sockets.add(socket)
      socket.once("close", () => {
        sockets.delete(socket)
        client.destroy()
        upstream.destroy()
      })
      socket.on("error", () => { socket.destroy() })
    }
    client.pipe(upstream).pipe(client)
  })
  server.listen(config.fixtures.assetPort, config.fixtures.host)
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Missing proxy TCP address")
  const { port } = address
  const close = async () => {
    for (const socket of sockets) socket.destroy()
    const closed = once(server, "close")
    server.close()
    await closed
  }
  return { port, origin: `${config.fixtures.scheme}://${address.address}:${String(port)}`, close }
}
