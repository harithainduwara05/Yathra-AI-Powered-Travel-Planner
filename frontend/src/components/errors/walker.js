// How the person on the error pages moves: someone walking home in the rain under an umbrella.
// The standing foot stays fixed to the road and rolls from heel to toe, the hips glide in a smooth wave above it,
// and the knees bend to fit: this is what keeps the walk from hopping or sliding.
// In "figure units": 1 = the person's height, the ground is y = 0. figure.js draws the body around the joints.

const RAD = Math.PI / 180
export const STRIDE_SECONDS = 1.2 // one full cycle (two steps), a slightly tired walk

// Hip angle in degrees at every 10% of the walking cycle, starting when the heel lands; the arms swing with it
const HIP = [28, 22, 13, 4, -5, -10, -4, 13, 25, 30]

const THIGH = 0.245
const SHANK = 0.246
const UPPER_ARM = 0.172
const FOREARM = 0.15

/** Smooth value of a repeating curve (Catmull-Rom through the samples). */
function curve(samples, phase) {
  const n = samples.length
  const x = (((phase % 1) + 1) % 1) * n
  const i = Math.floor(x)
  const f = x - i
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => samples[(i + k + n) % n])
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
}

const down = (from, length, angle) => ({ x: from.x + length * Math.sin(angle), y: from.y + length * Math.cos(angle) })

const STRIDE = 0.64 // length of one cycle
const FRONT = 0.165 // how far ahead of the hips the foot lands
const LIFT_OFF = 0.62 // part of the cycle a foot is on the ground
const WALK_SPEED = STRIDE / STRIDE_SECONDS
const SOLE = 0.042 // from the ankle down to the sole
const HEEL = 0.04 // and back to the heel
const TOE = 0.105 // and forward to the toes

const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }

/** Ankle [x from the hips, height] and foot angle (positive = toes up) while the foot is on the ground. */
function standing(u) {
  const angle = (18 * (1 - ease(u / 0.1)) - 44 * ease((u - 0.26) / (LIFT_OFF - 0.26))) * RAD
  const [s, c] = [Math.sin(angle), Math.cos(angle)]
  const flat = FRONT - STRIDE * u
  // It turns around the heel after landing and around the toes before leaving; that point moves with the road
  return angle > 0 ? [flat - HEEL + HEEL * c - SOLE * s, HEEL * s + SOLE * c, angle] : [flat + TOE - TOE * c - SOLE * s, -TOE * s + SOLE * c, angle]
}

const E = 0.001
const slope = (from, to) => from.map((v, i) => (to[i] - v) / E)
const LEAVE = standing(LIFT_OFF)
const LEAVE_SLOPE = slope(standing(LIFT_OFF - E), LEAVE)
const LAND = standing(0)
const LAND_SLOPE = slope(LAND, standing(E))

/** The same while the foot swings forward: leaves and lands at exactly the speed it had on the ground. */
function swinging(u) {
  const span = 1 - LIFT_OFF
  const t = (u - LIFT_OFF) / span
  const [t2, t3] = [t * t, t * t * t]
  const at = LEAVE.map((v, i) => v * (2 * t3 - 3 * t2 + 1) + LEAVE_SLOPE[i] * span * (t3 - 2 * t2 + t) + LAND[i] * (3 * t2 - 2 * t3) + LAND_SLOPE[i] * span * (t3 - t2))
  at[1] += 0.012 * Math.sin(Math.PI * t) ** 2 // the toes clear the road
  return at
}

/** Hip height: lowest just after a foot lands, highest when the body passes over it. */
const hipHeight = (phase) => 0.5235 - 0.0085 * Math.cos((phase - 0.05) * 4 * Math.PI)

/** Joints of one leg: x from the hips, y down from them. */
function leg(phase, hipY) {
  const u = ((phase % 1) + 1) % 1
  const [x, height, angle] = u < LIFT_OFF ? standing(u) : swinging(u)
  const ankle = { x, y: hipY - height }
  const reach = Math.min(Math.hypot(ankle.x, ankle.y), THIGH + SHANK - 0.0005)
  const bend = Math.acos((THIGH * THIGH + reach * reach - SHANK * SHANK) / (2 * THIGH * reach))
  const knee = down({ x: 0, y: 0 }, THIGH, Math.atan2(ankle.x, ankle.y) + bend)
  const foot = (fx, fy) => ({ x: ankle.x + fx * Math.cos(angle) + fy * Math.sin(angle), y: ankle.y - fx * Math.sin(angle) + fy * Math.cos(angle) })
  return { knee, ankle, heel: foot(-HEEL, SOLE), toe: foot(TOE, SOLE) }
}

