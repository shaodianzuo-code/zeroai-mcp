const BLOCKED_MENTION = '接码';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
};

export type ProductQuery = {
  page?: number;
  page_size?: number;
  category_id?: number;
  keyword?: string;
  sort?: 'default' | 'newest' | 'sales' | 'price_asc' | 'price_desc';
};

export type StockInput = {
  stock?: number;
  stock_status?: string;
  stock_visible?: boolean;
};

export type StockView = {
  label: string;
  status: string;
  visible: boolean;
  note?: string;
};

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function isAllowedRelativePath(path: string): boolean {
  return (
    path === '/categories' ||
    path === '/products' ||
    path === '/config' ||
    path === '/posts' ||
    /^\/products\/[1-9][0-9]*$/.test(path)
  );
}

export function buildProductsQuery(query: ProductQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.page_size !== undefined) params.set('page_size', String(query.page_size));
  if (query.category_id !== undefined) params.set('category_id', String(query.category_id));
  if (query.keyword) params.set('keyword', query.keyword);
  if (query.sort && query.sort !== 'default') params.set('sort', query.sort);
  return params;
}

export function isHiddenProduct(product: {
  name?: string;
  slug?: string;
  product_kind?: string;
  delivery_kind?: string;
}): boolean {
  const kind = (product.product_kind ?? '').toLowerCase();
  const delivery = (product.delivery_kind ?? '').toLowerCase();
  const slug = (product.slug ?? '').toLowerCase();
  const name = product.name ?? '';
  if (kind.includes('sms')) return true;
  if (delivery.includes('sms')) return true;
  if (slug.includes('sms')) return true;
  if (name.includes('成品号')) return true;
  if (name.includes(BLOCKED_MENTION)) return true;
  return false;
}

export function formatCny(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.trunc(Math.abs(cents));
  const yuan = Math.trunc(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}¥${yuan}.${frac}`;
}

export function formatShanghai(unixSeconds: number): string {
  const shifted = new Date(unixSeconds * 1000 + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const hour = String(shifted.getUTCHours()).padStart(2, '0');
  const minute = String(shifted.getUTCMinutes()).padStart(2, '0');
  const second = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${year}-${month}-${day}T${hour}:${minute}:${second}+08:00`;
}

export function purchaseUrl(origin: string, id: number): string {
  return `${origin.replace(/\/+$/, '')}/product/${id}`;
}

export function fulfillmentLabel(mode: string | undefined): string {
  if (mode === 'auto') return '自动发货';
  if (mode === 'manual') return '人工发货';
  return '发货方式见商品页';
}

export function stockView(input: StockInput): StockView {
  const status = (input.stock_status ?? '').toLowerCase();
  if (input.stock_visible === false) {
    return { label: '库存数量未公开', status: status || 'unknown', visible: false };
  }
  if (status === 'stale' || status === 'unknown') {
    return {
      label: '库存待确认',
      status,
      visible: true,
      note: '库存待确认，请打开商品页查看。',
    };
  }
  const stock = input.stock;
  if (stock === -1) return { label: '库存不限', status: status || 'current', visible: true };
  if (stock === undefined || stock === -2) {
    return {
      label: '库存待确认',
      status: status || 'unknown',
      visible: true,
      note: '库存待确认，请打开商品页查看。',
    };
  }
  if (stock <= 0) return { label: '缺货', status: status || 'current', visible: true };
  return { label: `库存 ${stock}`, status: status || 'current', visible: true };
}

export function resolveSkuStock(skuStock: number | undefined, product: StockInput): StockInput {
  if (skuStock === undefined || skuStock === -2) {
    return {
      stock: product.stock,
      stock_status: product.stock_status,
      stock_visible: product.stock_visible,
    };
  }
  return {
    stock: skuStock,
    stock_status: product.stock_status,
    stock_visible: product.stock_visible,
  };
}

function codePoint(value: number): string | null {
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff) return null;
  try {
    return String.fromCodePoint(value);
  } catch {
    return null;
  }
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      return codePoint(Number.parseInt(body.slice(2), 16)) ?? full;
    }
    if (body.startsWith('#')) {
      return codePoint(Number.parseInt(body.slice(1), 10)) ?? full;
    }
    return NAMED_ENTITIES[body] ?? full;
  });
}

