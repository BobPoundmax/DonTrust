import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function repoRootEnvPath(): string {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
    resolve(__dirname, '../../../.env'),
  ];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return candidates[0]!;
}

export function loadRootEnv(): void {
  const envPath = repoRootEnvPath();
  if (!existsSync(envPath)) return;

  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

export function syncBlueprintWalletEnv(): void {
  if (process.env.PLATFORM_WALLET_MNEMONIC && !process.env.WALLET_MNEMONIC) {
    process.env.WALLET_MNEMONIC = process.env.PLATFORM_WALLET_MNEMONIC;
  }
  if (!process.env.WALLET_VERSION) process.env.WALLET_VERSION = 'v5r1';
}

export function writeDeployment(network: string, data: Record<string, string>): string {
  const dir = resolve(__dirname, '../deployments');
  mkdirSync(dir, { recursive: true });
  const path = resolve(dir, `${network}.json`);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return path;
}
