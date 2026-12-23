var e={none:0,paper:1,riso:2,cut:3},t=[`source-over`,`multiply`,`overlay`,`screen`,`darken`,`lighten`,`color-dodge`,`color-burn`,`hard-light`,`soft-light`,`difference`,`exclusion`,`hue`,`saturation`,`color`,`luminosity`,`lighter`],n=(e,t=0)=>Math.min(1,Math.max(0,Number.isFinite(e)?e:t));function r(t){let r=(Number.isFinite(t.angle)?t.angle:315)*Math.PI/180;return{preset:Object.hasOwn(e,t.preset)?e[t.preset]:e.none,x:Math.cos(r),y:Math.sin(r),grain:n(t.grain),depth:n(t.depth),offset:n(t.offset),shade:n(t.shade),softness:n(t.softness,.5),highlight:n(t.highlight),cel:!!t.cel}}var i,a,o=new Map,s=new WeakMap;function c(){return document.createElement(`canvas`)}function l(e,t,n){return e.width!==t&&(e.width=t),e.height!==n&&(e.height=n),e.getContext(`2d`)}function u(e){if(o.has(e))return o.get(e);let t=c();t.width=128,t.height=128;let n=t.getContext(`2d`),r=n.createImageData(t.width,t.height),i=103711;for(let n=0;n<t.height;n++)for(let a=0;a<t.width;a++){i=Math.imul(i,1664525)+0x3c6ef35f>>>0;let o=i/4294967296,s=(n*t.width+a)*4;if(e===`ink`){let e=a%4==0&&(n+(a>>2))%4==0;r.data[s+3]=o>.92?245:e?83:0}else{let e=.17*Math.sin(a*Math.PI/8+Math.sin(n*Math.PI/16)),t=o-.5+e;r.data[s]=t>0?255:66,r.data[s+1]=t>0?250:55,r.data[s+2]=t>0?239:46,r.data[s+3]=Math.abs(t)*56}}return n.putImageData(r,0,0),o.set(e,t),t}function d(e,t,n,r,i){if(!r)return;let a=s.get(e);a||(a=new Map,s.set(e,a));let o=a.get(t);o||(o=e.createPattern(u(t),`repeat`),a.set(t,o)),o&&(o.setTransform(new DOMMatrix([n,0,0,n,0,0])),e.save(),e.globalCompositeOperation=i,e.globalAlpha=r,e.fillStyle=o,e.fillRect(0,0,e.canvas.width,e.canvas.height),e.restore())}function f(e,t,n,r=0,i=0){let{width:a,height:o}=e.canvas;e.clearRect(0,0,a,o),e.drawImage(t,r,i),e.globalCompositeOperation=`source-in`,e.fillStyle=n,e.fillRect(0,0,a,o),e.globalCompositeOperation=`source-over`}function p(e,t,n,r,i,a,o,s){i&&(f(t,n,r),t.globalCompositeOperation=`destination-out`,s>0&&(t.filter=`blur(${s}px)`),t.drawImage(n,a,o),t.filter=`none`,t.globalCompositeOperation=`source-over`,e.save(),e.globalAlpha=i,e.globalCompositeOperation=`source-atop`,e.drawImage(t.canvas,0,0),e.restore())}function m(r,o,s,u,m){let{width:h,height:g}=u.canvas,_,v;u.clearRect(0,0,h,g),u.save(),m&&r.some((e,t)=>!(e.background??t===0))&&(i??=c(),a??=c(),_=l(i,h,g),v=l(a,h,g));for(let[i,a]of r.entries()){let r=n(a.opacity,1);if(!a.canvas||!r)continue;let c=a.background??i===0,l=t.includes(a.blend)?a.blend:`source-over`,m=a.canvas;if(!c&&_){if(_.clearRect(0,0,h,g),_.drawImage(m,0,0),o.preset===e.paper){let e=(.6+2*o.depth)*s,t=`#4a352d`;p(_,v,m,t,o.depth*.18,e,0,.28*s),p(_,v,m,t,o.depth*.18,-e,0,.28*s),p(_,v,m,t,o.depth*.18,0,e,.28*s),p(_,v,m,t,o.depth*.18,0,-e,.28*s),d(_,`paper`,s,o.grain,`source-atop`)}if(o.preset===e.riso){if(o.offset>0){let e=(2+o.offset*8)*(i%2?1:-.75)*s,t=i%2?`#bf5063`:`#4c67a3`;f(v,m,t,o.x*e,o.y*e),v.globalCompositeOperation=`destination-out`,v.drawImage(m,0,0),v.globalCompositeOperation=`source-over`,u.globalAlpha=r*o.offset*.29,u.globalCompositeOperation=`source-over`,u.drawImage(v.canvas,0,0)}d(_,`ink`,s,o.grain*.32,`destination-out`)}let t=o.preset===e.cut?o.depth:0;if(t>0){let e=(2+10*o.offset)*t*s;f(v,m,`#30241f`),u.globalAlpha=r*t*.47,u.globalCompositeOperation=`source-over`,u.filter=`blur(${(.7+o.softness*5.5)*t*s}px)`,u.drawImage(v.canvas,-o.x*e,-o.y*e),u.filter=`none`}let n=Math.max(o.shade,t*.23),a=Math.max(o.highlight,t*.23);if(n||a){let e=(1+o.depth*2.8+o.softness*2.2)*s,t=o.cel?0:o.softness*e;p(_,v,m,`#302022`,n*.58,o.x*e,o.y*e,t),p(_,v,m,`#fffbf4`,a*.62,-o.x*e,-o.y*e,t)}m=_.canvas}u.globalAlpha=r,u.globalCompositeOperation=c?`source-over`:l,u.drawImage(m,0,0)}(o.preset===e.paper||o.preset===e.riso)&&d(u,`paper`,s,o.grain*.5,`source-atop`),u.restore()}var h=`#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`,g=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;

