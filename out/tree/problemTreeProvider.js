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
exports.ProblemTreeProvider = exports.MessageTreeItem = exports.ProblemTreeItem = exports.DifficultyTreeItem = exports.TopicTreeItem = exports.FavoritesTreeItem = void 0;
const vscode = __importStar(require("vscode"));
const problemListScraper_1 = require("../scraper/problemListScraper");
const topicScraper_1 = require("../scraper/topicScraper");
const leetcodeMapper_1 = require("../runner/leetcodeMapper");
const STATUS_ICON = {
    solved: 'check',
    attempted: 'circle-large-outline',
    unsolved: 'circle-outline'
};
const DIFFICULTY_COLOR = {
    School: 'testing.iconPassed',
    Basic: 'testing.iconPassed',
    Easy: 'testing.iconPassed',
    Medium: 'editorWarning.foreground',
    Hard: 'testing.iconFailed'
};
const DIFFICULTY_BUCKETS = ['Easy', 'Medium', 'Hard'];
function normalizeDifficultyBucket(difficulty) {
    const d = String(difficulty || '').trim().toLowerCase();
    if (d === 'hard')
        return 'Hard';
    if (d === 'medium')
        return 'Medium';
    return 'Easy';
}
class TopicTreeItem extends vscode.TreeItem {
    constructor(topic, loadedCount, index) {
        const label = index !== undefined ? `${index + 1}. ${topic.name}` : topic.name;
        super(label, vscode.TreeItemCollapsibleState.Collapsed);
        this.id = `topic:${topic.name}`;
        this.topic = topic;
        if (topic.problemCount > 0) {
            this.description = loadedCount !== null ? `${loadedCount} loaded / ${topic.problemCount} total` : `${topic.problemCount} problems`;
        }
        else {
            this.description = loadedCount !== null ? `${loadedCount} loaded` : 'Click to load';
        }
        this.contextValue = 'topic';
        this.iconPath = new vscode.ThemeIcon('folder');
    }
}
exports.TopicTreeItem = TopicTreeItem;
class DifficultyTreeItem extends vscode.TreeItem {
    constructor(topicName, difficulty, problems, solvedCount) {
        super(difficulty, vscode.TreeItemCollapsibleState.Collapsed);
        this.id = `difficulty:${topicName}:${difficulty}`;
        this.topicName = topicName;
        this.difficulty = difficulty;
        this.problems = problems;
        this.description = solvedCount > 0 ? `${solvedCount}/${problems.length} solved` : `${problems.length} problems`;
        this.contextValue = 'difficulty';
        this.iconPath = new vscode.ThemeIcon('folder', new vscode.ThemeColor(DIFFICULTY_COLOR[difficulty]));
    }
}
exports.DifficultyTreeItem = DifficultyTreeItem;
class ProblemTreeItem extends vscode.TreeItem {
    constructor(problem, status, favorite = false, inFavorites = false) {
        super(problem.title, vscode.TreeItemCollapsibleState.None);
        this.problem = problem;
        if (inFavorites) {
            this.id = `favorite:${problem.id}`;
        }
        const lcMatch = (0, leetcodeMapper_1.findLeetCodeMatch)(problem);
        const lcDesc = lcMatch ? ` · LC ${lcMatch.id ? '#' + lcMatch.id : 'Match'}` : '';
        const lcTip = lcMatch ? `\nLeetCode: ${lcMatch.id ? lcMatch.id + '. ' : ''}${lcMatch.title} (${lcMatch.url})` : '';
        this.description = `${favorite && !inFavorites ? '★ ' : ''}${problem.difficulty}${problem.accuracyPercent !== undefined ? ' · ' + problem.accuracyPercent + '%' : ''}${lcDesc}`;
        this.tooltip = `${problem.title}\nDifficulty: ${problem.difficulty}\nStatus: ${status}${favorite ? '\nFavourite' : ''}${lcTip}`;
        this.iconPath = new vscode.ThemeIcon(STATUS_ICON[status] ?? 'circle-outline', new vscode.ThemeColor(DIFFICULTY_COLOR[problem.difficulty] ?? 'testing.iconPassed'));
        // "problem" stays a prefix so existing menu clauses keep matching.
        this.contextValue = favorite ? 'problemFavorite' : 'problem';
        this.command = { command: 'gfgPractice.openProblem', title: 'Open Problem', arguments: [problem] };
    }
}
class FavoritesTreeItem extends vscode.TreeItem {
    constructor(count) {
        super('Favourites', count > 0 ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
        this.id = 'favorites-root';
        this.description = count > 0 ? `${count}` : 'star a problem to add it';
        this.contextValue = 'favorites';
        this.iconPath = new vscode.ThemeIcon('star-full', new vscode.ThemeColor('charts.yellow'));
    }
}
exports.FavoritesTreeItem = FavoritesTreeItem;
exports.ProblemTreeItem = ProblemTreeItem;
class MessageTreeItem extends vscode.TreeItem {
    constructor(message, icon = 'info') {
        super(message, vscode.TreeItemCollapsibleState.None);
        this.iconPath = new vscode.ThemeIcon(icon);
        this.contextValue = 'message';
    }
}
exports.MessageTreeItem = MessageTreeItem;
function matchesFilter(problem, status, filter) {
    if (filter.difficulties.length > 0 && !filter.difficulties.includes(problem.difficulty))
        return false;
    if (filter.status !== 'any' && !filter.status.includes(status))
        return false;
    if (filter.searchText.trim().length > 0) {
        if (!problem.title.toLowerCase().includes(filter.searchText.trim().toLowerCase()))
            return false;
    }
    return true;
}
class ProblemTreeProvider {
    constructor(cache, progress) {
        this.cache = cache;
        this.progress = progress;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        this.filter = { difficulties: [], tags: [], status: 'any', searchText: '' };
        this.progress.onDidChange(() => this.refresh());
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        return element;
    }
    async getChildren(element) {
        if (!element) {
            const topics = this.cache.getTopics();
            if (!topics || topics.length === 0) {
                return [new MessageTreeItem('Run "GFG: Refresh Topic List" to get started', 'cloud-download')];
            }
            const orderedTopics = (0, topicScraper_1.orderAndMergeTopics)(topics);
            const favoriteCount = typeof this.progress.favorites === 'function' ? this.progress.favorites().length : 0;
            return [
                new FavoritesTreeItem(favoriteCount),
                ...orderedTopics.map((t, index) => new TopicTreeItem(t, this.loadedCountFor(t.name), index))
            ];
        }
        if (element instanceof FavoritesTreeItem) {
            const favorites = this.progress.favorites();
            if (favorites.length === 0) {
                return [new MessageTreeItem('No favourites yet - click the star next to a problem.', 'star-empty')];
            }
            return favorites.map((p) => new ProblemTreeItem(this.cache.findLoadedProblemSummary(p.id) ?? p, this.progress.getStatus(p.id), true, true));
        }
        if (element instanceof TopicTreeItem) {
            return this.getDifficultyGroupsForTopicNode(element.topic);
        }
        if (element instanceof DifficultyTreeItem) {
            return element.problems.map((p) => new ProblemTreeItem(p, this.progress.getStatus(p.id), this.progress.isFavorite(p.id)));
        }
        return [];
    }
    loadedCountFor(topicName) {
        const loaded = this.cache.getProblemsForTopic(topicName);
        return loaded ? loaded.length : null;
    }
    async getDifficultyGroupsForTopicNode(topic) {
        // Empty results can come from a transient scraper/layout failure; do not
        // let one failed attempt permanently mask later retries from the cache.
        let problems = this.cache.getProblemsForTopic(topic.name);
        if (problems?.length === 0 ||
            (problems !== null && problems.length < topic.problemCount) ||
            problems?.some((problem) => problem.url.endsWith('/0'))) {
            problems = null;
        }
        if (!problems) {
            const ttlHours = vscode.workspace.getConfiguration('gfgPractice').get('problemCacheTtlHours', 24);
            const maxPages = vscode.workspace.getConfiguration('gfgPractice').get('maxPagesPerTopic', 15);
            vscode.window.setStatusBarMessage(`$(sync~spin) GfG DSA: loading "${topic.name}"...`, 4000);
            try {
                const result = await (0, problemListScraper_1.fetchProblemsForTopic)(topic.name, maxPages, topic.problemCount);
                if (result.warning) {
                    vscode.window.showWarningMessage(`GfG DSA (${topic.name}): ${result.warning}`);
                }
                problems = result.problems;
                await this.cache.setProblemsForTopic(topic.name, problems);
                void ttlHours; // TTL is honored by the caller re-triggering refresh; nothing further needed here.
            }
            catch (err) {
                return [new MessageTreeItem(`Failed to load: ${err?.message ?? err}`, 'error')];
            }
        }
        if (problems.length === 0) {
            return [new MessageTreeItem('No problems found - GfG may have changed their page layout.', 'warning')];
        }
        const filtered = problems.filter((p) => matchesFilter(p, this.progress.getStatus(p.id), this.filter));
        if (filtered.length === 0) {
            return [new MessageTreeItem('No problems match the current filters.', 'filter')];
        }
        const buckets = { Easy: [], Medium: [], Hard: [] };
        for (const p of filtered) {
            buckets[normalizeDifficultyBucket(p.difficulty)].push(p);
        }
        const items = [];
        for (const diff of DIFFICULTY_BUCKETS) {
            const groupProblems = buckets[diff];
            if (groupProblems.length === 0)
                continue;
            const solvedCount = groupProblems.filter((p) => this.progress.getStatus(p.id) === 'solved').length;
            items.push(new DifficultyTreeItem(topic.name, diff, groupProblems, solvedCount));
        }
        return items;
    }
}
exports.ProblemTreeProvider = ProblemTreeProvider;
//# sourceMappingURL=problemTreeProvider.js.map