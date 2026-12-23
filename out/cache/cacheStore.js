"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.CacheStore = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const CACHE_FILE_NAME = 'gfg-practice-cache.json';
const CACHE_VERSION = 3;
function emptyCache() {
    return { version: CACHE_VERSION, topics: null, problemsByTopic: {}, problemDetails: {} };
}
/**
 * Everything here is loaded lazily and independently:
 *  - the 25-ish topic names + counts are cheap and fetched on "Refresh"
 *  - a topic's actual problem list is only fetched the first time the user
 *    expands that topic in the sidebar (this is the expensive, browser-driven
 *    scrape - see gfgScraper.ts)
 *  - a problem's full statement/samples/starter code is only fetched the
 *    first time the user opens that specific problem
 * This keeps "Refresh" itself fast and avoids ever scraping all ~2500
 * problems in one go.
 */
class CacheStore {
    constructor(context) {
        this.cache = emptyCache();
        this.filePath = path.join(context.globalStorageUri.fsPath, CACHE_FILE_NAME);
    }
    async load() {
        try {
            await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
            const raw = await fs.promises.readFile(this.filePath, 'utf-8');
            const saved = JSON.parse(raw);
            this.cache = saved.version === CACHE_VERSION ? { ...emptyCache(), ...saved } : emptyCache();
        }
        catch {
            this.cache = emptyCache();
        }
    }
    async persist() {
        await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
        await fs.promises.writeFile(this.filePath, JSON.stringify(this.cache), 'utf-8');
    }
    isFresh(entry, ttlHours) {
        if (!entry)
            return false;
        return (Date.now() - entry.fetchedAt) / (1000 * 60 * 60) < ttlHours;
    }
    // --- Topics ---
    getTopics() {
        return this.cache.topics?.items ?? null;
    }
    isTopicListFresh(ttlHours) {
        return this.isFresh(this.cache.topics, ttlHours);
    }
    async setTopics(topics) {
        this.cache.topics = { fetchedAt: Date.now(), items: topics };
        await this.persist();
    }
    // --- Per-topic problem lists ---
    getProblemsForTopic(topicName) {
        return this.cache.problemsByTopic[topicName]?.items ?? null;
    }
    isTopicProblemsFresh(topicName, ttlHours) {
        return this.isFresh(this.cache.problemsByTopic[topicName] ?? null, ttlHours);
    }
    async setProblemsForTopic(topicName, problems) {
        this.cache.problemsByTopic[topicName] = { fetchedAt: Date.now(), items: problems };
        await this.persist();
    }
    // --- Per-problem detail ---
    getProblemDetail(id) {
        return this.cache.problemDetails[id];
    }
    async setProblemDetail(detail) {
        this.cache.problemDetails[detail.id] = detail;
        await this.persist();
    }
    /** Looks up a problem summary across whichever topics have already been loaded. */
    findLoadedProblemSummary(problemId) {
        for (const topicList of Object.values(this.cache.problemsByTopic)) {
            const found = topicList?.items?.find((p) => p.id === problemId);
            if (found)
                return found;
        }
        return undefined;
    }
    async clear() {
        this.cache = emptyCache();
        await this.persist();
    }
}
exports.CacheStore = CacheStore;
//# sourceMappingURL=cacheStore.js.map