import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildProductsQuery,
  formatCny,
  formatShanghai,
  guideLinks,
  htmlToText,
  isAllowedRelativePath,
  isHiddenProduct,
  mapSearchItem,
  mapSku,
  readAnnouncement,
  resolveSkuStock,
  stockView,
  stripBlockedMentions,
} from '../dist/catalog.js';
import { DISCLAIMER, INSTRUCTIONS, TOOLS, VERSION } from '../dist/copy.js';
import { buildPurchaseGuide } from '../dist/guide.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const forbidden = ['官方渠道', '永不封号', '最便宜', '接码', '成品号', 'ZeroTell', 'zerotell', '绕过', 'bypass'];

test('versions and registry manifest stay aligned', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    version: string;
    mcpName: string;
    description: string;
  };
  const server = JSON.parse(readFileSync(join(root, 'server.json'), 'utf8')) as {
    name: string;
    version: string;
    description: string;
    repository: { url: string; subfolder?: string };
    remotes?: { type: string; url: string }[];
    packages: { identifier: string; version?: string; registryType: string; transport: { type: string } }[];
  };
  assert.equal(pkg.version, VERSION);
  assert.equal(pkg.mcpName, 'io.github.shaodianzuo-code/zeroai-mcp');
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.equal(server.packages[0]?.registryType, 'oci');
  assert.equal(server.packages[0]?.identifier, `ghcr.io/shaodianzuo-code/zeroai-mcp:${pkg.version}`);
  assert.equal(server.packages[0]?.version, undefined);
  assert.equal(server.packages[0]?.transport.type, 'stdio');
  assert.equal(server.remotes, undefined);
  assert.equal(server.repository.url, 'https://github.com/shaodianzuo-code/zeroai-mcp');
  assert.equal(server.repository.subfolder, undefined);
  assert.match(readFileSync(join(root, 'README.md'), 'utf8'), /github:shaodianzuo-code\/zeroai-mcp/);
  assert.ok(server.description.length > 0 && server.description.length <= 100);
  assert.match(pkg.description, /质保订阅，封号有保障，售后有人管/);
  assert.match(server.description, /质保订阅，封号有保障，售后有人管/);
});

test('our own copy avoids blocked wording', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const own = [readme, INSTRUCTIONS, DISCLAIMER, ...Object.values(TOOLS)].join('\n');
  const guide = JSON.stringify(
    buildPurchaseGuide({
      origin: 'https://zeroai.si',
      product: { id: 27, name: 'Grok Ultra', purchase_url: 'https://zeroai.si/product/27' },
      announcement: '像素风界面上线',
    }),
  );
  for (const phrase of forbidden) {
    assert.equal(own.includes(phrase), false, phrase);
    assert.equal(guide.includes(phrase), false, phrase);
  }
  assert.match(readme, /质保订阅，封号有保障，售后有人管/);
  assert.match(INSTRUCTIONS, /质保订阅，封号有保障，售后有人管/);
  for (const description of Object.values(TOOLS)) {
    assert.match(description, /质保订阅，封号有保障，售后有人管/);
  }
  assert.doesNotMatch(readme, /¥\d/);
});

test('hides finished-account and verification-code products only', () => {
  assert.equal(
    isHiddenProduct({
      name: 'ChatGPT 半价Plus 菲区成品号 CDK 一个月（质保订阅）',
      product_kind: 'standard',
      delivery_kind: 'card',
    }),
    true,
  );
  assert.equal(isHiddenProduct({ name: '示例', product_kind: 'sms_channel', delivery_kind: 'card' }), true);
  assert.equal(isHiddenProduct({ name: '示例', product_kind: 'standard', delivery_kind: 'sms_activation' }), true);
  assert.equal(isHiddenProduct({ name: '含接码字样', product_kind: 'standard', delivery_kind: 'card' }), true);
  assert.equal(isHiddenProduct({ name: '示例', slug: 'sms-us', product_kind: 'standard', delivery_kind: 'card' }), true);
  assert.equal(
    isHiddenProduct({ name: 'Grok Plus 美区 卡充CDK', product_kind: 'standard', delivery_kind: 'card' }),
    false,
  );
  assert.equal(mapSearchItem({ id: 12, name: '成品号示例', product_kind: 'standard' }, 'https://zeroai.si'), null);
});

test('product list query never asks for a product kind', () => {
  const params = buildProductsQuery({ keyword: 'Grok', category_id: 7, page: 1, page_size: 10, sort: 'sales' });
  assert.equal(params.get('keyword'), 'Grok');
  assert.equal(params.get('category_id'), '7');
  assert.equal(params.get('sort'), 'sales');
  assert.equal(params.has('product_kind'), false);
  assert.equal(buildProductsQuery({ sort: 'default' }).has('sort'), false);
});