uniform sampler2D layer;
uniform sampler2D beneath;
uniform vec2 size;
uniform vec2 light;
uniform vec3 relief;
uniform vec3 textureStyle;
uniform float scale;
uniform float opacity;
uniform int preset;
uniform int stage;
uniform int blend;
uniform float plate;
uniform bool cel;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
    f.y
  ) - 0.5;
}

vec3 unpremultiply(vec4 color) {
  return color.rgb / max(color.a, 0.00001);
}

vec4 over(vec4 front, vec4 back) {
  return front + back * (1.0 - front.a);
}

float luminance(vec3 color) {
  return dot(color, vec3(0.30, 0.59, 0.11));
}

float saturation(vec3 color) {
  return max(max(color.r, color.g), color.b) - min(min(color.r, color.g), color.b);
}

vec3 setLuminance(vec3 color, float L) {
  color += L - luminance(color);
  float lo = min(min(color.r, color.g), color.b);
  float hi = max(max(color.r, color.g), color.b);
  if (lo < 0.0) color = L + (color - L) * L / max(L - lo, 0.00001);
  if (hi > 1.0) color = L + (color - L) * (1.0 - L) / max(hi - L, 0.00001);
  return color;
}

vec3 setSaturation(vec3 color, float s) {
  float lo = min(min(color.r, color.g), color.b);
  return (color - lo) * s / max(saturation(color), 0.00001);
}

vec3 blended(vec3 b, vec3 f) {
  if (blend == 1) return b * f;
  if (blend == 2) return mix(2.0 * b * f, 1.0 - 2.0 * (1.0 - b) * (1.0 - f), step(0.5, b));
  if (blend == 3) return b + f - b * f;
  if (blend == 4) return min(b, f);
  if (blend == 5) return max(b, f);
  if (blend == 6) return mix(min(vec3(1.0), b / max(1.0 - f, 0.00001)), vec3(0.0), equal(b, vec3(0.0)));
  if (blend == 7) return mix(1.0 - min(vec3(1.0), (1.0 - b) / max(f, 0.00001)), vec3(1.0), equal(b, vec3(1.0)));
  if (blend == 8) return mix(2.0 * b * f, 1.0 - 2.0 * (1.0 - b) * (1.0 - f), step(0.5, f));
  if (blend == 9) {
    vec3 curve = mix(((16.0 * b - 12.0) * b + 4.0) * b, sqrt(b), step(0.25, b));
    return b + (2.0 * f - 1.0) * mix(b * (1.0 - b), curve - b, step(0.5, f));
  }
  if (blend == 10) return abs(b - f);
  if (blend == 11) return b + f - 2.0 * b * f;
  if (blend == 12) return setLuminance(setSaturation(f, saturation(b)), luminance(b));
  if (blend == 13) return setLuminance(setSaturation(b, saturation(f)), luminance(b));
  if (blend == 14) return setLuminance(f, luminance(b));
  if (blend == 15) return setLuminance(b, luminance(f));
  return f;
}

