const fs = require('fs');
const path = require('path');
const { parseSync } = require('rolldown/experimental');

const DEFAULT_TARGETS = ['client', 'server', 'shared', 'scripts'];
const SUPPORTED_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs']);
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'dist-static', '.vite']);
const SKIPPED_AST_KEYS = new Set(['type', 'start', 'end']);

function isSupportedFile(filePath) {
  return SUPPORTED_EXTENSIONS.has(path.extname(filePath));
}

function collectFiles(targetPath, outFiles) {
  if (!fs.existsSync(targetPath)) {
    return;
  }
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    if (isSupportedFile(targetPath)) {
      outFiles.push(targetPath);
    }
    return;
  }
  if (!stat.isDirectory()) {
    return;
  }
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) {
      continue;
    }
    if (SKIPPED_DIRS.has(entry.name)) {
      continue;
    }
    collectFiles(path.join(targetPath, entry.name), outFiles);
  }
}

function resolveTargetFiles(rawTargets, rootDir) {
  let targets = rawTargets;
  if (!targets || targets.length === 0) {
    targets = DEFAULT_TARGETS;
  }
  const files = [];
  for (const target of targets) {
    collectFiles(path.resolve(rootDir, target), files);
  }
  return files;
}

function lineAndColumnOf(code, offset) {
  let line = 1;
  let lastLineStart = 0;
  for (let i = 0; i < offset; i++) {
    if (code.charCodeAt(i) === 10) {
      line += 1;
      lastLineStart = i + 1;
    }
  }
  return {
    line,
    column: offset - lastLineStart + 1,
  };
}

function parseFileCode(filePath, code) {
  let lang = 'js';
  if (filePath.endsWith('.jsx')) {
    lang = 'jsx';
  }
  const parsed = parseSync(filePath, code, { lang });
  const parseErrors = [];
  if (parsed.errors && parsed.errors.length > 0) {
    for (const err of parsed.errors) {
      if (err && err.message) {
        parseErrors.push(err.message);
      } else {
        parseErrors.push(String(err));
      }
    }
  }
  return {
    program: parsed.program,
    parseErrors,
  };
}

module.exports = {
  DEFAULT_TARGETS,
  SKIPPED_AST_KEYS,
  collectFiles,
  isSupportedFile,
  lineAndColumnOf,
  parseFileCode,
  resolveTargetFiles,
};
