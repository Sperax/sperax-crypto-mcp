/**
 * Request guard for the HTTP and SSE transports.
 *
 * These servers sign exchange and on-chain requests with credentials held in
 * the process environment, so any web page that can reach the port could
 * otherwise drive them (wildcard CORS, DNS rebinding, a 0.0.0.0 bind).
 *
 * Defaults are safe for a local client:
 * - bind to 127.0.0.1 (override with MCP_HTTP_HOST)
 * - no CORS headers; browser requests whose Origin is not listed in
 *   MCP_ALLOWED_ORIGINS are rejected (non-browser clients send no Origin)
 * - the Host header must be a loopback name unless listed in MCP_ALLOWED_HOSTS
 * - when MCP_AUTH_TOKEN is set every request needs `Authorization: Bearer <token>`
 * - binding to a non-loopback address without MCP_AUTH_TOKEN is refused
 */
import { timingSafeEqual } from "node:crypto"

export interface HttpSecurityConfig {
  host: string
  allowedOrigins: string[]
  allowedHosts: string[]
  authToken?: string
}

export interface GuardInput {
  host?: string
  origin?: string
  authorization?: string
}

export type GuardResult =
  | { ok: true }
  | { ok: false; status: number; message: string }

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"])

const splitList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase())
}

export function resolveHttpSecurity(
  env: Record<string, string | undefined> = process.env
): HttpSecurityConfig {
  const config: HttpSecurityConfig = {
    host: env.MCP_HTTP_HOST?.trim() || "127.0.0.1",
    allowedOrigins: splitList(env.MCP_ALLOWED_ORIGINS),
    allowedHosts: splitList(env.MCP_ALLOWED_HOSTS),
    authToken: env.MCP_AUTH_TOKEN?.trim() || undefined
  }
  if (!isLoopbackHost(config.host) && !config.authToken) {
    throw new Error(
      `Refusing to listen on ${config.host} without MCP_AUTH_TOKEN. ` +
        "Set MCP_AUTH_TOKEN, or bind to 127.0.0.1."
    )
  }
  return config
}

function hostnameOf(hostHeader: string): string {
  const value = hostHeader.trim().toLowerCase()
  if (value.startsWith("[")) {
    const end = value.indexOf("]")
    return end === -1 ? value : value.slice(0, end + 1)
  }
  const colon = value.lastIndexOf(":")
  return colon === -1 ? value : value.slice(0, colon)
}

function tokensMatch(expected: string, header: string | undefined): boolean {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? "")
  if (!match) return false
  const given = Buffer.from(match[1].trim())
  const wanted = Buffer.from(expected)
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}

export function checkRequest(
  config: HttpSecurityConfig,
  input: GuardInput
): GuardResult {
  if (isLoopbackHost(config.host)) {
    const hostname = hostnameOf(input.host ?? "")
    if (!isLoopbackHost(hostname) && !config.allowedHosts.includes(hostname)) {
      return { ok: false, status: 403, message: "Host header not allowed" }
    }
  } else if (config.allowedHosts.length > 0) {
    const hostname = hostnameOf(input.host ?? "")
    if (!config.allowedHosts.includes(hostname)) {
      return { ok: false, status: 403, message: "Host header not allowed" }
    }
  }

  if (input.origin !== undefined) {
    if (!config.allowedOrigins.includes(input.origin.trim().toLowerCase())) {
      return { ok: false, status: 403, message: "Origin not allowed" }
    }
  }

  if (config.authToken && !tokensMatch(config.authToken, input.authorization)) {
    return { ok: false, status: 401, message: "Missing or invalid bearer token" }
  }

  return { ok: true }
}

interface MinimalRequest {
  method?: string
  headers: Record<string, string | string[] | undefined>
}

interface MinimalResponse {
  setHeader(name: string, value: string): unknown
  status(code: number): MinimalResponse
  end(body?: string): unknown
  json(body: unknown): unknown
}

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

/**
 * Express middleware. Mount before every route. Answers CORS preflights only
 * for allowed origins and attaches CORS headers only for allowed origins.
 */
export function createGuardMiddleware(config: HttpSecurityConfig) {
  return (
    req: MinimalRequest,
    res: MinimalResponse,
    next: (error?: unknown) => void
  ) => {
    const origin = first(req.headers.origin)
    const preflight = req.method === "OPTIONS" && origin !== undefined

    const result = checkRequest(config, {
      host: first(req.headers.host),
      origin,
      // A preflight cannot carry credentials; origin and host checks still apply.
      authorization: preflight
        ? `Bearer ${config.authToken ?? ""}`
        : first(req.headers.authorization)
    })
    if (!result.ok) {
      res.status(result.status).json({ error: result.message })
      return
    }

    if (origin !== undefined) {
      res.setHeader("Access-Control-Allow-Origin", origin)
      res.setHeader("Vary", "Origin")
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, mcp-session-id, last-event-id"
      )
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
      res.setHeader("Access-Control-Expose-Headers", "mcp-session-id")
    }
    if (preflight) {
      res.status(204).end()
      return
    }
    next()
  }
}
