Live MCP URL: https://learn-mcp-step-02.tahira-mcp.workers.dev/mcp

# Step 02: Designing Good Tools — Notes

## What I built
A Stockroom notes toolset on a remote MCP server, deployed as its own Worker `learn-mcp-step-02`:
- `list_notes`: lists saved notes, newest first, with id, title, date and a short preview.
- `get_note`: reads one note by id.
- `create_note`: saves a note (title 1 to 200 characters, body 1 to 10000).
- `delete_note`: permanently deletes a note by id (marked `destructiveHint`).

Notes live in its own Workers KV namespace `learn-mcp-step-02-notes`, bound as `NOTES`, never in the Worker's memory. Every tool returns structured content plus a text summary. Errors are plain recoverable text with `isError: true`.

## Moving to the cf CLI
The bootcamp moved from Wrangler to the Cloudflare CLI (`cf`) on 2026-12-08. I copied step 01, committed the plain copy, ran `cf migrate --dry-run` and then `cf migrate`, and finished by hand: Cloudflare's Vite plugin, `cf` scripts, `.cloudflare/types` in tsconfig, `cloudflareTest({ config: true })`, and I removed Wrangler. Step 01 still uses Wrangler and stays deployed.

## How to run and test
```bash
npm ci
npm run typecheck    # cf workers types && tsc
npm test             # Vitest in the Workers runtime, 14 tests, real simulated KV (no mock)
npm run dev          # cf dev
npm run deploy       # cf deploy
```

## Evidence

Claude calling `create_note`:

![Claude calling create_note](claude.png)

Claude calling `list_notes`:

![Claude calling list_notes](claude-list.png)

ChatGPT calling `create_note`:

![ChatGPT calling create_note](chatgpt.png)

ChatGPT calling `list_notes`:

![ChatGPT calling list_notes](chatgpt-list.png)

## Found in live testing (tool design)
1. `list_notes` first returned note ids only in `structuredContent`. Claude and ChatGPT read the text, so they saw only a count, guessed an id and failed. Fix: the text now lists id, date, title and preview for every note.
2. ChatGPT saved "Save a note" prompts into its own built-in memory instead of calling `create_note`. I rewrote the descriptions to start with "Stockroom Notes" and to say when to use each tool. After that it picked the tool in my tests, though its built-in memory can still compete.
3. Claude asked which note to delete when two notes had similar titles, which is the right behaviour for a permanent delete.
4. KV is eventually consistent: right after a delete, `list_notes` can show the key for a few seconds with no title.
5. My first tests used a hand-written mock KV, which hid a bug (KV `list` is alphabetical and `limit` applies before sorting). I switched to the real simulated KV, and I now keep title, date and preview in KV metadata, sort all keys, then apply the limit.

See `TOOL-DESIGN.md` for the bad versus good tool comparison (`src/bad-example.ts` is not registered).

## Practice questions
Not done yet.

## Reflection
- I learned how to connect my server to Cloudflare and set up storage for it (a Workers KV namespace). I built four tools (list notes, get a note, save a note and delete a note), and I learned how to design each one.
- The hard part was that I could not understand the MCP at first, and I kept getting errors when I tested it. Another problem was that when I connected it to ChatGPT, it used its own memory instead of my tool, so I had to tell it to use the tool. Everything feels hard at the start because I am still learning to build MCP servers, but it was a good experience.
- Next, I will learn on my own how to build my own version of this (a clone) and how to connect it to Cloudflare. I want to build my own MCPs and apps where people can give a few custom prompts and build their own MCP, so that making an MCP is easy for everyone. I am still thinking about it and will see how it goes.
