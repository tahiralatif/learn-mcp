Live MCP URL: https://learn-mcp-step-01.tahira-mcp.workers.dev/mcp

# Step 01: Hello World — Notes

## What I built
A remote MCP server on Cloudflare Workers with two read-only tools:
- `greet`: takes a name (1 to 100 characters) and returns a greeting from Stockroom.
- `get_time`: returns the current time for an optional IANA timezone (default UTC).

It serves `/mcp` via `createMcpHandler` from `agents/mcp/server` (MCP SDK v2), with no auth. The handler is created once at module level, and a new `McpServer` is built for each request, so no state is shared between users. Inputs are validated with Zod 4. The entry point is `src/index.ts`.

## How to run

From inside `step-01-hello-world/`:

```bash
npm install          # install dependencies (package.json pins all versions)
npm run typecheck    # wrangler types && tsc
npm run dev          # wrangler dev: local Worker on http://127.0.0.1:8787
```

## How to test

```bash
npm test             # vitest run, inside the Workers runtime (@cloudflare/vitest-plugin)
```

Test file: `src/index.test.ts`. It sends real JSON-RPC `tools/call` and `tools/list` HTTP requests to `/mcp` through the Worker handler (not direct function calls). 9 tests pass. They cover:

- `greet` with a valid name returns a greeting
- `greet` with an empty, missing or oversized name returns a validation error
- `get_time` with no timezone returns UTC time
- `get_time` with a named IANA timezone returns that timezone
- `get_time` with a bad timezone returns a clear error message (text plus `isError: true`)
- `tools/list` lists both tools
- 20 concurrent `greet` calls each return their own name (statelessness)

I also tested manually with MCP Inspector at `http://127.0.0.1:8787/mcp` (local) and at the live URL.

## How to deploy

```bash
npx wrangler login   # once, to authenticate with my Cloudflare account
npm run deploy       # wrangler deploy: publishes as learn-mcp-step-01 on workers.dev
```

The live URL is at the top of this file. I connected it as a custom MCP server in Claude and in ChatGPT (no authentication). `.dev.vars` is never committed; only `.dev.vars.example` is.

## Evidence

Claude calling `greet`:

![Claude calling greet](claude.png)

ChatGPT calling `greet`:

![ChatGPT calling greet](chatgpt.png)

Claude connector:

![Claude connector](claude-connector.png)

ChatGPT connector:

![ChatGPT connector](chatgpt-connector.png)

## Problems I hit and fixed
- The folder path contained an apostrophe and a space, which broke `wrangler dev` and the Workers test pool (`SyntaxError: Unexpected identifier 's'`). Renaming the folders fixed it. It was a path problem, not a Windows limitation.
- `package.json` had a Windows-only TypeScript package that made `npm ci` fail on Linux and macOS. I removed it.
- The `get_time` error response included `structuredContent` that did not match the `outputSchema`, so Inspector showed "Invalid Parameters" instead of "Unknown timezone". Now the error is text plus `isError: true`, and a test checks it.

## Practice questions
Practice: 1 B, 2 D, 3 A, 4 C, 5 A, 6 C, 7 B, 8 D, 9 B, 10 C, 11 D, 12 C, 13 A, 14 A, 15 D

## Reflection
- I learned how to build my own MCP server, test it, and deploy it to Cloudflare, and why Wrangler is used.
- The hard part was understanding and using the MCP Inspector, which I got comfortable with by testing the local and live servers step by step.
- Next I will learn how to build custom MCP servers for real businesses, so they can use them in ChatGPT or Claude to solve their own business problems.