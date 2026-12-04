import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  DEFAULT_NEWS_API_URL,
  fetchNewsJson,
  NewsApiError,
  resolveNewsApiBase
} from "../src/utils/newsApi.ts"

const reply = (status: number, body: string): typeof fetch =>
  (async () => new Response(body, { status })) as typeof fetch

describe("resolveNewsApiBase", () => {
  it("defaults to cryptocurrency.cv", () => {
    assert.equal(resolveNewsApiBase({}), DEFAULT_NEWS_API_URL)
  })
  it("accepts an https override and trims trailing slashes", () => {
    assert.equal(
      resolveNewsApiBase({ CRYPTO_NEWS_API_URL: "https://news.example/" }),
      "https://news.example"
    )
  })
  it("accepts http only for localhost", () => {
    assert.equal(
      resolveNewsApiBase({ CRYPTO_NEWS_API_URL: "http://localhost:3000" }),
      "http://localhost:3000"
    )
    assert.throws(() => resolveNewsApiBase({ CRYPTO_NEWS_API_URL: "http://news.example" }), /https/)
  })
  it("rejects a malformed override", () => {
    assert.throws(() => resolveNewsApiBase({ CRYPTO_NEWS_API_URL: "not a url" }), NewsApiError)
  })
})

describe("fetchNewsJson", () => {
  it("returns parsed JSON on success", async () => {
    const data = await fetchNewsJson("/api/news", { env: {}, fetchImpl: reply(200, '{"a":1}') })
    assert.deepEqual(data, { a: 1 })
  })
  it("names the status and the env var on an HTTP error", async () => {
    await assert.rejects(
      fetchNewsJson("/api/news", { env: {}, fetchImpl: reply(402, "DEPLOYMENT_DISABLED") }),
      /HTTP 402[\s\S]*CRYPTO_NEWS_API_URL/
    )
  })
  it("reports a non-JSON body instead of a parse error", async () => {
    await assert.rejects(
      fetchNewsJson("/api/news", { env: {}, fetchImpl: reply(200, "<html>") }),
      /not JSON[\s\S]*CRYPTO_NEWS_API_URL/
    )
  })
  it("reports a network failure", async () => {
    const failing = (async () => {
      throw new Error("ECONNREFUSED")
    }) as typeof fetch
    await assert.rejects(
      fetchNewsJson("/api/news", { env: {}, fetchImpl: failing }),
      /ECONNREFUSED[\s\S]*CRYPTO_NEWS_API_URL/
    )
  })
})
