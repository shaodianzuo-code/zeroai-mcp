import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { asBoolean, asNumber, asRecord, asString, buildProductsQuery, fulfillmentLabel, formatCny, formatShanghai, guideLinks, htmlToText, mapCategories, mapSearchItem, mapSku, productIdentity, purchaseUrl, readAnnouncement, stockView, truncate, } from './catalog.js';
import { DISCLAIMER, INSTRUCTIONS, INVALID_ID, NOT_IN_CATALOG, PRODUCT_MISSING, TOOLS, VERSION, } from './copy.js';
import { buildPurchaseGuide } from './guide.js';
import { StorefrontClient, StorefrontError } from './storefront.js';
const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
};
function ok(data) {
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}
function fail(text) {
    return { isError: true, content: [{ type: 'text', text }] };
}
function explain(error, origin) {
    if (error instanceof StorefrontError) {
        if (error.status === 404)
            return PRODUCT_MISSING;
        if (error.status === 400)
            return INVALID_ID;
    }
    return `商店接口暂时无法访问。请稍后重试，或打开 ${origin} 。${DISCLAIMER}`;
}
function pageOf(items, page, pageSize) {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
}
export function createServer(client = new StorefrontClient()) {
    const origin = client.siteOrigin;
    const server = new McpServer({ name: 'zeroai-mcp', version: VERSION }, { instructions: INSTRUCTIONS });
    server.registerTool('list_categories', {
        title: '商品分类',
        description: TOOLS.list_categories,
        annotations,
        inputSchema: z.object({}),
    }, async () => {
        try {
            const categories = mapCategories(await client.categories());
            return ok({ categories, disclaimer: DISCLAIMER });
        }
        catch (error) {
            return fail(explain(error, origin));
        }
    });
    server.registerTool('search_products', {
        title: '搜索商品',
        description: TOOLS.search_products,
        annotations,
        inputSchema: z.object({
            keyword: z.string().max(80).optional().describe('关键词，例如 ChatGPT Plus 或 Grok'),
            category_id: z.number().int().positive().max(1_000_000_000).optional().describe('分类 ID，来自 list_categories'),
            sort: z
                .enum(['default', 'newest', 'sales', 'price_asc', 'price_desc'])
                .optional()
                .describe('排序：default、newest、sales、price_asc、price_desc'),
            page: z.number().int().positive().max(1000).optional().describe('页码，从 1 开始，默认 1'),
            page_size: z.number().int().positive().max(20).optional().describe('每页数量，默认 10，最大 20'),
        }),
    }, async (args) => {
        try {
            const page = args.page ?? 1;
            const pageSize = args.page_size ?? 10;
            const keyword = args.keyword?.trim();
            const query = {
                category_id: args.category_id,
                sort: args.sort,
            };
            if (keyword)
                query.keyword = keyword;
            const kept = [];
            let complete = true;
            const scanPageSize = 20;
            const maxPages = 5;
            for (let apiPage = 1; apiPage <= maxPages; apiPage += 1) {
                const payload = await client.products(buildProductsQuery({ ...query, page: apiPage, page_size: scanPageSize }));
                const root = asRecord(payload);
                const items = root && Array.isArray(root.items) ? root.items : [];
                const total = root ? (asNumber(root.total) ?? items.length) : items.length;
                for (const item of items) {
                    const mapped = mapSearchItem(item, origin);
                    if (mapped)
                        kept.push(mapped);
                }
                if (items.length === 0 || apiPage * scanPageSize >= total)
                    break;
                if (apiPage === maxPages)
                    complete = false;
            }
            return ok({
                total: kept.length,
                page,
                page_size: pageSize,
                complete,
                items: pageOf(kept, page, pageSize),
                disclaimer: DISCLAIMER,
            });
        }
        catch (error) {
            return fail(explain(error, origin));
        }
    });
    server.registerTool('get_product', {
        title: '商品详情',
        description: TOOLS.get_product,
        annotations,
        inputSchema: z.object({
            id: z.number().int().positive().max(1_000_000_000).describe('商品数字 ID'),
        }),
    }, async ({ id }) => {
        try {
            return await productResult(client, origin, id);
        }
        catch (error) {
            return fail(explain(error, origin));
        }
    });
    server.registerTool('check_stock', {
        title: '查询库存',
        description: TOOLS.check_stock,
        annotations,
        inputSchema: z.object({
            id: z.number().int().positive().max(1_000_000_000).describe('商品数字 ID'),
            sku_id: z.number().int().positive().max(1_000_000_000).optional().describe('可选，指定一个 SKU'),
        }),
    }, async ({ id, sku_id: skuId }) => {
        try {
            return await stockResult(client, origin, id, skuId);
        }
        catch (error) {
            return fail(explain(error, origin));
        }
    });
    server.registerTool('get_purchase_guide', {
        title: '购买说明',
        description: TOOLS.get_purchase_guide,
        annotations,
        inputSchema: z.object({
            product_id: z
                .number()
                .int()
                .positive()
                .max(1_000_000_000)
                .optional()
                .describe('可选，附上该商品的名称和购买链接'),
        }),
    }, async ({ product_id: productId }) => {
        try {
            return await guideResult(client, origin, productId);
        }
        catch (error) {
            return fail(explain(error, origin));
        }
    });
    server.registerTool('get_announcement', {
        title: '站点公告',
        description: TOOLS.get_announcement,
        annotations,
        inputSchema: z.object({}),
    }, async () => {
        try {
            const announcement = readAnnouncement(await client.config());
            const result = {
                text: announcement.text,
                disclaimer: DISCLAIMER,
            };
            if (!announcement.text)
                result.message = '暂无适合展示的公告。';
            if (announcement.maintenance)
                result.maintenance = true;
            return ok(result);
        }
        catch (error) {
            return fail(explain(error, origin));
        }
    });
    return server;
}
async function productResult(client, origin, id) {
    const raw = await client.product(id);
    const identity = productIdentity(raw);
    if (!identity)
        return fail(PRODUCT_MISSING);
    if (identity.hidden)
        return fail(NOT_IN_CATALOG);
    const record = asRecord(raw);
    if (!record)
        return fail(PRODUCT_MISSING);
    const cents = asNumber(record.price_cents);
    const stock = stockView({
        stock: asNumber(record.stock),
        stock_status: asString(record.stock_status),
        stock_visible: asBoolean(record.stock_visible),
    });
    const checked = asNumber(record.stock_checked_at);
    const skus = Array.isArray(record.skus)
        ? record.skus.flatMap((sku) => {
            const mapped = mapSku(sku, record);
            return mapped ? [mapped] : [];
        })
        : [];
    const result = {
        id: identity.id,
        name: identity.name,
        purchase_url: purchaseUrl(origin, identity.id),
        price: cents === undefined ? null : formatCny(cents),
        price_cents: cents ?? null,
        currency: 'CNY',
        skus,
        description_text: truncate(htmlToText(asString(record.description) ?? ''), 8000),
        stock_label: stock.label,
        fulfillment: fulfillmentLabel(asString(record.fulfillment_mode)),
        disclaimer: DISCLAIMER,
    };
    if (checked !== undefined)
        result.stock_checked_at = formatShanghai(checked);
    return ok(result);
}
async function stockResult(client, origin, id, skuId) {
    const raw = await client.product(id);
    const identity = productIdentity(raw);
    if (!identity)
        return fail(PRODUCT_MISSING);
    if (identity.hidden)
        return fail(NOT_IN_CATALOG);
    const record = asRecord(raw);
    if (!record)
        return fail(PRODUCT_MISSING);
    const stock = stockView({
        stock: asNumber(record.stock),
        stock_status: asString(record.stock_status),
        stock_visible: asBoolean(record.stock_visible),
    });
    const skus = Array.isArray(record.skus)
        ? record.skus.flatMap((sku) => {
            const mapped = mapSku(sku, record);
            return mapped ? [mapped] : [];
        })
        : [];
    if (skuId !== undefined && !skus.some((sku) => sku.id === skuId)) {
        return fail(`没有找到这个 SKU。${DISCLAIMER}`);
    }
    const checked = asNumber(record.stock_checked_at);
    const result = {
        id: identity.id,
        name: identity.name,
        stock_status: stock.status,
        stock_label: stock.label,
        stock_visible: stock.visible,
        skus,
        purchase_url: purchaseUrl(origin, identity.id),
        disclaimer: DISCLAIMER,
    };
    if (stock.note)
        result.note = stock.note;
    if (checked !== undefined)
        result.stock_checked_at = formatShanghai(checked);
    if (skuId !== undefined)
        result.sku = skus.find((sku) => sku.id === skuId);
    return ok(result);
}
async function guideResult(client, origin, productId) {
    let product = null;
    let unavailableNote;
    if (productId !== undefined) {
        try {
            const raw = await client.product(productId);
            const identity = productIdentity(raw);
            if (!identity)
                unavailableNote = '商品不存在。';
            else if (identity.hidden)
                unavailableNote = '该商品不在可查询目录中。';
            else {
                product = {
                    id: identity.id,
                    name: identity.name,
                    purchase_url: purchaseUrl(origin, identity.id),
                };
            }
        }
        catch (error) {
            if (error instanceof StorefrontError && (error.status === 404 || error.status === 400)) {
                unavailableNote = error.status === 400 ? '商品 ID 无效。' : '商品不存在。';
            }
            else {
                return fail(explain(error, origin));
            }
        }
    }
    let announcement;
    try {
        const text = readAnnouncement(await client.config()).text;
        if (text)
            announcement = text;
    }
    catch {
        announcement = undefined;
    }
    let guides = [];
    try {
        guides = guideLinks(await client.posts(), origin);
    }
    catch {
        guides = [];
    }
    return ok(buildPurchaseGuide({ origin, product, unavailableNote, announcement, guides }));
}
