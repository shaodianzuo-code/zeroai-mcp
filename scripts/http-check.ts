import worker from '../dist/worker.js';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function rpc(body: unknown, sessionId?: string): Promise<{ status: number; text: string; sessionId: string | null }> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-03-26',
  });
  if (sessionId) headers.set('Mcp-Session-Id', sessionId);
  const response = await worker.fetch(
    new Request('https://zeroai-mcp.example/mcp', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  );
  return {
    status: response.status,
    text: await response.text(),
    sessionId: response.headers.get('mcp-session-id'),
  };
}

const home = await worker.fetch(new Request('https://zeroai-mcp.example/'));
assert(home.status === 200, `home ${home.status}`);
assert((await home.text()).includes('质保订阅，封号有保障，售后有人管'), 'home disclaimer');

const init = await rpc({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'http-check', version: '0.0.0' },
  },
});
assert(init.status === 200, `initialize ${init.status} ${init.text.slice(0, 400)}`);
assert(init.text.includes('zeroai-mcp'), init.text.slice(0, 400));

const listed = await rpc(
  { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
  init.sessionId ?? undefined,
);
assert(listed.status === 200, `tools/list ${listed.status} ${listed.text.slice(0, 400)}`);
for (const name of ['list_categories', 'search_products', 'get_product', 'check_stock', 'get_purchase_guide', 'get_announcement']) {
  assert(listed.text.includes(name), `missing ${name}`);
}

const categories = await rpc(
  { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_categories', arguments: {} } },
  init.sessionId ?? undefined,
);
assert(categories.status === 200, `list_categories ${categories.status} ${categories.text.slice(0, 500)}`);
assert(categories.text.includes('ChatGPT'), categories.text.slice(0, 500));
console.log('http check ok');
