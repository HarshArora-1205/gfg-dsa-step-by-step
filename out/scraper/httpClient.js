"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpError = void 0;
exports.fetchHtml = fetchHtml;
const node_fetch_1 = __importDefault(require("node-fetch"));
const DEFAULT_TIMEOUT_MS = 15000;
const BROWSER_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
        'Chrome/124.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9'
};
class HttpError extends Error {
    constructor(status, url) {
        super(`Request to ${url} failed with status ${status}`);
        this.status = status;
        this.url = url;
    }
}
exports.HttpError = HttpError;
/**
 * Fetches a page's raw HTML. GfG (like most modern sites) will happily
 * serve a fully server-rendered page for direct GET requests (this is how
 * search engines index it), which is what makes scraping practical without
 * a headless browser. If GfG ever moves fully client-side rendered content
 * behind auth-gated XHR calls, this is the module to revisit.
 */
async function fetchHtml(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await (0, node_fetch_1.default)(url, {
            headers: BROWSER_HEADERS,
            signal: controller.signal,
            redirect: 'follow'
        });
        if (!res.ok) {
            throw new HttpError(res.status, url);
        }
        return await res.text();
    }
    finally {
        clearTimeout(timeout);
    }
}
//# sourceMappingURL=httpClient.js.map