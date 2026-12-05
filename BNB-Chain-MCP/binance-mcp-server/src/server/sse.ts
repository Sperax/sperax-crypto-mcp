/**
 * @author Nich
 * @website x.com/nichxbt
 * @github github.com/Sperax
 * @license MIT
 */
// src/server/sse.ts
import "dotenv/config"

import type { Server } from "node:http"

import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js"
import express from "express"

import Logger from "../utils/logger.js"
import { startServer } from "./base.js"
import { createGuardMiddleware, resolveHttpSecurity } from "./security.js"

const PORT = Number(process.env.PORT) || 3002

// Start the server in SSE mode. Every connection gets its own McpServer
// because a McpServer instance can only be attached to one transport.
export const startSSEServer = async () => {
  try {
    const security = resolveHttpSecurity()
    const app = express()
    app.disable("x-powered-by")
    app.use(createGuardMiddleware(security))
    app.use(express.json({ limit: "1mb" }))

    const sessions = new Map<
      string,
      { transport: SSEServerTransport; server: ReturnType<typeof startServer> }
    >()

    // SSE endpoint
    app.get("/sse", async (_req, res) => {
      const transport = new SSEServerTransport("/message", res)
      const server = startServer()
      sessions.set(transport.sessionId, { transport, server })
      Logger.info(`New SSE connection: ${transport.sessionId}`)

      res.on("close", () => {
        Logger.info(`SSE connection closed: ${transport.sessionId}`)
        sessions.delete(transport.sessionId)
        void server.close().catch(() => undefined)
      })

      try {
        await server.connect(transport)
      } catch (error) {
        sessions.delete(transport.sessionId)
        Logger.error("Error connecting SSE transport:", error)
      }
    })

    // Message endpoint
    app.post("/message", async (req, res) => {
      const sessionId = String(req.query.sessionId ?? "")
      const session = sessions.get(sessionId)

      if (!session) {
        res.status(404).json({ error: "Session not found" })
        return
      }

      try {
        await session.transport.handlePostMessage(req, res, req.body)
      } catch (error) {
        Logger.error("Error handling SSE message:", error)
        if (!res.headersSent) {
          res.status(500).json({ error: "Internal server error" })
        }
      }
    })

    // Health check
    app.get("/health", (_req, res) => {
      res.json({ status: "ok", mode: "sse" })
    })

    const httpServer: Server = await new Promise((resolve, reject) => {
      const listening = app.listen(PORT, security.host, () => resolve(listening))
      listening.once("error", reject)
    })
    Logger.info(
      `Binance MCP Server running on SSE mode at http://${security.host}:${PORT}`
    )
    Logger.info(`SSE endpoint: http://${security.host}:${PORT}/sse`)

    return {
      close: async () => {
        await Promise.all(
          [...sessions.values()].map(({ server }) => server.close().catch(() => undefined))
        )
        await new Promise<void>((resolve) => httpServer.close(() => resolve()))
      }
    }
  } catch (error) {
    Logger.error("Error starting Binance MCP SSE server:", error)
  }
}
