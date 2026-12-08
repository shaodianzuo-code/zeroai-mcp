export const VERSION = '0.1.0';

export const DISCLAIMER = '质保订阅，封号有保障，售后有人管。';

export const USER_AGENT = `ZeroAi-MCP/${VERSION} (+https://github.com/shaodianzuo-code/zeroai-mcp)`;

export const DEFAULT_API_BASE = 'https://zeroai.si/api/v1/storefront';

export const DEFAULT_SITE_ORIGIN = 'https://zeroai.si';

export const INSTRUCTIONS =
  '只读查询 ZeroAi（https://zeroai.si）的 AI 会员与 CDK 商品、库存和购买链接。不能代下单，也不能代付款。质保订阅，封号有保障，售后有人管。';

export const TOOLS = {
  list_categories: '列出 ZeroAi 可浏览的商品分类。只读，不下单。质保订阅，封号有保障，售后有人管。',
  search_products:
    '搜索或浏览 ZeroAi 的 AI 会员与 CDK 商品。可按关键词、分类和排序分页。返回价格、库存说明、购买链接和简短说明。不返回评价。质保订阅，封号有保障，售后有人管。',
  get_product:
    '按正整数商品 ID 读取说明、规格、库存和购买链接。不能使用别名。不返回评价。质保订阅，封号有保障，售后有人管。',
  check_stock:
    '按正整数商品 ID 查询库存，并可指定 SKU。结果转述店面接口，不一定等于实时可购数量。质保订阅，封号有保障，售后有人管。',
  get_purchase_guide:
    '说明如何在 ZeroAi 网站自行查看商品并下单。可附带某个商品的购买链接。不能代下单，也不能代付款。质保订阅，封号有保障，售后有人管。',
  get_announcement: '读取 ZeroAi 站点公告的公开文本。质保订阅，封号有保障，售后有人管。',
} as const;

export const NOT_IN_CATALOG = `该商品不在可查询目录中。请用 list_categories 或 search_products 查看会员与 CDK 商品。${DISCLAIMER}`;

export const PRODUCT_MISSING = `商品不存在。${DISCLAIMER}`;

export const INVALID_ID = `商品 ID 无效。请使用正整数 ID。${DISCLAIMER}`;
