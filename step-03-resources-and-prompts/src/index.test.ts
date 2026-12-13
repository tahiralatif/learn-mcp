import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { reset } from "cloudflare:test";
import { createExecutionContext } from "cloudflare:test";
import handler from "../src/index";

const headers = {
  "content-type": "application/json",
  host: "localhost",
  accept: "application/json, text/event-stream",
};

async function mcpRequest(
  method: string,
  params?: unknown,
  id: number = 1
): Promise<Response> {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id,
    method,
    params: params ?? {},
  });
  const req = new Request("http://localhost/mcp", {
    method: "POST",
    headers,
    body,
  });
  return (handler as {
    fetch: (r: Request, e: unknown, c: ExecutionContext) => Promise<Response>;
  }).fetch(req, env, createExecutionContext());
}

async function mcpJson(
  method: string,
  params?: unknown,
  id: number = 1
): Promise<unknown> {
  const res = await mcpRequest(method, params, id);
  const text = await res.text();
  const dataLine = text.split("\n").find((line) => line.startsWith("data: "));
  if (!dataLine) throw new Error(`No SSE data line in: ${text}`);
  return JSON.parse(dataLine.slice("data: ".length));
}

function uniqueTitle(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

beforeEach(async () => {
  await reset();
});

describe("list_notes tool", () => {
  it("returns an empty list when no notes exist", async () => {
    const result = (await mcpJson("tools/call", {
      name: "list_notes",
      arguments: {},
    })) as {
      result: {
        structuredContent: {
          notes: Array<{ id: string; title: string; preview: string; createdAt: string }>;
        };
      };
    };

    expect(result.result.structuredContent.notes).toEqual([]);
  });

  it("text content includes each note's id and title", async () => {
    const title = uniqueTitle("TextContentTest");
    const created = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "Some body text for preview" },
    })) as { result: { structuredContent: { id: string } } };

    const id = created.result.structuredContent.id;

    const listed = (await mcpJson("tools/call", {
      name: "list_notes",
      arguments: {},
    })) as { result: { content: Array<{ text: string }> } };

    const text = listed.result.content[0].text;
    expect(text).toContain(id);
    expect(text).toContain(title);
    expect(text).toContain("Use get_note with an ID");
  });

  it("returns notes limited to the requested limit", async () => {
    const title = uniqueTitle("LimitTest");
    await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "limit test body" },
    });

    const result = (await mcpJson("tools/call", {
      name: "list_notes",
      arguments: { limit: 1 },
    })) as {
      result: {
        structuredContent: {
          notes: Array<{ id: string; title: string }>;
        };
      };
    };

    expect(result.result.structuredContent.notes.length).toBeLessThanOrEqual(1);
  });

  it("returns newest notes first when more notes exist than the limit", async () => {
    const ids: string[] = [];
    for (let i = 1; i <= 15; i++) {
      const created = (await mcpJson("tools/call", {
        name: "create_note",
        arguments: {
          title: `Note-${i}`,
          body: `Body ${i}`,
        },
      })) as { result: { structuredContent: { id: string } } };
      ids.push(created.result.structuredContent.id);
      await new Promise((r) => setTimeout(r, 5));
    }

    const result = (await mcpJson("tools/call", {
      name: "list_notes",
      arguments: { limit: 5 },
    })) as {
      result: {
        structuredContent: {
          notes: Array<{ id: string; title: string; createdAt: string }>;
        };
      };
    };

    const notes = result.result.structuredContent.notes;
    expect(notes.length).toBe(5);
    expect(notes[0].title).toBe("Note-15");
    expect(notes[4].title).toBe("Note-11");

    for (let i = 0; i < notes.length; i++) {
      expect(notes[i].title).toBe(`Note-${15 - i}`);
    }
  });
});

describe("get_note tool", () => {
  it("returns a note by id after creating it", async () => {
    const title = uniqueTitle("GetNoteTest");
    const created = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "Test body content" },
    })) as {
      result: { structuredContent: { id: string } };
    };

    const id = created.result.structuredContent.id;

    const fetched = (await mcpJson("tools/call", {
      name: "get_note",
      arguments: { id },
    })) as {
      result: {
        structuredContent: { title: string; body: string; id: string };
        content: Array<{ text: string }>;
      };
    };

    expect(fetched.result.structuredContent.id).toBe(id);
    expect(fetched.result.structuredContent.title).toBe(title);
    expect(fetched.result.structuredContent.body).toBe("Test body content");
    expect(fetched.result.content[0].text).toContain(id);
    expect(fetched.result.content[0].text).toContain(title);
    expect(fetched.result.content[0].text).toContain("Test body content");
  });

  it("returns an isError for a missing note id", async () => {
    const result = (await mcpJson("tools/call", {
      name: "get_note",
      arguments: { id: "does-not-exist" },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("No note found");
    expect(result.result.content[0].text).toContain("list_notes");
  });

  it("returns an isError for an empty id", async () => {
    const result = (await mcpJson("tools/call", {
      name: "get_note",
      arguments: { id: "" },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
  });
});

describe("create_note tool", () => {
  it("creates a note and returns its id", async () => {
    const title = uniqueTitle("CreateNoteTest");
    const result = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "New body text" },
    })) as {
      result: { structuredContent: { id: string; title: string; body: string } };
    };

    expect(result.result.structuredContent.title).toBe(title);
    expect(result.result.structuredContent.body).toBe("New body text");
    expect(typeof result.result.structuredContent.id).toBe("string");
    expect(result.result.structuredContent.id.length).toBeGreaterThan(0);
  });

  it("rejects a missing title", async () => {
    const result = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { body: "body only" },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
  });

  it("rejects a title over 200 characters", async () => {
    const result = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title: "x".repeat(201), body: "ok" },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
  });
});

