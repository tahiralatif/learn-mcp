Live MCP URL: https://learn-mcp-step-03.tahira-mcp.workers.dev/mcp

# Step 03: Resources and Prompts — Notes

## What I built
A Stockroom notes server deployed as its own Worker `learn-mcp-step-03`, exposing:
- Four tools: `list_notes`, `get_note`, `create_note`, `delete_note` (same as step 02)
- One resource template: `note://{id}` — each note published as a readable MCP resource
- One prompt: `summarize_notes` — optional `keyword` argument for summarizing notes

Notes live in its own Workers KV namespace `learn-mcp-step-03-notes`, bound as `NOTES`.

## Tool, resource or prompt

- `list_notes`, `get_note`, `create_note`, `delete_note` — **tools**. The model chooses when to call them based on descriptions; they perform actions (read, create, delete).
- `note://{id}` — **resource**. Read-only data at a fixed URI that the host app or user chooses to attach; the model does not choose it on its own.
- `summarize_notes` — **prompt**. A named message template the user picks from a slash menu; it returns messages for the model to fill in.

## Why prompts are rarely used today and how skills over MCP (step 10) differ
Prompts remain in the MCP spec but few servers use them; clients surface them inconsistently and models rarely pick them on their own. Skills over MCP (step 10) are the modern alternative: they are reusable procedures served by the server, loaded by the model when the task needs them, rather than waiting for a user to pick them from a menu.

## The notification limit
`resourcesChanged()` notifications only reach clients that have an open `subscriptions/listen` stream on the same handler. A client that has not subscribed, or that reconnected on a different Worker copy, will not see the notification until it re-subscribes.

## How to run and test
```bash
npm ci
npm run typecheck    # cf workers types && tsc
npm test             # Vitest in the Workers runtime, 20 tests, real simulated KV (no mock)
npm run dev          # cf dev
npm run deploy       # cf deploy
```

## Evidence

Claude attaching a note as a resource:

![Claude attaching note as resource](claude.png)

ChatGPT attaching a note as a resource:

![ChatGPT attaching note as resource](chatgpt.png)

## Found in live testing
To fill in after I test in Claude and ChatGPT

## Practice questions
Not done yet.

## Reflection
- <what I learned>
- <what was hard and how I got past it>
- <what I will learn next on my own> 
