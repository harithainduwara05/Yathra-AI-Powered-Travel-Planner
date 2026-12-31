// The person as a real 3D shape, lit by the street lamps and the lightning. The body is described by distances
// (how far is this point from the coat, the knee, the umbrella…) and the shader walks along each ray until it hits.
import { link } from './gl'
import { CAMERA, UMBRELLA } from './walker'
import { BOX } from './world'

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; out vec4 color;
uniform vec3 J[19];    // joints, in the order of pose() in walker.js
uniform vec4 body;     // lean, head turn, head nod, umbrella tilt
uniform vec4 frame;    // left, up, width, height of the picture in figure heights
uniform vec3 camera;   // yaw, distance, eye height
uniform vec4 lamps[2]; // position (x across the picture, y up, z away from us), strength
uniform vec2 flash;    // strength, side
uniform float pixel;
uniform int zero; // always 0. Loops that start here are not unrolled, which would take Windows drivers half a minute

float hash(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
mat2 turn(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float limb(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.);
  return length(q - d * h) - mix(r1, r2, h);
}
float egg(vec3 p, vec3 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.) / b; }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }

vec3 spine(vec3 p) { p -= J[10]; p.xy = turn(body.x) * p.xy; return p; }
vec3 headSpace(vec3 p) { p -= J[18]; p.xz = turn(-body.y) * p.xz; p.xy = turn(-body.z) * p.xy; return p; }
vec3 umbrellaSpace(vec3 p) { p -= J[14]; p.xy = turn(body.w) * p.xy; return p; }

