// Routing report for Node.js: outbound flows, source IP, bypass check, latency.
import dc from 'node:diagnostics_channel';
import { writeFileSync } from 'node:fs';
import { setupMixTunnel, mixFetch } from '@nymproject/mix-fetch';

const RPC = 'https://bsc-dataseed.bnbchain.org';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const ECHO = ['https://api.ipify.org', 'https://icanhazip.com', 'https://checkip.amazonaws.com'];
const RUNS = 3;
const FLOWS = [
  ['eth_blockNumber', []],
  ['eth_getCode', [WBNB, 'latest']],
  ['eth_call', [{ to: WBNB, data: '0x18160ddd' }, 'latest']],
];

// Subscribe BEFORE tunnel setup so every new TCP connection is recorded.
let phase = 'setup';
const connections = [];
dc.subscribe('net.client.socket', ({ socket }) => {
  const openedIn = phase;
  let host, done = false;
  socket.once('lookup', (_e, _a, _f, name) => { host = name; });
  socket.on('connectionAttempt', (ip, port) => {
    if (done) return;
    done = true;
    connections.push({ phase: openedIn, host: host ?? ip, port });
  });
});

const opts = () => ({ signal: AbortSignal.timeout(90_000) });

async function rpc(fetchFn, method, params) {
  const start = performance.now();
  const res = await fetchFn(RPC, {
    ...opts(),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(`${method}: ${data.error.message}`);
  return Math.round(performance.now() - start);
}

async function sourceIp(fetchFn, url) {
  const res = await fetchFn(url, opts());
  if (!res.ok) throw new Error(`echo HTTP ${res.status}`);
  const ip = (await res.text()).trim();
  if (!/^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-f]*:[0-9a-f:.]+$/i.test(ip)) throw new Error('not an IP');
  return ip;
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const redact = (ip) => ip.split(/[.:]/)[0] + (ip.includes(':') ? ':xxxx (redacted)' : '.x.x.x (redacted)');

async function timeFlows(fetchFn, label) {
  const result = [];
  for (const [method, params] of FLOWS) {
    const times = [];
    for (let i = 0; i < RUNS; i++) times.push(await rpc(fetchFn, method, params));
    console.log(`${label} ${method}: ${times.join(', ')} ms`);
    result.push(median(times));
  }
  return result;
}

try {
  console.log('Setting up the mixnet tunnel (may take 1-2 minutes)...');
  let timer;
  const started = performance.now();
  await Promise.race([
    setupMixTunnel(),
    new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('tunnel timeout')), 180_000); }),
  ]);
  clearTimeout(timer);
  const setupMs = Math.round(performance.now() - started);

  // App flows: mixnet only.
  phase = 'app';
  let echo, mixIp;
  for (const url of ECHO) {
    try { mixIp = await sourceIp(mixFetch, url); echo = url; break; }
    catch (e) { console.log(`Echo ${url} failed: ${e.message}`); }
  }
  if (!echo) throw new Error('no echo service answered through the mixnet');
  const mix = await timeFlows(mixFetch, 'mixnet');

  // Labelled clearnet baseline, run after the app flows.
  phase = 'baseline';
  const directIp = await sourceIp(fetch, echo);
  const direct = await timeFlows(fetch, 'direct');

  // Self-test: a deliberate direct request must be seen by the detector.
  phase = 'selftest';
  await fetch('https://example.com', opts());
  const detected = connections.some((c) => c.phase === 'selftest' && c.host === 'example.com');

  const tunnel = new Set(connections.filter((c) => c.phase === 'setup').map((c) => c.host));
  const bypass = [...new Set(connections.filter((c) => c.phase === 'app' && !tunnel.has(c.host)).map((c) => c.host))];
  const ipOk = mixIp !== directIp;
  const pass = ipOk && detected && bypass.length === 0 && tunnel.size > 0;

  const report = `# Guardian Veil Routing Report (Node.js)

Date: ${new Date().toISOString()} | Node ${process.versions.node} | Tunnel setup: ${setupMs} ms

## 1. Outbound flows
| Flow | Route | Reason if clearnet |
|---|---|---|
${FLOWS.map(([m]) => `| BSC RPC ${m} | mixnet | |`).join('\n')}
| Source IP echo (${echo}) | mixnet | |
| Tunnel bootstrap and entry gateway: ${[...tunnel].join(', ')} | clearnet | Required to reach the mixnet |
| Direct RPC and echo baseline | clearnet | Measurement only |
| example.com | clearnet | Bypass detector self-test only |

## 2. Source IP (${echo})
| Path | IP |
|---|---|
| Mixnet | ${mixIp} |
| Direct | ${redact(directIp)} |

Result: ${ipOk ? 'PASS, IPs differ' : 'FAIL, same IP'}

## 3. Bypass check (net.client.socket)
- Deliberate direct request detected: ${detected ? 'yes' : 'NO'}
- Unexpected direct hosts during app flows: ${bypass.length ? bypass.join(', ') : 'none'}
- Limits: detects but does not block; does not see reused sockets, UDP or other threads; tunnel hosts are allowed.

## 4. Latency (median of ${RUNS} runs)
| Flow | Mixnet ms | Direct ms |
|---|---|---|
${FLOWS.map(([m], i) => `| ${m} | ${mix[i]} | ${direct[i]} |`).join('\n')}

Overall: ${pass ? 'PASS' : 'FAIL'}
`;
  writeFileSync('reports/routing-report-node.md', report);
  console.log(report);
  process.exit(pass ? 0 : 1);
} catch (err) {
  console.error('FAIL (no clearnet fallback):', err?.message ?? err);
  process.exit(1);
}
