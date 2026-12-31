// The few WebGL2 helpers the rain scene needs.

/** Compiles a program and finds its uniforms; null if the graphics driver refuses it. The page stays usable meanwhile. */
export async function link(gl, vertex, fragment) {
  const background = gl.getExtension('KHR_parallel_shader_compile')
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'a')
  gl.linkProgram(program)
  // Asking for the result too early would freeze the page until the driver is done
  while (background && !gl.isContextLost() && !gl.getProgramParameter(program, background.COMPLETION_STATUS_KHR)) {
    await new Promise((resolve) => { setTimeout(resolve, 40) })
  }
  if (gl.isContextLost()) return null // they left the page meanwhile
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Rain scene:', gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)))
    return null
  }
  const at = {}
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i)
    at[name.replace('[0]', '')] = gl.getUniformLocation(program, name)
  }
  return { program, at }
}

/** A texture with mipmaps (blurred copies), and a framebuffer to draw into it. */
export function target(gl) {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return { texture, framebuffer: gl.createFramebuffer(), width: 0, height: 0 }
}