float leg(vec3 p, int i) {
  vec3 a = J[i], k = J[i + 1], n = J[i + 2];
  float d = smin(limb(p, a, k, .070, .050), limb(p, k, n + vec3(0, .004, 0), .050, .043), .02);
  // cloth gathers behind the knee and above the shoe
  d += .0028 * sin((p.y - k.y) * 150. + p.x * 60.) * exp(-abs(p.y - k.y) * 26.);
  d += .0030 * sin((p.y - n.y) * 190. + p.z * 50.) * exp(-abs(p.y - n.y - .02) * 34.);
  return smax(d, dot(p - n, normalize(n - k)) - .022, .008);
}
float shoe(vec3 p, int i) {
  vec3 n = J[i + 2], toe = J[i + 3], heel = J[i + 4];
  vec3 f = normalize(toe - heel), u = normalize(n - heel - f * dot(n - heel, f));
  vec3 q = p - heel; vec3 l = vec3(dot(q, f), dot(q, u), dot(q, normalize(cross(f, u))));
  float d = smin(egg(l - vec3(.028, .022, 0), vec3(.040, .032, .029)), egg(l - vec3(.098, .014, 0), vec3(.052, .025, .034)), .03);
  d = smin(d, limb(l, vec3(.03, .02, 0), vec3(.022, .06, 0), .030, .032), .02);
  return smax(d, -l.y + .001, .006);
}
float jacket(vec3 p) {
  vec3 q = spine(p);
  vec3 s = q * vec3(1., 1., .74);
  float d = limb(s, vec3(-.004, -.06, 0), vec3(.004, .215, 0), .087, .078);
  d = smin(d, limb(p, J[12], J[15], .040, .040), .07);
  float hem = q.y + .115 + .006 * sin(atan(q.z, q.x) * 5.);
  d = smin(d, limb(s, vec3(.002, -.05, 0), vec3(.004, -.2, 0), .086, .098), .02);
  d = smin(d, min(limb(p, J[0], mix(J[0], J[1], .5), .082, .083), limb(p, J[5], mix(J[5], J[6], .5), .082, .083)), .03); // the thighs push the coat out
  d = smax(d, -hem, .008);
  d += .0032 * sin(q.y * 95. + q.x * 40. + sin(q.z * 30.) * 1.5) * exp(-abs(q.y - .01) * 18.); // folds at the waist
  float arms = smin(limb(p, J[12], J[13], .046, .039), limb(p, J[13], J[14], .039, .031), .015);
  arms = min(arms, smin(limb(p, J[15], J[16], .046, .039), limb(p, J[16], J[17], .038, .030), .015));
  arms += .0014 * sin(dot(p, vec3(150., 110., 60.))) * exp(-min(length(p - J[13]), length(p - J[16])) * 22.);
  d = smin(d, arms, .022);
  return smin(d, limb(p, J[11] - vec3(.004, .03, 0), J[11] + vec3(.004, .022, 0), .050, .046), .025); // collar
}
float bag(vec3 p) {
  vec3 q = spine(p);
  float d = box(q - vec3(-.128, .125, 0), vec3(.050, .122, .086), .036);
  d = smin(d, box(q - vec3(-.180, .070, 0), vec3(.020, .058, .062), .017), .012);
  return d + .0016 * sin(q.y * 70. + q.z * 25.);
}
float hands(vec3 p) {
  vec3 u = umbrellaSpace(p);
  float d = box(u - vec3(.002, .0, .002), vec3(.018, .026, .019), .013);
  d += .0022 * abs(sin(u.y * 240.)) * step(0., u.x);
  vec3 g = J[17] + normalize(J[17] - J[16]) * .03;
  return min(d, limb(p, J[17], g, .017, .013));
}
float face(vec3 h) {
  vec3 m = vec3(h.xy, abs(h.z));
  float d = smin(egg(h - vec3(-.004, .018, 0), vec3(.066, .062, .052)), egg(h - vec3(.016, -.026, 0), vec3(.045, .050, .038)), .03);
  d = smin(d, limb(m, vec3(.055, .016, .004), vec3(.046, .017, .030), .007, .006), .014);        // brow
  d = smax(d, -(length(m - vec3(.069, .003, .020)) - .0125), .012);                              // eye sockets
  d = smin(d, length(m - vec3(.050, .003, .0195)) - .0100, .003);                                // eyelids
  d = smin(d, limb(h, vec3(.060, .006, 0), vec3(.076, -.017, 0), .0050, .0082), .010);           // nose
  d = smin(d, length(m - vec3(.066, -.020, .007)) - .0055, .006);
  d = smin(d, limb(m, vec3(.0605, -.036, 0), vec3(.052, -.0365, .014), .0052, .003), .006);      // lips
  d = smin(d, limb(m, vec3(.0585, -.0445, 0), vec3(.051, -.043, .012), .0056, .003), .006);
  d = smin(d, length(m - vec3(.046, -.064, .003)) - .0125, .018);                                // chin
  d = smin(d, egg(m - vec3(-.008, -.004, .050), vec3(.013, .019, .006)), .005);                  // ears
  return d;
}
float hair(vec3 h) {
  float d = egg(h - vec3(-.011, .025, 0), vec3(.0705, .0665, .0575));
  d += .0028 * (noise(h * vec3(90., 60., 160.)) - .5);
  return smax(d, dot(h - vec3(.047, .034, 0), normalize(vec3(.80, -.60, 0))), .006);
}
float canopy(vec3 u) {
  float r = length(u.xz), k = r / ${UMBRELLA.radius.toFixed(3)};
  float rib = abs(fract(atan(u.z, u.x) * 1.27324 + .5) - .5) * 2.; // 0 on a rib, 1 between two
  float y = ${(UMBRELLA.rim + UMBRELLA.height).toFixed(3)} - ${UMBRELLA.height.toFixed(3)} * pow(k, 2.1) - .012 * k * k * rib * rib;
  vec2 e = vec2(abs(u.y - y) - .0016, r - ${UMBRELLA.radius.toFixed(3)} * (1. - .055 * rib * rib));
  return (length(max(e, 0.)) + min(max(e.x, e.y), 0.)) * .62;
}
float metal(vec3 u) {
  float d = min(limb(u, vec3(0, -.03, 0), vec3(0, .50, 0), .0038, .0034), limb(u, vec3(0, -.02, 0), vec3(0, -.075, 0), .0085, .0095));
  float a = floor(atan(u.z, u.x) * 1.27324 + .5) / 1.27324; // the ribs under the canopy
  vec3 q = u; q.xz = turn(-a) * q.xz;
  return min(d, min(limb(q, vec3(.0, .455, 0), vec3(.2, .415, 0), .0022, .0018), limb(q, vec3(.0, .345, 0), vec3(.165, .428, 0), .0020, .0018)));
}

