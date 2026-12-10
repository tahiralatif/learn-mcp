import { describe, expect, it } from "vitest";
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
  return (handler as { fetch: (r: Request) => Promise<Response> }).fetch(req);
}

async function mcpJson(
  method: string,
  params?: unknown,
  id: number = 1
): Promise<unknown> {
  const res = await mcpRequest(method, params, id);
  const text = await res.text();
  // SSE format: "event: message\ndata: {json}\n\n"
  const dataLine = text.split("\n").find((line) => line.startsWith("data: "));
  if (!dataLine) throw new Error(`No SSE data line in: ${text}`);
  return JSON.parse(dataLine.slice("data: ".length));
}

describe("greet tool", () => {
  it("returns a greeting for a valid name", async () => {
    const result = (await mcpJson("tools/call", {
      name: "greet",
      arguments: { name: "Ada" },
    })) as {
      result: {
        content: Array<{ type: string; text: string }>;
      };
    };

    expect(result.result.content[0].text).toContain("Hello, Ada!");
    expect(result.result.content[0].text).toContain("Stockroom");
  });

  it("rejects an empty name with isError", async () => {
    const result = (await mcpJson("tools/call", {
      name: "greet",
      arguments: { name: "" },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("validation error");
  });

  it("rejects a missing name with isError", async () => {
    const result = (await mcpJson("tools/call", {
      name: "greet",
      arguments: {},
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("validation error");
  });

  it("rejects a name over 100 characters with isError", async () => {
    const result = (await mcpJson("tools/call", {
      name: "greet",
      arguments: { name: "x".repeat(101) },
    })) as {
      result: { isError: true; content: Array<{ text: string }> };
    };

    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("validation error");
  });
});

describe("get_time tool", () => {
  it("returns the current time in UTC by default", async () => {
    const result = (await mcpJson("tools/call", {
      name: "get_time",
      arguments: {},
    })) as {
      result: {
        content: Array<{ type: string; text: string }>;
        structuredContent: { time: string; timezone: string };
      };
    };

    expect(result.result.content[0].text).toContain("UTC");
    const parsed = new Date(result.result.structuredContent.time + "Z");
    expect(parsed.getTime()).toBeGreaterThan(Date.now() - 120_000);
    expect(parsed.getTime()).toBeLessThan(Date.now() + 120_000);
    expect(result.result.structuredContent.timezone).toBe("UTC");
  });

  it("returns the current time for a named IANA timezone", async () => {
    const result = (await mcpJson("tools/call", {
      name: "get_time",
      arguments: { timezone: "America/New_York" },
    })) as {
      result: {
        structuredContent: { timezone: string };
      };
    };

    expect(result.result.structuredContent.timezone).toBe("America/New_York");
  });

  it("returns a clear error for a bad timezone", async () => {
    const result = (await mcpJson("tools/call", {
      name: "get_time",
      arguments: { timezone: "Not/A_Timezone" },
    })) as {
      result: { isError: true; content: Array<{ text: string }>; structuredContent?: unknown };
    };

    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("Unknown timezone");
    expect(result.result.structuredContent).toBeUndefined();
  });
});

describe("tools/list", () => {
  it("lists both tools", async () => {
    const result = (await mcpJson("tools/list")) as {
      result: {
        tools: Array<{ name: string; inputSchema: unknown }>;
      };
    };

    const names = result.result.tools.map((t) => t.name);
    expect(names).toContain("greet");
    expect(names).toContain("get_time");
  });
});

describe("concurrency (statelessness)", () => {
  it("handles 20 concurrent greet calls with different names", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `User-${String(i + 1).padStart(2, "0")}`);

    const responses = await Promise.all(
      names.map((name) =>
        mcpJson("tools/call", {
          name: "greet",
          arguments: { name },
        })
      )
    );

    responses.forEach((result, i) => {
      const r = result as { result: { content: Array<{ text: string }> } };
      const text = r.result.content[0].text;
      expect(text).toContain(`Hello, User-${String(i + 1).padStart(2, "0")}!`);
      expect(text).not.toContain(`Hello, User-${String(i + 2).padStart(2, "0")}!`);
    });
  });
});
