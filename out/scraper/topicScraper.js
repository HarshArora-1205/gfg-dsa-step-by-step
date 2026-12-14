"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DSA_STEP_BY_STEP_URL = exports.EXPLORE_URL = exports.BASE_URL = void 0;
exports.fetchTopics = fetchTopics;
exports.orderAndMergeTopics = orderAndMergeTopics;
const httpClient_1 = require("./httpClient");
const browserManager_1 = require("./browserManager");
exports.BASE_URL = 'https://www.geeksforgeeks.org';
exports.DSA_STEP_BY_STEP_URL = `${exports.BASE_URL}/explore/dsa-step-by-step`;
exports.EXPLORE_URL = exports.DSA_STEP_BY_STEP_URL;
/**
 * Matches e.g. "Mathematics360 Problems", "Bit Magic83 Problems",
 * "Dynamic Programming274 Problems" in the page's flattened text content.
 * GfG concatenates the topic name and its problem count with no
 * separating whitespace (name and count are adjacent inline elements),
 * so we rely on the capital-letter-run-then-digits boundary instead of a
 * CSS selector. Verified directly against the live page's HTML.
 */
const TOPIC_PATTERN = /([A-Z][A-Za-z0-9+&/-]*(?:\s[A-Za-z0-9+&/-]+)*)\s*(\d+)\s*Problems?/g;
/**
 * Known-good topic list, captured from geeksforgeeks.org/explore
 * in the order presented on the page (25 DSA topics).
 */
