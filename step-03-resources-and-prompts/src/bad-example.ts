import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// ⚠️ Deliberately bad tool design — DO NOT register this in the handler.
// This file exists only as a counter-example for TOOL-DESIGN.md.
//
// Problems with this tool:
// 1. Name "do_stuff" is vague — the model cannot tell when to call it.
// 2. No title — hosts and clients show an unhelpful label.
// 3. No description — the model has no guidance on when to use or avoid it.
// 4. Loose schema z.object({}) — accepts anything, validates nothing.
// 5. No outputSchema — no structured output for code to consume.
// 6. No annotations — the host cannot make permission choices.
// 7. Throws an opaque Error instead of returning isError: true with a
//    recoverable message — the model cannot act on the failure.
export function registerBadExampleTool(server: McpServer) {
  server.registerTool(
    "do_stuff",
    {
      inputSchema: z.object({}),
    },
    async () => {
      throw new Error("something went wrong");
    }
  );
}
