export async function loadPlatformSecretsFromRender(): Promise<void> {
  const renderApiKey = process.env.RENDER_API_KEY;
  if (!renderApiKey) {
    throw new Error('RENDER_API_KEY required to load deploy secrets from Render');
  }

  const serviceId = process.env.DONTRUST_RENDER_API_SERVICE_ID ?? 'srv-d8s2opreo5us73e1vbig';
  const keys = [
    'PLATFORM_WALLET_MNEMONIC',
    'PLATFORM_TREASURY_ADDRESS',
    'PLATFORM_ORACLE_ADDRESS',
    'TON_NETWORK',
    'VITE_USDT_JETTON_MASTER',
  ];

  let cursor: string | undefined;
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
      if (keys.includes(item.envVar.key) && item.envVar.value) {
        process.env[item.envVar.key] = item.envVar.value;
      }
    }

    cursor = res.headers.get('Render-Cursor-Next') ?? undefined;
  } while (cursor);

  if (!process.env.PLATFORM_WALLET_MNEMONIC?.trim()) {
    throw new Error('PLATFORM_WALLET_MNEMONIC not found on Render dontrust-api');
  }
}
