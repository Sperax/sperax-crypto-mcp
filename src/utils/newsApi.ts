/**
 * Shared client plumbing for the crypto news tools.
 *
 * The base URL comes from CRYPTO_NEWS_API_URL (default https://cryptocurrency.cv).
 * Overrides must be https, except for localhost so a local deployment can be used.
 * Failures raise a NewsApiError that names the upstream status and the env var,
 * and no sample data is ever substituted.
 */

export const DEFAULT_NEWS_API_URL = "https://cryptocurrency.cv"
export const NEWS_API_ENV_VAR = "CRYPTO_NEWS_API_URL"

export class NewsApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = "NewsApiError"
    this.status = status
  }
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

export function resolveNewsApiBase(
  env: Record<string, string | undefined> = process.env
): string {
  const raw = env[NEWS_API_ENV_VAR]?.trim()
  if (!raw) return DEFAULT_NEWS_API_URL

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new NewsApiError(`${NEWS_API_ENV_VAR} is not a valid URL: ${raw}`)
  }
  const local = LOCAL_HOSTS.has(url.hostname)
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new NewsApiError(
      `${NEWS_API_ENV_VAR} must use https (http is only allowed for localhost): ${raw}`
    )
  }
  return url.origin + url.pathname.replace(/\/+$/, "")
}

export async function fetchNewsJson<T = unknown>(
  endpoint: string,
  options: {
    env?: Record<string, string | undefined>
    fetchImpl?: typeof fetch
  } = {}
): Promise<T> {
  const base = resolveNewsApiBase(options.env)
  const doFetch = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await doFetch(`${base}${endpoint}`, {
      headers: { Accept: "application/json" }
    })
  } catch (error) {
    throw new NewsApiError(
      `Could not reach the news API at ${base} (${(error as Error).message}). ` +
        `Set ${NEWS_API_ENV_VAR} to a reachable deployment.`
    )
  }
  if (!response.ok) {
    throw new NewsApiError(
      `The news API at ${base} answered HTTP ${response.status} for ${endpoint}. ` +
        `Set ${NEWS_API_ENV_VAR} to a working deployment.`,
      response.status
    )
  }
  try {
    return (await response.json()) as T
  } catch {
    throw new NewsApiError(
      `The news API at ${base} returned a body that is not JSON for ${endpoint}. ` +
        `Set ${NEWS_API_ENV_VAR} to a working deployment.`,
      response.status
    )
  }
}
