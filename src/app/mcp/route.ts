import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { NextRequest } from "next/server";
import { requireBearerAuth } from "@/server/auth/middleware";
import { createTwiggyMcpServer } from "@/server/mcp/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

async function withCorsHeaders(res: Response): Promise<Response> {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  if (res.status === 202 || res.status === 204 || res.body === null) {
    return new Response(null, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  }
  const body = await res.arrayBuffer();
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function jsonRpcErrorResponse(
  status: number,
  code: number,
  message: string,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    ...CORS_HEADERS,
    ...extraHeaders,
  });
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code, message },
      id: null,
    }),
    { status, headers },
  );
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return jsonRpcErrorResponse(
    405,
    -32000,
    "Method not allowed on stateless MCP endpoint. Use POST.",
    { Allow: "POST, OPTIONS" },
  );
}

export async function DELETE() {
  return jsonRpcErrorResponse(
    405,
    -32000,
    "Method not allowed on stateless MCP endpoint. Use POST.",
    { Allow: "POST, OPTIONS" },
  );
}

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireBearerAuth(req);
  } catch {
    return jsonRpcErrorResponse(
      401,
      -32001,
      "Unauthorized: valid Bearer token required",
    );
  }

  const rawBody = await req.text();
  try {
    JSON.parse(rawBody);
  } catch {
    return jsonRpcErrorResponse(400, -32700, "Parse error: invalid JSON");
  }

  const headers = new Headers(req.headers);
  const accept = headers.get("accept")?.toLowerCase() ?? "";
  if (
    !accept.includes("application/json") ||
    !accept.includes("text/event-stream")
  ) {
    headers.set("accept", "application/json, text/event-stream");
  }
  if (!headers.get("content-type")) {
    headers.set("content-type", "application/json");
  }

  const normalizedReq = new Request(req.url, {
    method: "POST",
    headers,
    body: rawBody,
  });

  const server = createTwiggyMcpServer({ user, source: "mcp_http" });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const mcpRes = await transport.handleRequest(normalizedReq);
    return await withCorsHeaders(mcpRes);
  } finally {
    await Promise.allSettled([transport.close(), server.close()]);
  }
}