const KNOWN_TOPICS_FALLBACK = [
    { name: 'Mathematics', problemCount: 344 },
    { name: 'Recursion', problemCount: 21 },
    { name: 'Bit Magic', problemCount: 88 },
    { name: 'Arrays', problemCount: 318 },
    { name: 'Strings', problemCount: 250 },
    { name: 'Matrix', problemCount: 78 },
    { name: 'Searching', problemCount: 55 },
    { name: 'Sorting', problemCount: 106 },
    { name: 'Hashing', problemCount: 134 },
    { name: 'Two Pointers', problemCount: 48 },
    { name: 'Sliding Window', problemCount: 31 },
    { name: 'Prefix Sum', problemCount: 48 },
    { name: 'Linked List', problemCount: 107 },
    { name: 'Stack', problemCount: 75 },
    { name: 'Queue', problemCount: 19 },
    { name: 'Deque', problemCount: 10 },
    { name: 'Tree', problemCount: 142 },
    { name: 'Binary Search Tree', problemCount: 58 },
    { name: 'Heap', problemCount: 39 },
    { name: 'Graph', problemCount: 117 },
    { name: 'Greedy', problemCount: 114 },
    { name: 'Backtracking', problemCount: 36 },
    { name: 'Dynamic Programming', problemCount: 279 },
    { name: 'Trie', problemCount: 26 },
    { name: 'Segment Tree', problemCount: 18 }
];
function extractTopicsFromNextData(html) {
    const match = html.match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match)
        return [];
    try {
        const nextData = JSON.parse(match[1]);
        const queries = nextData?.props?.pageProps?.initialReduxState?.practiceProblemsApi?.queries ?? {};
        const tagQuery = Object.values(queries).find((q) => q?.endpointName === 'getTagsApi');
        const data = tagQuery?.data;
        const candidates = [];
        const collect = (arr) => {
            if (!Array.isArray(arr))
                return;
            for (const item of arr) {
                const name = String(item?.name ?? item?.tag_name ?? item?.category_name ?? item?.topic_name ?? '').trim();
                const count = Number(item?.count ?? item?.problem_count ?? item?.total ?? 0);
                if (name && name.length > 1 && name.length < 50) {
                    candidates.push({ name, problemCount: Number.isFinite(count) && count > 0 ? count : 0 });
                }
            }
        };
        if (Array.isArray(data)) {
            collect(data);
        }
        else if (data && typeof data === 'object') {
            collect(data.topic_tags ?? data.topics ?? data.categories ?? data.results);
        }
        return candidates;
    }
    catch {
        return [];
    }
}
function orderAndMergeTopics(scrapedTopics) {
    const byKey = new Map();
    for (const item of scrapedTopics || []) {
        const name = String(item?.name || '').trim();
        if (!name)
            continue;
        const key = name.toLowerCase();
        const count = Number(item?.problemCount ?? 0);
        const existing = byKey.get(key);
        if (!existing || (count > 0 && existing.problemCount === 0)) {
            byKey.set(key, { name, problemCount: Number.isFinite(count) && count > 0 ? count : 0 });
        }
    }
    const ordered = [];
    const used = new Set();
    for (const base of KNOWN_TOPICS_FALLBACK) {
        const key = base.name.toLowerCase();
        const live = byKey.get(key);
        ordered.push({
            name: live?.name ?? base.name,
            problemCount: live && live.problemCount > 0 ? live.problemCount : base.problemCount
        });
        used.add(key);
    }
    for (const [key, item] of byKey.entries()) {
        if (!used.has(key)) {
            ordered.push(item);
            used.add(key);
        }
    }
    return ordered;
}
async function fetchTopicsViaBrowser() {
    try {
        return await (0, browserManager_1.withPage)(async (page) => {
            await page.goto(exports.DSA_STEP_BY_STEP_URL, { waitUntil: 'networkidle2', timeout: 30000 });
            const pageText = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
            const seen = new Set();
            const topics = [];
            let match;
            TOPIC_PATTERN.lastIndex = 0;
            while ((match = TOPIC_PATTERN.exec(pageText)) !== null) {
                const name = match[1].trim();
                const count = parseInt(match[2], 10);
                if (count > 0 && count < 2000 && name.length > 1 && name.length < 45 && !seen.has(name.toLowerCase())) {
                    seen.add(name.toLowerCase());
                    topics.push({ name, problemCount: count });
                }
            }
            await page.evaluate(() => {
                const buttons = Array.from(document.querySelectorAll('button, [role="button"], div, span'));
                const topicBtn = buttons.find((el) => (el.textContent || '').trim().toLowerCase() === 'topic');
                topicBtn?.click();
            });
            await new Promise((resolve) => setTimeout(resolve, 600));
            const dropdownLabels = await page.evaluate(() => {
                return Array.from(document.querySelectorAll('label[class*="DropdownItem"]'))
                    .map((el) => (el.textContent || '').trim())
                    .filter(Boolean);
            });
            for (const rawLabel of dropdownLabels) {
                const countMatch = rawLabel.match(/\((\d+)\)\s*$/) || rawLabel.match(/(\d+)\s*Problems?\s*$/i);
                const count = countMatch ? parseInt(countMatch[1], 10) : 0;
                const name = rawLabel
                    .replace(/\(\s*\d+\s*\)\s*$/, '')
                    .replace(/\s*\d+\s*Problems?\s*$/i, '')
                    .trim();
                if (name && name.length > 1 && name.length < 50 && !seen.has(name.toLowerCase())) {
                    seen.add(name.toLowerCase());
                    topics.push({ name, problemCount: count });
                }
            }
            return topics;
        });
    }
    catch {
        return [];
    }
}
async function fetchTopics() {
    try {
        const html = await (0, httpClient_1.fetchHtml)(exports.DSA_STEP_BY_STEP_URL);
        const text = html
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/\s+/g, ' ');
        const seen = new Set();
        const topics = [];
        let match;
        TOPIC_PATTERN.lastIndex = 0;
        while ((match = TOPIC_PATTERN.exec(text)) !== null) {
            const name = match[1].trim();
            const count = parseInt(match[2], 10);
            if (count > 0 && count < 2000 && name.length > 1 && name.length < 45 && !seen.has(name.toLowerCase())) {
                seen.add(name.toLowerCase());
                topics.push({ name, problemCount: count });
            }
        }
        const nextTopics = extractTopicsFromNextData(html);
        for (const nt of nextTopics) {
            if (!seen.has(nt.name.toLowerCase())) {
                seen.add(nt.name.toLowerCase());
                topics.push(nt);
            }
        }
        if (topics.length >= 15 && topics.length <= 150) {
            return { topics: orderAndMergeTopics(topics), usedFallback: false };
        }
        const browserTopics = await fetchTopicsViaBrowser();
        if (browserTopics.length >= 15) {
            return { topics: orderAndMergeTopics(browserTopics), usedFallback: false };
        }
        return { topics: KNOWN_TOPICS_FALLBACK, usedFallback: true };
    }
    catch {
        return { topics: KNOWN_TOPICS_FALLBACK, usedFallback: true };
    }
}
//# sourceMappingURL=topicScraper.js.map