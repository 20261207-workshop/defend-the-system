import http from 'node:http';
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function isInsideRoot(rootDir, targetPath) {
  const rel = relative(rootDir, targetPath);
  return rel !== '..' && !rel.startsWith('..\\') && !rel.startsWith('../') && !isAbsolute(rel);
}

function sendStatus(res, status, message, headOnly = false) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(headOnly ? undefined : message);
}

export function createStaticServer(rootDir = ROOT) {
  const realRoot = realpathSync(rootDir);

  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendStatus(res, 405, 'Method Not Allowed');
      return;
    }

    const rawPath = (req.url || '/').split(/[?#]/)[0];
    let pathname;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch {
      sendStatus(res, 400, 'Bad Request', method === 'HEAD');
      return;
    }

    if (pathname.includes('\0')) {
      sendStatus(res, 400, 'Bad Request', method === 'HEAD');
      return;
    }

    // Reject explicit parent-directory segments before path resolution, including backslashes on Windows.
    if (pathname.split(/[\\/]/).includes('..')) {
      sendStatus(res, 403, 'Forbidden', method === 'HEAD');
      return;
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const candidate = resolve(realRoot, relativePath);
    if (!isInsideRoot(realRoot, candidate)) {
      sendStatus(res, 403, 'Forbidden', method === 'HEAD');
      return;
    }

    let target = candidate;
    let stats;
    try {
      stats = statSync(target);
      if (stats.isDirectory()) {
        target = join(target, 'index.html');
        stats = statSync(target);
      }
    } catch {
      sendStatus(res, 404, 'Not Found', method === 'HEAD');
      return;
    }

    if (!stats.isFile()) {
      sendStatus(res, 404, 'Not Found', method === 'HEAD');
      return;
    }

    // Re-check after resolving symlinks so links cannot escape the site root.
    let realTarget;
    try {
      realTarget = realpathSync(target);
    } catch {
      sendStatus(res, 404, 'Not Found', method === 'HEAD');
      return;
    }

    if (!isInsideRoot(realRoot, realTarget)) {
      sendStatus(res, 403, 'Forbidden', method === 'HEAD');
      return;
    }

    const contentType = MIME_TYPES[extname(realTarget).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-store',
    });

    if (method === 'HEAD') {
      res.end();
      return;
    }

    const stream = createReadStream(realTarget);
    stream.on('error', () => {
      if (!res.headersSent) sendStatus(res, 500, 'Internal Server Error');
      else res.destroy();
    });
    stream.pipe(res);
  });
}

export async function startServer({ host = '127.0.0.1', port = 8000, rootDir = ROOT } = {}) {
  const server = createStaticServer(rootDir);
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host, () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const url = `http://${host}:${actualPort}/`;
  return {
    server,
    url,
    close: () => new Promise((resolveClose, rejectClose) => {
      server.close((err) => (err ? rejectClose(err) : resolveClose()));
      server.closeAllConnections?.();
    }),
  };
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (isMain) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 8000);
  const host = process.argv[3] ?? process.env.HOST ?? '127.0.0.1';
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Invalid port: ${process.argv[2] ?? process.env.PORT}`);
    process.exit(1);
  }
  const { url, close } = await startServer({ host, port });
  console.log(`Serving ${url}`);
  const shutdown = async () => {
    await close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
