import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

it('fails on an empty scenario selection and names the filter', () => {
  const result = spawnSync(process.execPath, ['scripts/e2e.mjs', 'overwolrd'], { encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('No runnable scenarios match filter "overwolrd"');
});

it('rejects an unknown trailer mode before creating outputs', () => {
  mkdirSync('out', { recursive: true });
  const cwd = mkdtempSync('out/trailer-cli-');
  try {
    const result = spawnSync(process.execPath, [resolve('scripts/trailer.mjs'), 'still'], { cwd, encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unknown trailer command "still"');
    expect(existsSync(resolve(cwd, 'out'))).toBe(false);
  } finally {
    rmSync(cwd, { recursive: true });
  }
});

it('visits every fuzz start by default and respects a seed override', async () => {
  vi.stubEnv('FUZZ_SEEDS', undefined);
  const chapter1 = await import('../scripts/e2e/60-chapter1-fuzz.mjs');
  const chapter2 = await import('../scripts/e2e/61-chapter2-fuzz.mjs');
  const run = vi.fn(async (_code: string) => ({ free: true, stack: [], scenes: [] }));
  const h = { run, log: vi.fn(), allErrors: async () => [] };
  await chapter1.run(h);
  await chapter2.run(h);
  const spots = run.mock.calls.map(([code]) => code.match(/g\.warp\(([^)]+)\)/)?.[1]);
  expect(new Set(spots).size).toBe(15);
  expect(spots).toContain('"seewil", 22, 6, \'up\'');
  vi.stubEnv('FUZZ_SEEDS', '1');
  run.mockClear();
  await chapter2.run(h);
  expect(run).toHaveBeenCalledTimes(1);
});

it('rejects a wrong Electron scene even with a working bridge and no errors', async () => {
  const close = vi.fn();
  const win = {
    on: vi.fn(), waitForFunction: vi.fn(), waitForTimeout: vi.fn(),
    evaluate: async () => ({ top: 'overworld', native: true, errors: [] }),
    screenshot: vi.fn(),
  };
  vi.doMock('playwright', () => ({
    _electron: { launch: async () => ({ firstWindow: async () => win, evaluate: () => false, close }) },
  }));
  try {
    await expect(import('../scripts/electron-smoke.mjs')).rejects.toThrow('expected title scene');
    expect(close).toHaveBeenCalledOnce();
  } finally {
    vi.doUnmock('playwright');
  }
});
