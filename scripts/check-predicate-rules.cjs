const fs = require('fs');
const path = require('path');
const {
  SKIPPED_AST_KEYS,
  lineAndColumnOf,
  parseFileCode,
  resolveTargetFiles,
} = require('./ast-rule-utils.cjs');

const PREDICATE_NAME_RE = /^(is|has|can|should|did|will|matches|meets|allows|needs)[A-Z]/;
const MUTATING_METHODS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'reverse',
  'sort',
  'set',
  'delete',
  'clear',
  'add',
  'focus',
  'blur',
  'preventDefault',
  'stopPropagation',
]);
const SIDE_EFFECT_CALL_RE = /^(set[A-Z]|fetch|navigate|dispatch)/;
const SIDE_EFFECT_OBJECTS = new Set(['console', 'localStorage', 'sessionStorage']);

function isFunctionNode(node) {
  if (!node || typeof node !== 'object') {
    return false;
  }
  if (node.type === 'FunctionDeclaration') {
    return true;
  }
  if (node.type === 'FunctionExpression') {
    return true;
  }
  return node.type === 'ArrowFunctionExpression';
}

function collectPatternNames(pattern, locals) {
  if (!pattern) {
    return;
  }
  if (pattern.type === 'Identifier') {
    locals.add(pattern.name);
    return;
  }
  if (pattern.type === 'AssignmentPattern') {
    collectPatternNames(pattern.left, locals);
    return;
  }
  if (pattern.type === 'RestElement') {
    collectPatternNames(pattern.argument, locals);
    return;
  }
  if (pattern.type === 'ObjectPattern') {
    for (const prop of pattern.properties || []) {
      collectPatternNames(prop.value || prop.argument, locals);
    }
    return;
  }
  if (pattern.type === 'ArrayPattern') {
    for (const elem of pattern.elements || []) {
      collectPatternNames(elem, locals);
    }
  }
}

function collectLocalNames(fnNode) {
  const locals = new Set();
  for (const param of fnNode.params || []) {
    collectPatternNames(param, locals);
  }
  function scanDecls(node) {
    if (!node || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        scanDecls(item);
      }
      return;
    }
    if (node.type === 'VariableDeclarator') {
      collectPatternNames(node.id, locals);
    }
    if (node.type === 'FunctionDeclaration' && node.id) {
      locals.add(node.id.name);
    }
    for (const key of Object.keys(node)) {
      if (SKIPPED_AST_KEYS.has(key)) {
        continue;
      }
      if (node !== fnNode && isFunctionNode(node)) {
        continue;
      }
      scanDecls(node[key]);
    }
  }
  scanDecls(fnNode.body);
  return locals;
}

function endsWithReturn(stmt) {
  if (!stmt) {
    return false;
  }
  if (stmt.type === 'ReturnStatement') {
    return true;
  }
  if (stmt.type === 'BlockStatement' && stmt.body.length > 0) {
    return endsWithReturn(stmt.body[stmt.body.length - 1]);
  }
  return false;
}

function isFreshSliceCall(node) {
  if (!node || node.type !== 'CallExpression') {
    return false;
  }
  const callee = node.callee;
  if (!callee || callee.type !== 'MemberExpression') {
    return false;
  }
  if (!callee.property || callee.property.type !== 'Identifier') {
    return false;
  }
  return callee.property.name === 'slice';
}

function isNonLocalTarget(target, locals) {
  if (!target) {
    return false;
  }
  if (target.type === 'MemberExpression') {
    return true;
  }
  if (target.type === 'Identifier') {
    return !locals.has(target.name);
  }
  return false;
}

function isIdentifierInSet(node, nameSet) {
  if (!node || node.type !== 'Identifier') {
    return false;
  }
  return nameSet.has(node.name);
}

function isMutatingMethodCall(callee, locals) {
  if (!callee || callee.type !== 'MemberExpression') {
    return false;
  }
  if (!callee.property || callee.property.type !== 'Identifier') {
    return false;
  }
  const method = callee.property.name;
  const obj = callee.object;
  if (isIdentifierInSet(obj, SIDE_EFFECT_OBJECTS)) {
    return true;
  }
  if (!MUTATING_METHODS.has(method)) {
    return false;
  }
  if (method === 'sort' && isFreshSliceCall(obj)) {
    return false;
  }
  if (isIdentifierInSet(obj, locals)) {
    return false;
  }
  return true;
}

function recordViolation(out, code, rule, predName, node) {
  const loc = lineAndColumnOf(code, node.start);
  const snippet = code
    .slice(node.start, Math.min(node.end, node.start + 80))
    .replace(/\s+/g, ' ');
  out.push({
    rule,
    predicate: predName,
    line: loc.line,
    column: loc.column,
    snippet,
  });
}

