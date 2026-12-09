import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const handler = createMcpHandler(
  async () => {
    const server = new McpServer({
      name: "stockroom-hello-world",
      version: "1.0.0",
    });

    server.registerTool(
      "greet",
      {
        title: "Greet",
        description: "Return a friendly greeting for the given name.",
        inputSchema: z.object({
          name: z.string().min(1).max(100).describe("The name to greet."),
        }),
        outputSchema: z.object({
          message: z.string().describe("The greeting message."),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ name }) => ({
        content: [{ type: "text", text: `Hello, ${name}! Welcome to Stockroom.` }],
        structuredContent: { message: `Hello, ${name}! Welcome to Stockroom.` },
      })
    );

    server.registerTool(
      "get_time",
      {
        title: "Get Current Time",
        description:
          "Return the current time for an optional IANA timezone (defaults to UTC).",
        inputSchema: z.object({
          timezone: z
            .string()
            .optional()
            .default("UTC")
            .describe("IANA timezone name, e.g. 'America/New_York' or 'UTC'."),
        }),
        outputSchema: z.object({
          time: z.string().describe("Current ISO 8601 timestamp."),
          timezone: z.string().describe("The timezone used."),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ timezone }) => {
        let resolved: string;
        try {
          resolved = new Intl.DateTimeFormat("en-US", {
            timeZone: timezone,
          }).resolvedOptions().timeZone;
        } catch {
          return {
            content: [
              {
                type: "text",
                text: `Unknown timezone: "${timezone}". Use an IANA name like "UTC" or "America/New_York".`,
              },
            ],
            structuredContent: { error: `unknown_timezone: ${timezone}` },
            isError: true,
          };
        }

        const now = new Date();
        const formatter = new Intl.DateTimeFormat("en-US", {
          timeZone: resolved,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        });
        const parts = formatter.formatToParts(now);
        const getPart = (type: string) =>
          parts.find((p) => p.type === type)?.value ?? "";
        const formatted = `${getPart("year")}-${getPart("month")}-${getPart("day")}T${getPart("hour")}:${getPart("minute")}:${getPart("second")}`;

        return {
          content: [{ type: "text", text: `Current time in ${resolved}: ${formatted}` }],
          structuredContent: { time: formatted, timezone: resolved },
        };
      }
    );

    return server;
  },
  {
    route: "/mcp",
    corsOptions: {
      origin: "*",
    },
  }
);

export default {
  fetch(
    request: Request,
    env: unknown,
    ctx: ExecutionContext
  ): Promise<Response> {
    return handler(request, env, ctx);
  },
};
