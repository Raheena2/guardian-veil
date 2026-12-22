# Guardian Veil Routing Report (Node.js)

Date: 2026-12-22T21:38:46.661Z | Node 24.17.0 | Tunnel setup: 60426 ms

## 1. Outbound flows
| Flow | Route | Reason if clearnet |
|---|---|---|
| BSC RPC eth_blockNumber | mixnet | |
| BSC RPC eth_getCode | mixnet | |
| BSC RPC eth_call | mixnet | |
| Source IP echo (https://api.ipify.org) | mixnet | |
| Tunnel bootstrap and entry gateway: validator.nymtech.net, silentrelay11.testnet25.capetown | clearnet | Required to reach the mixnet |
| Direct RPC and echo baseline | clearnet | Measurement only |
| example.com | clearnet | Bypass detector self-test only |

## 2. Source IP (https://api.ipify.org)
| Path | IP |
|---|---|
| Mixnet | 185.243.217.200 |
| Direct | 105.x.x.x (redacted) |

Result: PASS, IPs differ

## 3. Bypass check (net.client.socket)
- Deliberate direct request detected: yes
- Unexpected direct hosts during app flows: none
- Limits: detects but does not block; does not see reused sockets, UDP or other threads; tunnel hosts are allowed.

## 4. Latency (median of 3 runs)
| Flow | Mixnet ms | Direct ms |
|---|---|---|
| eth_blockNumber | 1012 | 955 |
| eth_getCode | 2224 | 772 |
| eth_call | 1009 | 772 |

Overall: PASS
