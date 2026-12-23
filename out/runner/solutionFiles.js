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
exports.ensureSolutionFile = ensureSolutionFile;
exports.composeWithHarness = composeWithHarness;
exports.splitHarness = splitHarness;
exports.extractSubmissionCode = extractSubmissionCode;
exports.buildTemplate = buildTemplate;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const types_1 = require("../types");
const FALLBACK_BOILERPLATE = {
    csharp: (title) => `// ${title}\nclass Solution {\n    // Implement the method described in the problem statement.\n}\n`,
    cpp: (title) => `// ${title}\n// Add your solution inside the class below.\nclass Solution {\n  public:\n    // Implement the method described in the problem statement.\n};\n`,
    c: (title) => `// ${title}\n#include <stdio.h>\n\nint main() {\n    return 0;\n}\n`,
    java: (title) => `// ${title}\npublic class Solution {\n    public static void main(String[] args) {\n        // Read input, solve, print output in the format shown in the examples.\n    }\n}\n`,
    python: (title) => `# ${title}\n# GfG did not provide starter code for this problem (or it wasn't scraped),\n# so read the problem statement in the panel and write your solution below.\n\nif __name__ == "__main__":\n    pass\n`,
    javascript: (title) => `// ${title}\nprocess.stdin.resume();\nprocess.stdin.setEncoding('utf8');\n\nlet inputData = '';\nprocess.stdin.on('data', (d) => (inputData += d));\nprocess.stdin.on('end', () => {\n    // Parse inputData, solve, console.log the output.\n});\n`
};
async function resolveSolutionsRoot() {
    const configuredFolder = vscode.workspace
        .getConfiguration('gfgPractice')
        .get('workspaceStorageFolder', 'gfg-solutions');
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    const root = workspaceFolder
        ? path.join(workspaceFolder.uri.fsPath, configuredFolder)
        : path.join(os.homedir(), configuredFolder);
    await fs.promises.mkdir(root, { recursive: true });
    return root;
}
function normalizeDifficultyFolder(difficulty) {
    const d = String(difficulty || '').trim().toLowerCase();
    if (d === 'hard')
        return 'Hard';
    if (d === 'medium')
        return 'Medium';
    return 'Easy';
}
function sanitizeFolderName(name) {
    return String(name || '')
        .replace(/[<>:"/\\|?*]+/g, '-')
        .trim();
}
function resolveTopicFolder(problem) {
    const firstTag = Array.isArray(problem.tags) && problem.tags.length > 0 ? problem.tags[0] : '';
    return sanitizeFolderName(firstTag) || 'General';
}
async function findOrMigrateProblemDir(root, problemId, preferredDir) {
    if (fs.existsSync(preferredDir)) {
        return preferredDir;
    }
    const difficulties = ['Easy', 'Medium', 'Hard'];
    try {
        const entries = await fs.promises.readdir(root, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory())
                continue;
            if (entry.name === problemId) {
                const legacyDir = path.join(root, entry.name);
                await fs.promises.mkdir(path.dirname(preferredDir), { recursive: true });
                try {
                    await fs.promises.rename(legacyDir, preferredDir);
                    return preferredDir;
                }
                catch {
                    return legacyDir;
                }
            }
            for (const diff of difficulties) {
                const candidate = path.join(root, entry.name, diff, problemId);
                if (fs.existsSync(candidate)) {
                    return candidate;
                }
            }
        }
    }
    catch {
        // Fall back to preferredDir if scanning fails
    }
    return preferredDir;
}
function injectFastIo(code) {
    if (/\bsync_with_stdio\b/.test(code) || /\b(scanf|printf|gets)\b/.test(code)) {
        return code;
    }
    return code.replace(/(int\s+main\s*\([^)]*\)\s*\{\s*\r?\n)/, '$1    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n');
}
function extractInnerCppClass(code) {
    const trimmed = String(code || '').trim();
    if (!trimmed)
        return '';
    // Strip leading #include / using namespace std if extractEditorContent returned full file
    return trimmed
        .replace(/^\s*#include[^\r\n]*\r?\n/gm, '')
        .replace(/^\s*using\s+namespace\s+std;\s*\r?\n?/gm, '')
        .trim();
}
const USER_CODE_MARKER_RE = /^[ \t]*(?:\/\/|#)[ \t]*(?:\/\/)?[ \t]*Position this line where user code will be pasted\.?[ \t]*\r?\n?/m;
const DRIVER_REGION_RE = /^[ \t]*(?:\/\/|#)[ \t]*\{[ \t]*Driver Code Starts[\s\S]*?^[ \t]*(?:\/\/|#)[ \t]*\}[ \t]*Driver Code Ends[ \t]*\r?\n?/gm;
/**
 * Splits GfG's driver into the part that goes above the user's code and the
 * part that goes below it. The site marks the spot with a comment; when it
 * doesn't, the split point depends on the language.
 */
function splitHarness(harness, language) {
    const text = String(harness || '').replace(/\r\n/g, '\n');
    const marker = USER_CODE_MARKER_RE.exec(text);
    if (marker) {
        return { before: text.slice(0, marker.index), after: text.slice(marker.index + marker[0].length) };
    }
    if (language === 'cpp' || language === 'c') {
        const main = /^[ \t]*(?:int|signed)\s+main\s*\(/m.exec(text);
        if (main) {
            return { before: text.slice(0, main.index), after: text.slice(main.index) };
        }
    }
    if (language === 'python') {
        const main = /^if\s+__name__\s*==\s*['"]__main__['"]\s*:/m.exec(text);
        if (main) {
            return { before: text.slice(0, main.index), after: text.slice(main.index) };
        }
    }
    // Java, JavaScript, C#: declarations can follow the driver, so the user's code goes last.
    return { before: text, after: '' };
}
/**
 * Puts the user's code into GfG's driver so the result is a complete program.
 * With `markers`, the driver parts are wrapped in the site's familiar
 * "Driver Code Starts / Ends" comments, which is also how the submission code
 * is later told apart from the driver.
 */
function composeWithHarness(harness, userCode, language, options) {
    const markers = options?.markers !== false;
    const comment = language === 'python' ? '#' : '//';
    let { before, after } = splitHarness(harness, language);
    if (language === 'java') {
        // The file is Solution.java, so the driver class must not be public.
        before = before.replace(/^([ \t]*)public\s+((?:final\s+)?class\s+)/gm, '$1$2');
        after = after.replace(/^([ \t]*)public\s+((?:final\s+)?class\s+)/gm, '$1$2');
    }
    if ((language === 'cpp') && !/#include/.test(before)) {
        before = `#include <bits/stdc++.h>\nusing namespace std;\n\n${before}`;
    }
    if (language === 'cpp' && options?.fastIo && !/\b(scanf|printf|gets)\b/.test(before)) {
        after = injectFastIo(after);
    }
    const wrap = (text, opener) => {
        const body = text.replace(/^\s*\n/, '').trimEnd();
        if (!body)
            return '';
        return markers ? `${comment}{ ${opener}\n${body}\n${comment} } Driver Code Ends\n` : `${body}\n`;
    };
    const parts = [wrap(before, 'Driver Code Starts'), `${String(userCode || '').replace(/\r\n/g, '\n').trim()}\n`, wrap(after, 'Driver Code Starts.')].filter(Boolean);
    return parts.join('\n');
}
function buildCppTemplate(problem) {
    const rawStarter = extractInnerCppClass(problem.starterCode?.cpp ?? '');
    const userClass = rawStarter || `class Solution {\n  public:\n    // code here\n};`;
    const rawHarness = problem.testHarness?.cpp;
    if (rawHarness && /\bint\s+main\s*\(/.test(rawHarness)) {
        return composeWithHarness(rawHarness, userClass, 'cpp', { markers: true, fastIo: true });
    }
    return `#include <bits/stdc++.h>\nusing namespace std;\n\n// ${problem.title}\n${userClass}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    Solution obj;\n    return 0;\n}\n`;
}
/** A complete, runnable file for any language: the site's starter code inside the site's driver. */
function buildTemplate(problem, language) {
    if (language === 'cpp') {
        return buildCppTemplate(problem);
    }
    const starter = problem.starterCode?.[language];
    const harness = problem.testHarness?.[language];
    if (starter && harness) {
        return composeWithHarness(harness, starter, language, { markers: true });
    }
    if (starter) {
        return `${String(starter).trimEnd()}\n`;
    }
    return FALLBACK_BOILERPLATE[language](problem.title);
}
/**
 * The part of a solution file that gets pasted into the site's editor: the
 * user's code without the driver around it.
 */
function extractSubmissionCode(fullCode, language, problem) {
    const source = String(fullCode || '').replace(/\r\n/g, '\n');
    DRIVER_REGION_RE.lastIndex = 0;
    if (DRIVER_REGION_RE.test(source)) {
        DRIVER_REGION_RE.lastIndex = 0;
        const stripped = source.replace(DRIVER_REGION_RE, '').trim();
        if (stripped)
            return `${stripped}\n`;
    }
    const harness = problem?.testHarness?.[language];
    let body = source;
    let removedDriverHead = false;
    if (harness) {
        const { before } = splitHarness(harness, language);
        const head = before.trim();
        const at = head ? body.indexOf(head) : -1;
        if (head && at >= 0 && at < 400) {
            body = body.slice(0, at) + body.slice(at + head.length);
            removedDriverHead = true;
        }
    }
    if (language === 'cpp' || language === 'c') {
        const mainMatch = /\r?\n[ \t]*(?:int|signed)\s+main\s*\(/.exec(body);
        if (!mainMatch) {
            return fullCode;
        }
        let head = body.slice(0, mainMatch.index).replace(/^\s*\/\/\s*(?:Problem|URL|Difficulty):[^\n]*\n?/gm, '');
        if (!removedDriverHead) {
            head = head
                .replace(/^\s*#include[^\n]*\n/gm, '')
                .replace(/^\s*using\s+namespace\s+std;\s*\n?/gm, '');
        }
        head = head.trim();
        return head ? `${head}\n` : fullCode;
    }
    if (language === 'python') {
        const main = /^if\s+__name__\s*==\s*['"]__main__['"]\s*:/m.exec(body);
        const head = (main ? body.slice(0, main.index) : body).trim();
        return head ? `${head}\n` : fullCode;
    }
    if (language === 'java' || language === 'csharp') {
        const cls = extractBalancedBlock(body, /\bclass\s+Solution\b/);
        if (cls)
            return `${cls}\n`;
    }
    return removedDriverHead && body.trim() ? `${body.trim()}\n` : fullCode;
}
function extractBalancedBlock(source, startRe) {
    const match = startRe.exec(source);
    if (!match)
        return null;
    const open = source.indexOf('{', match.index);
    if (open < 0)
        return null;
    let depth = 0;
    let quote = '';
    for (let i = open; i < source.length; i += 1) {
        const ch = source[i];
        const next = source[i + 1] || '';
        if (quote) {
            if (ch === '\\')
                i += 1;
            else if (ch === quote)
                quote = '';
            continue;
        }
        if (ch === '/' && next === '/') {
            const nl = source.indexOf('\n', i);
            i = nl < 0 ? source.length : nl;
            continue;
        }
        if (ch === '/' && next === '*') {
            const close = source.indexOf('*/', i + 2);
            i = close < 0 ? source.length : close + 1;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            continue;
        }
        if (ch === '{')
            depth += 1;
        if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
                return source.slice(match.index, i + 1).trim();
            }
        }
    }
    return null;
}
function isUntouchedPlaceholder(existing) {
    return existing.includes('Solution written for GfG Practice extension.') ||
        existing.includes('CPP Practice extension.') ||
        existing.includes('// Implement the method described in the problem statement.');
}
/**
 * Ensures a solution file exists for (problem, language), creating it from
 * GfG's own starter code + main() harness when available, or full runnable boilerplate otherwise.
 * Solutions are organized under <Topic>/<Easy|Medium|Hard>/<problem.id>/.
 * Returns the file's absolute path without overwriting an existing file,
 * so the user's in-progress work is never clobbered by re-opening a problem.
 */
async function ensureSolutionFile(problem, language) {
    const root = await resolveSolutionsRoot();
    const ext = types_1.LANGUAGE_FILE_EXT[language];
    const fileName = language === 'java' ? 'Solution.java' : (language === 'csharp' ? 'Solution.cs' : `${problem.id}.${ext}`);
    const topicFolder = resolveTopicFolder(problem);
    const difficultyFolder = normalizeDifficultyFolder(problem.difficulty);
    const preferredDir = path.join(root, topicFolder, difficultyFolder, problem.id);
    const problemDir = await findOrMigrateProblemDir(root, problem.id, preferredDir);
    await fs.promises.mkdir(problemDir, { recursive: true });
    const filePath = path.join(problemDir, fileName);
    const buildContent = () => buildTemplate(problem, language);
    try {
        await fs.promises.access(filePath, fs.constants.F_OK);
        if (language === 'cpp') {
            const existing = await fs.promises.readFile(filePath, 'utf-8');
            if (isUntouchedPlaceholder(existing)) {
                await fs.promises.writeFile(filePath, buildContent(), 'utf-8');
            }
        }
        return filePath; // already exists - don't touch the user's code
    }
    catch {
        await fs.promises.writeFile(filePath, buildContent(), 'utf-8');
        return filePath;
    }
}
//# sourceMappingURL=solutionFiles.js.map