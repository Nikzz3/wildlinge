/**
 * The lit renderer (WebGL 2). Scenes draw through the same Gfx calls as on the flat canvas; here each call becomes a
 * sprite in one of three layers — world, fast effects, interface — and `present` lights the world and puts the
 * interface on top, pixel for pixel. Passes: sprites → shadows → occlusion → haze → light → bloom → finish.
 */
import type { DrawOpts, Light, Stage, Surface, SurfaceKind, TextOpts } from '../core/contracts';
import { type Bitmap, createBitmap, parseColor, type Rgba } from '../core/bitmap';
import { BaseGfx, CanvasGfx, COLORS, type Renderer, SCREEN_H, SCREEN_W } from '../engine/gfx';
import { GLYPH_OFFSET_Y, charAdvance, glyphFor, measureText } from '../engine/text';
import { makeTexture, Program, Target } from './gl';
import { ENV_H, ENV_LEVELS, ENV_W, irradiance, type Mood, type MoodId, MOODS, type SkyLight, skyLight, toLinear, type Vec3 } from './moods';
import { ATLAS, MAX_LIGHTS, MAX_WINDOWS, type ProgramId, PROGRAMS } from './shaders';
import { bakeSurface, surfaceMaterial } from './surface';

type GL = WebGL2RenderingContext;

/** Work per level: device px per game px for the light, steps through the haze, steps of the reflection march. */
const LEVELS = [
  { scale: 6, steps: 10, mirror: 40 },
  { scale: 4, steps: 8, mirror: 36 },
  { scale: 3, steps: 6, mirror: 30 },
  { scale: 2, steps: 4, mirror: 24 },
] as const;
export type Quality = 0 | 1 | 2 | 3;
/** A device that needs longer than this per frame on average gets the next cheaper level. */
const SLOW_MS = 22;
const PACE_FRAMES = 90;

const FLOATS = 20;
const FLAT_SURFACE: Surface = { kind: 'ground' };
const NO_GROUND = -999;

/** Sprites waiting to be drawn into one layer. */
class Batch {
  data = new Float32Array(FLOATS * 1024);
  count = 0;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;

  constructor(private readonly gl: GL) {
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let i = 0; i < FLOATS / 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  /** Offset of a new entry in `data`. */
  next(): number {
    const at = this.count++ * FLOATS;
    if (at + FLOATS > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    return at;
  }

  draw(): void {
    if (!this.count) return;
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * FLOATS), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
  }
}

interface Spot {
  x: number;
  y: number;
}

/** All art seen so far, in two textures: colours and surfaces, at the same place. */
class Atlas {
  readonly art: WebGLTexture;
  readonly surfaces: WebGLTexture;
  full = false;
  private spots = new WeakMap<Bitmap, Map<SurfaceKind | 'plain', Spot>>();
  private x = 0;
  private y = 0;
  private row = 0;

  constructor(private readonly gl: GL) {
    this.art = makeTexture(gl, ATLAS, ATLAS);
    this.surfaces = makeTexture(gl, ATLAS, ATLAS);
  }

  clear(): void {
    this.spots = new WeakMap();
    this.x = this.y = this.row = 0;
    this.full = false;
  }

  /** Place of a bitmap; `kind` adds its surface (interface sprites have none). */
  find(b: Bitmap, kind: SurfaceKind | 'plain'): Spot {
    let kinds = this.spots.get(b);
    if (!kinds) this.spots.set(b, (kinds = new Map()));
    let spot = kinds.get(kind);
    if (spot) return spot;
    if (this.x + b.w > ATLAS) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + b.h > ATLAS) {
      this.full = true;
      return { x: 0, y: 0 };
    }
    spot = { x: this.x, y: this.y };
    this.x += b.w;
    this.row = Math.max(this.row, b.h);
    kinds.set(kind, spot);
    const { gl } = this;
    const put = (texture: WebGLTexture, data: Uint8Array) => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, spot!.x, spot!.y, b.w, b.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    };
    put(this.art, new Uint8Array(b.data.buffer, b.data.byteOffset, b.data.byteLength));
    if (kind !== 'plain') put(this.surfaces, bakeSurface(b, kind));
    return spot;
  }
}