test('storefront paths stay on the public catalog', () => {
  assert.equal(isAllowedRelativePath('/categories'), true);
  assert.equal(isAllowedRelativePath('/products'), true);
  assert.equal(isAllowedRelativePath('/products/27'), true);
  assert.equal(isAllowedRelativePath('/config'), true);
  assert.equal(isAllowedRelativePath('/posts'), true);
  assert.equal(isAllowedRelativePath('/cart'), false);
  assert.equal(isAllowedRelativePath('/orders'), false);
  assert.equal(isAllowedRelativePath('/products/gptplus-google'), false);
  assert.equal(isAllowedRelativePath('/products/27/sms'), false);
  assert.equal(isAllowedRelativePath('/user/profile'), false);
});

test('stock labels match the storefront wording', () => {
  assert.equal(stockView({ stock: 48, stock_status: 'current', stock_visible: true }).label, '库存 48');
  assert.equal(stockView({ stock: -1, stock_status: 'current', stock_visible: true }).label, '库存不限');
  assert.equal(stockView({ stock: 0, stock_status: 'current', stock_visible: true }).label, '缺货');
  assert.equal(stockView({ stock: -2, stock_status: 'stale', stock_visible: true }).label, '库存待确认');
  assert.equal(stockView({ stock: 4, stock_status: 'unknown', stock_visible: true }).note, '库存待确认，请打开商品页查看。');
  assert.equal(stockView({ stock: 9, stock_status: 'current', stock_visible: false }).label, '库存数量未公开');
  assert.deepEqual(resolveSkuStock(-2, { stock: 48, stock_status: 'current', stock_visible: true }), {
    stock: 48,
    stock_status: 'current',
    stock_visible: true,
  });
  const sku = mapSku(
    { id: 24, name: 'DEFAULT', price_cents: 158700, stock: -2, fulfillment_mode: 'follow' },
    { stock: 48, stock_status: 'current', stock_visible: true, fulfillment_mode: 'auto' },
  );
  assert.equal(sku?.stock_label, '库存 48');
  assert.equal(sku?.fulfillment, '自动发货');
  assert.equal(sku?.price, '¥1587.00');
});

test('formats money and Shanghai time', () => {
  assert.equal(formatCny(158700), '¥1587.00');
  assert.equal(formatCny(90), '¥0.90');
  assert.equal(formatShanghai(1796281426), '2026-12-03T15:03:46+08:00');
});

test('html becomes plain text', () => {
  const text = htmlToText('<p>你好<br><strong>自动发货</strong></p><img alt="购买流程" src="/a.jpg"><script>no</script>');
  assert.match(text, /你好/);
  assert.match(text, /自动发货/);
  assert.match(text, /购买流程/);
  assert.doesNotMatch(text, /<p>/);
  assert.doesNotMatch(text, /no/);
});

test('announcements drop the blocked sentence and keep the rest', () => {
  const text = stripBlockedMentions(
    'ZeroAi 商城全新升级：全站像素风界面上线\n新增「接码服务」，支持多国手机号接收验证码\n新增「合作伙伴」页面，个人中心支持在线工单\n结算一步直达支付：支付宝、微信、USDT 本页扫码即付',
  );
  assert.equal(text.includes('接码'), false);
  assert.match(text, /像素风界面上线/);
  assert.match(text, /在线工单/);
  assert.match(text, /本页扫码即付/);

  const summary = stripBlockedMentions(
    'ZeroAi 商城全新升级：全站像素风界面上线 新增「接码服务」，支持多国手机号接收验证码 新增「合作伙伴」页面，个人中心支持在线工单 结算一步直达支付：支付宝、微信、USDT 本页扫码即付',
  );
  assert.equal(summary.includes('接码'), false);
  assert.match(summary, /合作伙伴/);

  const announcement = readAnnouncement({
    entries: [
      {
        key: 'ops.announcement_html',
        value_json: JSON.stringify(
          '<p>全站像素风界面上线<br>新增「接码服务」，支持多国手机号接收验证码<br>个人中心支持在线工单</p>',
        ),
      },
      { key: 'ops.maintenance', value_json: 'false' },
    ],
  });
  assert.equal(announcement.text.includes('接码'), false);
  assert.match(announcement.text, /在线工单/);
  assert.equal(announcement.maintenance, undefined);
});

test('guide posts are optional and filtered', () => {
  assert.deepEqual(guideLinks({ page: 1, page_size: 5 }, 'https://zeroai.si'), []);
  const links = guideLinks(
    {
      posts: [
        { slug: 'buy', title: '购买指南', summary: '下单后自行兑换', type: 'notice' },
        { slug: 'skip', title: '接码说明', summary: '不要展示', type: 'notice' },
      ],
    },
    'https://zeroai.si',
  );
  assert.deepEqual(
    links.map((link) => link.slug ?? link.url),
    ['https://zeroai.si/posts/buy'],
  );
});
