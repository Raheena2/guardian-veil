import { connect, request, rpc, bypassTest, nativeFetch, ECHO } from './net.js';

const $ = (id) => document.getElementById(id);
const log = (text) => { $('log').textContent += text + '\n'; };

async function run(button, task) {
  button.disabled = true;
  try { await task(); } catch (e) { log('ERROR (no fallback): ' + e.message); }
  button.disabled = false;
}

$('connect').onclick = (e) => run(e.target, async () => {
  $('status').textContent = 'Connecting to mixnet... (1-2 minutes)';
  const start = performance.now();
  try {
    await connect();
  } catch (err) {
    $('status').textContent = 'Failed';
    $('connect').textContent = 'Reload and retry';
    $('connect').onclick = () => location.reload();
    throw err;
  }
  $('status').textContent = 'Mixnet ready';
  $('status').className = 'pill ok';
  log(`Tunnel ready in ${Math.round(performance.now() - start)} ms`);
  log(`BSC block via mixnet: ${Number(await rpc('eth_blockNumber'))}`);
});

$('ip').onclick = (e) => run(e.target, async () => {
  const mix = (await (await request(ECHO)).text()).trim();
  const direct = (await (await nativeFetch(ECHO)).text()).trim();
  log(`IP via mixnet: ${mix}`);
  log(`IP direct: ${direct.split(/[.:]/)[0]}.* (partly hidden)`);
  log(mix !== direct ? 'PASS: IPs differ' : 'FAIL: same IP');
});

$('bypass').onclick = (e) => run(e.target, async () => {
  const { guard, csp } = await bypassTest();
  log(`Leak guard blocked direct RPC: ${guard ? 'yes' : 'NO'}`);
  log(`CSP blocked direct RPC: ${csp ? 'yes' : 'NO'}`);
});