vec4 composite(vec4 f, vec4 b) {
  if (blend == 0) return over(f, b);
  if (blend == 16) return min(f + b, 1.0);
  vec3 mixed = blended(unpremultiply(b), unpremultiply(f));
  return vec4(
    f.rgb * (1.0 - b.a) + b.rgb * (1.0 - f.a) + mixed * f.a * b.a,
    f.a + b.a * (1.0 - f.a)
  );
}

float sampleAlpha(vec2 position) {
  return texture(layer, position).a;
}

float bevel(float near, float far, float center) {
  float edge = max(0.0, center - mix(near, far, relief.y * 0.65));
  if (cel) return smoothstep(0.27, 0.42, edge);
  return edge;
}

void main() {
  vec4 back = texture(beneath, uv);
  vec2 p = vec2(uv.x, 1.0 - uv.y) * size / scale;
  vec2 stepSize = scale / size;
  float grain = textureStyle.x;
  float depth = textureStyle.y;
  float offset = textureStyle.z;

  if (stage == 0) {
    pixel = over(texture(layer, uv) * opacity, back);
    return;
  }

  if (stage == 2) {
    float shift = 0.0;
    if (preset == 1 && grain > 0.0) {
      float fibers = noise(vec2(p.x + p.y * 0.4, p.y * 1.75));
      float pits = noise(p * 0.51);
      shift = grain * (fibers * 0.030 + pits * 0.075 + noise(p * 0.17) * 0.040);
    }
    if (preset == 2 && grain > 0.0) {
      shift = grain * (noise(p * 0.83) * 0.050 + noise(p * 0.27) * 0.038);
    }
    vec3 color = clamp(back.rgb + shift * back.a, 0.0, back.a);
    pixel = vec4(color, back.a);
    return;
  }

  vec4 front = texture(layer, uv);
  vec3 color = unpremultiply(front);
  if (preset == 1 && front.a > 0.0) {
    float pulp = noise(p * 0.43);
    float speckle = noise(p * 1.24 + 20.3);
    float pooling = 0.0;
    if (depth > 0.0) {
      vec2 d = stepSize * (0.9 + depth * 2.2);
      float horizontal = min(sampleAlpha(uv + vec2(d.x, 0)), sampleAlpha(uv - vec2(d.x, 0)));
      float vertical = min(sampleAlpha(uv + vec2(0, d.y)), sampleAlpha(uv - vec2(0, d.y)));
      pooling = max(0.0, front.a - min(horizontal, vertical));
    }
    float pigment = mix(0.38, 1.0, 1.0 - luminance(color));
    float stain = grain * (pulp * 0.105 + speckle * 0.046) * pigment;
    color = clamp(color * (1.0 - depth * pooling * (0.18 + pulp * 0.11)) + stain, 0.0, 1.0);
  }

  if (preset == 2) {
    vec2 slip = (light * 0.85 + vec2(0.24, 0.21)) * stepSize;
    slip *= (2.0 + 8.0 * offset) * mix(-0.75, 1.0, mod(plate, 2.0));
    if (offset > 0.0 && front.a < 1.0) {
      vec4 displaced = texture(layer, uv - slip);
      float ghostAlpha = max(0.0, displaced.a - front.a) * offset * 0.30 * opacity;
      vec3 ink = unpremultiply(displaced);
      vec3 ghost = mix(ink, ink.brg, 0.32);
      back = over(vec4(ghost * ghostAlpha, ghostAlpha), back);
    }
    if (grain > 0.0 && front.a > 0.0) {
      vec2 grid = mat2(0.93, -0.37, 0.37, 0.93) * p / 4.1;
      float dotMask = 1.0 - smoothstep(0.17, 0.34, length(fract(grid) - 0.5));
      float paperHoles = smoothstep(0.78, 0.98, hash(floor(p * 0.94) + plate));
      float unevenInk = noise(p * 0.39 + plate * 11.0);
      front.a *= 1.0 - grain * (paperHoles * 0.31 + (1.0 - dotMask) * 0.070);
      color = clamp(color - grain * dotMask * 0.044 + unevenInk * grain * 0.075, 0.0, 1.0);
    }
  }

  if (preset == 3 && depth > 0.0 && front.a < 1.0) {
    vec2 shifted = uv + light * stepSize * ((2.0 + 10.0 * offset) * depth);
    vec2 spread = stepSize * (0.7 + 5.5 * relief.y) * depth;
    float shadow = sampleAlpha(shifted) * 0.28;
    shadow += (sampleAlpha(shifted + vec2(spread.x, 0)) + sampleAlpha(shifted - vec2(spread.x, 0))) * 0.14;
    shadow += (sampleAlpha(shifted + vec2(0, spread.y)) + sampleAlpha(shifted - vec2(0, spread.y))) * 0.14;
    shadow += (sampleAlpha(shifted + spread) + sampleAlpha(shifted - spread)) * 0.08;
    float shadowAlpha = shadow * depth * opacity * 0.47;
    back = over(vec4(vec3(0.19, 0.14, 0.12) * shadowAlpha, shadowAlpha), back);
  }

  float shade = relief.x;
  float highlight = relief.z;
  if (preset == 3) {
    shade = max(shade, depth * 0.23);
    highlight = max(highlight, depth * 0.23);
  }
  if (front.a > 0.0 && max(shade, highlight) > 0.0) {
    vec2 direction = light * stepSize * (1.0 + 2.8 * depth + 2.2 * relief.y);
    float dark = bevel(sampleAlpha(uv - direction), sampleAlpha(uv - direction * 2.8), front.a);
    float bright = bevel(sampleAlpha(uv + direction), sampleAlpha(uv + direction * 2.8), front.a);
    color *= 1.0 - dark * shade * 0.58;
    color = mix(color, vec3(1.0, 0.985, 0.955), bright * highlight * 0.62);
  }

  front.a *= opacity;
  front.rgb = color * front.a;
  pixel = composite(front, back);
}
`;function _(e){let t=e.createProgram(),n=[];try{for(let[r,i]of[[e.VERTEX_SHADER,h],[e.FRAGMENT_SHADER,g]]){let a=e.createShader(r);if(n.push(a),e.shaderSource(a,i),e.compileShader(a),!e.getShaderParameter(a,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(a));e.attachShader(t,a)}if(e.linkProgram(t),!e.getProgramParameter(t,e.LINK_STATUS))throw Error(e.getProgramInfoLog(t));return t}catch(n){throw e.deleteProgram(t),n}finally{for(let t of n)e.deleteShader(t)}}function v(e){let r=e.getContext(`webgl2`,{alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0});if(!r)return null;let i=_(r),a=Object.fromEntries([`layer`,`beneath`,`size`,`light`,`relief`,`textureStyle`,`scale`,`opacity`,`preset`,`stage`,`blend`,`plate`,`cel`].map(e=>[e,r.getUniformLocation(i,e)])),o=r.createTexture(),s=[],c=Math.min(r.getParameter(r.MAX_TEXTURE_SIZE),r.getParameter(r.MAX_RENDERBUFFER_SIZE)),l=0,u=0;function d(e,t){r.activeTexture(e),r.bindTexture(r.TEXTURE_2D,t)}function f(){r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.LINEAR),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MAG_FILTER,r.LINEAR),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_S,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_T,r.CLAMP_TO_EDGE)}function p(t,n){if(t!==l||n!==u){for(let{frame:e,tex:t}of s)r.deleteFramebuffer(e),r.deleteTexture(t);if(s.length=0,l=0,u=0,e.width=t,e.height=n,r.drawingBufferWidth!==t||r.drawingBufferHeight!==n)throw Error(`The WebGL drawing buffer could not be resized.`);r.viewport(0,0,t,n),d(r.TEXTURE0,o),r.texImage2D(r.TEXTURE_2D,0,r.RGBA8,t,n,0,r.RGBA,r.UNSIGNED_BYTE,null);for(let e=0;e<2;e++){let e=r.createFramebuffer(),i=r.createTexture();if(s.push({frame:e,tex:i}),d(r.TEXTURE1,i),f(),r.texImage2D(r.TEXTURE_2D,0,r.RGBA8,t,n,0,r.RGBA,r.UNSIGNED_BYTE,null),r.bindFramebuffer(r.FRAMEBUFFER,e),r.framebufferTexture2D(r.FRAMEBUFFER,r.COLOR_ATTACHMENT0,r.TEXTURE_2D,i,0),r.checkFramebufferStatus(r.FRAMEBUFFER)!==r.FRAMEBUFFER_COMPLETE)throw Error(`The WebGL framebuffer is incomplete.`)}l=t,u=n}}return r.useProgram(i),r.disable(r.DITHER),r.pixelStorei(r.UNPACK_FLIP_Y_WEBGL,!0),r.pixelStorei(r.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),r.uniform1i(a.layer,0),r.uniform1i(a.beneath,1),d(r.TEXTURE0,o),f(),{canvas:e,render(i,l,u,f,m,h){if(r.isContextLost()||f>c||m>c)return!1;p(f,m),r.uniform2f(a.size,f,m),r.uniform2f(a.light,l.x,-l.y),r.uniform3f(a.relief,l.shade,l.softness,l.highlight),r.uniform3f(a.textureStyle,l.grain,l.depth,l.offset),r.uniform1f(a.scale,u),r.uniform1i(a.preset,l.preset),r.uniform1i(a.cel,Number(l.cel)),r.clearColor(0,0,0,0),r.bindFramebuffer(r.FRAMEBUFFER,s[0].frame),r.clear(r.COLOR_BUFFER_BIT);let g=0;for(let[e,c]of i.entries()){let i=n(c.opacity,1);if(!c.canvas||!i)continue;let l=1-g;r.bindFramebuffer(r.FRAMEBUFFER,s[l].frame),d(r.TEXTURE1,s[g].tex),d(r.TEXTURE0,o),r.texSubImage2D(r.TEXTURE_2D,0,0,0,r.RGBA,r.UNSIGNED_BYTE,c.canvas);let u=c.background??e===0;r.uniform1i(a.stage,+!u),r.uniform1i(a.blend,Math.max(0,t.indexOf(c.blend))),r.uniform1f(a.opacity,i),r.uniform1f(a.plate,e),r.drawArrays(r.TRIANGLES,0,3),g=l}return r.bindFramebuffer(r.FRAMEBUFFER,null),d(r.TEXTURE1,s[g].tex),r.uniform1i(a.stage,2),r.drawArrays(r.TRIANGLES,0,3),!r.isContextLost()&&(h.clearRect(0,0,f,m),h.drawImage(e,0,0),!0)}}}var y,b;function x(e,t,n,r,i,a){if(b===void 0){y||((y=document.createElement(`canvas`)).addEventListener(`webglcontextlost`,e=>{e.preventDefault(),b=null}),y.addEventListener(`webglcontextrestored`,()=>{b=void 0}));try{b=v(y)}catch(e){console.warn(`Drawing effects are using the 2D renderer.`,e),b=null}}try{return b?.render(e,t,n,r,i,a)??!1}catch(e){return console.warn(`Drawing effects are using the 2D renderer.`,e),b=null,!1}}var S=new Map;function C(e,t){let n=`${e}x${t}`,r=S.get(n);return r?S.delete(n):(r=document.createElement(`canvas`),r.width=e,r.height=t),S.set(n,r),S.size>2&&S.delete(S.keys().next().value),r}function w(t,n={},i=1){let a=t.find(e=>e.canvas)?.canvas,o=a?.width||1,s=a?.height||1,c=C(o,s),l=c.getContext(`2d`),u=r(n),d=Number.isFinite(i)&&i>0?i:1,f=u.shade>0||u.highlight>0||u.preset===e.paper&&(u.grain>0||u.depth>0)||u.preset===e.riso&&(u.grain>0||u.offset>0)||u.preset===e.cut&&u.depth>0;return f&&x(t,u,d,o,s,l)||m(t,u,d,l,f),c}export{w as t};