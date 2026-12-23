"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findLeetCodeMatch = findLeetCodeMatch;
exports.formatLeetCodeComment = formatLeetCodeComment;
exports.prependLeetCodeCommentIfMissing = prependLeetCodeCommentIfMissing;
const fs = require("fs");
const path = require("path");

let cachedMap = null;

function norm(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function toResult(entry) {
    if (!Array.isArray(entry) || !entry[1])
        return null;
    const [id, slug, title, difficulty] = entry;
    return {
        id: String(id || ""),
        slug: String(slug),
        title: String(title || slug),
        difficulty: String(difficulty || ""),
        url: `https://leetcode.com/problems/${slug}/`
    };
}

function getLiveLeetCodeCachePath() {
    if (process.env.APPDATA) {
        return path.join(process.env.APPDATA, "Antigravity IDE", "User", "globalStorage", "sharmag88.leetcode-practice", "problemset-cache.json");
    }
    return null;
}

function loadMap() {
    if (cachedMap)
        return cachedMap;
    let aliasByGfgId = {};
    let byNorm = {};
    try {
        const bundledPath = path.join(__dirname, "..", "data", "leetcodeMap.json");
        if (fs.existsSync(bundledPath)) {
            const parsed = JSON.parse(fs.readFileSync(bundledPath, "utf8"));
            if (parsed && parsed.aliasByGfgId)
                aliasByGfgId = parsed.aliasByGfgId;
            if (parsed && parsed.byNorm)
                byNorm = parsed.byNorm;
        }
    }
    catch {
        // Ignore bundled map read errors
    }
    try {
        const livePath = getLiveLeetCodeCachePath();
        if (livePath && fs.existsSync(livePath)) {
            const arr = JSON.parse(fs.readFileSync(livePath, "utf8"));
            if (Array.isArray(arr)) {
                for (const p of arr) {
                    if (!p || !p.titleSlug || !p.title)
                        continue;
                    const entry = [String(p.id || ""), String(p.titleSlug), String(p.title), String(p.difficulty || "")];
                    const nt = norm(p.title);
                    const ns = norm(p.titleSlug);
                    if (nt && !byNorm[nt])
                        byNorm[nt] = entry;
                    if (ns && !byNorm[ns])
                        byNorm[ns] = entry;
                }
            }
        }
    }
    catch {
        // Ignore live cache read errors
    }
    cachedMap = { aliasByGfgId, byNorm };
    return cachedMap;
}

function findLeetCodeMatch(problem) {
    if (!problem)
        return null;
    const { aliasByGfgId, byNorm } = loadMap();
    const id = String(problem.id || "");
    if (id && aliasByGfgId[id]) {
        return toResult(aliasByGfgId[id]);
    }
    const titleKey = norm(problem.title);
    if (titleKey && byNorm[titleKey]) {
        return toResult(byNorm[titleKey]);
    }
    const slugNoNum = id.replace(/-?\d+$/, "");
    const slugKey = norm(slugNoNum);
    if (slugKey && byNorm[slugKey]) {
        return toResult(byNorm[slugKey]);
    }
    const fullIdKey = norm(id);
    if (fullIdKey && byNorm[fullIdKey]) {
        return toResult(byNorm[fullIdKey]);
    }
    return null;
}

function formatLeetCodeComment(match, language) {
    if (!match)
        return "";
    const prefix = language === "python" ? "#" : "//";
    const label = match.id ? `${match.id}. ${match.title}` : match.title;
    return `${prefix} LeetCode: ${match.url} (${label})`;
}

function prependLeetCodeCommentIfMissing(code, match, language) {
    if (!match || /leetcode\.com\/problems\//i.test(code)) {
        return code;
    }
    const line = formatLeetCodeComment(match, language);
    if (!line)
        return code;
    const eol = code.includes("\r\n") ? "\r\n" : "\n";
    return line + eol + code;
}
