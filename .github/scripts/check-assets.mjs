import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';

const root = process.argv[2] ? resolve(process.argv[2]) : process.cwd();
let errors = 0;

function fail(message) {
  console.error(`::error::${message}`);
  errors += 1;
}

function read(rel) {
  try {
    return readFileSync(join(root, rel), 'utf8').replace(/^\uFEFF/, '');
  } catch {
    fail(`無法讀取 ${rel}`);
    return '';
  }
}

function exists(rel) {
  const path = join(root, decodeURIComponent(rel.split(/[?#]/)[0]));
  if (!existsSync(path)) {
    fail(`找不到檔案: ${rel}`);
    return false;
  }
  return true;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (['vendor', '.git', '.github'].includes(name)) continue;
      walk(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function relPath(full) {
  return full.slice(root.length + 1).split(sep).join('/');
}

const indexHtml = read('index.html');
const manifestRaw = read('manifest.json');
const swRaw = read('sw.js');

for (const match of indexHtml.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
  const url = match[1].trim();
  if (/^(?:https?:|mailto:|data:|javascript:|#|\/\/)/i.test(url)) continue;
  if (url) exists(url);
}

try {
  const manifest = JSON.parse(manifestRaw);
  if (!manifest.name && !manifest.short_name) fail('manifest.json 缺少 name / short_name');
  if (!manifest.start_url) fail('manifest.json 缺少 start_url');
  for (const icon of manifest.icons || []) {
    if (icon.src) exists(icon.src);
  }
} catch (e) {
  fail(`manifest.json 不是有效 JSON: ${e.message}`);
}

const shellMatch = swRaw.match(/const\s+SHELL\s*=\s*\[([\s\S]*?)\]/);
if (shellMatch) {
  for (const entry of shellMatch[1].matchAll(/["']([^"']+)["']/g)) {
    exists(entry[1]);
  }
} else {
  fail('sw.js 找不到 SHELL 清單');
}

const jsFiles = walk(join(root, 'js')).filter((f) => extname(f) === '.js').map(relPath);
jsFiles.push('sw.js');

for (const file of jsFiles) {
  if (!existsSync(join(root, file))) continue;
  try {
    execFileSync(process.execPath, ['--check', join(root, file)], { stdio: 'pipe' });
  } catch (e) {
    fail(`JS 語法錯誤 ${file}: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
  }
}

const secretPattern = /AIza[0-9A-Za-z_-]{35}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
for (const file of walk(root)) {
  if (!['.html', '.js', '.json', '.css', '.md', '.yml', '.yaml'].includes(extname(file))) continue;
  if (secretPattern.test(readFileSync(file, 'utf8'))) {
    fail(`疑似洩漏金鑰: ${relPath(file)}`);
  }
}

console.log(`檢查完成：${jsFiles.length} 個 JS 檔案、index.html / manifest.json / sw.js 資源引用`);
if (errors) {
  console.error(`共 ${errors} 項錯誤`);
  process.exit(1);
}
