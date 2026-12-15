import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const issues = [];
const read = (file) => readFileSync(join(root, file), 'utf8');

function variables(message) {
  return [...new Set(Array.from(message.matchAll(/\{(\w+)\}/g), ([, name]) => name))].sort().join(',');
}

function loadCatalog(locale) {
  const file = `src/i18n/${locale}.json`;
  try {
    const catalog = JSON.parse(read(file));
    if (catalog && typeof catalog === 'object' && !Array.isArray(catalog)) return catalog;
    issues.push(`${file}: expected an object keyed by message name`);
  } catch (error) {
    issues.push(`${file}: ${error.message}`);
  }
  return {};
}

const en = loadCatalog('en');
const id = loadCatalog('id');
if (!Object.hasOwn(en, 'app.title')) issues.push('en.json: missing app.title');
for (const key of new Set([...Object.keys(en), ...Object.keys(id)])) {
  const translations = [en[key], id[key]];
  translations.forEach((message, index) => {
    if (typeof message !== 'string' || !message.trim()) {
      issues.push(`${index === 0 ? 'en' : 'id'}.json: missing or empty message for ${key}`);
    }
  });
  if (translations.every((message) => typeof message === 'string') && variables(en[key]) !== variables(id[key])) {
    issues.push(`${key}: interpolation variables differ between en.json and id.json`);
  }
}

const copyAttributes = new Set([
  'alt', 'aria-braillelabel', 'aria-brailleroledescription', 'aria-description',
  'aria-label', 'aria-roledescription', 'aria-valuetext', 'label', 'placeholder', 'title',
]);

function checkSource(file) {
  const name = relative(root, file);
  const source = ts.createSourceFile(name, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

  function flag(node, value) {
    if (!value.trim()) return;
    const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
    issues.push(`${name}:${line + 1}:${character + 1}: use a catalog message for ${JSON.stringify(value.trim())}`);
  }

  function checkValue(node) {
    if (ts.isStringLiteralLike(node)) flag(node, node.text);
    else if (ts.isTemplateExpression(node)) {
      flag(node.head, node.head.text);
      node.templateSpans.forEach(({ literal }) => flag(literal, literal.text));
    } else if (ts.isConditionalExpression(node)) {
      checkValue(node.whenTrue);
      checkValue(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      if (operator === ts.SyntaxKind.AmpersandAmpersandToken) {
        checkValue(node.right);
      } else if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(operator)) {
        checkValue(node.left);
        checkValue(node.right);
      }
    } else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
      checkValue(node.expression);
    } else if (ts.isArrayLiteralExpression(node)) {
      node.elements.forEach(checkValue);
    }
  }

  function visit(node) {
    if (ts.isJsxText(node)) flag(node, node.text);
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) {
      checkValue(node.expression);
    }
    if (ts.isJsxAttribute(node) && copyAttributes.has(node.name.getText(source)) && node.initializer) {
      const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      if (value) checkValue(value);
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
}

function checkDirectory(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) checkDirectory(path);
    else if (/\.[jt]sx$/.test(entry.name)) checkSource(path);
  }
}

checkDirectory(join(root, 'src'));
if (issues.length > 0) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Localization catalogs and JSX copy checks passed.');
}
