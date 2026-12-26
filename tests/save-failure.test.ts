import { afterEach, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/game';
import { createStorage } from '../src/engine/storage';
import { runSaveMenu } from '../src/ui/screens/save';
import { newGameState } from '../src/state';
import { START } from '../src/world';

afterEach(() => vi.unstubAllGlobals());

for (const backend of ['browser', 'electron']) {
  it(`${backend} write failure leaves the previous save intact until a successful retry`, async () => {
    let full = true;
    let stored = 'previous save';
    vi.stubGlobal('window', {
      localStorage: { setItem(_key: string, data: string) {
        if (full) throw new Error('quota exceeded');
        stored = data;
      } },
      wildlingeNative: backend === 'electron' ? { writeSave(data: string) {
        if (full) return false;
        stored = data;
        return true;
      } } : undefined,
    });
    const confirm = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const message = vi.fn();
    const playSfx = vi.fn();
    const game: Game = Object.assign(Object.create(Game.prototype), {
      storage: createStorage(false), state: newGameState(START), scenes: [],
      ui: { confirm, message }, audio: { playSfx }, input: { consume() {} },
    });
    expect(await runSaveMenu(game)).toBe(false);
    expect(stored).toBe('previous save');
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('fehlgeschlagen'));
    expect(playSfx).not.toHaveBeenCalled();
    expect(message).not.toHaveBeenCalled();

    confirm.mockResolvedValueOnce(true).mockImplementationOnce(() => { full = false; return true; });
    expect(await runSaveMenu(game)).toBe(true);
    expect(JSON.parse(stored)).toEqual(game.state);
    expect(playSfx).toHaveBeenCalledExactlyOnceWith('save');
    expect(message).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('gespeichert'));
  });
}
