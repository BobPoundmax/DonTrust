import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function loadRootEnv(): void {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const envPath = resolve(root, '.env');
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

async function loadOpenRouterKeyFromRender(): Promise<string> {
  const renderApiKey = process.env.RENDER_API_KEY;
  if (!renderApiKey) {
    throw new Error('RENDER_API_KEY not set (required for --from-render)');
  }

  const serviceId = process.env.DONTRUST_RENDER_API_SERVICE_ID ?? 'srv-d8s2opreo5us73e1vbig';
  let cursor: string | undefined;
  let openRouterKey: string | undefined;

  do {
    const url = new URL(`https://api.render.com/v1/services/${serviceId}/env-vars`);
    url.searchParams.set('limit', '100');
    if (cursor) url.searchParams.set('cursor', cursor);

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${renderApiKey}` },
    });
    if (!res.ok) {
      throw new Error(`Render API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }

    const page = (await res.json()) as Array<{ envVar: { key: string; value: string } }>;
    for (const item of page) {
      if (item.envVar.key === 'OPENROUTER_API_KEY' && item.envVar.value) {
        openRouterKey = item.envVar.value;
        break;
      }
    }

    cursor = res.headers.get('Render-Cursor-Next') ?? undefined;
  } while (!openRouterKey && cursor);

  if (!openRouterKey) {
    throw new Error('OPENROUTER_API_KEY not found on Render dontrust-api');
  }

  process.env.OPENROUTER_API_KEY = openRouterKey;
  return serviceId;
}

function formatUsd(value: number | null): string {
  if (value == null) return '—';
  return `$${value.toFixed(4)}`;
}

async function main(): Promise<void> {
  const fromRender = process.argv.includes('--from-render');
  loadRootEnv();

  let keySource = '.env / environment';
  if (fromRender) {
    const serviceId = await loadOpenRouterKeyFromRender();
    keySource = `Render (${serviceId})`;
  }

  const { getDefaultPlannedModelSlugs } = await import('@dontrust/shared');
  const { runOpenRouterCheck } = await import('../lib/openrouter.js');

  const models = getDefaultPlannedModelSlugs();
  console.log('OpenRouter micro-check (auth/key + ≤16-token pings)\n');
  console.log(`Key source: ${keySource}`);
  console.log(`Planned models (${models.length}): ${models.join(', ')}\n`);

  const report = await runOpenRouterCheck(models);

  if (!report.keyConfigured) {
    console.error('FAIL: OPENROUTER_API_KEY is not set (.env or environment)');
    process.exit(1);
  }

  if (!report.keyValid) {
    console.error('FAIL: API key invalid or auth error');
    console.error(report.authError ?? 'unknown error');
    process.exit(1);
  }

  const auth = report.auth;
  console.log('API key: OK');
  if (auth) {
    console.log(`  label: ${auth.label ?? '—'}`);
    console.log(`  usage: ${formatUsd(auth.usage)} / limit: ${auth.limit == null ? '—' : formatUsd(auth.limit)}`);
    if (auth.isFreeTier != null) console.log(`  free tier: ${auth.isFreeTier ? 'yes' : 'no'}`);
  }
  console.log('');

  let failed = 0;
  for (const row of report.models) {
    const status = row.ok ? 'OK' : 'FAIL';
    const tokens =
      row.promptTokens != null
        ? ` tokens in=${row.promptTokens} out=${row.completionTokens ?? 0}`
        : '';
    const err = row.error ? ` — ${row.error.slice(0, 120)}` : '';
    console.log(`${status.padEnd(5)} ${row.model} (${row.latencyMs} ms)${tokens}${err}`);
    if (!row.ok) failed += 1;
  }

  console.log('');
  if (failed > 0) {
    console.error(`FAIL: ${failed}/${report.models.length} model(s) unavailable`);
    process.exit(1);
  }

  console.log(`PASS: key valid, all ${report.models.length} models responded`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
