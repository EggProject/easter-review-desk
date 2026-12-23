export const parts = ["build", "--configLoader", "native"]
export const command = `vite build --configLoader=${parts.join()}`
export const options = { configLoader: "native" }
export const quoted = { "configLoader": "native" }
export const generated = `export default { configLoader: "${parts.join()}" }`
