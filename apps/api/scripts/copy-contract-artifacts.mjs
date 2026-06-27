import { copyFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, '..', '..', '..');
const source = path.join(repoRoot, 'packages', 'contracts', 'build', 'EscrowFactory.compiled.json');
const destDir = path.join(here, '..', 'dist', 'assets');
const dest = path.join(destDir, 'EscrowFactory.compiled.json');
const debugLogPath = path.join(repoRoot, 'debug-ab1b0b.log');

function agentLog(hypothesisId, message, data) {
  // #region agent log
  try {
    appendFileSync(
      debugLogPath,
      `${JSON.stringify({
        sessionId: 'ab1b0b',
        hypothesisId,
        location: 'copy-contract-artifacts.mjs',
        message,
        data,
        timestamp: Date.now(),
      })}\n`,
    );
  } catch {
    /* ignore local debug log failures on Render */
  }
  // #endregion
}

agentLog('A', 'copy-contract-artifacts start', {
  sourceExists: existsSync(source),
  cwd: process.cwd(),
  repoRoot,
});

if (!existsSync(source)) {
  agentLog('B', 'artifact missing, running contracts build', { source });
  console.log('Contract artifact missing, building @dontrust/contracts...');
  try {
    execSync('npm run build -w @dontrust/contracts', { cwd: repoRoot, stdio: 'inherit' });
  } catch (err) {
    agentLog('C', 'contracts build failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    console.error('Failed to build @dontrust/contracts');
    process.exit(1);
  }
}

if (!existsSync(source)) {
  agentLog('D', 'artifact still missing after contracts build', { source });
  console.error(`Missing contract artifact: ${source}`);
  console.error('Ensure npm ci --include=dev (Tact compiler is a devDependency).');
  process.exit(1);
}

mkdirSync(destDir, { recursive: true });
copyFileSync(source, dest);
agentLog('E', 'artifact copied', { source, dest });
console.log('Copied EscrowFactory.compiled.json ->', dest);
