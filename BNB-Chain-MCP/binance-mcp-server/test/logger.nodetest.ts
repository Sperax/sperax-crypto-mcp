import assert from "node:assert/strict"
import { test } from "node:test"

import Logger, { redact } from "../src/utils/logger.ts"

test("redact masks credential-like fields at any depth", () => {
  const out = redact({
    symbol: "BTCUSDT",
    privateKey: "0xabc",
    nested: { apiSecret: "s", list: [{ BINANCE_API_KEY: "k" }] },
    err: new Error("boom")
  }) as any
  assert.equal(out.symbol, "BTCUSDT")
  assert.equal(out.privateKey, "[REDACTED]")
  assert.equal(out.nested.apiSecret, "[REDACTED]")
  assert.equal(out.nested.list[0].BINANCE_API_KEY, "[REDACTED]")
  assert.equal(out.err.message, "boom")
})

test("log lines go to stderr only so stdio JSON-RPC on stdout stays clean", () => {
  const out: string[] = []
  const err: string[] = []
  const realOut = process.stdout.write
  const realErr = process.stderr.write
  process.stdout.write = ((chunk: string) => (out.push(String(chunk)), true)) as typeof process.stdout.write
  process.stderr.write = ((chunk: string) => (err.push(String(chunk)), true)) as typeof process.stderr.write
  try {
    Logger.info("hello", { privateKey: "0xdeadbeef" })
  } finally {
    process.stdout.write = realOut
    process.stderr.write = realErr
  }
  assert.deepEqual(out, [])
  assert.equal(err.length, 1)
  assert.ok(!err[0].includes("0xdeadbeef"))
  assert.ok(err[0].includes("[REDACTED]"))
})
