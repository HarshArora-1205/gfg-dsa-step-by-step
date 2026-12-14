"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeProblemHtml = sanitizeProblemHtml;
const sanitize_html_1 = __importDefault(require("sanitize-html"));
/**
 * Scraped problem-statement HTML must never be injected into the Webview
 * as-is: it can carry GfG's own <script> tags, ad slots, tracking pixels,
 * and absolute/relative links back into the rest of geeksforgeeks.org.
 * We strip everything down to safe formatting + code elements only.
 */
function sanitizeProblemHtml(rawHtml) {
    return (0, sanitize_html_1.default)(rawHtml, {
        allowedTags: [
            'p', 'b', 'i', 'em', 'strong', 'u', 'br', 'ul', 'ol', 'li',
            'code', 'pre', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'table',
            'thead', 'tbody', 'tr', 'th', 'td', 'span', 'sup', 'sub', 'img'
        ],
        allowedAttributes: {
            img: ['src', 'alt', 'width', 'height'],
            span: ['class'],
            code: ['class']
        },
        // Images stay pointed at GfG's CDN for display only; nothing is executed.
        allowedSchemesByTag: {
            img: ['https']
        },
        transformTags: {
            // Neutralize any links so they can't be used for click-jacking /
            // silently navigating the user out of a sandboxed detail render.
            a: (tagName, attribs) => ({
                tagName: 'span',
                attribs: { class: 'gfg-stripped-link', title: attribs.href ?? '' }
            })
        }
    });
}
//# sourceMappingURL=sanitize.js.map