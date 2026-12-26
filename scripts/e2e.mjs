/**
 * Runs every scenario in scripts/e2e/*.mjs, several at a time, each in its own browser. A scenario exports `name` and
 * `async run(h)` (throw to fail), and optionally `variants` (run(h, variant) is then called once per variant), `query`
 * and `silent` (see launch() in lib/harness.mjs).
 * Usage: node scripts/e2e.mjs [filter]   (npm run e2e builds first). Screenshots go to out/e2e/.
 * CI runs the full chapters (E2E_SUITE=chapters) separately from the rest (E2E_SUITE=e2e).
 * E2E_JOBS=n sets how many run at once. By default that is what the machine has to spare: one per idle core and
 * per GB of memory above the 4 GB that stay free for others.
 */
import { readdirSync } from 'node:fs';
import { availableParallelism, freemem, loadavg } from 'node:os';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { launch } from './lib/harness.mjs';

const filter = process.argv[2] ?? '';
const suite = process.env.E2E_SUITE;
if (suite !== undefined && !['chapters', 'e2e'].includes(suite)) throw new Error(`Unknown E2E_SUITE: ${suite}`);
const files = readdirSync('scripts/e2e').filter((f) => f.endsWith('.mjs') && f.includes(filter)).sort();
const units = [];
for (const file of files) {
  if (suite && suite !== (file.endsWith('-full.mjs') ? 'chapters' : 'e2e')) continue;
  const mod = await import(pathToFileURL(resolve('scripts/e2e', file)).href);
  for (const variant of mod.variants ?? [undefined]) units.push({ file, mod, variant });
}
if (suite && !units.length) throw new Error(`No scenarios matched E2E_SUITE=${suite}`);
const spare = Math.min(availableParallelism() - loadavg()[0], freemem() / 2 ** 30 - 4);
const jobs = Math.max(1, Math.floor(Number(process.env.E2E_JOBS) || spare));

let failed = 0;
async function runUnit({ file, mod, variant }) {
  const name = `${mod.name ?? file}${variant ? ` [${variant}]` : ''}`;
  const t0 = Date.now();
  let h;
  let result;
  try {
    h = await launch({ query: mod.query, silent: mod.silent });
    await mod.run(h, variant);
    const errors = await h.allErrors();
    if (errors.length) throw new Error(`runtime errors:\n${errors.join('\n')}`);
    result = `✔ ${name} (${Date.now() - t0}ms)`;
  } catch (e) {
    failed++;
    result = `✘ ${name}\n  ${String(e.stack ?? e).split('\n').join('\n  ')}`;
    await h?.shot(`out/e2e/FAILED-${file.replace('.mjs', '')}${variant ? `-${variant}` : ''}.png`).catch(() => {});
  } finally {
    await h?.close();
  }
  console.log([result, ...(h?.notes ?? [])].join('\n'));
}

// long scenarios have the highest numbers: started first, they don't end up running alone
const queue = [...units];
await Promise.all(
  Array.from({ length: jobs }, async () => {
    while (queue.length) await runUnit(queue.pop());
  }),
);
console.log(failed ? `${failed} scenario(s) failed` : `all ${units.length} scenario(s) passed (${jobs} at a time)`);
process.exit(failed ? 1 : 0);
