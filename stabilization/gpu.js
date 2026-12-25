// Inverse of paint(): map each output pixel back to the decoded frame.
// Texture clamping extends edge pixels without a second rendering pass.
export function gpuRenderer(canvas, preserveDrawingBuffer, preview = false, shared = null, reuseFrame = true, grades = [], lut = null) {
  const gl = shared ?? canvas.getContext("webgl2", {
    alpha: false, antialias: false, depth: false, stencil: false,
    failIfMajorPerformanceCaveat: true, preserveDrawingBuffer,
  });
  if (!gl) return null;
  const texture = gl.createTexture();
  const dispose = () => {
    if (!shared) gl.getExtension("WEBGL_lose_context")?.loseContext();
    else {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    }
  };
  const program = gl.createProgram();
  function attach(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, "#version 300 es\n" + code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, `
    out vec2 pos;
    void main() {
      vec2 v = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
      gl_Position = vec4(v * 2.0 - 1.0, 0, 1);
      pos = vec2(v.x - 0.5, ${shared ? "v.y - 0.5" : "0.5 - v.y"});
    }`);
  attach(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform sampler2D image;
    ${lut ? 'uniform highp sampler3D look;' : ''}
    ${grades.length ? 'uniform vec4 corrections[' + grades.length + '];' : ''}
    uniform vec4 pose, lens;
    uniform int turn;
    uniform bool fillEdge;
    uniform vec2 divider;
    in vec2 pos;
    out vec4 color;
    void main() {
      vec2 p = pos / pose.z - pose.xy;
      p.x *= lens.x;
      p = mat2(lens.y, -lens.z, lens.z, lens.y) * p;
      p.x = p.x / lens.x - pose.w * p.y;
      // Compare in display space, before mapping both halves to coded pixels.
      if (divider.x >= 0. && pos.x + pos.y * divider.y < divider.x - .5) p = pos;
      if (lens.w > 0.0) p.x = -p.x;
      if (turn == 1) p = vec2(p.y, -p.x);
      if (turn == 2) p = -p;
      if (turn == 3) p = vec2(-p.y, p.x);
      color = !fillEdge && max(abs(p.x), abs(p.y)) > 0.5
        ? vec4(9.,9.,11.,255.)/255. : texture(image, p + 0.5);
      // Preserve the 8-bit boundaries between basic grade nodes.
      ${lut ? 'color.rgb=texture(look,(round(color.rgb*255.)*(63./255.)+.5)/64.).rgb;' : ''}
      ${grades.map((_,i)=>`
        vec4 g${i}=corrections[${i}];
        color.rgb=round(clamp(color.rgb,0.,1.)*255.)/255.;
        color.rgb*=exp2(g${i}.x*.55);
        color.rgb=(color.rgb-.45)*(1.+g${i}.y*.009)+.45;
        color.rgb+=vec3(g${i}.z+.4*g${i}.w,-g${i}.w,-g${i}.z+.4*g${i}.w)*.002;
      `).join("")}
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  const uniform = name => gl.getUniformLocation(program, name);
  if (grades.length) gl.uniform4fv(uniform("corrections[0]"), new Float32Array(grades.flat()));
  if (lut) {
    const target=gl.TEXTURE_3D;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(target, gl.createTexture());
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(target,k,gl.CLAMP_TO_EDGE);
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texImage3D(target,0,gl.RGBA8,64,64,64,0,gl.RGBA,gl.UNSIGNED_BYTE,lut);
    gl.uniform1i(uniform("look"),1);
    gl.activeTexture(gl.TEXTURE0);
    if(gl.getError()!==gl.NO_ERROR){dispose();return null;}
  }
  const divider = uniform("divider");
  const pose = uniform("pose"), lens = uniform("lens"), turn = uniform("turn"), edge = uniform("fillEdge");
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  let width = 0, height = 0, uploaded, draws = 0;
  return {
    dispose,
    draw(frame, [, x, y, a, shear, zoom], fill, split = -1) {
      if (shared) {
        gl.useProgram(program);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      }
      // Posters and timeline canvases are already display-oriented.
      // Decoded samples are immutable. Slider changes only need new uniforms.
      // Video elements and scrub canvases can mutate without changing identity.
      if (frame !== uploaded) {
        const src = frame.toCanvasImageSource?.() ?? frame;
        const w = frame.codedWidth ?? frame.videoWidth ?? frame.width;
        const h = frame.codedHeight ?? frame.videoHeight ?? frame.height;
        if (width !== w || height !== h) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
          width = w;
          height = h;
        } else {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
        }
        uploaded = reuseFrame && !shared && frame.toCanvasImageSource ? frame : null;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4f(pose, x, y, zoom, shear);
      gl.uniform4f(lens, canvas.width / canvas.height, Math.cos(a), Math.sin(a), +!!frame.flip);
      gl.uniform1i(turn, (frame.rotation ?? 0) / 90);
      gl.uniform2f(divider, split, Math.tan(22 * Math.PI / 180) * canvas.height / canvas.width);
      gl.uniform1i(edge, +!!fill);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Avoid synchronizing the CPU and GPU for every draw. Check first
      // upload and periodically during playback. Export still checks each frame.
      if (gl.isContextLost() || ((!preview || draws++ % 60 === 0) && gl.getError() !== gl.NO_ERROR)) throw Error("GPU unavailable");
    },
  };
}
