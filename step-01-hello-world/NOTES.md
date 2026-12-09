# Step 01: Hello World — Notes

## How to run

From inside `step-01-hello-world/`:

```bash
npm install          # install dependencies (package.json pins all versions)
npm run typecheck    # wrangler types && tsc
npm run dev          # wrangler dev — starts local Worker on http://127.0.0.1:8787
```

The Worker entry point is `src/index.ts`. It serves `/mcp` via `createMcpHandler` from `agents/mcp/server` (MCP SDK v2), with no auth.

## How to test

```bash
npm test             # vitest run
```

Test file: `src/index.test.ts`. It sends real JSON-RPC `tools/call` and `tools/list` HTTP requests to `/mcp` through the Worker handler (not direct function calls). Covers:

- `greet` with a valid name → greeting returned
- `greet` with empty/missing/oversized name → validation error
- `get_time` with no timezone → UTC time returned
- `get_time` with a named IANA timezone → correct timezone
- `get_time` with a bad timezone → clear error message
- `tools/list` → both tools listed
- 20 concurrent `greet` calls → each response contains its own name (statelessness)

## How to deploy

```bash
npm run deploy       # wrangler deploy — deploys to *.workers.dev as learn-mcp-step-01
```

You must run `wrangler login` once to authenticate with your Cloudflare account before deploying. After deploying, note the public `/mcp` URL (e.g. `https://learn-mcp-step-01.<your-subdomain>.workers.dev/mcp`) and use it to connect from claude.ai, Claude Desktop, and ChatGPT as a custom MCP server.

Never commit `.dev.vars` — copy `.dev.vars.example` to `.dev.vars` locally if you need local environment variables.

## Live /mcp URL

TODO: fill in after first deploy

## Practice questions

TODO: add your answers here

## Reflection

1. What I learned:
TODO

2. What was hard and how I got past it:
TODO

3. What I will learn next on my own:
TODO