export function htmlToText(html: string): string {
  const withoutCode = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const withBreaks = withoutCode
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|ul|ol)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ');
  const withAlt = withBreaks.replace(/<img\b[^>]*alt=["']([^"']*)["'][^>]*>/gi, '\n$1\n');
  const stripped = withAlt.replace(/<[^>]+>/g, '');
  return decodeEntities(stripped)
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max).join('')}…`;
}

export function stripBlockedMentions(text: string): string {
  const parts = text.replace(/\r\n/g, '\n').split(/(\n+|[。！？])/);
  const kept: string[] = [];
  let buffer = '';
  const flush = () => {
    if (!buffer) return;
    kept.push(removeBlockedClauses(buffer));
    buffer = '';
  };
  for (const part of parts) {
    buffer += part;
    if (part === '。' || part === '！' || part === '？' || /^\n+$/.test(part)) flush();
  }
  flush();
  return kept
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function removeBlockedClauses(segment: string): string {
  if (!segment.includes(BLOCKED_MENTION)) return segment;
  const kept = segment.split(/(?=新增)/).filter((piece) => !piece.includes(BLOCKED_MENTION));
  const joined = kept.join('');
  return joined.includes(BLOCKED_MENTION) ? '' : joined;
}

export function configMap(entries: unknown): Record<string, unknown> {
  if (!Array.isArray(entries)) return {};
  const out: Record<string, unknown> = {};
  for (const entry of entries) {
    const record = asRecord(entry);
    if (!record) continue;
    const key = asString(record.key);
    if (!key) continue;
    const raw = record.value_json;
    if (typeof raw === 'string') {
      try {
        out[key] = JSON.parse(raw) as unknown;
      } catch {
        out[key] = raw;
      }
    } else if (raw !== undefined) {
      out[key] = raw;
    }
  }
  return out;
}

export function readAnnouncement(payload: unknown): { text: string; maintenance?: true } {
  const root = asRecord(payload);
  const entries = root && 'entries' in root ? root.entries : payload;
  const map = configMap(entries);
  const plain = asString(map['ops.announcement']);
  const html = asString(map['ops.announcement_html']);
  const summary = asString(map['ops.announcement_summary']);
  const source = plain || (html ? htmlToText(html) : '') || summary || '';
  const text = stripBlockedMentions(source);
  return map['ops.maintenance'] === true ? { text, maintenance: true } : { text };
}

export type GuideLink = { title: string; url: string; summary?: string };

export function guideLinks(payload: unknown, origin: string): GuideLink[] {
  const root = asRecord(payload);
  const posts = root && Array.isArray(root.posts) ? root.posts : [];
  const links: GuideLink[] = [];
  for (const post of posts) {
    const record = asRecord(post);
    if (!record) continue;
    const slug = asString(record.slug);
    const title = stripBlockedMentions(asString(record.title) ?? '');
    const summary = stripBlockedMentions(htmlToText(asString(record.summary) ?? ''));
    const type = asString(record.type) ?? '';
    if (!slug || !title) continue;
    const blob = `${title}\n${summary}\n${type}`;
    if (!(blob.includes('指南') || blob.includes('购买') || type === 'notice')) continue;
    const link: GuideLink = {
      title,
      url: `${origin.replace(/\/+$/, '')}/posts/${encodeURIComponent(slug)}`,
    };
    if (summary) link.summary = truncate(summary.replace(/\s+/g, ' ').trim(), 180);
    links.push(link);
  }
  return links;
}

export function mapCategories(payload: unknown): { id: number; name: string }[] {
  const root = asRecord(payload);
  const list = root && Array.isArray(root.categories) ? root.categories : [];
  const categories: { id: number; name: string }[] = [];
  for (const item of list) {
    const record = asRecord(item);
    if (!record) continue;
    const id = asNumber(record.id);
    const name = asString(record.name);
    if (id === undefined || !Number.isInteger(id) || !name) continue;
    categories.push({ id, name });
  }
  return categories;
}

export type SearchItem = {
  id: number;
  name: string;
  price: string | null;
  price_cents: number | null;
  currency: 'CNY';
  stock_label: string;
  sales_count?: number;
  fulfillment: string;
  purchase_url: string;
  short_description: string;
};

export function mapSearchItem(raw: unknown, origin: string): SearchItem | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asNumber(record.id);
  const name = asString(record.name);
  if (id === undefined || !Number.isInteger(id) || id <= 0 || !name) return null;
  if (
    isHiddenProduct({
      name,
      slug: asString(record.slug),
      product_kind: asString(record.product_kind),
      delivery_kind: asString(record.delivery_kind),
    })
  ) {
    return null;
  }
  const cents = asNumber(record.price_cents);
  const stock = stockView({
    stock: asNumber(record.stock),
    stock_status: asString(record.stock_status),
    stock_visible: asBoolean(record.stock_visible),
  });
  const item: SearchItem = {
    id,
    name,
    price: cents === undefined ? null : formatCny(cents),
    price_cents: cents ?? null,
    currency: 'CNY',
    stock_label: stock.label,
    fulfillment: fulfillmentLabel(asString(record.fulfillment_mode)),
    purchase_url: purchaseUrl(origin, id),
    short_description: truncate(htmlToText(asString(record.description) ?? '').replace(/\s+/g, ' ').trim(), 180),
  };
  if (asBoolean(record.sales_visible) === true) {
    const sales = asNumber(record.sales_count);
    if (sales !== undefined) item.sales_count = sales;
  }
  return item;
}

export type SkuView = {
  id: number;
  name: string;
  price: string | null;
  price_cents: number | null;
  stock_label: string;
  fulfillment: string;
};

export function mapSku(raw: unknown, product: Record<string, unknown>): SkuView | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asNumber(record.id);
  if (id === undefined || !Number.isInteger(id)) return null;
  const productStock: StockInput = {
    stock: asNumber(product.stock),
    stock_status: asString(product.stock_status),
    stock_visible: asBoolean(product.stock_visible),
  };
  const resolved = stockView(resolveSkuStock(asNumber(record.stock), productStock));
  const cents = asNumber(record.price_cents);
  const mode = asString(record.fulfillment_mode);
  const productMode = asString(product.fulfillment_mode);
  return {
    id,
    name: asString(record.name) ?? 'DEFAULT',
    price: cents === undefined ? null : formatCny(cents),
    price_cents: cents ?? null,
    stock_label: resolved.label,
    fulfillment: fulfillmentLabel(!mode || mode === 'follow' ? productMode : mode),
  };
}

export function productIdentity(raw: unknown): {
  id: number;
  name: string;
  hidden: boolean;
} | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asNumber(record.id);
  const name = asString(record.name) ?? '';
  if (id === undefined || !Number.isInteger(id) || id <= 0) return null;
  return {
    id,
    name,
    hidden: isHiddenProduct({
      name,
      slug: asString(record.slug),
      product_kind: asString(record.product_kind),
      delivery_kind: asString(record.delivery_kind),
    }),
  };
}
