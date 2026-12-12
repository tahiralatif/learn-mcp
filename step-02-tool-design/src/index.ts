import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

type Note = {
  title: string;
  body: string;
  createdAt: string;
};

const NOTE_KEY_PREFIX = "note:";

// Module-level KV reference, set by fetch() before each request.
// Cloudflare bindings are identical for every request in a deployment,
// so a shared module variable is safe. Never keep note data here — only the
// KV namespace handle, which is the same for all requests.
let notes: KVNamespace | null = null;

const handler = createMcpHandler(
  async () => {
    if (!notes) {
      throw new Error("NOTES KV namespace is not bound to this Worker");
    }

    const server = new McpServer({
      name: "stockroom-notes",
      version: "1.0.0",
    });

    server.registerTool(
      "list_notes",
      {
        title: "List Notes",
        description:
          "List saved account notes, newest first. Returns each note's ID, title, and a short preview. Use this when the user wants to see their notes or find a note ID. Use get_note to read a note's full body. Do NOT use this to create or delete notes.",
        inputSchema: z.object({
          limit: z
            .number()
            .int()
            .min(1)
            .max(100)
            .default(20)
            .describe("Maximum number of notes to return (1-100, default 20)."),
        }),
        outputSchema: z.object({
          notes: z.array(
            z.object({
              id: z.string(),
              title: z.string(),
              preview: z.string(),
              createdAt: z.string(),
            })
          ),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ limit }) => {
        const list = await notes!.list({ limit });
        const notesList = await Promise.all(
          list.keys.map(async (key) => {
            const id = key.name.replace(NOTE_KEY_PREFIX, "");
            const raw = await notes!.get(key.name, "json");
            const note = (raw as Note | null) ?? {
              title: "",
              body: "",
              createdAt: "",
            };
            return {
              id,
              title: note.title,
              preview: note.body.slice(0, 80),
              createdAt: note.createdAt,
            };
          })
        );
        notesList.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return {
          content: [
            {
              type: "text",
              text: `Found ${notesList.length} note(s). Use get_note with a note ID to read the full body.`,
            },
          ],
          structuredContent: { notes: notesList },
        };
      }
    );

    server.registerTool(
      "get_note",
      {
        title: "Get Note",
        description:
          "Read a single note by its ID. Returns the note's title and full body. Use list_notes first to find note IDs. Returns an error if no note matches — use list_notes to find valid IDs. Do NOT use this to list all notes.",
        inputSchema: z.object({
          id: z.string().min(1).describe("The ID of the note to read (from list_notes)."),
        }),
        outputSchema: z.object({
          id: z.string(),
          title: z.string(),
          body: z.string(),
          createdAt: z.string(),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ id }) => {
        const raw = await notes!.get(`${NOTE_KEY_PREFIX}${id}`, "json");
        if (!raw) {
          return {
            content: [
              {
                type: "text",
                text: `No note found with ID "${id}". Use list_notes to see available notes and their IDs.`,
              },
            ],
            isError: true,
          };
        }
        const note = raw as Note;
        return {
          content: [
            {
              type: "text",
              text: `Note "${note.title}": ${note.body}`,
            },
          ],
          structuredContent: {
            id,
            title: note.title,
            body: note.body,
            createdAt: note.createdAt,
          },
        };
      }
    );

    server.registerTool(
      "create_note",
      {
        title: "Create Note",
        description:
          "Save a new account note. Requires both a title and body. Returns the new note's ID — use it with get_note or delete_note later. Do NOT use this to read or list existing notes.",
        inputSchema: z.object({
          title: z.string().min(1).max(200).describe("Note title (1-200 characters)."),
          body: z.string().min(1).max(10000).describe("Note body text (1-10000 characters)."),
        }),
        outputSchema: z.object({
          id: z.string(),
          title: z.string(),
          body: z.string(),
          createdAt: z.string(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
        },
      },
      async ({ title, body }) => {
        const id = crypto.randomUUID();
        const createdAt = new Date().toISOString();
        await notes!.put(
          `${NOTE_KEY_PREFIX}${id}`,
          JSON.stringify({ title, body, createdAt })
        );
        return {
          content: [
            {
              type: "text",
              text: `Created note "${title}" with ID ${id}.`,
            },
          ],
          structuredContent: { id, title, body, createdAt },
        };
      }
    );

    server.registerTool(
      "delete_note",
      {
        title: "Delete Note",
        description:
          "Permanently delete a note by its ID. Cannot be undone. Use list_notes to find the ID first. Returns an error if no note matches — nothing is deleted in that case.",
        inputSchema: z.object({
          id: z.string().min(1).describe("The ID of the note to delete (from list_notes)."),
        }),
        outputSchema: z.object({
          id: z.string(),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
        },
      },
      async ({ id }) => {
        const raw = await notes!.get(`${NOTE_KEY_PREFIX}${id}`);
        if (!raw) {
          return {
            content: [
              {
                type: "text",
                text: `No note found with ID "${id}". Nothing was deleted. Use list_notes to see available notes.`,
              },
            ],
            isError: true,
          };
        }
        await notes!.delete(`${NOTE_KEY_PREFIX}${id}`);
        return {
          content: [
            {
              type: "text",
              text: `Deleted note with ID ${id}.`,
            },
          ],
          structuredContent: { id },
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
  async fetch(
    request: Request,
    env: unknown,
    ctx: ExecutionContext
  ): Promise<Response> {
    if (env && typeof env === "object" && "NOTES" in env) {
      notes = (env as { NOTES: KVNamespace }).NOTES;
    }
    return handler(request, env, ctx);
  },
};
