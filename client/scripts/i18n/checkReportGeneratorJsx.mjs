import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from '@babel/parser';

// Every visible string on the report generator screen must come from the
// reportGenerator namespace, so EN and AR cannot drift apart file by file.
const ROOT = path.resolve('src/pages/reports/AdvancedReportGenerator');
const LABELLED_ATTRIBUTES = new Set(['title', 'placeholder', 'aria-label', 'alt']);
const LETTER = /[A-Za-z\u0600-\u06FF]/;

const listJsxFiles = async (dir) => {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listJsxFiles(fullPath));
    else if (entry.name.endsWith('.jsx')) files.push(fullPath);
  }
  return files;
};

const walk = (node, visit) => {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((child) => walk(child, visit));
    return;
  }
  if (typeof node.type === 'string') visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
    walk(node[key], visit);
  }
};

const collect = (file, source) => {
  const ast = parse(source, {
    sourceType: 'module',
    plugins: ['jsx']
  });

  const findings = [];
  // Attribute values are expression containers too; only labelled attributes
  // carry user-visible text. Everything else (className, style, name) is code.
  const attributeContainers = new WeakSet();
  const report = (node, text) => {
    if (!LETTER.test(text)) return;
    findings.push({
      file,
      line: node.loc?.start.line ?? 0,
      column: (node.loc?.start.column ?? 0) + 1,
      text: text.trim().replace(/\s+/g, ' ')
    });
  };

  walk(ast.program, (node) => {
    if (node.type === 'JSXText') {
      report(node, node.value);
      return;
    }

    if (node.type === 'JSXAttribute') {
      const name = node.name?.name;
      if (node.value?.type === 'JSXExpressionContainer') attributeContainers.add(node.value);
      if (!LABELLED_ATTRIBUTES.has(name)) return;
      if (node.value?.type === 'StringLiteral') report(node.value, node.value.value);
      else if (node.value?.type === 'JSXExpressionContainer') {
        const expression = node.value.expression;
        if (expression?.type === 'StringLiteral') report(expression, expression.value);
        else if (expression?.type === 'TemplateLiteral') {
          report(expression, expression.quasis.map((part) => part.value.cooked || '').join(''));
        }
      }
      return;
    }

    if (node.type === 'JSXExpressionContainer') {
      if (attributeContainers.has(node)) return;
      const expression = node.expression;
      if (expression?.type === 'StringLiteral') report(expression, expression.value);
      if (expression?.type === 'TemplateLiteral') {
        report(expression, expression.quasis.map((part) => part.value.cooked || '').join(''));
      }
    }
  });

  return findings;
};

const run = async () => {
  let files;
  try {
    files = await listJsxFiles(ROOT);
  } catch (error) {
    console.error(`Report generator JSX check could not read ${ROOT}: ${error.message}`);
    process.exit(1);
  }

  const findings = [];
  for (const file of files) {
    const source = await fs.readFile(file, 'utf8');
    try {
      findings.push(...collect(file, source));
    } catch (error) {
      findings.push({ file, line: 0, column: 0, text: `parse error: ${error.message}` });
    }
  }

  if (findings.length > 0) {
    console.error('Report generator JSX contains hard-coded strings:');
    for (const finding of findings) {
      const where = `${path.relative(process.cwd(), finding.file)}:${finding.line}:${finding.column}`;
      console.error(`- ${where}  "${finding.text}"`);
    }
    console.error('Move these strings into the reportGenerator EN/AR locale files and use t().');
    process.exit(1);
  }

  console.log(`Report generator JSX check passed (${files.length} files).`);
};

run().catch((error) => {
  console.error('Failed to run report generator JSX check:', error);
  process.exit(1);
});
