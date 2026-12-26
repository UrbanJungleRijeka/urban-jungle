// Runs a command that opens a browser in one of the two shared browser slots (tools/slot.mjs), at below-normal priority.
//   node tools/in_slot.mjs node tools/bake_facades.mjs
// shot.mjs, bot.mjs and bake_stamps.mjs queue by themselves: do NOT wrap those, they would wait for the slot this one holds.
import { setPriority } from 'node:os'; import { spawn } from 'node:child_process'; import { slot } from './slot.mjs';
const cmd = process.argv.slice(2); if (!cmd.length || /(shot|bot|bake_stamps)\.mjs/.test(cmd.join(' '))) { console.error('usage: node tools/in_slot.mjs <command...>   (not for shot, bot or bake_stamps: they queue by themselves)'); process.exit(1); }
setPriority(10); await slot(); // released when this process exits
const c = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit' }); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => c.kill());
c.on('error', e => { console.error(e.message); process.exit(1); }); c.on('exit', code => process.exit(code ?? 1));
