export const vertexSource = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`

export const fragmentSource = `#version 300 es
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
`
