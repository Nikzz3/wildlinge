import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readCut } from '../scripts/trailer/bergpost-cut';
import { expect, it, vi } from 'vitest';

it('records the evolution reveal and cry without dialogue outside the shot', async () => {
  const document = {
    createElement: () => ({ getContext() { return { canvas: this }; } }),
    documentElement: { style: { setProperty() {} } },
    querySelector: () => null,
  };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', { document, addEventListener() {}, innerWidth: 240, innerHeight: 160 });
  try {
    const { clock, cues } = await import('../scripts/trailer/stage');
    const { SHOTS } = await import('../scripts/trailer/shots');
    const shot = SHOTS.find((s) => s.name === 'evolution')!;
    const take = await shot.make();
    for (let t = 0; t < shot.frames; t++) {
      clock.frame = shot.start + t;
      await take.step!(t);
    }
    expect(cues).toContainEqual(expect.objectContaining({ cry: 'brandhorn' }));
    expect(cues).toContainEqual(expect.objectContaining({ sfx: 'stat_up' }));
    expect(cues).not.toContainEqual(expect.objectContaining({ sfx: 'text' }));
  } finally {
    vi.unstubAllGlobals();
  }
});

it('requires approval even for the first Bergpost cut', async () => {
  mkdirSync('out', { recursive: true });
  const root = mkdtempSync('out/cut-');
  try {
    mkdirSync(root + '/bergpost');
    writeFileSync(root + '/sounds.f32', '12345678');
    writeFileSync(root + '/video.mp4', 'cut1');
    await expect(readCut(root + '/bergpost', 1, false)).rejects.toThrow('--refresh-cut');
  } finally {
    rmSync(root, { recursive: true });
  }
});

it('keeps approved Bergpost effects across audio renders and rejects changed video', async () => {
  mkdirSync('out', { recursive: true });
  const root = mkdtempSync('out/cut-');
  const dir = root + '/bergpost';
  try {
    mkdirSync(dir);
    writeFileSync(root + '/sounds.f32', '12345678');
    writeFileSync(root + '/video.mp4', 'cut1');
    writeFileSync(dir + '/effects.f32', 'original');
    await expect(readCut(dir, 1, false)).rejects.toThrow('--refresh-cut');
    await readCut(dir, 1, true);
    expect((await readCut(dir, 1, false)).toString()).toBe('12345678');
    writeFileSync(root + '/video.mp4', 'cut2');
    await expect(readCut(dir, 1, false)).rejects.toThrow('--refresh-cut');
    await readCut(dir, 1, true);
    writeFileSync(root + '/sounds.f32', '87654321');
    expect((await readCut(dir, 1, false)).toString()).toBe('12345678');
    await readCut(dir, 1, true);
    expect((await readCut(dir, 1, false)).toString()).toBe('87654321');
    expect(readFileSync(dir + '/effects.f32', 'utf8')).toBe('original');
  } finally {
    rmSync(root, { recursive: true });
  }
});
