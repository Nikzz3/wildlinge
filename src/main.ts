import { installDebug } from './engine/debug';
import { createGame } from './engine/game';
import { createTitleScene } from './scenes';

const params = new URLSearchParams(location.search);
const testMode = params.has('test');
/** ?gfx=flat draws without WebGL, ?gfx=0…3 fixes the quality (0 = best). */
const gfx = params.get('gfx');
const canvas = document.getElementById('screen') as HTMLCanvasElement;

const game = createGame(canvas, {
  testMode,
  manual: params.has('manual'),
  gfx: gfx === 'flat' ? 'flat' : gfx && /^[0-3]$/.test(gfx) ? (Number(gfx) as 0 | 1 | 2 | 3) : 'auto',
  seed: testMode ? 12345 : Date.now() % 2147483647,
});
/** ?paint=n (manual mode): the debug API paints every n-th advance() only. */
installDebug(game, Number(params.get('paint')) || 1);
game.applyOptions();
game.reset(createTitleScene(game));
game.start();
