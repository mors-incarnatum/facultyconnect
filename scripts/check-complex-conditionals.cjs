const fs = require('fs');
const path = require('path');
const {
  SKIPPED_AST_KEYS,
  lineAndColumnOf,
  parseFileCode,
  resolveTargetFiles,
} = require('./ast-rule-utils.cjs');

function unwrapParens(node) {
  let current = node;
  while (current && current.type === 'ParenthesizedExpression') {
    current = current.expression;
  }
  return current;
}

function isLogicalCombine(node) {
  if (!node || node.type !== 'LogicalExpression') {
    return false;
  }
  if (node.operator === '&&') {
    return true;
  }
  return node.operator === '||';
}

function countLogicalOps(rawNode) {
  const node = unwrapParens(rawNode);
  if (!node || typeof node !== 'object') {
    return 0;
  }
  if (node.type === 'UnaryExpression' && node.operator === '!') {
    return countLogicalOps(node.argument);
  }
  if (isLogicalCombine(node)) {
    return 1 + countLogicalOps(node.left) + countLogicalOps(node.right);
  }
  return 0;
}

function isSingleNullGuard(node) {
  if (!node || node.type !== 'LogicalExpression') {
    return false;
  }
  if (node.operator !== '&&') {
    return false;
  }
  if (countLogicalOps(node) !== 1) {
    return false;
  }
  if (!isSimpleValueAtom(node.left)) {
    return false;
  }
  return isSimpleValueAtom(node.right);
}

function isSimpleValueAtom(rawNode) {
  const node = unwrapParens(rawNode);
  if (!node) {
    return true;
  }
  if (node.type === 'BinaryExpression' || node.type === 'UnaryExpression') {
    return false;
  }
  if (node.type === 'LogicalExpression') {
    return isSingleNullGuard(node);
  }
  return true;
}

function isFallbackBranch(node) {
  if (isValueFallback(node)) {
    return true;
  }
  return isSimpleValueAtom(node);
}

function isValueFallback(rawNode) {
  const node = unwrapParens(rawNode);
  if (!node) {
    return false;
  }
  if (node.type !== 'LogicalExpression') {
    return false;
  }
  if (node.operator !== '||') {
    return false;
  }
  if (!isFallbackBranch(node.left)) {
    return false;
  }
  return isFallbackBranch(node.right);
}

function addViolation(out, code, kind, node) {
  const loc = lineAndColumnOf(code, node.start);
  const snippet = code
    .slice(node.start, Math.min(node.end, node.start + 90))
    .replace(/\s+/g, ' ');
  out.push({
    kind,
    line: loc.line,
    column: loc.column,
    snippet,
  });
}

function isLoopOrIfNode(node) {
  if (node.type === 'IfStatement') {
    return true;
  }
  if (node.type === 'WhileStatement') {
    return true;
  }
  return node.type === 'DoWhileStatement';
}

function isJsxAndExpression(node) {
  if (node.type !== 'JSXExpressionContainer') {
    return false;
  }
  if (!node.expression) {
    return false;
  }
  if (node.expression.type !== 'LogicalExpression') {
    return false;
  }
  return node.expression.operator === '&&';
}

function inspectNode(node, code, out) {
  if (isLoopOrIfNode(node)) {
    if (countLogicalOps(node.test) >= 2) {
      addViolation(out, code, node.type, node.test);
    }
    return;
  }
  if (isJsxAndExpression(node)) {
    if (countLogicalOps(node.expression.left) >= 2) {
      addViolation(out, code, 'JSX&&', node.expression.left);
    }
    return;
  }
  if (node.type === 'ReturnStatement' && node.argument) {
    if (countLogicalOps(node.argument) >= 2 && !isValueFallback(node.argument)) {
      addViolation(out, code, 'Return', node.argument);
    }
    return;
  }
  if (node.type === 'VariableDeclarator' && node.init) {
    if (countLogicalOps(node.init) >= 2 && !isValueFallback(node.init)) {
      addViolation(out, code, 'VarInit', node.init);
    }
  }
}

function findComplexConditionalsInAst(node, code, out) {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      findComplexConditionalsInAst(item, code, out);
    }
    return;
  }
  inspectNode(node, code, out);
  for (const key of Object.keys(node)) {
    if (SKIPPED_AST_KEYS.has(key)) {
      continue;
    }
    findComplexConditionalsInAst(node[key], code, out);
  }
}

function checkCodeForComplexConditionals(filePath, code) {
  const { program, parseErrors } = parseFileCode(filePath, code);
  const violations = [];
  findComplexConditionalsInAst(program, code, violations);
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
    const result = checkCodeForComplexConditionals(filePath, code);

    for (const errMsg of result.parseErrors) {
      totalParseErrors += 1;
      console.error(`PARSE ERROR ${relPath}: ${errMsg}`);
    }
    for (const violation of result.violations) {
      totalViolations += 1;
      console.error(
        `${relPath}:${violation.line}:${violation.column} Complex conditional (${violation.kind}): extract a named predicate with guard clauses — ${violation.snippet}`
      );
    }
  }

  if (totalParseErrors > 0 || totalViolations > 0) {
    console.error(
      `Found ${totalViolations} complex conditional(s) and ${totalParseErrors} parse error(s) across ${files.length} files.`
    );
    process.exit(1);
  }

  console.log(`No complex conditionals found across ${files.length} files.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  checkCodeForComplexConditionals,
};
