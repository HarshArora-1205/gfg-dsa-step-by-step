"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LANGUAGE_FILE_EXT = exports.LANGUAGE_LABELS = exports.ALL_DIFFICULTIES = void 0;
exports.emptyFilterState = emptyFilterState;
exports.ALL_DIFFICULTIES = ['School', 'Basic', 'Easy', 'Medium', 'Hard'];
exports.LANGUAGE_LABELS = {
    cpp: 'C++',
    java: 'Java',
    python: 'Python',
    javascript: 'JavaScript',
    c: 'C',
    csharp: 'C#'
};
exports.LANGUAGE_FILE_EXT = {
    cpp: 'cpp',
    java: 'java',
    python: 'py',
    javascript: 'js',
    c: 'c',
    csharp: 'cs'
};
function emptyFilterState() {
    return {
        difficulties: [],
        tags: [],
        status: 'any',
        searchText: ''
    };
}
//# sourceMappingURL=types.js.map