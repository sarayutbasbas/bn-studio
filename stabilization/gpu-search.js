// Large-motion recovery: score 25 x 25 candidate offsets independently.
// Integer texels and packed sums preserve the CPU search's tie order.
function createSearch() {
  const gl = new OffscreenCanvas(25,25).getContext("webgl2", {
    antialias:false, depth:false, stencil:false, failIfMajorPerformanceCaveat:true
  });
  if (!gl) throw Error("No worker GPU");
  const program = gl.createProgram();
  function shader(type, text) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, "#version 300 es\n" + text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  shader(gl.VERTEX_SHADER, `
    void main(){
      gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
    }`);
  shader(gl.FRAGMENT_SHADER, `
    precision highp int;
    precision highp float;
    uniform highp usampler2D a,b;
    out vec4 result;
    void main(){
      ivec2 offset=ivec2(gl_FragCoord.xy)-12;
      ivec2 end=textureSize(a,0)-14;
      int sum=0;
      for(int y=14;y<end.y;y+=5)
        for(int x=14;x<end.x;x+=5){
          ivec2 p=ivec2(x,y);
          sum+=min(48,abs(int(texelFetch(a,p,0).r)-int(texelFetch(b,p+offset,0).r)));
        }
      result=vec4(float(sum&255),float((sum>>8)&255),float(sum>>16),255.)/255.;
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error("GPU search unavailable");
  gl.useProgram(program);
  gl.disable(gl.DITHER);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  for (let i=0;i<2;i++) {
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.uniform1i(gl.getUniformLocation(program,i?"b":"a"),i);
  }
  const bytes=new Uint8Array(25*25*4), scores=new Int32Array(625);
  return (a,b,w,h) => {
    for (let i=0;i<2;i++) {
      gl.activeTexture(gl.TEXTURE0+i);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R8UI,w,h,0,gl.RED_INTEGER,gl.UNSIGNED_BYTE,i?b:a);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.readPixels(0,0,25,25,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error("GPU read failed");
    for(let i=0;i<scores.length;i++)
      scores[i]=bytes[i*4]+256*bytes[i*4+1]+65536*bytes[i*4+2];
    return scores;
  };
}

export function gpuSearch() {
  let run, disabled = false;
  return (a,b,w,h,score) => {
    if (disabled || w*h < 48000) return null;
    try {
      run ??= createSearch();
      const scores=run(a,b,w,h);
      if (scores[312] !== score(0,Infinity)) throw Error("Unexpected GPU score");
      return scores;
    } catch {
      disabled=true;
      return null;
    }
  };
}
