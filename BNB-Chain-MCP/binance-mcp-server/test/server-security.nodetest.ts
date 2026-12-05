import assert from "node:assert/strict"
import { test } from "node:test"

import {
  checkRequest,
  createGuardMiddleware,
  resolveHttpSecurity
} from "../src/server/security.ts"

test("defaults bind to loopback with no CORS and no token", () => {
  const config = resolveHttpSecurity({})
  assert.equal(config.host, "127.0.0.1")
  assert.deepEqual(config.allowedOrigins, [])
  assert.equal(config.authToken, undefined)
})

test("refuses a non-loopback bind without a token", () => {
  assert.throws(() => resolveHttpSecurity({ MCP_HTTP_HOST: "0.0.0.0" }), /MCP_AUTH_TOKEN/)
  const config = resolveHttpSecurity({
    MCP_HTTP_HOST: "0.0.0.0",
    MCP_AUTH_TOKEN: "s3cret"
  })
  assert.equal(config.host, "0.0.0.0")
})

test("a browser page on another origin is rejected", () => {
  const config = resolveHttpSecurity({})
  const result = checkRequest(config, {
    host: "localhost:3002",
    origin: "https://evil.example"
  })
  assert.deepEqual(result, { ok: false, status: 403, message: "Origin not allowed" })
})

test("a listed origin is accepted, case-insensitively", () => {
  const config = resolveHttpSecurity({ MCP_ALLOWED_ORIGINS: "https://Chat.Example" })
  assert.equal(
    checkRequest(config, { host: "127.0.0.1:3002", origin: "https://chat.example" }).ok,
    true
  )
})

test("a request without Origin (a non-browser MCP client) is accepted", () => {
  const config = resolveHttpSecurity({})
  assert.equal(checkRequest(config, { host: "127.0.0.1:3002" }).ok, true)
})

test("DNS rebinding: a foreign Host header on a loopback bind is rejected", () => {
  const config = resolveHttpSecurity({})
  const result = checkRequest(config, { host: "attacker.example:3002" })
  assert.equal(result.ok, false)
  assert.equal(checkRequest(config, { host: "[::1]:3002" }).ok, true)
})

test("bearer token is required when configured", () => {
  const config = resolveHttpSecurity({ MCP_AUTH_TOKEN: "s3cret" })
  assert.equal(checkRequest(config, { host: "localhost" }).ok, false)
  assert.equal(
    checkRequest(config, { host: "localhost", authorization: "Bearer wrong!" }).ok,
    false
  )
  assert.equal(
    checkRequest(config, { host: "localhost", authorization: "Bearer s3cret" }).ok,
    true
  )
})

test("middleware answers an allowed preflight and sets CORS headers", () => {
  const config = resolveHttpSecurity({
    MCP_ALLOWED_ORIGINS: "https://chat.example",
    MCP_AUTH_TOKEN: "s3cret"
  })
  const headers: Record<string, string> = {}
  let status = 0
  let nextCalled = false
  const res = {
    setHeader: (k: string, v: string) => void (headers[k] = v),
    status(code: number) {
      status = code
      return res
    },
    end: () => undefined,
    json: () => undefined
  }
  createGuardMiddleware(config)(
    {
      method: "OPTIONS",
      headers: { host: "localhost:3002", origin: "https://chat.example" }
    },
    res,
    () => void (nextCalled = true)
  )
  assert.equal(status, 204)
  assert.equal(nextCalled, false)
  assert.equal(headers["Access-Control-Allow-Origin"], "https://chat.example")
})
