// The only network layer. App traffic uses the mixnet; there is no clearnet fallback.
import { setupMixTunnel, mixFetch } from '@nymproject/mix-fetch';

const RPC = 'https://bsc-dataseed.bnbchain.org';
export const ECHO = 'https://api.ipify.org';
export const blocked = [];
export const nativeFetch = window.fetch.bind(window);

// Leak guard: only same-origin, nym-api and the echo baseline may go direct.
window.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  const allowed = [location.origin, 'https://validator.nymtech.net', ECHO];
  if (!allowed.includes(url.origin)) {
    blocked.push(url.host);
    return Promise.reject(new Error(`Leak guard blocked ${url.host}`));
  }
  return nativeFetch(input, init);
};

let ready = false;
let pending;
export function connect() {
  pending ??= new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Tunnel timed out')), 180000);
    // A fresh client id per page load, so a failed gateway is not reused.
    setupMixTunnel({ clientId: `gv-${Date.now().toString(36)}` })
      .then(() => { ready = true; resolve(); }, reject)
      .finally(() => clearTimeout(t));
  });
  return pending;
}

export async function request(url, init = {}) {
  if (!ready) throw new Error('Kill switch: mixnet not ready, request not sent');
  return mixFetch(url, { ...init, signal: AbortSignal.timeout(90000) });
}

export async function rpc(method, params = []) {
  const res = await request(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result;
}

export async function bypassTest() {
  let guard = false;
  let csp = false;
  try { await window.fetch(RPC); } catch { guard = true; }
  // Skip the guard on purpose: Content Security Policy must still block this.
  try { await nativeFetch(RPC); } catch { csp = true; }
  return { guard, csp };
}
