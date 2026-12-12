import { createMcpHandler } from "agents/mcp/server";
import { McpServer, ResourceTemplate, ServerNotifier } from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "cloudflare:workers";

type Note = {
  title: string;
  body: string;
  createdAt: string;
};

type NoteMetadata = {
  title: string;
  createdAt: string;
  preview: string;
};

const NOTE_KEY_PREFIX = "note:";
const LIST_PAGE_CAP = 1000;

const notes: KVNamespace = env.NOTES;

let notifier: ServerNotifier;

const handler = createMcpHandler(
  async () => {
    const server = new McpServer({
      name: "stockroom-notes",
      version: "1.0.0",
    });

    server.registerTool(
      "list_notes",
      {
        title: "List Notes",
        description:
          "Stockroom Notes: List saved account notes, newest first. Returns each note's ID, title, and a short preview. Use this when the user wants to see their notes or find a note ID. Use get_note to read a note's full body. Do NOT use this to create or delete notes.",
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
        const allKeys: Array<{ name: string }> = [];
        let cursor: string | null = null;
        let pages = 0;

        do {
          const result = (await notes.list({
            prefix: NOTE_KEY_PREFIX,
            cursor,
            limit: 1000,
          })) as {
            keys: Array<{ name: string }>;
            cursor: string | null;
            list_complete: boolean;
          };
          allKeys.push(...result.keys);
          cursor = result.cursor;
          pages += 1;
        } while (cursor !== null && pages < LIST_PAGE_CAP / 1000);

        const notesList = await Promise.all(
          allKeys.map(async (key) => {
            const meta = (await notes.getWithMetadata<NoteMetadata>(
              key.name,
              "json"
            )) as { value: NoteMetadata | null; metadata: NoteMetadata } | null;
            const id = key.name.replace(NOTE_KEY_PREFIX, "");
            const m = meta?.metadata ?? {
              title: "",
              createdAt: "",
              preview: "",
            };
            return {
              id,
              title: m.title,
              preview: m.preview,
              createdAt: m.createdAt,
            };
          })
        );

        notesList.sort((a, b) => {
          if (b.createdAt !== a.createdAt) {
            return b.createdAt.localeCompare(a.createdAt);
          }
          return b.id.localeCompare(a.id);
        });

        const limited = notesList.slice(0, limit);
        const lines = limited.map((n) => {
          const date = n.createdAt.slice(0, 10);
          return `- ID: ${n.id} | ${date} | ${n.title} | ${n.preview}`;
        });
        const textBody =
          limited.length > 0
            ? `Notes (newest first):\n${lines.join("\n")}\nUse get_note with an ID from above to read a note's full body.`
            : "No notes found. Use create_note to add one.";
        return {
          content: [
            {
              type: "text",
              text: textBody,
            },
          ],
          structuredContent: { notes: limited },
        };
      }
    );

    server.registerTool(
      "get_note",
      {
        title: "Get Note",
        description:
          "Stockroom Notes: Read a single note by its ID. Returns the note's title and full body. Use list_notes first to find note IDs. Returns an error if no note matches — use list_notes to find valid IDs. Do NOT use this to list all notes.",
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
        const raw = await notes.get(`${NOTE_KEY_PREFIX}${id}`, "json");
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
              text: `ID: ${id} | "${note.title}": ${note.body}`,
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
          "Save a new account note to Stockroom Notes (the team's sales notes for customers and accounts). Use this whenever the user asks to save, add, record or jot down a note about a customer, account, call or follow-up, even if they just say 'save a note'. Returns the new note's ID. Do NOT use this to read or list existing notes.",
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
        const preview = body.slice(0, 80);
        await notes.put(
          `${NOTE_KEY_PREFIX}${id}`,
          JSON.stringify({ title, body, createdAt }),
          { metadata: { title, createdAt, preview } }
        );
        notifier.resourcesChanged();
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
          "Stockroom Notes: Permanently delete a note by its ID. Cannot be undone. Use list_notes to find the ID first. Returns an error if no note matches — nothing is deleted in that case.",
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
        const raw = await notes.get(`${NOTE_KEY_PREFIX}${id}`);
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
        await notes.delete(`${NOTE_KEY_PREFIX}${id}`);
        notifier.resourcesChanged();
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

    // Resource template: note://{id}
    server.registerResource(
      "list_notes",
      new ResourceTemplate("note://{id}", {
        list: async () => {
          const result = await notes.list({ prefix: NOTE_KEY_PREFIX, limit: 1000 });
          const resources = await Promise.all(
            result.keys.map(async (key) => {
              const meta = (await notes.getWithMetadata<NoteMetadata>(
                key.name,
                "json"
              )) as { value: NoteMetadata | null; metadata: NoteMetadata } | null;
              const id = key.name.replace(NOTE_KEY_PREFIX, "");
              const m = meta?.metadata ?? {
                title: "",
                createdAt: "",
                preview: "",
              };
              return {
                uri: `note://${id}`,
                name: m.title,
                mimeType: "text/plain",
              };
            })
          );
          return { resources };
        },
      }),
      {
        title: "Notes",
        mimeType: "text/plain",
      },
      async (uri, variables) => {
        const id = (variables as { id?: string }).id;
        if (!id) {
          return {
            contents: [{ uri: uri.href, mimeType: "text/plain", text: `Note not found: missing id` }],
          };
        }
        const raw = await notes.get(`${NOTE_KEY_PREFIX}${id}`, "json");
        if (!raw) {
          return {
            contents: [{ uri: uri.href, mimeType: "text/plain", text: `Note not found: ${id}` }],
          };
        }
        const note = raw as Note;
        return {
          contents: [{ uri: uri.href, mimeType: "text/plain", text: note.body }],
        };
      }
    );

    // Prompt: summarize_notes
    server.registerPrompt(
      "summarize_notes",
      {
        title: "Summarize Notes",
        description: "Create a summary of your Stockroom Notes",
        argsSchema: z.object({
          tag: z.string().optional().describe("Optional tag to filter notes"),
        }),
      },
      async ({ tag }) => {
        const messages = [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: tag
                ? `Please summarize the notes with tag "${tag}" from Stockroom Notes. Use the notes tools and resources to find and read the relevant notes.`
                : `Please summarize all notes from Stockroom Notes. Use the notes tools and resources to find and read the notes.`,
            },
          },
        ];
        return { messages };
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

// Capture notifier after createMcpHandler returns
notifier = handler.notify;

export default {
  async fetch(
    request: Request,
    _env: unknown,
    ctx: ExecutionContext
  ): Promise<Response> {
    return handler(request, _env, ctx);
  },
};
