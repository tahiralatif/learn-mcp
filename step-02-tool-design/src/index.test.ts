import { beforeEach, describe, expect, it } from "vitest";
import handler from "../src/index";

const headers = {
  "content-type": "application/json",
  host: "localhost",
  accept: "application/json, text/event-stream",
};

// Minimal in-memory KV mock for tests — implements the KVNamespace methods
// used by the notes tools (get, put, delete, list).
class MockKVNamespace {
  private store = new Map<string, string>();

  async get(key: string, type?: "json" | "text" | "arrayBuffer" | "stream"): Promise<any> {
    const val = this.store.get(key);
    if (val === undefined) return null;
    if (type === "json") return JSON.parse(val);
    return val;
  }

  async put(key: string, value: string | ArrayBuffer | ArrayBufferView | ReadableStream): Promise<void> {
    if (typeof value === "string") {
      this.store.set(key, value);
    } else {
      this.store.set(key, String(value));
    }
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async clear(): Promise<void> {
    this.store.clear();
  }

  async list(options?: { limit?: number; prefix?: string | null; cursor?: string | null }): Promise<{
    keys: Array<{ name: string; expiration?: number; metadata?: unknown }>;
    list_complete: boolean;
    cursor: string | null;
    cacheStatus: string | null;
  }> {
    const prefix = options?.prefix ?? "";
    const keys = Array.from(this.store.keys())
      .filter((k) => k.startsWith(prefix))
      .slice(0, options?.limit)
      .map((k) => ({ name: k }));
    return {
      keys,
      list_complete: true,
      cursor: null,
      cacheStatus: "none",
    };
  }
}

const mockKV = new MockKVNamespace();
const testEnv = { NOTES: mockKV };
const testCtx = {};

beforeEach(() => {
  mockKV.clear();
});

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
    fetch: (r: Request, e: unknown, c: unknown) => Promise<Response>;
  }).fetch(req, testEnv, testCtx);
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
      result: { structuredContent: { title: string; body: string; id: string } };
    };

    expect(fetched.result.structuredContent.id).toBe(id);
    expect(fetched.result.structuredContent.title).toBe(title);
    expect(fetched.result.structuredContent.body).toBe("Test body content");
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
