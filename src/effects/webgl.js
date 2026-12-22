import { blendModes, clamp } from './settings.js'
import { vertexSource, fragmentSource } from './shaders.js'

function createProgram(gl) {
  const program = gl.createProgram()
  const shaders = []
  try {
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertexSource],
      [gl.FRAGMENT_SHADER, fragmentSource],
    ]) {
      const shader = gl.createShader(type)
      shaders.push(shader)
      gl.shaderSource(shader, code)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader))
      }
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program))
    }
    return program
  } catch (error) {
    gl.deleteProgram(program)
    throw error
  } finally {
    for (const shader of shaders) gl.deleteShader(shader)
  }
}

function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
  })
  if (!gl) return null

  const program = createProgram(gl)
  const uniforms = Object.fromEntries(
    [
      'layer',
      'beneath',
      'size',
      'light',
      'relief',
      'textureStyle',
      'scale',
      'opacity',
      'preset',
      'stage',
      'blend',
      'plate',
      'cel',
    ].map((name) => [name, gl.getUniformLocation(program, name)]),
  )
  const texture = gl.createTexture()
  const targets = []
  const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  let allocatedWidth = 0
  let allocatedHeight = 0

  function bindTexture(unit, tex) {
    gl.activeTexture(unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
  }

  function setTextureParameters() {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  function resize(width, height) {
    if (width === allocatedWidth && height === allocatedHeight) return
    for (const { frame, tex } of targets) {
      gl.deleteFramebuffer(frame)
      gl.deleteTexture(tex)
    }
    targets.length = 0
    allocatedWidth = 0
    allocatedHeight = 0
    canvas.width = width
    canvas.height = height
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) {
      throw new Error('The WebGL drawing buffer could not be resized.')
    }
    gl.viewport(0, 0, width, height)
    bindTexture(gl.TEXTURE0, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

    for (let i = 0; i < 2; i++) {
      const frame = gl.createFramebuffer()
      const tex = gl.createTexture()
      targets.push({ frame, tex })
      bindTexture(gl.TEXTURE1, tex)
      setTextureParameters()
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('The WebGL framebuffer is incomplete.')
      }
    }
    allocatedWidth = width
    allocatedHeight = height
  }

  // The composite and the back buffer use premultiplied color throughout.
  gl.useProgram(program)
  gl.disable(gl.DITHER)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.uniform1i(uniforms.layer, 0)
  gl.uniform1i(uniforms.beneath, 1)
  bindTexture(gl.TEXTURE0, texture)
  setTextureParameters()

  return {
    canvas,
    render(layers, style, scale, width, height, output) {
      if (gl.isContextLost() || width > limit || height > limit) return false
      resize(width, height)
      gl.uniform2f(uniforms.size, width, height)
      gl.uniform2f(uniforms.light, style.x, -style.y)
      gl.uniform3f(uniforms.relief, style.shade, style.softness, style.highlight)
      gl.uniform3f(uniforms.textureStyle, style.grain, style.depth, style.offset)
      gl.uniform1f(uniforms.scale, scale)
      gl.uniform1i(uniforms.preset, style.preset)
      gl.uniform1i(uniforms.cel, Number(style.cel))
      gl.clearColor(0, 0, 0, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].frame)
      gl.clear(gl.COLOR_BUFFER_BIT)
      let previous = 0

      for (const [index, entry] of layers.entries()) {
        const opacity = clamp(entry.opacity, 1)
        if (!entry.canvas || !opacity) continue
        const next = 1 - previous
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[next].frame)
        bindTexture(gl.TEXTURE1, targets[previous].tex)
        bindTexture(gl.TEXTURE0, texture)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, entry.canvas)
        const background = entry.background ?? index === 0
        gl.uniform1i(uniforms.stage, background ? 0 : 1)
        gl.uniform1i(uniforms.blend, Math.max(0, blendModes.indexOf(entry.blend)))
        gl.uniform1f(uniforms.opacity, opacity)
        gl.uniform1f(uniforms.plate, index)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        previous = next
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      bindTexture(gl.TEXTURE1, targets[previous].tex)
      gl.uniform1i(uniforms.stage, 2)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (gl.isContextLost()) return false
      output.clearRect(0, 0, width, height)
      output.drawImage(canvas, 0, 0)
      return true
    },
  }
}

let gpuCanvas
let renderer

export function drawWithWebGL(layers, settings, resolution, width, height, output) {
  if (renderer === undefined) {
    if (!gpuCanvas) {
      gpuCanvas = document.createElement('canvas')
      gpuCanvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault()
        renderer = null
      })
      gpuCanvas.addEventListener('webglcontextrestored', () => {
        renderer = undefined
      })
    }
    try {
      renderer = createRenderer(gpuCanvas)
    } catch (error) {
      console.warn('Drawing effects are using the 2D renderer.', error)
      renderer = null
    }
  }
  try {
    return renderer?.render(layers, settings, resolution, width, height, output) ?? false
  } catch (error) {
    console.warn('Drawing effects are using the 2D renderer.', error)
    renderer = null
    return false
  }
}
