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
exports.ChromeNotFoundError = void 0;
exports.findChromeExecutable = findChromeExecutable;
exports.getBrowser = getBrowser;
exports.withPage = withPage;
exports.disposeBrowser = disposeBrowser;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
let cachedBrowser = null;
const WINDOWS_CANDIDATES = [
    '%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe',
    '%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe',
    '%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe',
    '%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe',
    '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe',
    '%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'
];
const MAC_CANDIDATES = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
];
const LINUX_CANDIDATES = [
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
    '/usr/bin/brave-browser',
    '/usr/bin/brave-browser-stable',
    '/opt/brave.com/brave/brave',
    '/snap/bin/chromium',
    '/snap/bin/brave'
];
function expandWindowsEnvVars(p) {
    return p.replace(/%([^%]+)%/g, (_, name) => process.env[name] ?? '');
}
class ChromeNotFoundError extends Error {
    constructor() {
        super('CPP Practice: could not find an installed Chrome/Edge/Chromium browser. ' +
            'Install one, or set "gfgPractice.chromeExecutablePath" in Settings to its executable path.');
    }
}
exports.ChromeNotFoundError = ChromeNotFoundError;
function findChromeExecutable() {
    const override = vscode.workspace.getConfiguration('gfgPractice').get('chromeExecutablePath', '');
    if (override && fs.existsSync(override)) {
        return override;
    }
    const candidates = process.platform === 'win32' ? WINDOWS_CANDIDATES.map(expandWindowsEnvVars) : process.platform === 'darwin' ? MAC_CANDIDATES : LINUX_CANDIDATES;
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }
    throw new ChromeNotFoundError();
}
/**
 * Returns a shared Browser instance, launching one if needed. We keep a
 * single browser alive across scrape calls (rather than launching fresh
 * per-call) since browser startup is the slowest part of this whole
 * pipeline; individual scrapes just open/close their own Page (tab).
 */
async function getBrowser() {
    if (cachedBrowser && cachedBrowser.connected) {
        return cachedBrowser;
    }
    // Lazy require so environments that never scrape never pay puppeteer-core's load cost.
    const puppeteer = await Promise.resolve().then(() => __importStar(require('puppeteer-core')));
    const executablePath = findChromeExecutable();
    const headless = vscode.workspace.getConfiguration('gfgPractice').get('headlessBrowser', true);
    cachedBrowser = await puppeteer.launch({
        executablePath,
        headless,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    return cachedBrowser;
}
async function withPage(fn) {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36');
        await page.setViewport({ width: 1366, height: 900 });
        return await fn(page);
    }
    finally {
        await page.close().catch(() => undefined);
    }
}
async function disposeBrowser() {
    if (cachedBrowser) {
        await cachedBrowser.close().catch(() => undefined);
        cachedBrowser = null;
    }
}
//# sourceMappingURL=browserManager.js.map