import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGES } from '../js/i18n.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const list = (dir, ext) => (existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`) : []);
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
function stripCommentsAndStrings(source) {
  let index = 0;
  const blank = (text) => text.replace(/[^\n]/g, ' ');
  const canStartRegex = (result) => {
    const previous = result.trimEnd();
    const word = previous.match(/([A-Za-z_$][\w$]*)$/)?.[1];
    if (!previous || /[([{=,:;!?&|+\-*%^~<>]$/.test(previous) ||
      ['return', 'throw', 'case', 'delete', 'void', 'typeof', 'instanceof', 'in', 'of', 'yield', 'await', 'else', 'do'].includes(word)) return true;
    if (!previous.endsWith(')')) return false;
    let depth = 0, open = -1;
    for (let cursor = previous.length - 1; cursor >= 0; cursor--) {
      if (previous[cursor] === ')') depth++;
      else if (previous[cursor] === '(' && --depth === 0) { open = cursor; break; }
    }
    const beforeCondition = previous.slice(0, open).trimEnd();
    return /(?:^|[^\w$])(?:if|while|for|with|switch|catch)(?:\s+await)?$/.test(beforeCondition);
  };
  function regexLiteral() {
    let cursor = index + 1, inClass = false;
    while (cursor < source.length && source[cursor] !== '\n') {
      if (source[cursor] === '\\') cursor += 2;
      else if (source[cursor] === '[') { inClass = true; cursor++; }
      else if (source[cursor] === ']') { inClass = false; cursor++; }
      else if (source[cursor] === '/' && !inClass) {
        cursor++;
        while (/[a-z]/i.test(source[cursor] ?? '')) cursor++;
        break;
      } else cursor++;
    }
    const literal = source.slice(index, cursor);
    index = cursor;
    return blank(literal);
  }
  function code(stopAtBrace = false) {
    let result = '', depth = 0;
    while (index < source.length) {
      if (source.startsWith('//', index)) {
        const end = source.indexOf('\n', index + 2);
        const comment = source.slice(index, end < 0 ? source.length : end);
        result += blank(comment);
        index += comment.length;
      } else if (source.startsWith('/*', index)) {
        const end = source.indexOf('*/', index + 2);
        const comment = source.slice(index, end < 0 ? source.length : end + 2);
        result += blank(comment);
        index += comment.length;
      } else if (source[index] === "'" || source[index] === '"') {
        const quote = source[index];
        const start = index++;
        while (index < source.length) {
          if (source[index] === '\\') index += 2;
          else if (source[index++] === quote) break;
        }
        result += blank(source.slice(start, index));
      } else if (source[index] === '/' && canStartRegex(result)) {
        result += regexLiteral();
      } else if (source[index] === '`') {
        index++;
        let segmentStart = index;
        let literal = '';
        while (index < source.length && source[index] !== '`') {
          if (source[index] === '\\') index += 2;
          else if (source.startsWith('${', index)) {
            literal += blank(source.slice(segmentStart, index));
            index += 2;
            literal += code(true);
            if (source[index] === '}') { index++; literal += ' '; }
            segmentStart = index;
          } else index++;
        }
        literal += blank(source.slice(segmentStart, index));
        if (source[index] === '`') index++;
        result += literal + ' ';
      } else if (stopAtBrace && source[index] === '}' && depth === 0) {
        break;
      } else {
        const char = source[index++];
        result += char;
        if (char === '{') depth++;
        else if (char === '}') depth--;
      }
    }
    return result;
  }
  return code();
}

const PUBLISHED = ['index.html', ...list('css', '.css'), ...list('js', '.js')];
const PUBLISHED_ROOTS = ['index.html', 'css/', 'js/', 'assets/'];
const LOGIC = ['config', 'rules', 'events', 'state', 'content', 'i18n', 'progress'].map((m) => `js/${m}.js`);
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

test('DOM-global checks ignore text but inspect template expressions', () => {
  const text = stripCommentsAndStrings("const note = 'document and window';");
  const expression = stripCommentsAndStrings("const rendered = `document ${window.location}`;");
  const regex = stripCommentsAndStrings('const names = /window|document/;');
  const statementRegex = stripCommentsAndStrings("if (true) /window/.test('x');");
  const division = stripCommentsAndStrings('const value = fn() / window;');
  assert.doesNotMatch(text, /\b(document|window)\b/);
  assert.match(expression, /\bwindow\b/);
  assert.doesNotMatch(regex, /\b(document|window)\b/);
  assert.doesNotMatch(statementRegex, /\bwindow\b/);
  assert.match(division, /\bwindow\b/);
});

function references(path) {
  const src = read(path);
  if (path.endsWith('.html')) return [...src.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  if (path.endsWith('.css')) return [...src.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]);
  return [...stripComments(src).matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] || m[2]);
}

test('published files load nothing from the network or node_modules', () => {
  for (const path of PUBLISHED) {
    const src = read(path).replaceAll(SVG_NAMESPACE, '');
    assert.doesNotMatch(src, /https?:\/\/|["'(]\/\/[a-z0-9]/i, `${path} must not reference external URLs (CDN, fonts, analytics)`);
    assert.doesNotMatch(src, /\bnode_modules\b/i, `${path} must not reference node_modules`);
  }
});

test('every local reference is relative and exists', () => {
  for (const path of PUBLISHED) {
    for (const ref of references(path)) {
      if (/^(data:|#|mailto:)/.test(ref)) continue;
      assert.ok(!ref.startsWith('/'), `${path}: "${ref}" must be relative so the site works under /<repo>/ on GitHub Pages`);
      const target = resolve(ROOT, dirname(path), ref.split(/[?#]/)[0]);
      assert.ok(existsSync(target) && statSync(target).isFile(), `${path}: "${ref}" does not exist`);
      const inSite = relative(ROOT, target).split('\\').join('/');
      assert.ok(PUBLISHED_ROOTS.some((root) => inSite === root || inSite.startsWith(root)), `${path}: "${ref}" is not part of the published site (${PUBLISHED_ROOTS.join(', ')})`);
    }
  }
});

test('the Pages workflow publishes exactly the site files', () => {
  const copy = read('.github/workflows/pages.yml').match(/cp -R ([^\n]+) _site\//);
  assert.ok(copy, 'pages.yml must assemble _site with cp -R');
  assert.deepEqual(copy[1].trim().split(/\s+/).sort(), PUBLISHED_ROOTS.map((r) => r.replace(/\/$/, '')).sort());
});

test('logic modules stay DOM-free and deterministic', () => {
  for (const path of LOGIC) {
    const src = stripCommentsAndStrings(read(path));
    assert.doesNotMatch(src, /\b(window|document|localStorage|sessionStorage|navigator|location)\b/, `${path} must not touch browser globals`);
    assert.doesNotMatch(src, /\bMath\.random\b|\bDate\.now\b|\bperformance\.now\b/, `${path} must use the seeded game.random and game.time`);
    for (const ref of references(path)) {
      const name = ref.replace('./', 'js/');
      assert.ok(LOGIC.includes(name), `${path} imports ${ref}; logic modules may only import other logic modules`);
    }
  }
});

test('the page is Japanese-first and every interface text key exists', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="ja">/);
  const used = new Set([...html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)].map((m) => m[1]));
  for (const path of list('js', '.js')) {
    for (const m of read(path).matchAll(/\bt\(\s*'([^']+)'/g)) used.add(m[1]);
  }
  assert.ok(used.size > 20);
  for (const key of used) assert.ok(key in MESSAGES.ja, `missing i18n key: ${key}`);
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), Object.keys(MESSAGES.ja).sort());
});

const EXACT_SEMVER = /^\d+\.\d+\.\d+$/;
const BUNDLER_CONFIGS = [
  'vite.config.js',
  'vite.config.mjs',
  'vite.config.ts',
  'webpack.config.js',
  'webpack.config.cjs',
  'webpack.config.mjs',
  'rollup.config.js',
  'rollup.config.mjs',
  'esbuild.config.js',
  'parcel.config.json',
  'tsconfig.json',
];

function parseMiseTools(source) {
  const tools = {};
  let inTools = false;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const section = line.match(/^\[(.+)\]$/);
    if (section) {
      inTools = section[1].trim() === 'tools';
      continue;
    }
    if (!inTools) continue;
    const entry = line.match(/^(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_.:/-]+))\s*=\s*(?:"([^"]+)"|'([^']+)')$/);
    assert.ok(entry, `mise.toml [tools] entry must pin a single string version: ${line}`);
    const name = entry[1] || entry[2] || entry[3];
    const version = entry[4] || entry[5];
    tools[name] = version;
  }
  return tools;
}

test('the site is static: verification-only package.json, no bundler or runtime dependencies', () => {
  for (const file of BUNDLER_CONFIGS) {
    assert.ok(!existsSync(join(ROOT, file)), `${file} is outside the standard (no build step or bundler)`);
  }
  assert.match(read('index.html'), /<script type="module" src="js\/main\.js"><\/script>/);

  assert.ok(existsSync(join(ROOT, 'package.json')), 'root package.json is required for verification scripts');
  assert.ok(existsSync(join(ROOT, 'package-lock.json')), 'package-lock.json must be committed');

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.private, true, 'package.json must be private');
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.equal(Object.keys(pkg[field] ?? {}).length, 0, `package.json must not declare ${field}`);
  }
  for (const scriptName of Object.keys(pkg.scripts ?? {})) {
    assert.doesNotMatch(scriptName, /^(build|bundle)(:|$)/i, `package.json must not define build script "${scriptName}"`);
  }
  const devDeps = pkg.devDependencies ?? {};
  for (const [name, version] of Object.entries(devDeps)) {
    assert.match(version, EXACT_SEMVER, `devDependency "${name}" must pin an exact version (got "${version}")`);
  }

  const lock = JSON.parse(read('package-lock.json'));
  assert.ok(lock.lockfileVersion >= 3, 'package-lock.json must use lockfileVersion 3 or newer');
  const rootLock = lock.packages?.[''] ?? {};
  assert.equal(Object.keys(rootLock.dependencies ?? {}).length, 0, 'package-lock.json must not contain runtime dependencies');
  assert.deepEqual(rootLock.devDependencies ?? {}, devDeps, 'package-lock.json must match package.json devDependencies');
});

test('mise.toml and mise.lock pin exact tool versions without unverified backends', () => {
  assert.ok(existsSync(join(ROOT, 'mise.toml')), 'mise.toml is required');
  assert.ok(existsSync(join(ROOT, 'mise.lock')), 'mise.lock must be committed');

  const tools = parseMiseTools(read('mise.toml'));
  assert.ok('core:node' in tools, 'mise.toml must pin core:node');
  const lockSrc = read('mise.lock');
  assert.match(lockSrc, /^lockfile_version\s*=\s*\d+/m, 'mise.lock must declare lockfile_version');

  for (const [tool, version] of Object.entries(tools)) {
    assert.doesNotMatch(tool, /^(asdf|vfox|ubi):/i, `mise.toml must not use forbidden backend in "${tool}"`);
    assert.match(version, EXACT_SEMVER, `mise.toml must pin an exact version for "${tool}" (got "${version}")`);
    const escapedTool = tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(lockSrc, new RegExp(`backend\\s*=\\s*"${escapedTool}"`), `mise.lock must record backend "${tool}"`);
    assert.match(lockSrc, new RegExp(`version\\s*=\\s*"${escapedVersion}"`), `mise.lock must record version "${version}"`);
  }
});

test('local static server serves site files with MIME types and blocks path traversal', async () => {
  const { startServer } = await import('./serve.mjs');
  const { url, close } = await startServer({ host: '127.0.0.1', port: 0 });
  try {
    const indexRes = await fetch(url);
    assert.equal(indexRes.status, 200);
    assert.match(indexRes.headers.get('content-type') || '', /^text\/html\b/);

    const moduleRes = await fetch(new URL('js/main.js', url));
    assert.equal(moduleRes.status, 200);
    assert.match(moduleRes.headers.get('content-type') || '', /^text\/javascript\b/);

    const headRes = await fetch(url, { method: 'HEAD' });
    assert.equal(headRes.status, 200);

    const postRes = await fetch(url, { method: 'POST' });
    assert.equal(postRes.status, 405);

    const missingRes = await fetch(new URL('does-not-exist.txt', url));
    assert.equal(missingRes.status, 404);

    // Send a raw HTTP request because fetch normalizes dot-segments before sending.
    const { default: http } = await import('node:http');
    const traversalStatus = await new Promise((resolveStatus, rejectStatus) => {
      const req = http.get({ hostname: '127.0.0.1', port: new URL(url).port, path: '/%2e%2e/package.json' }, (res) => {
        res.resume();
        resolveStatus(res.statusCode);
      });
      req.on('error', rejectStatus);
    });
    assert.equal(traversalStatus, 403);
  } finally {
    await close();
  }
});

test('smoke-common parses CLI arguments for URL and screenshot path', async () => {
  const { parseSmokeArgs, runSmokeSuite, openAppPage } = await import('./smoke-common.mjs');
  assert.equal(typeof runSmokeSuite, 'function');
  assert.equal(typeof openAppPage, 'function');
  assert.deepEqual(parseSmokeArgs([]), { url: null, shotPath: null });
  assert.deepEqual(parseSmokeArgs(['shot.png']), { url: null, shotPath: 'shot.png' });
  assert.deepEqual(parseSmokeArgs(['http://127.0.0.1:8000/']), { url: 'http://127.0.0.1:8000/', shotPath: null });
  assert.deepEqual(parseSmokeArgs(['http://127.0.0.1:8000/', 'shot.png']), { url: 'http://127.0.0.1:8000/', shotPath: 'shot.png' });
});

test('vendored fonts ship with their licences', () => {
  const fonts = readdirSync(join(ROOT, 'assets/fonts'));
  assert.ok(fonts.some((f) => f.endsWith('.ttf') || f.endsWith('.woff2')));
  assert.ok(fonts.some((f) => /^OFL|LICEN[CS]E/i.test(f)));
});

test('workflows pin every action to a full commit SHA and declare permissions', () => {
  const workflows = list('.github/workflows', '.yml');
  assert.ok(workflows.length >= 2, 'CI and Pages workflows are part of the standard');
  for (const path of workflows) {
    const src = read(path);
    assert.match(src, /^permissions:/m, `${path} must declare top-level permissions`);
    for (const [, ref] of src.matchAll(/uses:\s*(\S+)/g)) {
      if (ref.startsWith('./')) continue;
      assert.match(ref, /@[0-9a-f]{40}$/, `${path}: ${ref} must be pinned to a commit SHA`);
    }
  }
});
