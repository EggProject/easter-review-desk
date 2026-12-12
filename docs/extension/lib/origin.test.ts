import { expect, test } from "vitest"
import { allowedOrigin } from "./origin"

test("allows only HTTP and HTTPS loopback origins", () => {
  const allowed = [
    "http://localhost",
    "https://localhost:7443",
    "http://127.0.0.1:8080",
    "https://[::1]:65535",
    "https://[::1]",
  ]
  const refused = [
    undefined,
    "null",
    "ftp://localhost",
    "http://127.0.0.2",
    "http://127.1",
    "http://localhost.example",
    "https://[::2]",
    "http://localhost:65536",
    "http://localhost@evil.example",
    "http://localhost/path",
    "http://localhost\n",
    "http://0.0.0.0",
    "file://",
    "chrome-extension://abc",
    "http://127.0.0.1@example.com",
    "http://127.0.0.1.example.com",
    "http://localhost.example.com",
  ]
  expect(allowed.map(allowedOrigin)).toEqual(allowed.map(() => true))
  expect(refused.map(allowedOrigin)).toEqual(refused.map(() => false))
})
