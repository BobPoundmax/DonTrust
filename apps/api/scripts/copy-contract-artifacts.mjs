import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, '..', '..', '..');
const source = path.join(repoRoot, 'packages', 'contracts', 'build', 'EscrowFactory.compiled.json');
const destDir = path.join(here, '..', 'dist', 'assets');
const dest = path.join(destDir, 'EscrowFactory.compiled.json');

if (!existsSync(source)) {
  console.error(`Missing contract artifact: ${source}`);
  console.error('Run: npm run contracts:build');
  process.exit(1);
}

mkdirSync(destDir, { recursive: true });
copyFileSync(source, dest);
console.log('Copied EscrowFactory.compiled.json ->', dest);
