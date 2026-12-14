"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchProblemDetailViaBrowser = fetchProblemDetailViaBrowser;
exports.fetchCppMetainfo = fetchCppMetainfo;
const node_fetch_1 = __importDefault(require("node-fetch"));
const browserManager_1 = require("./browserManager");
const sanitize_1 = require("./sanitize");
const KNOWN_DIFFICULTIES = ['School', 'Basic', 'Easy', 'Medium', 'Hard'];
function slugFromUrl(url) {
    const match = url.match(/\/problems\/([^/]+)/);
    return match ? match[1] : url;
}
async function fetchCppMetainfo(slug) {
    if (!slug)
        return {};
    try {
        const res = await (0, node_fetch_1.default)(`https://practiceapi.geeksforgeeks.org/api/latest/problems/${encodeURIComponent(slug)}/metainfo/`, {
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
        });
        if (!res.ok)
            return {};
        const payload = await res.json();
        const cpp = payload?.results?.extra?.initial_user_func?.cpp;
        return {
            starterCode: cpp?.user_code || undefined,
            testHarness: cpp?.initial_code || undefined
        };
    }
    catch {
        return {};
    }
}
/**
 * Best-effort extraction of "the editor's current starter code", tried in
 * order: a Monaco editor instance (window.monaco), a CodeMirror instance
 * (the common `.CodeMirror` DOM hook), then a plain <textarea>. GfG's
 * editor implementation isn't something we can verify without a live
 * browser session, so all three are attempted and we just take whichever
 * gives non-empty text; failing all three, starter code is left blank and
 * the extension falls back to its own generic boilerplate per language.
 */
