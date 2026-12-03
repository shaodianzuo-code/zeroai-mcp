import { createMcpHandler } from '@modelcontextprotocol/server';
import { DEFAULT_API_BASE, DEFAULT_SITE_ORIGIN, DISCLAIMER } from './copy.js';
import { createServer } from './server.js';
import { StorefrontClient } from './storefront.js';

export interface Env {
  ZEROAI_API_BASE?: string;
  ZEROAI_SITE_ORIGIN?: string;
}

type Handler = ReturnType<typeof createMcpHandler>;

let handler: Handler | undefined;

function configuredValue(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

function getHandler(env: Env): Handler {
  if (handler) return handler;
  const store = new StorefrontClient({
    apiBase: configuredValue(env.ZEROAI_API_BASE, DEFAULT_API_BASE),
    siteOrigin: configuredValue(env.ZEROAI_SITE_ORIGIN, DEFAULT_SITE_ORIGIN),
  });
  handler = createMcpHandler(() => createServer(store));
  return handler;
}

function cors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  headers.set(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID, Authorization',
  );
  headers.set('Access-Control-Expose-Headers', 'MCP-Protocol-Version, Mcp-Session-Id');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

const worker = {
  async fetch(request: Request, env: Env = {}): Promise<Response> {
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    const path = new URL(request.url).pathname;
    if (path === '/' || path === '') {
      return cors(text(200, `ZeroAi MCP\n只读。${DISCLAIMER}\nStreamable HTTP: /mcp\n`));
    }
    if (path !== '/mcp' && path !== '/mcp/') return cors(text(404, 'Not found\n'));
    try {
      return cors(await getHandler(env).fetch(request));
    } catch (error) {
      console.error(error instanceof Error ? error.message : 'worker error');
      return cors(text(500, `服务暂时不可用。请稍后重试。${DISCLAIMER}\n`));
    }
  },
};

export default worker;
