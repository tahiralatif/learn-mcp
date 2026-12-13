# Tool Design Comparison: Bad vs Good

This document compares a deliberately bad tool design (`src/bad-example.ts`) with the well-designed notes toolset (`src/index.ts`). Use this as a reference when designing tools for step 02 and beyond.

---

## Bad tool: `do_stuff` (src/bad-example.ts)

```ts
server.registerTool(
  "do_stuff",
  {
    inputSchema: z.object({}),
  },
  async () => {
    throw new Error("something went wrong");
  }
);
```

### What's wrong

| Issue | Why it matters |
|-------|---------------|
| **Vague name** (`do_stuff`) | The model searches tool names for words from the user's request. `do_stuff` matches nothing, so the model never picks it. |
| **No title** | Hosts and clients fall back to the raw name, which looks unprofessional and is hard to distinguish. |
| **No description** | The description is the contract — it's the only thing the model reads before deciding to call the tool. Without it, the model cannot tell when to use this tool or when to avoid it. |
| **Loose schema** (`z.object({})`) | Accepts anything, validates nothing. Invalid calls reach the handler and fail at runtime instead of being caught early with a clear message. |
| **No outputSchema** | No structured output for code or UI to consume. The model and any downstream widget must parse free text. |
| **No annotations** | The host cannot make safe permission choices (no `readOnlyHint`, `destructiveHint`, etc.). |
| **Throws opaque Error** | The model receives a raw exception instead of `isError: true` with a recoverable message. The model cannot suggest a next step to the user. |

---

## Good tool: notes toolset (src/index.ts)

### `list_notes`

```ts
server.registerTool(
  "list_notes",
  {
    title: "List Notes",
    description:
      "List saved account notes, newest first. Returns each note's ID, title, and a short preview. Use this when the user wants to see their notes or find a note ID. Use get_note to read a note's full body. Do NOT use this to create or delete notes.",
    inputSchema: z.object({
      limit: z.number().int().min(1).max(100).default(20).describe("..."),
    }),
    outputSchema: z.object({ notes: z.array(...) }),
    annotations: { readOnlyHint: true },
  },
  handler
);
```

| Design choice | Why it's good |
|--------------|---------------|
| **Clear name** (`list_notes`) | Uses words the user would say ("list", "notes"). Matches client on-demand tool search. |
| **Descriptive title** | Shows a helpful label in the host UI. |
| **Full description** | Says what it does, what it returns, when to use it, and when NOT to use it (disambiguates from `get_note` and `create_note`). |
| **Tight schema** | `limit` is an int between 1 and 100, default 20. Invalid values fail early with a clear message. |
| **Structured output** | `outputSchema` + `structuredContent` gives code reliable data; text fallback keeps it readable. |
| **`readOnlyHint: true`** | Host can auto-approve — no confirmation dialog needed for reads. |

### `get_note`

| Design choice | Why it's good |
|--------------|---------------|
| **Required `id`** | `z.string().min(1)` — empty ID fails validation before the handler runs. |
| **Description names sibling** | "Use list_notes first to find note IDs" — tells the model the prerequisite step. |
| **Recoverable error** | Returns `isError: true` with text "No note found… Use list_notes to see available notes" — a next step, not a dead end. |
| **No structuredContent on error** | Error response matches the error contract, not the outputSchema. |

### `create_note`

| Design choice | Why it's good |
|--------------|---------------|
| **Required fields** | `title` (1-200 chars) and `body` (1-10000 chars) — both validated by Zod before the handler. |
| **`destructiveHint: false`** | Not destructive — creates data, doesn't remove it. |
| **`idempotentHint: false`** | Not safe to retry blindly — each call creates a new note. |
| **Returns note ID** | The model can use the ID in follow-up calls to `get_note` or `delete_note`. |

### `delete_note`

| Design choice | Why it's good |
|--------------|---------------|
| **`destructiveHint: true`** | Host shows a confirmation dialog before calling — protects users from accidental deletion. |
| **Recoverable error** | "Nothing was deleted. Use list_notes to see available notes." — clear and actionable. |
| **Required `id`** | `z.string().min(1)` — empty ID fails validation. |

---

## Quick checklist for any new tool

- [ ] Name uses words the user would say (not `do_stuff` or `handle_data`)
- [ ] Title is set and helpful
- [ ] Description says what it does, what it returns, when to use it, and when NOT to use it
- [ ] Description names sibling tools for disambiguation
- [ ] Input schema is tight (required fields, string limits, enums where it makes sense)
- [ ] Every parameter has `.describe()`
- [ ] Output schema is set with `structuredContent` + text fallback
- [ ] Annotations are correct (`readOnlyHint`, `destructiveHint`, `idempotentHint`)
- [ ] Errors return `isError: true` with text only (no `structuredContent` on errors)
- [ ] Errors include a recovery hint ("Use list_notes to find valid IDs")
- [ ] Tool is registered in the handler factory (fresh server per request)

---

## Found in live testing

**Problem:** ChatGPT could not use `list_notes` effectively because note IDs existed only in `structuredContent`, not in the text content. Models read the text summary, saw "Found N note(s)..." without any IDs, then guessed an ID and failed.

**Fix:** The `list_notes` text content now lists each note on its own line with the full ID, date (YYYY-MM-DD), title, and preview — everything the model needs to make its next `get_note` call without guessing. The same applies to `get_note` (text includes ID, title, and full body), `create_note` (text includes ID and title), and `delete_note` (text includes ID).

**Rule:** Anything the model needs to reference in a follow-up call must appear in the text content, not only in `structuredContent`. Text is what models read; `structuredContent` is for code.

**Miss:** ChatGPT saved "Save a note: Karachi Foods wants a price list on Friday." to its built-in memory instead of calling `create_note`.

**Fix:** All four descriptions now start with "Stockroom Notes:" and state the trigger words (save, add, record, jot down, customer, account, call, follow-up) so the model reaches for the tool instead of its own memory.

**Rule:** Tool descriptions must name the product and list the user's trigger words; otherwise the model defaults to its own memory or tools.
