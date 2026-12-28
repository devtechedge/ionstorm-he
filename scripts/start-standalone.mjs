// Starts the production standalone server for Playwright: copies static assets next to
// server.js (Next does not do this for output: 'standalone') and spawns the server.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const standalone = path.join(root, '.next', 'standalone');
const serverJs = path.join(standalone, 'server.js');

if (!fs.existsSync(serverJs)) {
  console.error('Missing .next/standalone/server.js - run `bun run build` first.');
  process.exit(1);
}

fs.cpSync(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'), { recursive: true });
fs.cpSync(path.join(root, 'public'), path.join(standalone, 'public'), { recursive: true });

const child = spawn(process.execPath, [serverJs], {
  stdio: 'inherit',
  env: {
    ...process.env,
    HOSTNAME: process.env.HOSTNAME || 'localhost',
    PORT: process.env.PORT || '3000',
  },
});

child.on('exit', (code) => process.exit(code ?? 0));
