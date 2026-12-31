// WebGL2: shows the road (world.js) and the person (figure.js) through a window in the rain. The shader adds the
// person's shadow and reflection, falling rain, ripples on the wet road, and water drops that run down the glass
// and bend the picture behind them.
import { createFigure } from './figure'
import { link, target } from './gl'
import { BOX } from './world'

const VERTEX = `#version 300 es
in vec2 a; out vec2 uv;
void main() { uv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 color;
uniform sampler2D back, figure;
uniform vec4 box;      // room around the person's feet in figure heights: left, up, width, height
uniform vec3 feet;     // the feet in uv, and the person's height as a part of the picture's height
uniform vec4 lamps[2]; // x and y from the feet in figure heights, power, light reaching the person
uniform float bolt;    // x of the lightning
uniform float time, horizon, flash, scroll, aspect;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 hash3(vec2 p) { return vec3(hash(p), hash(p + 17.3), hash(p + 41.7)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// Rings spreading where rain hits the road
vec2 ripples(vec2 p) {
  vec2 sum = vec2(0);
  for (int k = 0; k < 2; k++) {
    vec2 g = p * (k == 0 ? 1. : 1.7) + float(k) * 9.4;
    vec2 id = floor(g), f = fract(g) - .5;
    float t = fract(time * 1.3 + hash(id));
    vec3 h = hash3(id + floor(time * 1.3 + hash(id)));
    vec2 d = f - (h.xy - .5) * .4;
    float r = length(d), e = r - t * .42;
    sum += normalize(d + 1e-4) * sin(e * 60.) * exp(-abs(e) * 22.) * (1. - t) * step(.35, h.z);
  }
  return sum;
}

vec4 person(vec2 f, float lod) { // f: from the feet, in figure heights, y up
  vec2 t = vec2(f.x + box.x, box.y - f.y) / box.zw;
  if (t.x < 0. || t.x > 1. || t.y < 0. || t.y > 1.) return vec4(0);
  return textureLod(figure, vec2(t.x, 1. - t.y), lod);
}
vec2 fromFeet(vec2 p) { return vec2((p.x - feet.x) * aspect, feet.y - p.y) / feet.z; }

// The shadow a light behind the person throws towards us, softer further from the feet
float shadow(vec2 f, float light) {
  float up = -f.y / .30;
  return person(vec2(f.x + up * light * .62, up), 2. + up * 2.6).a;
}

vec3 scene(vec2 p, float blur) {
  vec2 q = clamp(p, 0., 1.);
  float lod = blur, wet = 0.;
  if (p.y > horizon) {
    float d = (p.y - horizon) / (1. - horizon);
    vec2 g = vec2((p.x * aspect + scroll) , (p.y - horizon) * 3.2);
    float puddle = smoothstep(.42, .62, noise(g * vec2(2.4, 5.)) * .7 + noise(g * vec2(7., 15.)) * .3);
    vec2 r = ripples(g * vec2(13., 13.)) * (.35 + d);
    float rough = noise(g * vec2(60., 190.)) - .5;
    q += vec2(r.x * .006 + rough * mix(.012, .002, puddle), r.y * .012 + rough * mix(.05, .008, puddle)) * (.4 + d);
    q.y = max(q.y, horizon + .002);
    lod += mix(2.4, .6, puddle);
    wet = mix(.62, 1.12, puddle) * (.88 + .24 * noise(g * vec2(420., 900.)));
    wet += dot(r, vec2(.5, -.6)) * .35;
  }
  vec3 c = textureLod(back, q, lod).rgb;
  vec2 f = fromFeet(p);
  if (wet > 0.) {
    c *= wet;
    if (f.y < 0.02) {
      vec2 g = fromFeet(q);
      vec4 m = person(vec2(g.x, max(-g.y, 0.) / .86), lod + .6);
      c = mix(c, c * (1. - m.a * .8) + m.rgb * .55, smoothstep(.02, -.01, f.y));
      for (int i = 0; i < 2; i++) c *= 1. - .8 * min(1., lamps[i].w * 1.15) * shadow(f, lamps[i].x);
      c *= 1. - .6 * flash * shadow(f, bolt);
    }
    float under = exp(-dot(f * vec2(4.2, 30.), f * vec2(4.2, 30.))); // where the shoes meet the road
    c *= 1. - under * .55;
  }
  vec4 w = person(f, blur);
  return c * (1. - w.a) + w.rgb;
}

float rain(vec2 p, float size, float speed, float slant) {
  p.x += p.y * slant;
  vec2 g = vec2(p.x * size, p.y * size * .05);
  float col = floor(g.x);
  g.y -= time * speed * (.85 + .3 * hash(vec2(col, 3.))) + hash(vec2(col, 7.)) * 40.;
  vec3 h = hash3(vec2(col, floor(g.y)));
  vec2 f = fract(g);
  float x = abs(f.x - .25 - h.x * .5);
  return smoothstep(.07, .0, x) * smoothstep(0., .5, f.y) * smoothstep(.75 , .5, f.y) * step(.45, h.y) * (.4 + .6 * h.z);
}

// Height of the water on the glass: beads that run down, stop and go, leaving a trail of small ones
float running(vec2 p, float size, float speed) {
  p.y -= time * .012;
  vec2 g = p * vec2(size, size * .28);
  vec2 id = floor(g);
  g.y += hash(vec2(id.x, 5.)); id = floor(g);
  vec3 h = hash3(id);
  if (h.z < .22) return 0.;
  vec2 f = fract(g); f.x -= .5;
  float t = fract(time * speed * (.6 + h.y * .8) + h.x);
  float y = .06 + .86 * (t + sin(t * 31.4) * .022 + sin(t * 12.56) * .03);
  float bend = (h.x - .5) * .5;
  float path = bend + sin(f.y * 9. + h.y * 6.28) * .05 + sin(f.y * 23.) * .018;
  float px = bend + sin(y * 9. + h.y * 6.28) * .05 + sin(y * 23.) * .018;
  vec2 d = vec2(f.x - px, (f.y - y) * 3.57);
  d.y *= d.y < 0. ? .62 : 1.; // tail above, round below
  float r = .10 + .07 * h.y;
  float life = smoothstep(0., .05, t) * smoothstep(1., .93, t);
  float bead = smoothstep(r, r * .1, length(d)) * life;
  float above = step(f.y, y) * smoothstep(y - .62, y, f.y) * life;
  float trail = smoothstep(r * .55, 0., abs(f.x - path)) * above * .24;
  float n = f.y * 13.; float cell = floor(n);
  vec2 s = vec2(f.x - path - (hash(vec2(cell, h.x)) - .5) * .06, (fract(n) - .5) * .28);
  float left = smoothstep(r * .5 * hash(vec2(cell, h.y)), 0., length(s)) * above * .7;
  return max(bead, max(trail, left));
}
float still(vec2 p, float size) {
  vec2 g = p * size, id = floor(g); vec3 h = hash3(id);
  vec2 d = fract(g) - .5 - (h.xy - .5) * .6;
  float age = fract(time * .05 + h.z);
  return smoothstep(.05 + .2 * h.x * h.z, 0., length(d)) * smoothstep(0., .04, age) * smoothstep(1., .5, age) * step(.45, h.y);
}
float water(vec2 p) {
  return running(p, 5.5, .075) + running(p + 3.7, 10., .11) * .85 + still(p, 20.) * .55;
}

void main() {
  vec2 p = vec2(uv.x * aspect, uv.y);
  float h = water(p);
  vec2 slope = vec2(dFdx(h), -dFdy(h)) * .0016 / abs(dFdy(uv.y)); // from the neighbouring pixels: water() is the slowest part
  float drop = smoothstep(.03, .3, h);
  vec2 bend = slope * .11;
  bend *= min(1., .03 / (length(bend) + 1e-5));
  vec2 mid = uv - .5;
  float mist = smoothstep(.25, .75, length(mid * vec2(.9, 1.))) * 1.6;
  vec3 c = scene(uv + vec2(bend.x / aspect, bend.y), mix(mist, .4, drop));

  float lit = .10 + flash * .55;
  for (int i = 0; i < 2; i++) {
    vec2 d = (fromFeet(uv) - lamps[i].xy) * vec2(1., .8);
    lit += lamps[i].z * .62 * exp(-dot(d, d) * 1.5);
  }
  float fall = rain(p, 95., 2.6, .10) * .5 + rain(p + 4.1, 60., 2.3, .12) * .75 + rain(p + 8.7, 26., 1.9, .15) * .8;
  c += fall * lit * mix(vec3(.95, .82, .66), vec3(.75, .86, 1.), clamp(flash + .25, 0., 1.)) * (1. - drop * .8);

  // Each drop is dark at the top and catches light at the bottom, like a tiny lens
  c *= 1. - drop * clamp(slope.y * 2.2, -.1, .35);
  c += drop * pow(clamp(-slope.y * 2.2 - slope.x * 1.2, 0., 1.), 2.) * (vec3(.42, .47, .50) + flash * .4);

  c *= 1. + flash * .16;
  c *= 1. - smoothstep(.35, .95, length(mid)) * .55;
  c += (hash(gl_FragCoord.xy * .713 + fract(time) * 61.) - .5) * .018;
  color = vec4(pow(max(c, 0.), vec3(.94)), 1.);
}`

