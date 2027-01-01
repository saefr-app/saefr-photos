import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(webRoot, 'node_modules/@playwright/test/cli.js');
if (!existsSync(cli)) {
  console.error('Playwright is not installed. Run npm ci in web/.');
  process.exit(1);
}

const child = spawn(
  process.execPath,
  [cli, 'install', 'chromium', ...process.argv.slice(2)],
  { cwd: webRoot, stdio: 'inherit' },
);
child.once('error', (error) => {
  console.error(`Could not start Playwright install: ${error.message}`);
  process.exit(1);
});
child.once('close', (code) => {
  process.exitCode = code ?? 1;
});