const colors = new Map<string, Rgba>();
/** '#…' and 'rgba(r,g,b,a)' as 0..1. */
function colorOf(color: string): Rgba {
  let c = colors.get(color);
  if (c) return c;
  const css = /^rgba?\(([^)]+)\)$/.exec(color);
  const [r, g, b, a] = css ? css[1]!.split(',').map(Number).map((v, i) => (i === 3 ? v * 255 : v)) : parseColor(color);
  c = [r! / 255, g! / 255, b! / 255, (a ?? 255) / 255];
  if (colors.size > 4096) colors.clear();
  colors.set(color, c);
  return c;
}

const glyphs = new Map<string, Bitmap | null>();
function glyphBitmap(ch: string): Bitmap | null {
  let b = glyphs.get(ch);
  if (b !== undefined) return b;
  const g = glyphFor(ch);
  b = null;
  if (g && g.w > 0) {
    const made = createBitmap(g.w, g.rows.length);
    g.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') made.data.fill(255, (y * g.w + x) * 4, (y * g.w + x) * 4 + 4);
    });
    b = made;
  }
  glyphs.set(ch, b);
  return b;
}

const WHITE = createBitmap(1, 1);
WHITE.data.fill(255);

/** Seamless value noise in two octaves; everything soft and irregular in the light is read from it. */
function noiseImage(size: number): Uint8Array {
  const out = new Uint8Array(size * size);
  const lattice = (x: number, y: number, seed: number) => {
    let h = Math.imul(x * 374761393 + y * 668265263 + seed * 974711, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const layer = (x: number, y: number, cell: number, seed: number) => {
    const n = size / cell;
    const i = Math.floor(x / cell);
    const j = Math.floor(y / cell);
    const u = smooth(x / cell - i);
    const v = smooth(y / cell - j);
    const at = (a: number, b: number) => lattice((i + a) % n, (j + b) % n, seed);
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out[y * size + x] = 255 * (layer(x, y, 8, 1) * 0.68 + layer(x, y, 4, 2) * 0.32);
  return out;
}

/** Factor that gives level ground in full light exactly its painted colour. */
function neutral({ sh, sun }: SkyLight): Vec3 {
  const soft = irradiance(sh, [0, 0, 1]);
  return [1 / (soft[0] + sun[0]), 1 / (soft[1] + sun[1]), 1 / (soft[2] + sun[2])];
}

/** Everything that lives on the GPU. Rebuilt as a whole after a lost context. */
class Pipeline {
  readonly atlas: Atlas;
  readonly world: Batch;
  readonly shadows: Batch;
  readonly effects: Batch;
  readonly ui: Batch;
  private readonly programs: Record<ProgramId, Program>;
  private readonly layers: Target;
  private readonly shadowMap: Target;
  private readonly occlusion: Target;
  private readonly hazeNow: Target;
  private haze: [Target, Target];
  private readonly effectLayer: Target;
  private readonly fastest: Target;
  private readonly effectGlow: Target;
  private readonly uiLayer: Target;
  private readonly bloom: Target[];
  private lit: Target | null = null;
  private readonly noise: WebGLTexture;
  private readonly env: WebGLTexture;
  private envMood: MoodId | null = null;
  private readonly hdr: number;
  private turn = 0;
  private last: { camX: number; camY: number; clock: number; mood: MoodId } | null = null;

  constructor(readonly gl: GL) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no HDR render targets');
    this.hdr = gl.RGBA16F;
    gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.programs = Object.fromEntries(Object.entries(PROGRAMS).map(([id, [v, f]]) => [id, new Program(gl, id, v, f)])) as Record<ProgramId, Program>;
    this.atlas = new Atlas(gl);
    this.world = new Batch(gl);
    this.shadows = new Batch(gl);
    this.effects = new Batch(gl);
    this.ui = new Batch(gl);
    const soft = { linear: true };
    const hdr = { format: this.hdr, linear: true };
    const [w, h] = [SCREEN_W, SCREEN_H];
    this.layers = new Target(gl, w, h, [{}, {}, {}]);
    this.shadowMap = new Target(gl, w * 2, h * 2, [{ format: gl.RG8 }]);
    this.occlusion = new Target(gl, w, h, [{ format: gl.R8, linear: true }]);
    this.hazeNow = new Target(gl, w * 2, h * 2, [hdr]);
    this.haze = [new Target(gl, w * 2, h * 2, [hdr]), new Target(gl, w * 2, h * 2, [hdr])];
    this.effectLayer = new Target(gl, w, h, [soft, {}]);
    this.fastest = new Target(gl, w / 8, h / 8, [soft]);
    this.effectGlow = new Target(gl, w * 2, h * 2, [soft]);
    this.uiLayer = new Target(gl, w, h, [soft]);
    this.bloom = [2, 1, 0.5, 0.25, 0.125].map((s) => new Target(gl, w * s, h * s, [hdr]));
    this.noise = makeTexture(gl, 64, 64, { format: gl.R8, linear: true, repeat: true });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 64, gl.RED, gl.UNSIGNED_BYTE, noiseImage(64));
    this.env = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.env);
    gl.texStorage2D(gl.TEXTURE_2D, ENV_LEVELS, gl.RGBA16F, ENV_W, ENV_H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  begin(): void {
    for (const b of [this.world, this.shadows, this.effects, this.ui]) b.count = 0;
  }

  private pass(id: ProgramId, target: Target): Program {
    target.bind();
    return this.programs[id].use();
  }

  private fill(): void {
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  private sprites(id: ProgramId, batch: Batch, target: Target): void {
    const { gl } = this;
    const p = this.pass(id, target);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p.tex('uArt', this.atlas.art).tex('uSurf', this.atlas.surfaces);
    batch.draw();
    gl.disable(gl.BLEND);
  }

  /** Draws the frame to the canvas. `stage` null = no world, only interface. */
  draw(stage: Stage | null, lights: readonly Light[], quality: Quality, outW: number, outH: number): void {
    const { gl } = this;
    const mood: Mood = MOODS[stage?.mood ?? 'day'];
    const scale = Math.max(1, Math.min(LEVELS[quality].scale, Math.ceil(outW / SCREEN_W)));
    if (stage) this.drawWorld(stage, mood, lights, quality, scale);
    this.sprites('ui', this.ui, this.uiLayer);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outW, outH);
    this.programs.finish.use()
      .tex('uLit', (this.lit ?? this.uiLayer).texture).tex('uBloom', this.bloom[0]!.texture).tex('uUi', this.uiLayer.texture)
      .num('uOut', outW, outH).num('uScale', scale).int('uWorld', stage ? 1 : 0)
      .num('uBloomGain', mood.bloom * 0.34).num('uVignette', mood.vignette).num('uSaturation', mood.saturation).num('uTint', ...toLinear(mood.tint));
    this.fill();
  }

  private drawWorld(stage: Stage, mood: Mood, lights: readonly Light[], quality: Quality, scale: number): void {
    const { gl } = this;
    const { steps, mirror } = LEVELS[quality];
    const sky = skyLight(stage.mood);
    if (this.envMood !== stage.mood) {
      gl.bindTexture(gl.TEXTURE_2D, this.env);
      sky.levels.forEach((l, i) => gl.texSubImage2D(gl.TEXTURE_2D, i, 0, 0, l.w, l.h, gl.RGBA, gl.FLOAT, l.data));
      this.envMood = stage.mood;
    }
    const side = stage.horizon !== undefined;
    const indoor = !!stage.windows;

    // indoors the soft light of the room falls almost straight down
    // and in a side view the ground is foreshortened
    const slope = side ? ([0.6, 0.2] as const) : indoor ? ([0.45, 0.3] as const) : sky.slope;
    this.sprites('scene', this.world, this.layers);

    // nearest caster wins: both channels keep their minimum
    const shadow = this.pass('shadow', this.shadowMap);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    shadow.tex('uArt', this.atlas.art).num('uSlope', ...slope);
    this.shadows.draw();
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);

    const hasEffects = this.effects.count > 0;
    if (hasEffects) {
      this.sprites('effect', this.effects, this.effectLayer);
      this.pass('velocity', this.fastest).tex('uVelocity', this.effectLayer.textures[1]!);
      this.fill();
      this.pass('motion', this.effectGlow).tex('uEffect', this.effectLayer.texture).tex('uFastest', this.fastest.texture);
      this.fill();
    }

    const [color, normal, data] = this.layers.textures as [WebGLTexture, WebGLTexture, WebGLTexture];
    const windows = new Float32Array(MAX_WINDOWS * 4);
    stage.windows?.slice(0, MAX_WINDOWS).forEach((w, i) => windows.set([w.x, w.y], i * 4));
    const lightPos = new Float32Array(MAX_LIGHTS * 4);
    const lightColor = new Float32Array(MAX_LIGHTS * 4);
    lights.forEach((l, i) => {
      lightPos.set([l.x, l.y, l.z ?? 0, l.radius], i * 4);
      lightColor.set(toLinear(l.color).map((v) => v * l.power), i * 4);
    });
    const time = stage.clock / 60;
    const scene = (id: ProgramId, target: Target) =>
      this.pass(id, target)
        .tex('uAlbedo', color).tex('uNormal', normal).tex('uData', data).tex('uShadow', this.shadowMap.texture).tex('uNoise', this.noise)
        .num('uTime', time).num('uCam', stage.camX, stage.camY).num('uHorizon', stage.horizon ?? -1)
        .num('uSlope', ...slope).num('uSunColor', ...sky.sun).num('uSunDir', ...sky.dir)
        .num('uClouds', side ? 0 : mood.clouds).num('uDapple', side ? 0 : mood.dapple)
        .vec4s('uWindows', windows).int('uWindowCount', Math.min(MAX_WINDOWS, stage.windows?.length ?? 0)).num('uIndoor', indoor ? 1 : 0)
        .vec4s('uLightPos', lightPos).vec4s('uLightColor', lightColor).int('uLightCount', lights.length);

    scene('ao', this.occlusion);
    this.fill();

    this.turn = (this.turn + 1) % 64;
    scene('haze', this.hazeNow)
      .num('uHazeColor', ...toLinear(mood.haze.color)).num('uHaze', mood.haze.density, mood.haze.height).num('uShafts', mood.shafts)
      .int('uSteps', steps).num('uJitter', (this.turn * 0.618034) % 1).num('uGlare', stage.glare?.x ?? NO_GROUND, stage.glare?.y ?? 0);
    this.fill();
    // a cut, a warp or a pause: nothing to carry over
    const { last } = this;
    const moved = last ? [stage.camX - last.camX, stage.camY - last.camY] as const : ([0, 0] as const);
    const same = last && last.mood === stage.mood && Math.abs(stage.clock - last.clock) <= 4 && Math.hypot(...moved) < 24;
    this.last = { camX: stage.camX, camY: stage.camY, clock: stage.clock, mood: stage.mood };
    this.pass('temporal', this.haze[1]).tex('uNow', this.hazeNow.texture).tex('uBefore', this.haze[0].texture).num('uMoved', ...moved).num('uKeep', same ? 0.88 : 0);
    this.fill();
    this.haze.reverse();

    if (this.lit?.w !== SCREEN_W * scale) {
      this.lit?.free();
      this.lit = new Target(gl, SCREEN_W * scale, SCREEN_H * scale, [{ format: this.hdr, linear: true }]);
    }
    const glass = toLinear(mood.window);
    scene('light', this.lit)
      .tex('uAo', this.occlusion.texture).tex('uEnv', this.env).tex('uHazeMap', this.haze[0].texture)
      .tex('uEffect', this.effectLayer.texture).tex('uEffectGlow', this.effectGlow.texture)
      .num('uScale', scale).num('uGain', ...(side ? neutral(sky) : ([1, 1, 1] as const))).vec3s('uSh', sky.sh).num('uGlass', glass[0] * mood.lamps, glass[1] * mood.lamps, glass[2] * mood.lamps)
      .int('uMirror', mirror).int('uHasEffects', hasEffects ? 1 : 0);
    this.fill();

    let source = this.lit;
    this.bloom.forEach((t, i) => {
      this.pass('bloomDown', t).tex('uSource', source.texture).num('uStep', 1 / t.w, 1 / t.h).num('uFirst', i === 0 ? 1 : 0);
      this.fill();
      source = t;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const t = this.bloom[i - 1]!;
      this.pass('bloomUp', t).tex('uSource', this.bloom[i]!.texture).num('uStep', 1 / t.w, 1 / t.h).num('uGain', 0.85);
      this.fill();
    }
    gl.disable(gl.BLEND);
  }
}

export class LitGfx extends BaseGfx implements Renderer {
  readonly lit = true;
  private pipeline: Pipeline;
  private batch: Batch;
  private stage: Stage | null = null;
  private lights: Light[] = [];
  private current: Surface = FLAT_SURFACE;
  private velocity: readonly [number, number] = [0, 0];
  private dx = 0;
  private dy = 0;
  private clip: { x: number; y: number; w: number; h: number } | null = null;
  private slowFrames = 0;
  private slowTime = 0;

  constructor(
    readonly gl: GL,
    /** Fixed quality for captures and timings; otherwise it follows the device. */
    public quality: Quality,
    private readonly adaptive: boolean,
  ) {
    super();
    this.pipeline = new Pipeline(gl);
    this.batch = this.pipeline.ui;
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.pipeline = new Pipeline(gl);
      this.batch = this.pipeline.ui;
    });
  }

  // --- layers -------------------------------------------------------------------

  world(stage: Stage, fn: () => void): void {
    this.pipeline.begin();
    this.lights = [];
    this.stage = stage;
    this.batch = this.pipeline.world;
    try {
      fn();
    } finally {
      this.batch = this.pipeline.ui;
      this.current = FLAT_SURFACE;
    }
  }

  surface(surface: Surface, fn: () => void): void {
    const before = this.current;
    // scenes give positions in their own (translated) coordinates
    this.current = surface.stand === undefined ? surface : { ...surface, stand: surface.stand + this.dy };
    try {
      fn();
    } finally {
      this.current = before;
    }
  }

  light(light: Light): void {
    this.lights.push({ ...light, x: light.x + this.dx, y: light.y + this.dy });
  }

  effect(vx: number, vy: number, fn: () => void): void {
    if (this.batch === this.pipeline.ui) return fn();
    const before = this.batch;
    const velocity = this.velocity;
    this.batch = this.pipeline.effects;
    this.velocity = [vx, vy];
    try {
      fn();
    } finally {
      this.batch = before;
      this.velocity = velocity;
    }
  }

  present(): boolean {
    const { gl, pipeline } = this;
    if (pipeline.atlas.full) {
      pipeline.atlas.clear();
      this.endFrame();
      return false;
    }
    if (!gl.isContextLost()) {
      const canvas = gl.canvas as HTMLCanvasElement;
      const w = Math.max(SCREEN_W, Math.round(canvas.clientWidth * devicePixelRatio));
      const h = Math.max(SCREEN_H, Math.round(canvas.clientHeight * devicePixelRatio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (this.lights.length > MAX_LIGHTS) this.lights = this.lights.sort((a, b) => b.power * b.radius - a.power * a.radius).slice(0, MAX_LIGHTS);
      pipeline.draw(this.stage, this.lights, this.quality, w, h);
    }
    this.endFrame();
    return true;
  }

  private endFrame(): void {
    this.pipeline.begin();
    this.stage = null;
    this.lights = [];
  }

  pace(ms: number): void {
    // ignore pauses (hidden tab, sleep); they say nothing about the device
    if (!this.adaptive || this.quality === LEVELS.length - 1 || ms > 200) return;
    this.slowTime += ms;
    if (++this.slowFrames < PACE_FRAMES) return;
    if (this.slowTime / this.slowFrames > SLOW_MS) this.quality = (this.quality + 1) as Quality;
    this.slowFrames = this.slowTime = 0;
  }

  // --- drawing ------------------------------------------------------------------

  /** Queues one sprite. Source and target are cut to the clip rectangle here, so the GPU needs no state for it. */
  private put(b: Bitmap, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number, flip: boolean, color: Rgba, flat: boolean): void {
    const { clip, batch, pipeline } = this;
    if (clip) {
      const x0 = Math.max(x, clip.x);
      const y0 = Math.max(y, clip.y);
      const x1 = Math.min(x + w, clip.x + clip.w);
      const y1 = Math.min(y + h, clip.y + clip.h);
      if (x1 <= x0 || y1 <= y0) return;
      const kx = sw / w;
      const ky = sh / h;
      sx += (flip ? x + w - x1 : x0 - x) * kx;
      sy += (y0 - y) * ky;
      [sw, sh, x, y, w, h] = [(x1 - x0) * kx, (y1 - y0) * ky, x0, y0, x1 - x0, y1 - y0];
    }
    const inWorld = batch === pipeline.world;
    const { kind, stand = NO_GROUND, height, glow = 1, cast } = this.current;
    // plain rectangles have no art to read a surface from
    const baked = inWorld && b !== WHITE;
    const spot = pipeline.atlas.find(b, baked ? kind : 'plain');
    const write = (to: Batch, dx: number, dy: number, dw: number, dh: number, sweep: number) => {
      const at = to.next();
      const d = to.data;
      d[at] = dx;
      d[at + 1] = dy;
      d[at + 2] = dw;
      d[at + 3] = dh;
      d[at + 4] = spot.x + sx + (flip ? sw : 0);
      d[at + 5] = spot.y + sy;
      d[at + 6] = flip ? -sw : sw;
      d[at + 7] = sh;
      d.set(color, at + 8);
      d[at + 12] = baked ? -1 : surfaceMaterial(kind);
      d[at + 13] = glow;
      d[at + 14] = stand;
      d[at + 15] = height ?? (stand === NO_GROUND ? 0 : 127);
      d[at + 16] = flat ? 1 : 0;
      d[at + 17] = this.velocity[0];
      d[at + 18] = this.velocity[1];
      d[at + 19] = sweep;
    };
    write(batch, x, y, w, h, -1);
    if (!inWorld || !cast || stand === NO_GROUND || color[3] < 0.5) return;
    if (cast === 'sheet') write(pipeline.shadows, x, y, w, h, -1);
    else for (let z = 0; z <= cast.height; z += 1.5) write(pipeline.shadows, x, stand - cast.depth, w, cast.depth, z);
  }

  clear(color: string): void {
    if (this.batch === this.pipeline.ui) {
      this.pipeline.begin();
      this.stage = null;
    }
    this.overlay(color, 1);
  }

  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    if (w <= 0 || h <= 0) return;
    const rw = Math.round(w);
    const rh = Math.round(h);
    if (rw && rh) this.put(WHITE, 0, 0, 1, 1, Math.round(x) + this.dx, Math.round(y) + this.dy, rw, rh, false, colorOf(color), true);
  }

  drawBitmap(b: Bitmap, x: number, y: number, opts: DrawOpts = {}): void {
    const alpha = Math.min(1, opts.alpha ?? 1);
    if (alpha <= 0) return;
    const scale = opts.scale ?? 1;
    const src = opts.src ?? { x: 0, y: 0, w: b.w, h: b.h };
    let [sw, sh, dw, dh] = [src.w, src.h, Math.round(src.w * scale), Math.round(src.h * scale)];
    if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
    // like the canvas, ignore what a source rectangle asks for beyond the picture
    if (src.x + sw > b.w) [dw, sw] = [(dw * (b.w - src.x)) / sw, b.w - src.x];
    if (src.y + sh > b.h) [dh, sh] = [(dh * (b.h - src.y)) / sh, b.h - src.y];
    const [r, g, bl] = opts.tint ? colorOf(opts.tint) : ([1, 1, 1] as const);
    this.put(b, src.x, src.y, sw, sh, Math.round(x) + this.dx, Math.round(y) + this.dy, dw, dh, !!opts.flipX, [r, g, bl, alpha], !!opts.tint);
  }

  drawText(text: string, x: number, y: number, opts: TextOpts = {}): void {
    const color = colorOf(opts.color ?? COLORS.text);
    const shadowColor = opts.shadow === undefined ? COLORS.textShadow : opts.shadow;
    const shadow = shadowColor ? colorOf(shadowColor) : null;
    let cx = Math.round(x) + this.dx;
    if (opts.align === 'center') cx -= Math.floor(measureText(text) / 2);
    else if (opts.align === 'right') cx -= measureText(text);
    const cy = Math.round(y) + GLYPH_OFFSET_Y + this.dy;
    for (const ch of text) {
      const b = ch === ' ' ? null : glyphBitmap(ch);
      if (b) {
        if (shadow) this.put(b, 0, 0, b.w, b.h, cx + 1, cy + 1, b.w, b.h, false, shadow, true);
        this.put(b, 0, 0, b.w, b.h, cx, cy, b.w, b.h, false, color, true);
      }
      cx += charAdvance(ch);
    }
  }

  overlay(color: string, alpha: number): void {
    if (alpha <= 0) return;
    const [r, g, b, a] = colorOf(color);
    this.put(WHITE, 0, 0, 1, 1, 0, 0, SCREEN_W, SCREEN_H, false, [r, g, b, a * Math.min(1, alpha)], true);
  }

  translated(dx: number, dy: number, fn: () => void): void {
    const [x, y] = [this.dx, this.dy];
    this.dx += Math.round(dx);
    this.dy += Math.round(dy);
    try {
      fn();
    } finally {
      this.dx = x;
      this.dy = y;
    }
  }

  clipped(x: number, y: number, w: number, h: number, fn: () => void): void {
    const before = this.clip;
    let next = { x: x + this.dx, y: y + this.dy, w, h };
    if (before) {
      const x0 = Math.max(next.x, before.x);
      const y0 = Math.max(next.y, before.y);
      next = {
        x: x0, y: y0,
        w: Math.max(0, Math.min(next.x + next.w, before.x + before.w) - x0),
        h: Math.max(0, Math.min(next.y + next.h, before.y + before.h) - y0),
      };
    }
    this.clip = next;
    try {
      fn();
    } finally {
      this.clip = before;
    }
  }
}

/** WebGL drawn by the processor would crawl; 'auto' then keeps the flat picture. Asked on a throwaway canvas. */
function hasGraphicsChip(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

export type GfxChoice = 'auto' | 'flat' | Quality;

/**
 * The lit renderer where the device can run it, else the flat one. A canvas keeps the first kind of context it gets,
 * so when WebGL 2 is there but not good enough, a fresh canvas takes its place.
 */
export function createRenderer(canvas: HTMLCanvasElement, choice: GfxChoice): Renderer {
  if (choice !== 'flat' && (choice !== 'auto' || hasGraphicsChip())) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    try {
      // phones start two levels down; `pace` takes it further if needed
      if (gl) return new LitGfx(gl, choice === 'auto' ? (matchMedia('(pointer: coarse)').matches ? 2 : 0) : choice, choice === 'auto');
    } catch (err) {
      console.warn('lit renderer not available, drawing flat:', err);
      const fresh = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(fresh);
      canvas = fresh;
    }
  }
  return new CanvasGfx(canvas.getContext('2d')!);
}
