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
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const types_1 = require("../types");
const leetcodeMapper_1 = require("./leetcodeMapper");
const FALLBACK_BOILERPLATE = {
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
            for (const diff of difficulties) {
                const candidate = path.join(root, entry.name, diff, problemId);
                if (fs.existsSync(candidate)) {
                    try {
                        await fs.promises.rename(candidate, preferredDir);
                        return preferredDir;
                    }
                    catch {
                        return candidate;
                    }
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
function buildCppTemplate(problem) {
    const rawStarter = extractInnerCppClass(problem.starterCode?.cpp ?? '');
    const userClass = rawStarter || `class Solution {\n  public:\n    // code here\n};`;
    const rawHarness = problem.testHarness?.cpp;
    if (rawHarness && /\bint\s+main\s*\(/.test(rawHarness)) {
        let combined;
        if (rawHarness.includes('//Position this line where user code will be pasted.')) {
            combined = rawHarness.replace('//Position this line where user code will be pasted.', userClass);
        }
        else {
            combined = rawHarness.replace(/(\r?\n)(\s*int\s+main\s*\()/, `\n${userClass}\n\n$2`);
        }
        if (!combined.includes('#include')) {
            combined = `#include <bits/stdc++.h>\nusing namespace std;\n\n${combined}`;
        }
        return injectFastIo(combined.trimEnd()) + '\n';
    }
    return `#include <bits/stdc++.h>\nusing namespace std;\n\n// ${problem.title}\n${userClass}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    Solution obj;\n    return 0;\n}\n`;
}
function isUntouchedPlaceholder(existing) {
    return existing.includes('Solution written for GfG Practice extension.') ||
        existing.includes('CPP Practice extension.') ||
        existing.includes('// Implement the method described in the problem statement.');
}
/**
 * Ensures a solution file exists for (problem, language), creating it from
 * GfG's own starter code + main() harness when available, or full runnable boilerplate otherwise.
 * Solutions are organized directly under <gfg-solutions>/<problem.id>/.
 * Returns the file's absolute path without overwriting an existing file,
 * so the user's in-progress work is never clobbered by re-opening a problem.
 */
async function ensureSolutionFile(problem, language) {
    const root = await resolveSolutionsRoot();
    const ext = types_1.LANGUAGE_FILE_EXT[language];
    const fileName = language === 'java' ? 'Solution.java' : `${problem.id}.${ext}`;
    const preferredDir = path.join(root, problem.id);
    const problemDir = await findOrMigrateProblemDir(root, problem.id, preferredDir);
    await fs.promises.mkdir(problemDir, { recursive: true });
    const filePath = path.join(problemDir, fileName);
    const lcMatch = (0, leetcodeMapper_1.findLeetCodeMatch)(problem);
    const buildContent = () => {
        const raw = language === 'cpp'
            ? buildCppTemplate(problem)
            : (problem.starterCode[language] ?? FALLBACK_BOILERPLATE[language](problem.title));
        return (0, leetcodeMapper_1.prependLeetCodeCommentIfMissing)(raw, lcMatch, language);
    };
    try {
        await fs.promises.access(filePath, fs.constants.F_OK);
        const existing = await fs.promises.readFile(filePath, 'utf-8');
        if (language === 'cpp' && isUntouchedPlaceholder(existing)) {
            await fs.promises.writeFile(filePath, buildContent(), 'utf-8');
        }
        else if (lcMatch) {
            const updated = (0, leetcodeMapper_1.prependLeetCodeCommentIfMissing)(existing, lcMatch, language);
            if (updated !== existing) {
                await fs.promises.writeFile(filePath, updated, 'utf-8');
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