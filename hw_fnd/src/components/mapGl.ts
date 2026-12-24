/** 지도 위에 입체를 직접 그리는 층(차·역 기둥)이 같이 쓰는 것 */

const EARTH_M = 40_075_016.686

/** 기준점을 원점으로 한 m 좌표(x 동, y 북, z 위) → 화면. 좌표가 작아야 떨리지 않으므로 64비트로 미리 곱해 둔다 */
export function localMatrix(m: ArrayLike<number>, { lng, lat }: { lng: number; lat: number }): Float32Array {
  const rad = (lat * Math.PI) / 180
  const x = (lng + 180) / 360
  const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2
  const k = 1 / (EARTH_M * Math.cos(rad))
  const out = new Float32Array(16)
  for (let i = 0; i < 4; i++) {
    out[i] = m[i] * k
    out[4 + i] = -m[4 + i] * k
    out[8 + i] = m[8 + i] * k
    out[12 + i] = m[i] * x + m[4 + i] * y + m[12 + i]
  }
  return out
}

/** 셰이더 둘을 묶는다 — 실패하면 null (그 층만 안 보이고 지도는 그대로 쓸 수 있게) */
export function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('입체 그리기 준비 실패', gl.getProgramInfoLog(program))
    return null
  }
  return program
}
