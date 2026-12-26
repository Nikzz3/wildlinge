import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Keep the pair's SHA-256 and approved PCM together. The trailer mixer rewrites sounds.f32. */
export async function readCut(dir: string, frames: number, refresh: boolean): Promise<Buffer> {
  const archive = join(dir, 'cut.bin');
  const verify = 'Verify video.mp4 and sounds.f32, then run with --refresh-cut.';
  if (!refresh && !existsSync(archive)) throw new Error('No approved Bergpost cut. ' + verify);
  const saved = refresh ? null : readFileSync(archive);
  const effects = saved ? saved.subarray(32) : readFileSync(join(dir, '../sounds.f32'));
  if (effects.length !== frames * 8) throw new Error('Unexpected length of stereo float effects');
  const hash = createHash('sha256').update(effects);
  for await (const chunk of createReadStream(join(dir, '../video.mp4'))) hash.update(chunk);
  const digest = hash.digest();
  if (saved) {
    if (!digest.equals(saved.subarray(0, digest.length))) throw new Error('Bergpost cut changed. ' + verify);
  } else {
    const tmp = archive + '.tmp';
    writeFileSync(tmp, Buffer.concat([digest, effects]));
    renameSync(tmp, archive);
  }
  return effects;
}
