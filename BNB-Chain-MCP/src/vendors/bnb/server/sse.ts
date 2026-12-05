/**
 * @author Nich
 * @website x.com/nichxbt
 * @github github.com/Sperax
 * @license MIT
 */
import "dotenv/config"

import type { Server } from "node:http"

import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js"
import express from "express"
import type { Request, Response } from "express"

import Logger from "@/utils/logger"
import { startServer } from "./base"
import { createGuardMiddleware, resolveHttpSecurity } from "./security"

export const startSSEServer = async () => {
  try {
    const security = resolveHttpSecurity()
    const app = express()
    app.disable("x-powered-by")
    app.use(createGuardMiddleware(security))

    // Log the current log level on startup
    Logger.info(`Starting sse server with log level: ${Logger.getLevel()}`)

    // to support multiple simultaneous connections we have a lookup object from
    // sessionId to transport
    // McpServer can only be attached to one transport, so each connection gets its own.
    const sessions = new Map<
      string,
      { transport: SSEServerTransport; server: ReturnType<typeof startServer> }
    >()

    app.get("/sse", async (_: Request, res: Response) => {
      const transport = new SSEServerTransport("/messages", res)
      const server = startServer()
      sessions.set(transport.sessionId, { transport, server })
      Logger.info("New SSE connection established", {
        sessionId: transport.sessionId
      })

      res.on("close", () => {
        Logger.info("SSE connection closed", { sessionId: transport.sessionId })
        sessions.delete(transport.sessionId)
        void server.close().catch(() => undefined)
      })

      try {
        await server.connect(transport)
      } catch (error) {
        sessions.delete(transport.sessionId)
        Logger.error("Error connecting transport", {
          sessionId: transport.sessionId,
          error
        })
      }
    })

    app.post("/messages", async (req: Request, res: Response) => {
      const sessionId = String(req.query.sessionId ?? "")
      const session = sessions.get(sessionId)

      if (session) {
        Logger.debug("Handling message", { sessionId })
        try {
          await session.transport.handlePostMessage(req, res, req.body)
        } catch (error) {
          Logger.error("Error handling message", { sessionId, error })
          res.status(500).send("Internal server error")
        }
      } else {
        Logger.warn("No transport found for session", { sessionId })
        res.status(400).send("No transport found for sessionId")
      }
    })

    const PORT = Number(process.env.PORT) || 3001
    const httpServer = await new Promise<Server>((resolve, reject) => {
      const listening = app.listen(PORT, security.host, () => resolve(listening))
      listening.once("error", reject)
    })
    Logger.info(
      `Universal Crypto MCP SSE Server is running on http://${security.host}:${PORT}`
    )
    return {
      close: async () => {
        await Promise.all(
          [...sessions.values()].map(({ server }) =>
            server.close().catch(() => undefined)
          )
        )
        await new Promise<void>((resolve) => httpServer.close(() => resolve()))
      }
    }
  } catch (error) {
    Logger.error("Error starting Universal Crypto MCP SSE Server:", error)
  }
}