async function extractEditorContent(page) {
    return page.evaluate(() => {
        try {
            const w = window;
            if (w.monaco?.editor?.getModels) {
                const models = w.monaco.editor.getModels();
                if (models?.length) {
                    const value = models[0].getValue();
                    if (value?.trim())
                        return value;
                }
            }
        }
        catch {
            /* ignore */
        }
        try {
            const cmNode = document.querySelector('.CodeMirror');
            if (cmNode?.CodeMirror?.getValue) {
                const value = cmNode.CodeMirror.getValue();
                if (value?.trim())
                    return value;
            }
        }
        catch {
            /* ignore */
        }
        try {
            const textarea = document.querySelector('textarea');
            if (textarea?.value?.trim())
                return textarea.value;
        }
        catch {
            /* ignore */
        }
        return null;
    });
}
async function extractPageText(page) {
    return page.evaluate(() => {
        const title = document.title.split('|')[0].trim();
        const fullText = (document.body.innerText || '').replace(/\r\n/g, '\n');
        // Best-effort: the statement is usually the largest single text block on
        // the page. Grab the innerHTML of whichever element has the most visible
        // text among reasonably-sized content containers, excluding nav/header/footer.
        const candidates = Array.from(document.querySelectorAll('div, article, section'));
        let best = null;
        let bestLen = 0;
        for (const el of candidates) {
            if (el.closest('nav, header, footer'))
                continue;
            const len = (el.innerText || '').length;
            // Avoid picking a huge ancestor that wraps the whole page.
            if (len > bestLen && len < fullText.length * 0.9) {
                bestLen = len;
                best = el;
            }
        }
        return { title, fullText, descriptionHtmlGuess: best?.innerHTML ?? '' };
    });
}
function extractBetween(text, startMarkers, endMarkers) {
    const lower = text.toLowerCase();
    let startIdx = -1;
    let matchedStart = '';
    for (const marker of startMarkers) {
        const idx = lower.indexOf(marker.toLowerCase());
        if (idx !== -1 && (startIdx === -1 || idx < startIdx)) {
            startIdx = idx;
            matchedStart = marker;
        }
    }
    if (startIdx === -1)
        return undefined;
    const contentStart = startIdx + matchedStart.length;
    let endIdx = text.length;
    for (const marker of endMarkers) {
        const idx = lower.indexOf(marker.toLowerCase(), contentStart);
        if (idx !== -1 && idx < endIdx) {
            endIdx = idx;
        }
    }
    return text.slice(contentStart, endIdx).trim();
}
function extractSamples(text) {
    const samples = [];
    // Matches blocks like: "Input: ...\nOutput: ...\nExplanation: ..." (explanation optional),
    // repeated for however many "Example" blocks GfG rendered.
    const blockPattern = /Input\s*:?\s*([\s\S]*?)\n\s*Output\s*:?\s*([\s\S]*?)(?:\n\s*Explanation\s*:?\s*([\s\S]*?))?(?=\n\s*(?:Input\s*:|Example\s*\d|Constraints|Expected|Company Tags|Topic Tags|$))/gi;
    let match;
    while ((match = blockPattern.exec(text)) !== null) {
        const input = match[1]?.trim();
        const output = match[2]?.trim();
        if (input && output && input.length < 2000 && output.length < 2000) {
            samples.push({ input, output, explanation: match[3]?.trim() || undefined });
        }
        if (samples.length >= 10)
            break; // sanity cap
    }
    return samples;
}
async function fetchProblemDetailViaBrowser(url) {
    const slug = slugFromUrl(url);
    return (0, browserManager_1.withPage)(async (page) => {
        let apiStarterCode;
        let apiTestHarness;
        const metainfoTasks = [];
        page.on('response', (response) => {
            if (!response.url().includes('/metainfo/'))
                return;
            metainfoTasks.push(response.json().then((payload) => {
                const cpp = payload?.results?.extra?.initial_user_func?.cpp;
                apiStarterCode = cpp?.user_code || apiStarterCode;
                apiTestHarness = cpp?.initial_code || apiTestHarness;
            }).catch(() => undefined));
        });
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
        // Give client-side hydration a little extra time beyond networkidle,
        // since the statement can render after the last network request settles.
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const { title, fullText, descriptionHtmlGuess } = await extractPageText(page);
        await new Promise((resolve) => setTimeout(resolve, 500));
        await Promise.allSettled(metainfoTasks);
        if (!apiStarterCode || !apiTestHarness) {
            const fetched = await fetchCppMetainfo(slug);
            apiStarterCode = apiStarterCode ?? fetched.starterCode;
            apiTestHarness = apiTestHarness ?? fetched.testHarness;
        }
        const starterCode = apiStarterCode ?? await extractEditorContent(page);
        const difficulty = KNOWN_DIFFICULTIES.find((d) => new RegExp(`\\b${d}\\b`, 'i').test(fullText)) ?? 'Easy';
        const constraints = extractBetween(fullText, ['Constraints:', 'Constraints'], ['Expected Time Complexity', 'Company Tags', 'Topic Tags', 'Accepted']);
        const expectedTimeComplexity = extractBetween(fullText, ['Expected Time Complexity:'], ['Expected Auxiliary Space', 'Company Tags', 'Topic Tags']);
        const expectedAuxiliarySpace = extractBetween(fullText, ['Expected Auxiliary Space:'], ['Company Tags', 'Topic Tags', 'Constraints']);
        const samples = extractSamples(fullText);
        const detail = {
            id: slug,
            title: title || 'Untitled Problem',
            url,
            difficulty,
            tags: [],
            descriptionHtml: (0, sanitize_1.sanitizeProblemHtml)(descriptionHtmlGuess),
            constraints,
            expectedTimeComplexity,
            expectedAuxiliarySpace,
            samples,
            starterCode: starterCode ? { cpp: starterCode } : {},
            testHarness: apiTestHarness ? { cpp: apiTestHarness } : undefined,
            fetchedAt: Date.now()
        };
        const warning = samples.length === 0
            ? 'No sample test cases could be parsed automatically for this problem. "Run" won\'t have anything to test against - open it in your browser to check the examples, or try gfgPractice.headlessBrowser: false to see what the scraper is seeing.'
            : undefined;
        return { detail, warning };
    });
}
//# sourceMappingURL=problemDetailScraper.js.map