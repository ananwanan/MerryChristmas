export function detectCapabilities(gl: WebGL2RenderingContext) {
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const colorFloat = !!gl.getExtension('EXT_color_buffer_float');
  const colorHalfFloat = !!gl.getExtension('EXT_color_buffer_half_float');
  const hdr = probeHalfFloat(gl);
  const hdrSamples: number[] = hdr
    ? Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES))
    : [];
  const maxSamples = Number(gl.getParameter(gl.MAX_SAMPLES));
  return {
    webgl2: true,
    gpu: debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : 'N/A',
    maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    maxRenderbufferSize: Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)),
    maxVertexAttribs: Number(gl.getParameter(gl.MAX_VERTEX_ATTRIBS)),
    maxSamples, hdr, hdrSamples: hdrSamples.filter((n) =>
      n <= maxSamples && probeHalfFloat(gl, n)),
    extensions: {
      colorFloat, colorHalfFloat,
      timerQuery: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    },
  };
}

function probeHalfFloat(gl: WebGL2RenderingContext, samples = 0) {
  const fb = gl.createFramebuffer();
  const texture = gl.createTexture();
  const color = samples ? gl.createRenderbuffer() : null;
  const depth = gl.createRenderbuffer();
  try {
    if (!fb || !texture || !depth || (samples && !color)) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    if (samples) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, 4, 4);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 4, 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, 4, 4);
    else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 4, 4);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(texture);
    gl.deleteRenderbuffer(color);
    gl.deleteRenderbuffer(depth);
  }
}

export type RendererCapabilities = ReturnType<typeof detectCapabilities>;
