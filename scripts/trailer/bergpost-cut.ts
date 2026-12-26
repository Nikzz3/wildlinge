import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Pin both inputs by content. A recut can have exactly the same duration. */
export async function readCut(dir: string, frames: number, refresh: boolean): Promise<Buffer> {
  const effects = readFileSync(join(dir, '../sounds.f32'));
  if (effects.length !== frames * 8) throw new Error('Unexpected length of stereo float effects');
  const hash = createHash('sha256').update(effects);
  for await (const chunk of createReadStream(join(dir, '../video.mp4'))) hash.update(chunk);
  const current = hash.digest('hex');
  const pin = join(dir, 'cut.sha256');
  const previous = existsSync(pin) ? readFileSync(pin, 'utf8') : null;
  if (previous === current) return effects;
  if (!refresh && (previous !== null || existsSync(join(dir, 'effects.f32')))) {
    throw new Error('Bergpost cut changed or has an unpaired effects file. Verify video.mp4 and sounds.f32, then run with --refresh-cut.');
  }
  writeFileSync(pin, current);
  return effects;
}
