import { DISCLAIMER } from './copy.js';
import type { GuideLink } from './catalog.js';

export type PurchaseGuideInput = {
  origin: string;
  product?: { id: number; name: string; purchase_url: string } | null;
  unavailableNote?: string;
  announcement?: string;
  guides?: GuideLink[];
};

export function buildPurchaseGuide(input: PurchaseGuideInput): Record<string, unknown> {
  const steps = [
    `打开 ${input.origin} ，或直接打开具体商品页。`,
    '在商品页阅读说明后，由你自己在网站下单并付款。这个工具不能代下单，也不能代付款。',
    DISCLAIMER,
    '付款后，按订单详情页给出的卡密和步骤，自行兑换到你自己的账号。具体步骤以商品页当时显示的为准。',
    `如果站点之后发布了购买指南文章，可以在 ${input.origin} 的公告与文章栏目查看。`,
  ];
  const result: Record<string, unknown> = {
    steps,
    text: steps.join('\n'),
    disclaimer: DISCLAIMER,
  };
  if (input.product) {
    result.product = { id: input.product.id, name: input.product.name };
    result.purchase_url = input.product.purchase_url;
  }
  if (input.unavailableNote) result.note = input.unavailableNote;
  if (input.announcement) result.announcement = input.announcement;
  if (input.guides && input.guides.length > 0) result.guides = input.guides;
  return result;
}