describe("delete_note tool", () => {
  it("deletes a note and get_note fails afterwards", async () => {
    const title = uniqueTitle("DeleteNoteTest");
    const created = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "will be gone" },
    })) as {
      result: { structuredContent: { id: string } };
    };

    const id = created.result.structuredContent.id;

    const deleted = (await mcpJson("tools/call", {
      name: "delete_note",
      arguments: { id },
    })) as {
      result: { structuredContent: { id: string } };
    };

    expect(deleted.result.structuredContent.id).toBe(id);

    const fetched = (await mcpJson("tools/call", {
      name: "get_note",
      arguments: { id },
    })) as {
      result: { isError: true };
    };

    expect(fetched.result.isError).toBe(true);
  });

  it("returns an isError for a missing note id", async () => {
    const result = (await mcpJson("tools/call", {
      name: "delete_note",
      arguments: { id: "does-not-exist" },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("Nothing was deleted");
  });
});

describe("tools/list", () => {
  it("lists all four notes tools", async () => {
    const result = (await mcpJson("tools/list")) as {
      result: {
        tools: Array<{ name: string; inputSchema: unknown }>;
      };
    };

    const names = result.result.tools.map((t) => t.name);
    expect(names).toContain("list_notes");
    expect(names).toContain("get_note");
    expect(names).toContain("create_note");
    expect(names).toContain("delete_note");
    expect(names.length).toBe(4);
  });
});

describe("concurrency (statelessness)", () => {
  it("handles 20 concurrent create_note calls with different titles", async () => {
    const titles = Array.from(
      { length: 20 },
      (_, i) => `Concurrent-${String(i + 1).padStart(2, "0")}-${Date.now()}`
    );

    const responses = await Promise.all(
      titles.map((title) =>
        mcpJson("tools/call", {
          name: "create_note",
          arguments: { title, body: "concurrent test body" },
        })
      )
    );

    responses.forEach((result, i) => {
      const r = result as { result: { structuredContent: { title: string } } };
      expect(r.result.structuredContent.title).toBe(titles[i]);
    });
  });
});

describe("resources/list", () => {
  it("returns an empty list when no notes exist", async () => {
    const result = (await mcpJson("resources/list")) as {
      result: { resources: Array<{ uri: string; name?: string }> };
    };

    expect(result.result.resources).toEqual([]);
  });

  it("returns notes as resources after creating them", async () => {
    const title = uniqueTitle("ResourceTest");
    const created = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "resource test body" },
    })) as { result: { structuredContent: { id: string } } };

    const result = (await mcpJson("resources/list")) as {
      result: { resources: Array<{ uri: string; name: string }> };
    };

    const resources = result.result.resources;
    expect(resources.length).toBeGreaterThan(0);
    // Each listed resource must have its own title (note title or id as fallback)
    const noteResource = resources.find((r) => r.uri === `note://${created.result.structuredContent.id}`);
    expect(noteResource).toBeDefined();
    expect(noteResource!.name).toBe(title);
  });
});

describe("resources/read", () => {
  it("returns note text for a valid note://{id} URI", async () => {
    const title = uniqueTitle("ReadResourceTest");
    const created = (await mcpJson("tools/call", {
      name: "create_note",
      arguments: { title, body: "read me please" },
    })) as { result: { structuredContent: { id: string } } };

    const id = created.result.structuredContent.id;

    const result = (await mcpJson("resources/read", {
      uri: `note://${id}`,
    })) as {
      result: { contents: Array<{ uri: string; mimeType?: string; text: string }> };
    };

    const text = result.result.contents[0].text;
    expect(text).toBe("read me please");
  });

  it("returns a JSON-RPC error for a missing note://{id} URI", async () => {
    const result = (await mcpJson("resources/read", {
      uri: "note://does-not-exist",
    })) as {
      error: { code: number; message: string };
    };

    expect(result.error).toBeDefined();
    expect(result.error.message).toContain("Note not found");
  });
});

describe("prompts/summarize_notes", () => {
  it("returns messages without keyword", async () => {
    const result = (await mcpJson("prompts/get", {
      name: "summarize_notes",
      arguments: {},
    })) as {
      result: { messages: Array<{ role: string; content: { type: string; text: string } }> };
    };

    expect(result.result.messages.length).toBeGreaterThan(0);
    const text = result.result.messages[0].content.text;
    expect(text).toContain("Stockroom Notes");
    expect(text).toContain("summarize");
  });

  it("returns messages with keyword", async () => {
    const result = (await mcpJson("prompts/get", {
      name: "summarize_notes",
      arguments: { keyword: "pricing" },
    })) as {
      result: { messages: Array<{ role: string; content: { type: string; text: string } }> };
    };

    expect(result.result.messages.length).toBeGreaterThan(0);
    const text = result.result.messages[0].content.text;
    expect(text).toContain('"pricing"');
    expect(text).toContain("Stockroom Notes");
  });
});
