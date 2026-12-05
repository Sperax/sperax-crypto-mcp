/**
 * @author Nich
 * @website x.com/nichxbt
 * @github github.com/Sperax
 * @license MIT
 */
import * as util from "node:util"

enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

type LogLevelStrings = keyof typeof LogLevel

const SENSITIVE_KEY =
  /secret|private.?key|api.?key|password|passphrase|mnemonic|seed|signature|authorization|token|credential/i
const REDACTED = "[REDACTED]"

/** Copy a value for logging with credential-like fields masked and errors reduced to name and message. */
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

// Everything goes to stderr: in stdio mode stdout carries the JSON-RPC stream,
// so a log line on stdout corrupts the protocol.
const write = (line: string) => process.stderr.write(line + "\n")

class Logger {
  private static currentLevel: LogLevel = Logger.getLogLevelFromEnv()

  private static getLogLevelFromEnv(): LogLevel {
    const envLevel = (
      process.env.LOG_LEVEL || "INFO"
    ).toUpperCase() as LogLevelStrings
    return LogLevel[envLevel] ?? LogLevel.INFO
  }

  private static shouldLog(level: LogLevel): boolean {
    return level >= this.currentLevel
  }

  private static formatMessage(
    level: LogLevelStrings,
    message: string,
    meta?: any
  ): string {
    const timestamp = new Date().toISOString()
    const metaStr = meta
      ? " " + util.inspect(redact(meta), { depth: 5, colors: false })
      : ""
    return `[${timestamp}] ${level}: ${message}${metaStr}`
  }

  static setLogLevel(level: LogLevelStrings) {
    this.currentLevel = LogLevel[level]
  }

  static debug(message: string, meta?: any) {
    if (this.shouldLog(LogLevel.DEBUG)) {
      write(this.formatMessage("DEBUG", message, meta))
    }
  }

  static info(message: string, meta?: any) {
    if (this.shouldLog(LogLevel.INFO)) {
      write(this.formatMessage("INFO", message, meta))
    }
  }

  static warn(message: string, meta?: any) {
    if (this.shouldLog(LogLevel.WARN)) {
      write(this.formatMessage("WARN", message, meta))
    }
  }

  static error(message: string, meta?: any) {
    if (this.shouldLog(LogLevel.ERROR)) {
      write(this.formatMessage("ERROR", message, meta))
    }
  }

  static getLevel(): LogLevelStrings {
    return LogLevel[this.currentLevel] as LogLevelStrings
  }
}

export default Logger
