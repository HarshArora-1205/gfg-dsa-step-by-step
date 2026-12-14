"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenSolutionsRegistry = void 0;
/**
 * In-memory only (not persisted): re-populated as the user opens problems
 * during this VS Code session. Lets us answer "which problem/language does
 * this currently-active editor file belong to?" for the editor-title-bar
 * Run / Open in Browser buttons.
 */
class OpenSolutionsRegistry {
    constructor() {
        this.byFilePath = new Map();
    }
    register(info) {
        this.byFilePath.set(info.filePath, info);
    }
    lookup(filePath) {
        return this.byFilePath.get(filePath);
    }
}
exports.OpenSolutionsRegistry = OpenSolutionsRegistry;
//# sourceMappingURL=openSolutionsRegistry.js.map