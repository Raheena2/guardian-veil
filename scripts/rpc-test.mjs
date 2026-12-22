// Milestone 1: one BSC mainnet RPC call through the Nym mixnet.
// There is deliberately no clearnet fallback: if the mixnet fails, we fail.
import { setupMixTunnel, mixFetch } from '@nymproject/mix-fetch';

const RPC_URL = 'https://bsc-dataseed.bnbchain.org';

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function rpc(method) {
  const started = performance.now();
  const res = await withTimeout(
    mixFetch(RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
    }),
    60_000,
    method,
  );
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(`${method}: ${data.error.message}`);
  const ms = Math.round(performance.now() - started);
  console.log(`${method} -> ${data.result} (${ms} ms via mixnet)`);
  return data.result;
}

try {
  console.log('Connecting to the Nym mixnet...');
  const started = performance.now();
  await withTimeout(setupMixTunnel(), 120_000, 'Tunnel setup');
  console.log(`Tunnel ready in ${Math.round(performance.now() - started)} ms`);

  const chainId = await rpc('eth_chainId');
  if (chainId !== '0x38') throw new Error(`Unexpected chain ID: ${chainId}`);
  await rpc('eth_blockNumber');

  console.log('PASS: BSC RPC answered through mixFetch.');
  process.exit(0);
} catch (err) {
  console.error('FAIL (no clearnet fallback):', err?.message ?? err);
  process.exit(1);
}