float map(vec3 p) {
  vec3 u = umbrellaSpace(p);
  float top = u.y - .30, d = 9.;
  if (top > -.06 || length(u.xz) < .05) d = min(canopy(u), metal(u));
  else d = max(.02, min(-top * .8, length(u.xz) - .03)); // never step over the thin shaft
  float near = limb(p, vec3(J[10].x, .1, 0), J[18], .34, .20); // skip the details when far from the body
  if (near > .06) return min(d, near);
  d = min(d, min(min(leg(p, 0), leg(p, 5)), min(shoe(p, 0), shoe(p, 5))));
  d = min(d, min(jacket(p), min(bag(p), hands(p))));
  float skull = length(p - J[18]) - .10;
  if (skull > .03) return min(d, skull);
  vec3 h = headSpace(p);
  return min(d, min(min(face(h), hair(h)), limb(p, J[11], J[18] - vec3(.012, .02, 0), .036, .034)));
}
void main() {
  vec2 f = vec2(uv.x * frame.z - frame.x, uv.y * frame.w * -1. + frame.y);
  float s = sin(camera.x), c = cos(camera.x);
  vec3 toUs = vec3(s, 0, c), right = vec3(c, 0, -s);
  vec3 from = toUs * camera.y + vec3(0, camera.z, 0);
  vec3 ray = normalize(right * f.x + vec3(0, f.y, 0) - from);
  vec3 lampAt = right * lamps[0].x + vec3(0, lamps[0].y, 0) - toUs * lamps[0].z;

  // One loop does everything that needs map(), because each extra use of map() adds seconds to the compile time:
  // stage 0 follows the ray to the body, stage 1 feels the surface around that point, stage 2 looks towards the lamp.
  float t = camera.y - .62, close = 1., nearest = t, cover = 1., open = 0., reach = 1., s2 = .02;
  float e = max(.0012, pixel * .6);
  vec3 p = vec3(0), n = vec3(0), toLamp = vec3(0), at = vec3(0);
  int stage = 0, j = 0;
  for (int i = zero; i < 88; i++) {
    vec3 k = vec3(0);
    if (stage == 0) at = from + ray * t;
    else if (stage == 1) {
      k = j < 4 ? .5773 * (2. * vec3((((j + 3) >> 1) & 1), ((j >> 1) & 1), (j & 1)) - 1.) : n;
      at = p + k * (j < 4 ? e : j == 4 ? .05 : .014);
    } else at = p + n * .006 + toLamp * s2;
    float d = map(at);
    if (stage == 0) {
      if (d < close) { close = d; nearest = t; }
      t += d * .92;
      bool hit = d < .0009;
      if (hit || t > camera.y + .62 || i > 63) {
        if (!hit) { cover = 1. - smoothstep(0., pixel * 1.1, close); t = nearest; } // soft edges
        if (cover < .01) break;
        p = from + ray * (hit ? t - d * .92 : t);
        toLamp = normalize(lampAt - p);
        stage = 1;
      }
    } else if (stage == 1) {
      if (j < 4) n += k * d;
      if (j == 3) n = normalize(n);
      if (j == 4) open += .6 * clamp(d / .05, 0., 1.);
      if (j == 5) { open += .4 * clamp(d / .014, 0., 1.); stage = 2; }
      j++;
    } else {
      reach = min(reach, 9. * d / s2);
      s2 += clamp(d, .02, .12);
      if (reach < .02 || s2 > .9) break;
    }
  }
  if (cover < .01) { color = vec4(0); return; }
  reach = smoothstep(0., 1., reach);
  vec3 u = umbrellaSpace(p), h = headSpace(p), q = spine(p);

  // What did we hit?
  vec3 tint = vec3(.020, .024, .033); float gloss = 18., shine = .10, through = 0.;
  float best = min(leg(p, 0), leg(p, 5));
  float rough = noise(p * vec3(34., 13., 34.)) + .5 * noise(p * vec3(80., 30., 80.)), folds = .5;
  float k = min(shoe(p, 0), shoe(p, 5)); if (k < best) { best = k; tint = vec3(.014, .012, .011); gloss = 50.; shine = .5; folds = .06; }
  k = jacket(p); if (k < best) {
    best = k; tint = vec3(.035, .062, .066); gloss = 34.; shine = .42; folds = .62;
    float strap = smoothstep(.013, .010, abs(abs(q.z) - .068)) * step(.02, q.y) * step(-.06, q.x);
    tint = mix(tint, vec3(.016, .013, .010), strap);
    tint *= 1. - .5 * smoothstep(.0025, .0008, abs(q.z)) * step(0., q.x); // zip
  }
  k = bag(p); if (k < best) {
    best = k; tint = vec3(.080, .050, .026); gloss = 20.; shine = .16; folds = .4;
    tint *= 1. - .55 * smoothstep(.004, .001, abs(q.y - .165)) ; // seam
  }
  k = min(hands(p), limb(p, J[11], J[18] - vec3(.012, .02, 0), .036, .034)); if (k < best) { best = k; tint = vec3(.20, .105, .062); gloss = 24.; shine = .16; folds = .05; }
  k = face(h); if (k < best) {
    best = k; tint = vec3(.215, .115, .070); gloss = 22.; shine = .20; folds = .05;
    vec3 m = vec3(h.xy, abs(h.z));
    tint = mix(tint, vec3(.15, .055, .042), smoothstep(.013, .006, length((m - vec3(.06, -.0405, .004)) * vec3(.6, 1.2, .8)))); // lips
    tint = mix(tint, vec3(.020, .013, .010), smoothstep(.0065, .003, abs(h.y - .0165 - .10 * (.022 - m.z) * -1.)) * step(.040, h.x) * smoothstep(.006, .011, m.z) * smoothstep(.036, .030, m.z)); // eyebrows
    tint = mix(tint, vec3(.012), smoothstep(.0052, .0036, abs(h.y - .0015)) * smoothstep(.0105, .0075, abs(m.z - .0205)) * step(.045, h.x)); // eyes, half closed against the rain
    tint *= mix(.62, 1., smoothstep(-.03, -.018, h.y + .4 * max(0., h.x - .05) + .2 * noise(h * 300.) * .06)); // stubble
  }
  k = hair(h); if (k < best) { best = k; tint = vec3(.013, .010, .009); gloss = 30.; shine = .30; folds = .3; rough = noise(h * vec3(160., 40., 260.)) * 1.5; }
  k = metal(u); if (k < best) { best = k; tint = u.y < -.018 ? vec3(.10, .045, .02) : vec3(.12); gloss = 60.; shine = .8; folds = 0.; }
  k = canopy(u); if (k < best) { best = k; tint = vec3(.012, .022, .027); gloss = 70.; shine = .5; through = 1.; folds = .035; }

  // Cloth is never smooth: tilt the surface with fine folds
  vec3 bump = vec3(noise(p * vec3(60., 22., 60.) + 3.) - .5, noise(p * vec3(48., 34., 48.) + 9.) - .5, noise(p * vec3(60., 22., 60.) + 17.) - .5);
  n = normalize(n + bump * folds);
  tint *= .78 + .3 * rough;

  float fres = pow(1. - max(0., dot(n, -ray)), 4.);
  vec3 sky = mix(vec3(.07, .06, .055), vec3(.12, .19, .25), n.y * .5 + .5);
  vec3 light = tint * sky * open * open * .75 + sky * fres * shine * .5 * open;
  light += tint * vec3(.30, .40, .50) * pow(max(0., dot(n, normalize(toUs * .7 + vec3(-.75, .45, 0)))), 1.6) * open * .85; // pale light from our side
  for (int i = 0; i < 2; i++) {
    vec3 source = right * lamps[i].x + vec3(0, lamps[i].y, 0) - toUs * lamps[i].z;
    vec3 l = source - p; float far = dot(l, l); l /= sqrt(far);
    vec3 warm = vec3(1., .60, .27) * lamps[i].w * 19. / (1. + far * 1.1);
    float facing = dot(n, l);
    float seen = i == 0 ? reach : .5;
    light += warm * (tint * max(0., facing) * seen + shine * seen * pow(max(0., dot(n, normalize(l - ray))), gloss) * .55 * step(0., facing));
    light += warm * through * tint * max(0., -facing) * .16;                                   // lamp glowing through the umbrella
    light += warm * tint * max(0., -n.y) * .10 * open;                                         // off the wet road
  }
  vec3 b = normalize(right * flash.y + vec3(0, 1.3, 0) - toUs * .7);
  light += flash.x * vec3(.62, .76, 1.) * (tint * (max(0., dot(n, b)) * 5. + .7 * open) + shine * pow(max(0., dot(n, normalize(b - ray))), gloss * .6) * .8);
  light = light / (1. + light * .55);
  color = vec4(pow(light, vec3(.4545)) * cover, cover);
}`

/** Returns draw(target, world, quality): paints the person into the target texture. */
export async function createFigure(gl, vertex) {
  const linked = await link(gl, vertex, FRAGMENT)
  if (!linked) return null
  const { program, at } = linked

  return (target, world, quality) => {
    const { pose, lamps, flash, bolt } = world.state
    const width = Math.round((BOX.left + BOX.right) * world.size * 0.8 * quality)
    const height = Math.round((BOX.up + BOX.down) * world.size * 0.8 * quality)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, target.texture)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer)
    if (target.width !== width || target.height !== height) {
      Object.assign(target, { width, height })
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0)
    }
    gl.viewport(0, 0, width, height)
    gl.useProgram(program)
    gl.uniform3fv(at.J, pose.joints.flat())
    gl.uniform4f(at.body, pose.lean, pose.turn, pose.nod, pose.tilt)
    gl.uniform4f(at.frame, BOX.left, BOX.up, BOX.left + BOX.right, BOX.up + BOX.down)
    gl.uniform3f(at.camera, CAMERA.yaw, CAMERA.distance, CAMERA.eye)
    gl.uniform4fv(at.lamps, [0, 1].flatMap((i) => (lamps[i] ? [lamps[i].x, lamps[i].y, 0.75, lamps[i].power] : [0, 2, 1, 0])))
    gl.uniform2f(at.flash, flash, Math.sign(bolt))
    gl.uniform1i(at.zero, 0)
    gl.uniform1f(at.pixel, (BOX.up + BOX.down) / height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
