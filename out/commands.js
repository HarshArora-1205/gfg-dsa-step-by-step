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
exports.registerCommands = registerCommands;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const solutionFiles_1 = require("./runner/solutionFiles");
const codeRunner_1 = require("./runner/codeRunner");
const topicScraper_1 = require("./scraper/topicScraper");
const problemDetailScraper_1 = require("./scraper/problemDetailScraper");
const types_1 = require("./types");
function registerCommands(deps) {
    const { context, tree } = deps;
    context.subscriptions.push(vscode.commands.registerCommand('gfgPractice.refresh', () => refreshTopicList(deps)), vscode.commands.registerCommand('gfgPractice.filterByDifficulty', () => filterByDifficulty(deps)), vscode.commands.registerCommand('gfgPractice.search', () => searchProblems(deps)), vscode.commands.registerCommand('gfgPractice.clearFilters', () => clearFilters(deps)), vscode.commands.registerCommand('gfgPractice.setStatusFilter', () => setStatusFilter(deps)), vscode.commands.registerCommand('gfgPractice.openProblem', (summary) => openProblem(deps, summary)), vscode.commands.registerCommand('gfgPractice.runSample', (arg) => runSampleCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.openInBrowser', (arg) => openInBrowserCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.markSolved', (arg) => markSolvedCommand(deps, arg, true)), vscode.commands.registerCommand('gfgPractice.markUnsolved', (arg) => markSolvedCommand(deps, arg, false)), vscode.commands.registerCommand('gfgPractice.pickLanguage', (arg) => pickLanguageCommand(deps, arg)));
    void tree;
}
async function refreshTopicList(deps) {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'GfG DSA: fetching topic list' }, async () => {
        const { topics, usedFallback } = await (0, topicScraper_1.fetchTopics)();
        await deps.cache.setTopics(topics);
        deps.tree.refresh();
        if (usedFallback) {
            vscode.window.showWarningMessage('GfG DSA: could not confirm the live topic list, so a cached known-good list is being used instead. ' +
                'Per-topic problem lists still load live when you expand a topic.');
        }
        else {
            vscode.window.showInformationMessage(`GfG DSA: loaded ${topics.length} topics (${topics.reduce((s, t) => s + t.problemCount, 0)} problems total). Expand a topic to load its problems.`);
        }
    });
}
async function ensureTopicsLoaded(deps) {
    const ttl = vscode.workspace.getConfiguration('gfgPractice').get('problemCacheTtlHours', 24);
    if (!deps.cache.isTopicListFresh(ttl)) {
        await refreshTopicList(deps);
    }
}
async function filterByDifficulty(deps) {
    const picked = await vscode.window.showQuickPick(types_1.ALL_DIFFICULTIES.map((d) => ({ label: d, picked: deps.tree.filter.difficulties.includes(d) })), { canPickMany: true, placeHolder: 'Select difficulty levels to show (none = all)' });
    if (picked === undefined)
        return;
    deps.tree.filter.difficulties = picked.map((p) => p.label);
    deps.tree.refresh();
}
async function searchProblems(deps) {
    const text = await vscode.window.showInputBox({
        prompt: 'Search problems by title (only searches topics you\'ve already expanded)',
        value: deps.tree.filter.searchText
    });
    if (text === undefined)
        return;
    deps.tree.filter.searchText = text;
    deps.tree.refresh();
}
function clearFilters(deps) {
    deps.tree.filter = { difficulties: [], tags: [], status: 'any', searchText: '' };
    deps.tree.refresh();
}
async function setStatusFilter(deps) {
    const options = [
        { label: 'All', value: 'any' },
        { label: 'Unsolved only', value: ['unsolved'] },
        { label: 'Attempted only', value: ['attempted'] },
        { label: 'Solved only', value: ['solved'] },
        { label: 'Unsolved + Attempted', value: ['unsolved', 'attempted'] }
    ];
    const picked = await vscode.window.showQuickPick(options.map((o) => o.label), { placeHolder: 'Filter by status' });
    if (!picked)
        return;
    deps.tree.filter.status = options.find((o) => o.label === picked).value;
    deps.tree.refresh();
}
async function resolveLanguage(problemId, progress) {
    const remembered = progress.get(problemId).lastLanguage;
    if (remembered)
        return remembered;
    return vscode.workspace.getConfiguration('gfgPractice').get('defaultLanguage', 'cpp');
}
function extractSubmissionCode(fullCode, language) {
    if (language !== 'cpp' || !/\bint\s+main\s*\(/.test(fullCode)) {
        return fullCode;
    }
    const mainMatch = fullCode.match(/\r?\n\s*int\s+main\s*\(/);
    if (!mainMatch || mainMatch.index === undefined) {
        return fullCode;
    }
    const head = fullCode
        .slice(0, mainMatch.index)
        .replace(/^\s*\/\/\s*(?:Problem|URL|Difficulty|LeetCode):[^\r\n]*\r?\n?/gm, '')
        .replace(/^\s*#include[^\r\n]*\r?\n/gm, '')
        .replace(/^\s*using\s+namespace\s+std;\s*\r?\n?/gm, '')
        .trim();
    return head || fullCode;
}
async function getProblemDetailCached(deps, summary) {
    const cached = deps.cache.getProblemDetail(summary.id);
    if (cached) {
        if (!cached.starterCode?.cpp || !cached.testHarness?.cpp) {
            const fetched = await (0, problemDetailScraper_1.fetchCppMetainfo)(summary.id);
            if (fetched.starterCode || fetched.testHarness) {
                const updated = {
                    ...cached,
                    starterCode: {
                        ...(cached.starterCode ?? {}),
                        ...(fetched.starterCode && !cached.starterCode?.cpp ? { cpp: fetched.starterCode } : {})
                    },
                    testHarness: cached.testHarness?.cpp
                        ? cached.testHarness
                        : (fetched.testHarness ? { ...(cached.testHarness ?? {}), cpp: fetched.testHarness } : cached.testHarness)
                };
                await deps.cache.setProblemDetail(updated);
                return updated;
            }
        }
        return cached;
    }
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `GfG DSA: loading "${summary.title}"` }, async () => {
        const { detail, warning } = await (0, problemDetailScraper_1.fetchProblemDetailViaBrowser)(summary.url);
        if (warning) {
            vscode.window.showWarningMessage(`GfG DSA: ${warning}`);
        }
        const merged = {
            ...detail,
            difficulty: detail.difficulty ?? summary.difficulty,
            tags: detail.tags.length ? detail.tags : summary.tags
        };
        await deps.cache.setProblemDetail(merged);
        return merged;
    });
}
async function openProblem(deps, summary) {
    await ensureTopicsLoaded(deps);
    try {
        const detail = await getProblemDetailCached(deps, summary);
        const language = await resolveLanguage(detail.id, deps.progress);
        const filePath = await (0, solutionFiles_1.ensureSolutionFile)(detail, language);
        deps.registry.register({ problem: detail, language, filePath });
        await vscode.commands.executeCommand('setContext', 'gfgPractice.hasActiveProblem', true);
        const doc = await vscode.workspace.openTextDocument(filePath);
        await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preview: false });
        deps.panels.show(detail, language, (action) => handlePanelAction(deps, detail, language, filePath, action));
    }
    catch (err) {
        vscode.window.showErrorMessage(`GfG DSA: could not open "${summary.title}" — ${err?.message ?? err}`);
    }
}
async function handlePanelAction(deps, problem, language, filePath, action) {
    const actionType = typeof action === 'string' ? action : action?.type;
    if (actionType === 'run') {
        await runAndReport(deps, problem, language, filePath);
    }
    else if (actionType === 'runCustom') {
        await runAndReport(deps, problem, language, filePath, [{ input: String(action.input ?? ''), output: String(action.expected ?? '') }]);
    }
    else if (actionType === 'openInBrowser') {
        await vscode.workspace.saveAll(false);
        const fullCode = await fs.promises.readFile(filePath, 'utf-8');
        await vscode.env.clipboard.writeText(extractSubmissionCode(fullCode, language));
        await vscode.env.openExternal(vscode.Uri.parse(problem.url));
        vscode.window.showInformationMessage('Solution copied to clipboard. Paste it into the GeeksforGeeks editor.');
    }
    else if (action === 'markSolved') {
        await deps.progress.markSolved(problem.id);
        vscode.window.showInformationMessage(`Marked "${problem.title}" as solved locally.`);
    }
    else if (action === 'markUnsolved') {
        await deps.progress.markUnsolved(problem.id);
        vscode.window.showInformationMessage(`Marked "${problem.title}" as unsolved locally.`);
    }
}
async function runAndReport(deps, problem, language, filePath, overrideSamples) {
    await vscode.workspace.saveAll(false);
    const report = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Running "${problem.title}"...` }, () => (0, codeRunner_1.runAgainstSamples)(filePath, language, problem, overrideSamples));
    deps.panels.postRunResult(problem.id, report);
    await deps.progress.recordAttempt(problem.id, language);
    if (report.compileError) {
        vscode.window.showErrorMessage(`GfG DSA: ${report.compileError}`);
        return;
    }
    const passed = report.results.filter((r) => r.passed).length;
    const total = report.results.length;
    const hasExpected = report.results.some((r) => String(r.expectedOutput ?? '').trim() !== '');
    const autoMark = vscode.workspace.getConfiguration('gfgPractice').get('autoMarkSolved', true);
    if (total > 0 && passed === total) {
        if (autoMark && hasExpected) {
            await deps.progress.markSolved(problem.id);
        }
        vscode.window.showInformationMessage(`✓ All ${total} case(s) passed!`);
    }
    else if (total > 0) {
        vscode.window.showWarningMessage(`${passed}/${total} case(s) passed. See the problem panel for details.`);
    }
}
function resolveFromActiveEditorOrArg(deps, arg) {
    if (arg && typeof arg === 'object' && 'problem' in arg && 'filePath' in arg) {
        return arg;
    }
    const activeFilePath = vscode.window.activeTextEditor?.document.uri.fsPath;
    if (!activeFilePath)
        return undefined;
    return deps.registry.lookup(activeFilePath);
}
async function runSampleCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    if (!resolved) {
        vscode.window.showWarningMessage('GfG DSA: open a problem from the sidebar first, then use Run from its editor tab.');
        return;
    }
    await runAndReport(deps, resolved.problem, resolved.language, resolved.filePath);
}
async function openInBrowserCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    const url = arg?.problem?.url ?? resolved?.problem.url;
    if (!url) {
        vscode.window.showWarningMessage('GfG DSA: could not determine which problem to open.');
        return;
    }
    if (resolved) {
        await vscode.workspace.saveAll(false);
        const fullCode = await fs.promises.readFile(resolved.filePath, 'utf-8');
        await vscode.env.clipboard.writeText(extractSubmissionCode(fullCode, resolved.language));
    }
    await vscode.env.openExternal(vscode.Uri.parse(url));
    vscode.window.showInformationMessage(resolved
        ? 'Solution copied to clipboard. Paste it into the GeeksforGeeks editor.'
        : 'Problem opened. Open its solution file first to copy code automatically.');
}
async function markSolvedCommand(deps, arg, solved) {
    const problemId = arg?.problem?.id ?? resolveFromActiveEditorOrArg(deps, arg)?.problem.id;
    if (!problemId) {
        vscode.window.showWarningMessage('GfG DSA: could not determine which problem to update.');
        return;
    }
    if (solved) {
        await deps.progress.markSolved(problemId);
    }
    else {
        await deps.progress.markUnsolved(problemId);
    }
}
async function pickLanguageCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    if (!resolved) {
        vscode.window.showWarningMessage('GfG DSA: open a problem first.');
        return;
    }
    const languages = ['cpp', 'java', 'python', 'javascript', 'c'];
    const pickedLabel = await vscode.window.showQuickPick(languages, {
        placeHolder: 'Choose language for this problem'
    });
    if (!pickedLabel)
        return;
    const picked = pickedLabel;
    const filePath = await (0, solutionFiles_1.ensureSolutionFile)(resolved.problem, picked);
    deps.registry.register({ problem: resolved.problem, language: picked, filePath });
    const doc = await vscode.workspace.openTextDocument(filePath);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preview: false });
    deps.panels.show(resolved.problem, picked, (action) => handlePanelAction(deps, resolved.problem, picked, filePath, action));
}
//# sourceMappingURL=commands.js.map