const YAW = 0.5 // they walk to the right and a little towards us
const DISTANCE = 5 // the camera, in figure heights
const EYE = 0.62 // its height: above the shoes, below the umbrella
export const CAMERA = { yaw: YAW, distance: DISTANCE, eye: EYE }
/** Speed across the picture. */
export const SCREEN_SPEED = WALK_SPEED * Math.cos(YAW)

/** Where a 3D point [x forward, y up, z towards us] lands in the picture (y down, 0 = ground). */
export function project([x, y, z]) {
  const near = DISTANCE / (DISTANCE - (x * Math.sin(YAW) + z * Math.cos(YAW)))
  return { x: (x * Math.cos(YAW) - z * Math.sin(YAW)) * near, y: -(EYE + (y - EYE) * near) }
}

/** All joints at a moment, as 3D points. shake: -1..1 while they shake their head. gust: wind on the umbrella. */
export function pose(time, shake, gust) {
  const phase = time / STRIDE_SECONDS
  const hipY = hipHeight(phase)
  const near = leg(phase, hipY)
  const far = leg(phase + 0.5, hipY)
  const twist = 0.013 * Math.cos(phase * 2 * Math.PI) // hips and shoulders turn against each other
  const sway = 0.012 * Math.sin(phase * 2 * Math.PI) // weight over the standing foot
  const legPoints = (l, side) => {
    const at = (p, z) => [p.x + side * twist, hipY - p.y, side * z + sway]
    return [at({ x: 0, y: 0 }, 0.046), at(l.knee, 0.046), at(l.ankle, 0.038), at(l.toe, 0.052), at(l.heel, 0.034)]
  }
  const lean = (2 + 0.5 * Math.cos(phase * 4 * Math.PI)) * RAD
  const spine = (up, forward, z) => [up * Math.sin(lean) + forward * Math.cos(lean), hipY + up * Math.cos(lean) - forward * Math.sin(lean), z + sway * 0.6]
  const arm = (from, upper, fore, z1, z2) => {
    const e = down({ x: from[0], y: -from[1] }, UPPER_ARM, upper)
    const h = down(e, FOREARM, fore)
    return [from, [e.x, -e.y, z1], [h.x, -h.y, z2]]
  }
  const swing = curve(HIP, phase) - 8
  const farUpper = (swing * 0.7 - 5) * RAD // the free arm swings with the opposite leg
  const nearArm = arm(spine(0.262, -twist, 0.098), (20 + swing * 0.05) * RAD, (139 + gust * 3) * RAD, 0.128, 0.052) // holds the umbrella
  const farArm = arm(spine(0.262, twist, -0.098), farUpper, farUpper + (22 + Math.max(0, swing) * 0.5) * RAD, -0.122, -0.105)
  return {
    phase, lean,
    joints: [...legPoints(near, 1), ...legPoints(far, -1), spine(0, 0, 0), spine(0.3, 0.005, 0), ...nearArm, ...farArm, spine(0.392, 0.014, 0)],
    hand: nearArm[2],
    head: spine(0.392, 0.014, 0),
    turn: (10 + shake * 36) * RAD, // 0 = looking along the road, positive = towards us
    nod: (3 - Math.abs(shake) * 2) * RAD,
    tilt: (4 + gust * 3.5 + Math.sin(phase * 4 * Math.PI) * 0.4) * RAD,
  }
}

export const UMBRELLA = { radius: 0.35, rim: 0.33, height: 0.15 }

/** A point on the umbrella in the picture. side: -1..1 across it; on top (rain bounces) or at the rim (drips). */
export function umbrellaPoint(p, side, angle, onTop) {
  const { radius, rim, height } = UMBRELLA
  const r = Math.abs(side) * radius
  const x = r * Math.cos(angle)
  const y = onTop ? rim + height * (1 - side * side) : rim
  const { sin, cos } = { sin: Math.sin(p.tilt), cos: Math.cos(p.tilt) }
  return project([p.hand[0] + x * cos + y * sin, p.hand[1] - x * sin + y * cos, p.hand[2] + r * Math.sin(angle)])
}
