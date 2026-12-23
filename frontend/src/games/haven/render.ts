import { CHUNK, FLOATS, meshChunk } from './mesh'
import { paintAtlas } from './textures'
import { D, W, type World } from './world'

/**
 * Draws Blockhaven with WebGL 2: every chunk's mesh kept on the card until a block in it (or the
 * light over it) changes, then the things that move (critters, things dropped, clouds, the block
 * aimed at) built anew each frame, water last and see-through, all fading into the sky far off.
 */

const VERTEX = `#version 300 es
in vec3 position;
in vec2 uv;
in vec3 light;
in vec3 tint;
uniform mat4 view;
uniform vec3 eye;
uniform float time;
uniform float wave;
out vec2 vUv;
out vec3 vLight;
out vec3 vTint;
out float vDistance;
void main() {
  vec3 p = position;
  if (wave > 0.5) p.y += sin(time * 1.6 + p.x * 0.7 + p.z * 0.5) * 0.04 - 0.04;
  vUv = uv;
  vLight = light;
  vTint = tint;
  vDistance = length(p - eye);
  gl_Position = view * vec4(p, 1.0);
}`

const FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec3 vLight;
in vec3 vTint;
in float vDistance;
uniform sampler2D atlas;
uniform float daylight;
uniform vec3 fog;
uniform float fogFar;
uniform float alpha;
out vec4 color;
void main() {
  vec4 texel = texture(atlas, vUv);
  if (texel.a < 0.4) discard;
  float sky = vLight.x * vLight.x * daylight;
  float lamp = vLight.y * vLight.y;
  vec3 lit = max(vec3(sky) * vec3(0.95, 0.97, 1.0), lamp * vec3(1.0, 0.82, 0.55));
  lit = max(lit, vec3(0.035));
  vec3 rgb = texel.rgb * vTint * lit * vLight.z;
  float far = smoothstep(fogFar * 0.55, fogFar, vDistance);
  color = vec4(mix(rgb, fog, far), alpha < 1.0 ? alpha * texel.a + 0.25 : 1.0);
}`

type ChunkBuffers = { solid?: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number }; water?: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number } }

export type Sky = { daylight: number; clear: readonly [number, number, number] }

export class HavenRenderer {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private uniforms: Record<string, WebGLUniformLocation | null>
  private chunks = new Map<number, ChunkBuffers>()
  private dirty = new Set<number>()
  private dynamic: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; size: number }
  private texture: WebGLTexture
  private world: World

  /** Throws when the browser has no WebGL 2. */
  constructor(canvas: HTMLCanvasElement, world: World) {
    this.world = world
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
    if (!gl) throw new Error('no webgl2')
    this.gl = gl
    this.program = link(gl)
    this.uniforms = Object.fromEntries(['view', 'eye', 'time', 'wave', 'atlas', 'daylight', 'fog', 'fogFar', 'alpha'].map(name => [name, gl.getUniformLocation(this.program, name)]))
    const atlas = paintAtlas()
    this.texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(atlas.data.buffer))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const buffer = gl.createBuffer()!
    this.dynamic = { vao: this.vao(buffer), buffer, size: 0 }
    for (let cz = 0; cz < D / CHUNK; cz++) for (let cx = 0; cx < W / CHUNK; cx++) this.dirty.add(cx + cz * 64)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
  }

  private vao(buffer: WebGLBuffer) {
    const gl = this.gl
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    let offset = 0
    for (const [name, size] of [['position', 3], ['uv', 2], ['light', 3], ['tint', 3]] as const) {
      const at = gl.getAttribLocation(this.program, name)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, offset * 4)
      offset += size
    }
    gl.bindVertexArray(null)
    return vao
  }

  /** The chunks a change at (x, z) touches: the light reaches 15 round it. */
  touched(x: number, z: number, reach = 15) {
    const first = Math.floor(x / CHUNK) + Math.floor(z / CHUNK) * 64
    // The chunk of the block itself first, so the change shows the same frame.
    this.build(first)
    for (let cz = Math.floor((z - reach) / CHUNK); cz <= Math.floor((z + reach) / CHUNK); cz++) {
      for (let cx = Math.floor((x - reach) / CHUNK); cx <= Math.floor((x + reach) / CHUNK); cx++) {
        if (cx < 0 || cz < 0 || cx >= W / CHUNK || cz >= D / CHUNK) continue
        const key = cx + cz * 64
        if (key !== first) this.dirty.add(key)
      }
    }
    // A block at a chunk's edge shows in the one beside it at once too.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = Math.floor((x + dx) / CHUNK)
      const nz = Math.floor((z + dz) / CHUNK)
      const key = nx + nz * 64
      if (key !== first && this.dirty.has(key) && nx >= 0 && nz >= 0 && nx < W / CHUNK && nz < D / CHUNK) {
        this.dirty.delete(key)
        this.build(key)
      }
    }
  }

  /** Chunks still to be built. */
  get pending() {
    return this.dirty.size
  }

  private upload(old: ChunkBuffers['solid'], data: Float32Array) {
    const gl = this.gl
    if (!data.length) {
      if (old) {
        gl.deleteBuffer(old.buffer)
        gl.deleteVertexArray(old.vao)
      }
      return undefined
    }
    const buffer = old?.buffer ?? gl.createBuffer()!
    const vao = old?.vao ?? this.vao(buffer)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    return { vao, buffer, count: data.length / FLOATS }
  }

  private build(key: number) {
    const cx = key % 64
    const cz = Math.floor(key / 64)
    const mesh = meshChunk(this.world, cx, cz)
    const old = this.chunks.get(key) ?? {}
    this.chunks.set(key, { solid: this.upload(old.solid, mesh.solid), water: this.upload(old.water, mesh.water) })
  }

  /** Builds dirty chunks nearest the eye first, for up to [ms] milliseconds. */
  catchUp(eyeX: number, eyeZ: number, ms = 6) {
    if (!this.dirty.size) return
    const start = performance.now()
    const order = [...this.dirty].sort((a, b) => dist(a, eyeX, eyeZ) - dist(b, eyeX, eyeZ))
    for (const key of order) {
      this.dirty.delete(key)
      this.build(key)
      if (performance.now() - start > ms) break
    }
  }

  draw(matrix: Float32Array, eye: readonly [number, number, number], sky: Sky, time: number, moving: Float32Array, fogFar: number) {
    const gl = this.gl
    const canvas = gl.canvas as HTMLCanvasElement
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(sky.clear[0], sky.clear[1], sky.clear[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(this.program)
    const u = this.uniforms
    gl.uniformMatrix4fv(u.view!, false, matrix)
    gl.uniform3f(u.eye!, ...eye)
    gl.uniform1f(u.time!, time)
    gl.uniform1f(u.daylight!, sky.daylight)
    gl.uniform3f(u.fog!, ...sky.clear)
    gl.uniform1f(u.fogFar!, fogFar)
    gl.uniform1i(u.atlas!, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.uniform1f(u.wave!, 0)
    gl.uniform1f(u.alpha!, 1)
    gl.disable(gl.BLEND)
    const visible = [...this.chunks.entries()].filter(([key]) => dist(key, eye[0], eye[2]) < fogFar + CHUNK)
    gl.disable(gl.CULL_FACE)
    for (const [, chunk] of visible) {
      if (!chunk.solid) continue
      gl.bindVertexArray(chunk.solid.vao)
      gl.drawArrays(gl.TRIANGLES, 0, chunk.solid.count)
    }
    if (moving.length) {
      gl.bindVertexArray(this.dynamic.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamic.buffer)
      if (moving.byteLength > this.dynamic.size) {
        this.dynamic.size = Math.max(moving.byteLength, this.dynamic.size * 2)
        gl.bufferData(gl.ARRAY_BUFFER, this.dynamic.size, gl.DYNAMIC_DRAW)
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, moving)
      gl.drawArrays(gl.TRIANGLES, 0, moving.length / FLOATS)
    }
    // Water over everything, see-through, its faces from both sides.
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform1f(u.wave!, 1)
    gl.uniform1f(u.alpha!, 0.55)
    gl.depthMask(false)
    for (const [, chunk] of visible) {
      if (!chunk.water) continue
      gl.bindVertexArray(chunk.water.vao)
      gl.drawArrays(gl.TRIANGLES, 0, chunk.water.count)
    }
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(null)
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

const dist = (key: number, x: number, z: number) => Math.hypot((key % 64) * CHUNK + CHUNK / 2 - x, Math.floor(key / 64) * CHUNK + CHUNK / 2 - z)

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
    return shader
  }
  const program = gl.createProgram()!
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program')
  return program
}

/** Perspective times a view from [eye] turned [yaw] about the upright and [pitch] up or down; column-major. */
export function firstPerson(eye: readonly [number, number, number], yaw: number, pitch: number, aspect: number, fov = 1.25, far = 200): Float32Array {
  const f = 1 / Math.tan(fov / 2)
  const near = 0.08
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
  // Forward, right and up.
  const fx = Math.cos(pitch) * Math.cos(yaw)
  const fy = Math.sin(pitch)
  const fz = Math.cos(pitch) * Math.sin(yaw)
  const rx = -Math.sin(yaw)
  const rz = Math.cos(yaw)
  const ux = -rz * fy
  const uy = rz * fx - rx * fz
  const uz = rx * fy
  const v = [
    rx, ux, -fx, 0,
    0, uy, -fy, 0,
    rz, uz, -fz, 0,
    -(rx * eye[0] + rz * eye[2]), -(ux * eye[0] + uy * eye[1] + uz * eye[2]), fx * eye[0] + fy * eye[1] + fz * eye[2], 1,
  ]
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0
    for (let k = 0; k < 4; k++) sum += p[k * 4 + r]! * v[c * 4 + k]!
    out[c * 4 + r] = sum
  }
  return out
}
