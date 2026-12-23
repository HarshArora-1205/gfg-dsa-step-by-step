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
exports.getLanguageConfig = getLanguageConfig;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
function getOverride(key) {
    const overrides = vscode.workspace.getConfiguration('gfgPractice').get('compilerPaths', {});
    return overrides[key];
}
function getCompiler(key) {
    const override = getOverride(key);
    if (override)
        return override;
    if (process.platform !== 'win32')
        return key === 'cpp' ? 'g++' : 'gcc';
    const executable = key === 'cpp' ? 'g++.exe' : 'gcc.exe';
    const candidates = [
        path.join('C:\\MinGW\\bin', executable),
        path.join('C:\\msys64\\ucrt64\\bin', executable),
        path.join('C:\\msys64\\mingw64\\bin', executable)
    ];
    return candidates.find((candidate) => fs.existsSync(candidate)) ?? (key === 'cpp' ? 'g++' : 'gcc');
}
function getLanguageConfig(language) {
    switch (language) {
        case 'cpp':
            return {
                compile: (sourcePath, outDir) => {
                    const exe = path.join(outDir, process.platform === 'win32' ? 'solution.exe' : 'solution.out');
                    return { command: getCompiler('cpp'), args: ['-O2', '-std=c++17', sourcePath, '-o', exe], outputPath: exe };
                },
                run: (_sourcePath, compiledPath) => ({ command: compiledPath, args: [] })
            };
        case 'c':
            return {
                compile: (sourcePath, outDir) => {
                    const exe = path.join(outDir, process.platform === 'win32' ? 'solution.exe' : 'solution.out');
                    return { command: getCompiler('c'), args: ['-O2', sourcePath, '-o', exe, '-lm'], outputPath: exe };
                },
                run: (_sourcePath, compiledPath) => ({ command: compiledPath, args: [] })
            };
        case 'java':
            return {
                compile: (sourcePath, outDir) => ({
                    command: getOverride('java-compiler') ?? 'javac',
                    // Sources are written as UTF-8; before JDK 18 javac on Windows assumes the local code page.
                    args: ['-encoding', 'UTF-8', '-d', outDir, sourcePath],
                    // Java's run step needs the class name, not a binary path; the runner
                    // derives it from the source's public class name (see codeRunner.ts).
                    outputPath: outDir
                }),
                run: (_sourcePath, compiledClassDir) => ({
                    command: getOverride('java') ?? 'java',
                    args: ['-cp', compiledClassDir, '__CLASS_NAME__']
                })
            };
        case 'python':
            return {
                compile: () => null,
                run: (sourcePath) => ({ command: getOverride('python') ?? (process.platform === 'win32' ? 'python' : 'python3'), args: [sourcePath] })
            };
        case 'javascript':
            return {
                compile: () => null,
                run: (sourcePath) => ({ command: getOverride('javascript') ?? 'node', args: [sourcePath] })
            };
        default:
            return {
                compile: () => null,
                run: (sourcePath) => ({ command: getOverride(language) ?? language, args: [sourcePath] })
            };
    }
}
//# sourceMappingURL=languageConfig.js.map