function inspectPredicateBody(predName, fnNode, code, out) {
  const locals = collectLocalNames(fnNode);

  function walkBody(node, ifDepth) {
    if (!node || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        walkBody(item, ifDepth);
      }
      return;
    }

    if (node.type === 'AssignmentExpression' && isNonLocalTarget(node.left, locals)) {
      recordViolation(out, code, 'side-effect', predName, node);
    }
    if (node.type === 'UpdateExpression' && isNonLocalTarget(node.argument, locals)) {
      recordViolation(out, code, 'side-effect', predName, node);
    }
    if (node.type === 'UnaryExpression' && node.operator === 'delete') {
      recordViolation(out, code, 'side-effect', predName, node);
    }
    if (node.type === 'CallExpression' && node.callee) {
      if (isMutatingMethodCall(node.callee, locals)) {
        recordViolation(out, code, 'side-effect', predName, node);
      } else if (node.callee.type === 'Identifier' && SIDE_EFFECT_CALL_RE.test(node.callee.name)) {
        recordViolation(out, code, 'side-effect', predName, node);
      }
    }

    let nextDepth = ifDepth;
    if (node.type === 'IfStatement') {
      nextDepth = ifDepth + 1;
      if (nextDepth >= 2) {
        recordViolation(out, code, 'nested-if', predName, node);
      }
      if (node.alternate && endsWithReturn(node.consequent)) {
        recordViolation(out, code, 'else-after-return', predName, node.alternate);
      }
    }

    for (const key of Object.keys(node)) {
      if (SKIPPED_AST_KEYS.has(key)) {
        continue;
      }
      if (node !== fnNode && isFunctionNode(node)) {
        continue;
      }
      walkBody(node[key], nextDepth);
    }
  }

  walkBody(fnNode.body, 0);
}

function getPredicateDeclaration(node) {
  if (node.type === 'FunctionDeclaration') {
    if (!node.id || !PREDICATE_NAME_RE.test(node.id.name)) {
      return null;
    }
    return { name: node.id.name, fnNode: node };
  }
  if (node.type === 'VariableDeclarator') {
    if (!node.id || node.id.type !== 'Identifier') {
      return null;
    }
    if (!PREDICATE_NAME_RE.test(node.id.name) || !isFunctionNode(node.init)) {
      return null;
    }
    return { name: node.id.name, fnNode: node.init };
  }
  return null;
}

function findPredicatesInAst(node, code, out, predicateNames) {
  if (!node || typeof node !== 'object') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      findPredicatesInAst(item, code, out, predicateNames);
    }
    return;
  }

  const predDecl = getPredicateDeclaration(node);
  if (predDecl) {
    predicateNames.push(predDecl.name);
    inspectPredicateBody(predDecl.name, predDecl.fnNode, code, out);
  }

  for (const key of Object.keys(node)) {
    if (SKIPPED_AST_KEYS.has(key)) {
      continue;
    }
    findPredicatesInAst(node[key], code, out, predicateNames);
  }
}

function checkCodeForPredicateRules(filePath, code) {
  const { program, parseErrors } = parseFileCode(filePath, code);
  const violations = [];
  const predicateNames = [];
  findPredicatesInAst(program, code, violations, predicateNames);
  return { parseErrors, violations, predicateNames };
}

function getLayerOfRelPath(relPath) {
  const parts = relPath.split(path.sep);
  return parts[0] || '';
}

function main() {
  const rootDir = process.cwd();
  const files = resolveTargetFiles(process.argv.slice(2), rootDir);

  let totalViolations = 0;
  let totalParseErrors = 0;
  const layerPredicates = new Map();

  for (const filePath of files) {
    const code = fs.readFileSync(filePath, 'utf8');
    const relPath = path.relative(rootDir, filePath);
    const layer = getLayerOfRelPath(relPath);
    const result = checkCodeForPredicateRules(filePath, code);

    for (const errMsg of result.parseErrors) {
      totalParseErrors += 1;
      console.error(`PARSE ERROR ${relPath}: ${errMsg}`);
    }
    for (const violation of result.violations) {
      totalViolations += 1;
      console.error(
        `${relPath}:${violation.line}:${violation.column} Predicate rule (${violation.rule}) in ${violation.predicate}: ${violation.snippet}`
      );
    }

    if (!layerPredicates.has(layer)) {
      layerPredicates.set(layer, new Map());
    }
    const byName = layerPredicates.get(layer);
    for (const name of result.predicateNames) {
      if (!byName.has(name)) {
        byName.set(name, new Set());
      }
      byName.get(name).add(relPath);
    }
  }

  for (const [layer, byName] of layerPredicates.entries()) {
    for (const [name, fileSet] of byName.entries()) {
      if (fileSet.size > 1) {
        totalViolations += 1;
        console.error(
          `Duplicate predicate "${name}" in ${layer}/: ${Array.from(fileSet).join(', ')}`
        );
      }
    }
  }

  if (totalParseErrors > 0 || totalViolations > 0) {
    console.error(
      `Found ${totalViolations} predicate rule violation(s) and ${totalParseErrors} parse error(s) across ${files.length} files.`
    );
    process.exit(1);
  }

  console.log(`All predicate rules passed across ${files.length} files.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  checkCodeForPredicateRules,
};
