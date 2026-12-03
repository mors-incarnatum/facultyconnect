const fs = require('fs');
const path = require('path');
const {
  SKIPPED_AST_KEYS,
  lineAndColumnOf,
  parseFileCode,
  resolveTargetFiles,
} = require('./ast-rule-utils.cjs');

function findTernariesInAst(node, code, out) {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      findTernariesInAst(item, code, out);
    }
    return;
  }
  if (node.type === 'ConditionalExpression') {
    const loc = lineAndColumnOf(code, node.start);
    const snippet = code
      .slice(node.start, Math.min(node.end, node.start + 90))
      .replace(/\s+/g, ' ');
    out.push({
      line: loc.line,
      column: loc.column,
      snippet,
    });
  }
  for (const key of Object.keys(node)) {
    if (SKIPPED_AST_KEYS.has(key)) {
      continue;
    }
    findTernariesInAst(node[key], code, out);
  }
}

function checkCodeForTernaries(filePath, code) {
  const { program, parseErrors } = parseFileCode(filePath, code);
  const violations = [];
  findTernariesInAst(program, code, violations);
  return { parseErrors, violations };
}

function main() {
  const rootDir = process.cwd();
  const files = resolveTargetFiles(process.argv.slice(2), rootDir);

  let totalViolations = 0;
  let totalParseErrors = 0;

  for (const filePath of files) {
    const code = fs.readFileSync(filePath, 'utf8');
    const relPath = path.relative(rootDir, filePath);
    const result = checkCodeForTernaries(filePath, code);

    for (const errMsg of result.parseErrors) {
      totalParseErrors += 1;
      console.error(`PARSE ERROR ${relPath}: ${errMsg}`);
    }
    for (const violation of result.violations) {
      totalViolations += 1;
      console.error(
        `${relPath}:${violation.line}:${violation.column} Ternary expression is forbidden: ${violation.snippet}`
      );
    }
  }

  if (totalParseErrors > 0 || totalViolations > 0) {
    console.error(
      `Found ${totalViolations} ternary expression(s) and ${totalParseErrors} parse error(s) across ${files.length} files.`
    );
    process.exit(1);
  }

  console.log(`No ternary expressions found across ${files.length} files.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  checkCodeForTernaries,
};
