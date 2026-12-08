import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

type ToolPayload = {
  text: string;
  json: unknown;
  isError: boolean;
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function textOf(result: { content?: unknown; isError?: boolean }): ToolPayload {
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content
    .map((block) => {
      if (block && typeof block === 'object' && 'text' in block && typeof block.text === 'string') return block.text;
      return '';
    })
    .join('\n');
  let json: unknown = text;
  try {
    json = JSON.parse(text) as unknown;
  } catch {
    json = text;
  }
  return { text, json, isError: result.isError === true };
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolPayload> {
  const result = await client.callTool({ name, arguments: args });
  return textOf(result);
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, 'dist/index.js')],
  cwd: root,
  stderr: 'inherit',
});
const client = new Client({ name: 'zeroai-mcp-smoke', version: '0.1.0' });

const samples: Record<string, unknown> = {};

try {
  await client.connect(transport);
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name).sort();
  assert(
    JSON.stringify(names) ===
      JSON.stringify(['check_stock', 'get_announcement', 'get_product', 'get_purchase_guide', 'list_categories', 'search_products']),
    `unexpected tools: ${names.join(',')}`,
  );
  for (const tool of listed.tools) {
    assert(tool.description?.includes('质保订阅，封号有保障，售后有人管'), `${tool.name} description missing disclaimer`);
  }

  const categories = await call(client, 'list_categories');
  assert(!categories.isError, categories.text);
  samples.list_categories = categories.json;

  const search = await call(client, 'search_products', { keyword: 'Grok', page: 1, page_size: 2 });
  assert(!search.isError, search.text);
  samples.search_products = search.json;
  const searchBody = search.json as { items?: { id?: number; name?: string; purchase_url?: string }[]; disclaimer?: string };
  assert(Array.isArray(searchBody.items) && searchBody.items.length > 0 && searchBody.items.length <= 2, 'search items');
  assert(searchBody.disclaimer === '质保订阅，封号有保障，售后有人管。', 'search disclaimer');
  for (const item of searchBody.items) {
    assert(typeof item.purchase_url === 'string' && /\/product\/\d+$/.test(item.purchase_url), 'purchase url');
    assert(!item.name?.includes('成品号'), 'hidden name returned');
  }

  const category = await call(client, 'search_products', { category_id: 5, page_size: 20 });
  assert(!category.isError, category.text);
  const categoryItems = (category.json as { items?: { id?: number; name?: string }[] }).items ?? [];
  assert(!categoryItems.some((item) => item.id === 12 || item.name?.includes('成品号')), 'finished-account product was returned');

  const product = await call(client, 'get_product', { id: 27 });
  assert(!product.isError, product.text);
  samples.get_product = product.json;
  const productBody = product.json as { id?: number; purchase_url?: string; description_text?: string; reviews?: unknown };
  assert(productBody.id === 27, 'product id');
  assert(productBody.purchase_url === 'https://zeroai.si/product/27', 'product link');
  assert((productBody.description_text ?? '').length > 40, 'description');
  assert(productBody.reviews === undefined, 'reviews leaked');

  const hidden = await call(client, 'get_product', { id: 12 });
  assert(hidden.isError, 'hidden product should error');
  assert(!hidden.text.includes('成品号'), 'hidden error leaked the name fragment');
  assert(!hidden.text.includes('接码'), 'hidden error used a blocked word');
  samples.get_product_hidden = hidden.text;

  const missing = await call(client, 'get_product', { id: 999999 });
  assert(missing.isError && missing.text.includes('商品不存在'), missing.text);

  const stock = await call(client, 'check_stock', { id: 24 });
  assert(!stock.isError, stock.text);
  samples.check_stock = stock.json;
  const stockBody = stock.json as { stock_status?: string; stock_label?: string; note?: string; purchase_url?: string };
  assert(stockBody.purchase_url === 'https://zeroai.si/product/24', 'stock link');
  assert(typeof stockBody.stock_label === 'string' && stockBody.stock_label.length > 0, 'stock label');
  if (stockBody.stock_status === 'stale' || stockBody.stock_status === 'unknown') {
    assert(stockBody.stock_label === '库存待确认', stock.text);
    assert(stockBody.note === '库存待确认，请打开商品页查看。', stock.text);
  }

  const current = await call(client, 'check_stock', { id: 27, sku_id: 24 });
  assert(!current.isError, current.text);
  samples.check_stock_current = current.json;

  const guide = await call(client, 'get_purchase_guide', { product_id: 27 });
  assert(!guide.isError, guide.text);
  samples.get_purchase_guide = guide.json;
  const guideBody = guide.json as { purchase_url?: string; text?: string; disclaimer?: string };
  assert(guideBody.purchase_url === 'https://zeroai.si/product/27', 'guide link');
  assert(guideBody.text?.includes('不能代下单'), 'guide steps');
  assert(guideBody.disclaimer === '质保订阅，封号有保障，售后有人管。', 'guide disclaimer');

  const guideHome = await call(client, 'get_purchase_guide', {});
  assert(!guideHome.isError, guideHome.text);

  const announcement = await call(client, 'get_announcement');
  assert(!announcement.isError, announcement.text);
  samples.get_announcement = announcement.json;
  const announcementBody = announcement.json as { text?: string };
  assert(!announcementBody.text?.includes('接码'), 'announcement still contains a blocked mention');
  assert(announcementBody.text?.includes('像素风'), 'announcement lost the public notice');

  writeFileSync('/tmp/zeroai-mcp-smoke.json', JSON.stringify(samples, null, 2));
  console.log('smoke ok');
} finally {
  await client.close();
}