/** Gives draw(world, quality), or null when the browser has no WebGL2. */
export async function createGlass(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  const [glass, drawFigure] = await Promise.all([link(gl, VERTEX, FRAGMENT), createFigure(gl, VERTEX)])
  if (!glass || !drawFigure) return null
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const back = target(gl)
  const figure = target(gl)
  const { at } = glass

  return (world, quality) => {
    if (gl.isContextLost()) return
    const { flash, scroll, lamps, bolt } = world.state
    drawFigure(figure, world, quality)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(glass.program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, back.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, world.back)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, figure.texture)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.uniform1i(at.back, 0)
    gl.uniform1i(at.figure, 1)
    gl.uniform4f(at.box, BOX.left, BOX.up, BOX.left + BOX.right, BOX.up + BOX.down)
    gl.uniform3f(at.feet, world.personX / world.w, world.feet / world.h, world.size / world.h)
    gl.uniform4fv(at.lamps, [0, 1].flatMap((i) => (lamps[i] ? [lamps[i].x, lamps[i].y, lamps[i].power, lamps[i].near] : [0, 0, 0, 0])))
    gl.uniform1f(at.bolt, bolt)
    gl.uniform1f(at.time, world.time)
    gl.uniform1f(at.horizon, world.curb / world.h)
    gl.uniform1f(at.flash, flash)
    gl.uniform1f(at.scroll, scroll)
    gl.uniform1f(at.aspect, canvas.width / canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
