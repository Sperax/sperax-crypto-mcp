// src/utils/logger.ts

type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR"

const LOG_LEVELS: Record<LogLevel, number> = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3
}

const configuredLevel = (process.env.LOG_LEVEL ?? "INFO").toUpperCase()
const currentLevel: LogLevel = configuredLevel in LOG_LEVELS ? (configuredLevel as LogLevel) : "INFO"

const SENSITIVE_KEY = /secret|private.?key|api.?key|password|passphrase|mnemonic|seed|signature|authorization|token|credential/i
const REDACTED = "[REDACTED]"

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= LOG_LEVELS[currentLevel]
}

/** Copy a value for logging with credential-like fields masked and errors expanded. */
export function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message }
  if (typeof value === "bigint") return value.toString()
  if (value === null || typeof value !== "object") return value
  if (depth > 6) return "[Truncated]"
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1)
  }
  return out
}

function formatMessage(level: LogLevel, message: string, ...args: unknown[]): string {
  const timestamp = new Date().toISOString()
  const formattedArgs = args.length > 0 ? " " + args.map((a) => JSON.stringify(redact(a))).join(" ") : ""
  return `[${timestamp}] [${level}] ${message}${formattedArgs}`
}

// Everything goes to stderr: in stdio mode stdout carries the JSON-RPC stream,
// so a log line on stdout corrupts the protocol.
const write = (line: string) => process.stderr.write(line + "\n")

const Logger = {
  debug: (message: string, ...args: unknown[]) => {
    if (shouldLog("DEBUG")) write(formatMessage("DEBUG", message, ...args))
  },
  info: (message: string, ...args: unknown[]) => {
    if (shouldLog("INFO")) write(formatMessage("INFO", message, ...args))
  },
  warn: (message: string, ...args: unknown[]) => {
    if (shouldLog("WARN")) write(formatMessage("WARN", message, ...args))
  },
  error: (message: string, ...args: unknown[]) => {
    if (shouldLog("ERROR")) write(formatMessage("ERROR", message, ...args))
  }
}

export default Logger
