// QoreChain's native CLI signs inside the operator keyring.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { toHex } from 'viem';
import { bech32 } from '@scure/base';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

export async function openWindow(role, address, targets, count, blocks) {
  const { keyring, pqKey, nativeAddress } = role;
  const cli = (...args) => execFileSync('qorechaind', args, { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
  assert.equal(cli('keys','show',keyring,'-a').trim(), nativeAddress);
  const decoded = bech32.decode(nativeAddress);
  assert.equal(toHex(Uint8Array.from(bech32.fromWords(decoded.words))).toLowerCase(), address.toLowerCase());
  const dir = mkdtempSync(path.join(tmpdir(),'bb-window-'));
  try {
    const flags = ['--from',keyring,'--chain-id','qorechain-diana','--node','https://rpc-testnet.qore.host:443'];
    const tx = cli('tx','pqc','open-evm-window',String(blocks),String(count),'1qor',...flags,
      ...(targets.length ? ['--allowed-targets',targets.join(',')] : []),
      '--gas','400000','--fees','80000uqor','--generate-only');
    const file = path.join(dir,'window.json'); writeFileSync(file,tx);
    const out = JSON.parse(cli('tx','pqc','cosign',file,...flags,'--pqc-key',pqKey,'--yes','--output','json'));
    assert.equal(Number(out.code ?? 0),0);
    assert.match(out.txhash,/^[0-9a-f]{64}$/i);
    for (let i=0;i<60;i++) {
      const base='https://api-testnet.qore.host';
      const txr=await fetch(base+'/cosmos/tx/v1beta1/txs/'+out.txhash);
      if (!txr.ok) { await wait(2000); continue; }
      const receipt=(await txr.json()).tx_response;
      assert.equal(Number(receipt.code),0);
      assert(receipt.events.some(e=>e.type==='pqc_hybrid_verify' && e.attributes.some(a=>a.key==='status' && a.value==='verified')));
      const state=await (await fetch(base+'/qorechain/pqc/v1/evm_window/'+nativeAddress)).json();
      assert(state.live && Number(state.max_txs)===count && BigInt(state.max_value)===1000000n);
      assert.equal(Number(state.expiry_height)-Number(state.opened_height),blocks);
      assert.deepEqual(state.allowed_targets.map(t=>t.toLowerCase()),targets.map(t=>t.toLowerCase()));
      return { hash:out.txhash, state };
    }
    throw Error('Timed out waiting for window receipt '+out.txhash);
  } finally { rmSync(dir,{ recursive:true }); }
}
