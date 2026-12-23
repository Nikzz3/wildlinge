/** The few WebGL 2 helpers the lit renderer needs: programs with cached uniforms, and render targets. */

type GL = WebGL2RenderingContext;

export class Program {
  private readonly program: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();
  private units = 0;

  constructor(
    private readonly gl: GL,
    name: string,
    vertex: string,
    fragment: string,
  ) {
    const program = gl.createProgram()!;
    const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
      return s;
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`shader ${name}: ${gl.getProgramInfoLog(program)}\n${shaders.map((s) => gl.getShaderInfoLog(s)).join('\n')}`);
    for (const s of shaders) gl.deleteShader(s);
    this.program = program;
  }

  use(): this {
    this.gl.useProgram(this.program);
    this.units = 0;
    return this;
  }

  private at(name: string): WebGLUniformLocation | null {
    let l = this.places.get(name);
    if (l === undefined) this.places.set(name, (l = this.gl.getUniformLocation(this.program, name)));
    return l;
  }

  int(name: string, v: number): this {
    this.gl.uniform1i(this.at(name), v);
    return this;
  }

  num(name: string, ...v: readonly number[]): this {
    const { gl } = this;
    const l = this.at(name);
    if (v.length === 1) gl.uniform1f(l, v[0]!);
    else if (v.length === 2) gl.uniform2f(l, v[0]!, v[1]!);
    else gl.uniform3f(l, v[0]!, v[1]!, v[2]!);
    return this;
  }

  vec3s(name: string, v: Float32Array): this {
    this.gl.uniform3fv(this.at(name), v);
    return this;
  }

  vec4s(name: string, v: Float32Array): this {
    this.gl.uniform4fv(this.at(name), v);
    return this;
  }

  tex(name: string, texture: WebGLTexture): this {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + this.units);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.at(name), this.units++);
    return this;
  }
}

export interface TextureOpts {
  /** Sized internal format; default RGBA8. */
  format?: number;
  linear?: boolean;
  repeat?: boolean;
}

export function makeTexture(gl: GL, w: number, h: number, { format = gl.RGBA8, linear = false, repeat = false }: TextureOpts = {}): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
  const filter = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

/** A framebuffer with one or more colour textures. */
export class Target {
  readonly textures: WebGLTexture[];
  private readonly fbo: WebGLFramebuffer;

  constructor(
    private readonly gl: GL,
    readonly w: number,
    readonly h: number,
    formats: readonly TextureOpts[] = [{}],
  ) {
    this.fbo = gl.createFramebuffer()!;
    this.textures = formats.map((f) => makeTexture(gl, w, h, f));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    this.textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(this.textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('render target not supported');
  }

  get texture(): WebGLTexture {
    return this.textures[0]!;
  }

  bind(): void {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fbo);
    this.gl.viewport(0, 0, this.w, this.h);
  }

  free(): void {
    this.gl.deleteFramebuffer(this.fbo);
    for (const t of this.textures) this.gl.deleteTexture(t);
  }
}
