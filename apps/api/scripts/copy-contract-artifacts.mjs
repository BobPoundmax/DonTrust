import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, '..', '..', '..');
const artifactName = 'EscrowVault.compiled.json';
const source = path.join(repoRoot, 'packages', 'contracts', 'build', artifactName);
const destDir = path.join(here, '..', 'dist', 'assets');
const dest = path.join(destDir, artifactName);

if (!existsSync(source)) {
  console.log('Contract artifact missing, building @dontrust/contracts...');
  try {
    execSync('npm run build -w @dontrust/contracts', { cwd: repoRoot, stdio: 'inherit' });
  } catch (err) {
    console.error('Failed to build @dontrust/contracts');
    process.exit(1);
  }
}

if (!existsSync(source)) {
  console.error(`Missing contract artifact: ${source}`);
  console.error('Ensure npm ci --include=dev (Tact compiler is a devDependency).');
  process.exit(1);
}

mkdirSync(destDir, { recursive: true });
copyFileSync(source, dest);
console.log(`Copied ${artifactName} ->`, dest);
