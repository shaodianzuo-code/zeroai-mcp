import {
  DEFAULT_API_BASE,
  DEFAULT_SITE_ORIGIN,
  USER_AGENT,
} from './copy.js';
import { isAllowedRelativePath } from './catalog.js';

const CACHE_TTL_MS = 45_000;
const MIN_INTERVAL_MS = 300;
const TIMEOUT_MS = 15_000;
const MAX_BODY_CHARS = 2_000_000;

export class StorefrontError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'StorefrontError';
  }
}

export type StorefrontOptions = {
  apiBase?: string;
  siteOrigin?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  cacheTtlMs?: number;
  minIntervalMs?: number;
};

type CacheEntry = { expires: number; value: unknown };

export function loadEndpoints(env: NodeJS.ProcessEnv = process.env): { apiBase: string; siteOrigin: string } {
  const apiBase = (env.ZEROAI_API_BASE || DEFAULT_API_BASE).trim();
  const siteOrigin = (env.ZEROAI_SITE_ORIGIN || DEFAULT_SITE_ORIGIN).trim().replace(/\/+$/, '');
  assertHttpUrl(apiBase, 'ZEROAI_API_BASE');
  assertHttpUrl(siteOrigin, 'ZEROAI_SITE_ORIGIN');
  return { apiBase, siteOrigin };
}

function assertHttpUrl(value: string, name: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new StorefrontError(`${name} is not a URL`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new StorefrontError(`${name} must use http or https`);
  }
}

function isRetryable(error: unknown): boolean {
  if (error instanceof StorefrontError) {
    const status = error.status ?? 0;
    return status === 0 || status === 429 || status >= 500;
  }
  return true;
}

export class StorefrontClient {
  readonly siteOrigin: string;
  private readonly base: URL;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly cacheTtlMs: number;
  private readonly minIntervalMs: number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private chain: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(options: StorefrontOptions = {}) {
    const endpoints = {
      apiBase: options.apiBase ?? loadEndpoints().apiBase,
      siteOrigin: options.siteOrigin ?? loadEndpoints().siteOrigin,
    };
    assertHttpUrl(endpoints.apiBase, 'ZEROAI_API_BASE');
    assertHttpUrl(endpoints.siteOrigin, 'ZEROAI_SITE_ORIGIN');
    this.base = new URL(endpoints.apiBase);
    this.siteOrigin = endpoints.siteOrigin.replace(/\/+$/, '');
    const fetchImpl = options.fetchImpl;
    // Workers fetch throws "Illegal invocation" if it is stored and called later.
    // Call the global fetch directly unless a test supplies its own function.
    this.fetchImpl =
      fetchImpl && fetchImpl !== fetch
        ? (input, init) => fetchImpl(input, init)
        : (input, init) => fetch(input, init);
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
    this.cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS;
    this.minIntervalMs = options.minIntervalMs ?? MIN_INTERVAL_MS;
  }

  categories(): Promise<unknown> {
    return this.getJson('/categories');
  }

  products(query: URLSearchParams): Promise<unknown> {
    return this.getJson('/products', query);
  }

  product(id: number): Promise<unknown> {
    if (!Number.isSafeInteger(id) || id <= 0) throw new StorefrontError('invalid id', 400);
    return this.getJson(`/products/${id}`);
  }

  config(): Promise<unknown> {
    return this.getJson('/config');
  }

  posts(): Promise<unknown> {
    const query = new URLSearchParams({ page: '1', page_size: '5' });
    return this.getJson('/posts', query);
  }

  private async getJson(path: string, query?: URLSearchParams): Promise<unknown> {
    const url = this.buildUrl(path, query);
    const cached = this.cache.get(url);
    if (cached && cached.expires > Date.now()) return cached.value;
    const pending = this.inflight.get(url);
    if (pending) return pending;
    const task = this.load(url);
    this.inflight.set(url, task);
    return task;
  }

  private async load(url: string): Promise<unknown> {
    try {
      return await this.exclusive(async () => {
        let last: unknown;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const value = await this.fetchJson(url);
            this.cache.set(url, { expires: Date.now() + this.cacheTtlMs, value });
            return value;
          } catch (error) {
            last = error;
            if (attempt === 1 || !isRetryable(error)) throw error;
            await this.sleep(this.minIntervalMs);
          }
        }
        throw last;
      });
    } finally {
      this.inflight.delete(url);
    }
  }

  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.chain;
    let release: () => void = () => {};
    this.chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      const wait = Math.max(0, this.minIntervalMs - (Date.now() - this.lastRequestAt));
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = Date.now();
      return await fn();
    } finally {
      release();
    }
  }

  private buildUrl(path: string, query?: URLSearchParams): string {
    if (!isAllowedRelativePath(path)) throw new StorefrontError('blocked path');
    if (query?.has('product_kind')) throw new StorefrontError('blocked query');
    const url = new URL(this.base.href);
    const basePath = this.base.pathname.replace(/\/+$/, '');
    url.pathname = `${basePath}${path}`;
    url.search = query?.toString() ?? '';
    url.hash = '';
    return url.href;
  }

  private async fetchJson(url: string): Promise<unknown> {
    const response = await this.request(url, 1);
    const text = await response.text();
    if (response.status === 404) throw new StorefrontError('not found', 404);
    if (response.status === 400) throw new StorefrontError('bad request', 400);
    if (!response.ok) {
      this.logUpstream(response.status, text);
      throw new StorefrontError(`HTTP ${response.status}`, response.status);
    }
    if (text.length > MAX_BODY_CHARS) throw new StorefrontError('response too large', response.status);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      this.logUpstream(response.status, text);
      throw new StorefrontError('response was not JSON', response.status);
    }
  }

  private logUpstream(status: number, body: string): void {
    const snippet = body.replace(/\s+/g, ' ').trim().slice(0, 180);
    console.error(`storefront HTTP ${status} ${snippet}`);
  }

  private async request(url: string, redirectsLeft: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'zh-CN',
          'User-Agent': USER_AGENT,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? `${error.name}: ${error.message}` : 'fetch failed';
      console.error(`storefront fetch failed ${message}`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
    if (response.status < 300 || response.status >= 400) return response;
    if (redirectsLeft <= 0) throw new StorefrontError('too many redirects', response.status);
    const location = response.headers.get('location');
    if (!location) throw new StorefrontError('redirect without location', response.status);
    const next = new URL(location, url);
    if (!this.isAllowedTarget(next)) throw new StorefrontError('refused redirect', response.status);
    return this.request(next.href, redirectsLeft - 1);
  }

  private isAllowedTarget(target: URL): boolean {
    if (target.origin !== this.base.origin) return false;
    if (target.searchParams.has('product_kind')) return false;
    const basePath = this.base.pathname.replace(/\/+$/, '');
    const path = target.pathname.replace(/\/+$/, '') || '/';
    if (path !== basePath && !path.startsWith(`${basePath}/`)) return false;
    const rest = path.slice(basePath.length) || '/';
    return isAllowedRelativePath(rest.startsWith('/') ? rest : `/${rest}`);
  }
}
