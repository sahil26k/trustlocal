/**
 * Lightweight AST helpers for reading JavaScript/TypeScript config files.
 *
 * Uses @babel/parser for parsing only — no @babel/generator dependency.
 * Injection is done by precise string-slice insertion at AST-located positions,
 * which preserves the original file's formatting.
 */

import * as parser from '@babel/parser';
import type {
  File,
  ObjectExpression,
  ObjectProperty,
  ExportDefaultDeclaration,
  AssignmentExpression,
  ExpressionStatement,
  VariableDeclaration,
  CallExpression,
  Node,
} from '@babel/types';

function isNode(val: unknown): val is Node {
  return typeof val === 'object' && val !== null && 'type' in val;
}

/** Shallow walk of direct children of a node. */
function childNodes(node: Node): Node[] {
  const children: Node[] = [];
  const record = node as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const val = record[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (isNode(item)) children.push(item);
      }
    } else if (isNode(val)) {
      children.push(val);
    }
  }
  return children;
}

/** Deep-first search for nodes matching a predicate. */
export function findNodes<T extends Node>(
  root: Node,
  predicate: (node: Node) => node is T
): T[] {
  const results: T[] = [];
  const stack: Node[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (predicate(node)) results.push(node);
    stack.push(...childNodes(node));
  }
  return results;
}

/** Parse a JS/TS source string into a Babel AST. */
export function parseSource(source: string): File {
  return parser.parse(source, {
    sourceType: 'module',
    plugins: [
      'typescript',
      'jsx',
      ['decorators', { decoratorsBeforeExport: true }],
      'classProperties',
    ],
    errorRecovery: true,
  });
}

/** Check if an ObjectExpression already has a direct property with the given key. */
export function hasProperty(obj: ObjectExpression, key: string): boolean {
  return obj.properties.some(
    (p) =>
      p.type === 'ObjectProperty' &&
      ((p.key.type === 'Identifier' && p.key.name === key) ||
        (p.key.type === 'StringLiteral' && p.key.value === key))
  );
}

/**
 * Get the character position immediately after the opening `{` of an
 * ObjectExpression so we can insert properties at the top.
 */
export function getObjectOpenBraceEnd(obj: ObjectExpression, source: string): number {
  if (obj.start === null || obj.start === undefined) return -1;
  // The opening `{` is always the first character of an ObjectExpression
  const brace = source.indexOf('{', obj.start);
  return brace + 1;
}

/**
 * Find the top-level exported config ObjectExpression.
 *
 * Handles:
 *  - `export default { ... }`
 *  - `export default defineConfig({ ... })`
 *  - `module.exports = { ... }`
 *  - `const config = { ... }` (last top-level ObjectExpression as fallback)
 */
export function findTopLevelConfigObject(ast: File): ObjectExpression | null {
  for (const node of ast.program.body) {
    // export default { ... }
    if (node.type === 'ExportDefaultDeclaration') {
      const decl = (node as ExportDefaultDeclaration).declaration;
      if (decl.type === 'ObjectExpression') return decl as ObjectExpression;

      // export default defineConfig({ ... }) — first arg is the config
      if (decl.type === 'CallExpression') {
        const call = decl as CallExpression;
        const firstArg = call.arguments[0];
        if (firstArg?.type === 'ObjectExpression') return firstArg as ObjectExpression;
      }
    }

    // module.exports = { ... }  OR  module.exports = defineConfig({ ... })
    if (node.type === 'ExpressionStatement') {
      const expr = (node as ExpressionStatement).expression;
      if (expr.type === 'AssignmentExpression') {
        const assign = expr as AssignmentExpression;
        const isModuleExports =
          assign.left.type === 'MemberExpression' &&
          assign.left.object.type === 'Identifier' &&
          assign.left.object.name === 'module' &&
          assign.left.property.type === 'Identifier' &&
          (assign.left.property as { name: string }).name === 'exports';

        if (isModuleExports) {
          if (assign.right.type === 'ObjectExpression') {
            return assign.right as ObjectExpression;
          }
          // module.exports = someFunc({ ... })
          if (assign.right.type === 'CallExpression') {
            const call = assign.right as CallExpression;
            const firstArg = call.arguments[0];
            if (firstArg?.type === 'ObjectExpression') return firstArg as ObjectExpression;
          }
        }
      }
    }

    // const nextConfig = { ... }  /  const config: NextConfig = { ... }
    if (node.type === 'VariableDeclaration') {
      for (const decl of (node as VariableDeclaration).declarations) {
        if (decl.init?.type === 'ObjectExpression') {
          return decl.init as ObjectExpression;
        }
      }
    }
  }

  return null;
}

/**
 * Check whether a nested path like `server.https` already exists inside an
 * ObjectExpression. `path` is given as an array of key names.
 */
export function hasNestedProperty(obj: ObjectExpression, path: string[]): boolean {
  if (path.length === 0) return true;

  const [head, ...tail] = path;
  const prop = obj.properties.find(
    (p): p is ObjectProperty =>
      p.type === 'ObjectProperty' &&
      ((p.key.type === 'Identifier' && p.key.name === head) ||
        (p.key.type === 'StringLiteral' && p.key.value === head))
  );

  if (!prop) return false;
  if (tail.length === 0) return true;

  if (prop.value.type === 'ObjectExpression') {
    return hasNestedProperty(prop.value as ObjectExpression, tail);
  }
  return false;
}
