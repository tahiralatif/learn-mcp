Live MCP URL: https://learn-mcp-step-03.tahira-mcp.workers.dev/mcp

# Step 03: Resources and Prompts — Notes

## What I built
A Stockroom notes server deployed as its own Worker `learn-mcp-step-03`, exposing:
- Four tools: `list_notes`, `get_note`, `create_note`, `delete_note` (same as step 02)
- One resource template: `note://{id}`, so each note is a readable MCP resource (the note's text)
- One prompt: `summarize_notes`, with an optional `keyword` argument

Notes live in its own Workers KV namespace `learn-mcp-step-03-notes`, bound as `NOTES`. A missing note returns a real MCP error (`Resource not found`). The server sends a `resources/list_changed` notification after a note is created or deleted.

## Tool, resource or prompt
- `list_notes`, `get_note`, `create_note`, `delete_note` are **tools**. The model chooses when to call them from their descriptions, and they do things (read, create, delete).
- `note://{id}` is a **resource**. It is read-only data at a fixed address that the host app or the user chooses to attach. The model does not choose it on its own.
- `summarize_notes` is a **prompt**. It is a named message template that the user picks. It only builds a message; the model then does the work with the tools.

## Why prompts are rarely used today and how skills over MCP (step 10) differ
Prompts are still in the MCP spec, but few servers use them and clients show them in different ways (in Claude the prompt arrived as an attached file). The user has to pick a prompt, so it only helps when the user knows it exists. Skills over MCP (step 10) are reusable procedures that the server offers and the model loads itself when the task needs them, so they work better across clients.

## The notification limit
`resources/list_changed` only reaches clients that have an open `subscriptions/listen` stream on the same handler, because this server is stateless. A client without that stream does not see it. I did not test this with a `subscriptions/listen` stream yet.

## How to run and test
```bash
npm ci
npm run typecheck    # cf workers types && tsc
npm test             # Vitest in the Workers runtime, 20 tests, real simulated KV (no mock)
npm run dev          # cf dev
npm run deploy       # cf deploy
```

## Evidence

Claude running the `summarize_notes` prompt (Claude shows it as an attached file `summarize_notes_text`, then calls the tools):

![Claude running the prompt](claude.png)

Claude's + menu: it lists the prompt "Summarize Notes", but I did not find a way to attach a note as a resource:

![Claude menu](claude-menu.png)

ChatGPT running the `summarize_notes` prompt:

![ChatGPT running the prompt](chatgpt.png)

ChatGPT's plugin picker (cropped):

![ChatGPT menu](chatgpt-menu.png)

MCP Inspector reading a note as a resource, the `note://{id}` template, and the prompt:

![Inspector resource](inspector-resource.png)
![Inspector template](inspector-template.png)
![Inspector prompt](inspector-prompt.png)

## Found in live testing
1. In Claude the prompt arrives as an attached file (`summarize_notes_text`) and Claude then calls `list_notes` and `get_note` itself. The `keyword` argument does not filter anything on the server: the prompt only builds a message, and the model does the searching.
2. ChatGPT also ran the prompt. In Claude's menu I did not find a way to attach a note as a resource, and in ChatGPT I only checked the plugin picker. I could read a note as a resource in the MCP Inspector (`resources/read` and the `note://{id}` template).
3. In the Inspector every note shows the same label "Notes", because the resource has one fixed title, so users cannot tell the notes apart.
4. ChatGPT created duplicate notes from one "Save a note" request (the create tool is not idempotent), and it offered to "update" a note, which this server does not have.
5. A missing note now returns a real MCP error (`Resource not found`), and the Inspector log shows `resources/read` working.

## Practice questions
Practice: 1 D, 2 A, 3 B, 4 C, 5 D, 6 A, 7 B, 8 C, 9 D, 10 B, 11 C, 12 B, 13 A, 14 D, 15 A

## Reflection
- I learned how to connect my own connector in Claude and ChatGPT and use it from chat: the model calls my server's tools to save, list and delete notes, and I tested my own MCP this way. I also saw that the prompt is something I pick myself from the + menu, while the model calls the tools.
- The hard part was testing again and again: I had to fix errors and redeploy several times.
- Next, I will build an MCP for a real business on my own, test it in ChatGPT so the business can do its work through chat, and then sell it. 
