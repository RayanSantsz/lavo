"use client"

import * as React from "react"

/**
 * PendulumWipeHero
 *
 * A fashion-label style hero adapted for Lavô. A small brand charm hangs on a
 * cord from a pivot far above the frame, and the cord's line is a hard wipe
 * edge between two faces of the same page: the problem (a tired, dirty sofa)
 * and the answer (the same sofa, clean). Every swing inverts the page under
 * the cord, nav and button included, and each face loads its next headline
 * only while it is fully hidden, so the copy never pops.
 *
 * Physics: a damped double pendulum (cord + charm turning on its ring), fixed
 * 240 Hz steps. Drag and fling the charm, tap it for a tug, brush the cord with
 * the mouse, or focus it and use the arrow keys. When nobody touches it, an
 * energy pump keeps it swinging just wide enough to clear the headline.
 */

export type WipeLink = { label: string; href: string }

export type PendulumWipeHeroProps = {
  /** Any CSS length. Keep it definite: the hero lays out against it. */
  height?: number | string
  /** Label wordmark, top left. */
  brand?: string
  links?: WipeLink[]
  /** Dark-face headlines (the problem). Use \n for the line break. */
  questions?: string[]
  /** Light-face headlines (the answer). Use \n for the line break. */
  answers?: string[]
  /** Supporting line under the headline. */
  tagline?: string
  ctaLabel?: string
  ctaHref?: string
  /** Photo behind the dark face: the dirty sofa. */
  beforeImage?: string
  /** Photo behind the light face: the clean sofa. */
  afterImage?: string
  /** Portrait crop for the dirty sofa on small screens. */
  beforeImageMobile?: string
  /** Portrait crop for the clean sofa on small screens. */
  afterImageMobile?: string
  /** Charm image: transparent, the ring is at the top centre. */
  charm?: string
  /** Keep swinging while idle. */
  autoplay?: boolean
  className?: string
}

const INK = "var(--ink)"
const BONE = "var(--cream)"
const CHARM = "/brand/lavo-mark.png"

const DEFAULT_LINKS: WipeLink[] = [
  { label: "Produto", href: "#produto" },
  { label: "Recursos", href: "#recursos" },
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Planos", href: "#planos" },
  { label: "Histórias", href: "#historias" },
  { label: "Perguntas", href: "#faq" },
]
const DEFAULT_QUESTIONS = ["SEU SOFÁ\nESTÁ SUJO?", "CHEIRO DE\nGUARDADO?", "MANCHA QUE\nNÃO SAI?"]
const DEFAULT_ANSWERS = ["A GENTE\nLAVA.", "HIGIENIZA\nE SECA.", "VOLTA A\nSER NOVO."]

// #region physics
// Angles are radians from straight down, positive = charm to the right.
// The rope (pivot to ring) and the charm (ring to its centre) form a damped
// double pendulum. Lengths are in rope units, so the feel does not change
// with the hero's size. The main mode's period is about 3 s, as measured in
// the reference; the charm's own wobble is about 0.6 s.
export type Swing = { a1: number; w1: number; a2: number; w2: number }

export const SWING = {
  g: 4.6,
  l1: 1,
  l2: 0.08,
  m1: 1.5,
  m2: 1,
  /** Air drag on the rope: about 0.86 of the amplitude left per half swing. */
  c1: 0.2,
  /** Friction in the ring: the charm's wobble settles in under a second. */
  c2: 3,
  /** Stiffness of the hand while dragging (rad/s^2 per rad). */
  hand: 70,
  /** How far the charm may turn off the rope before the ring stops it. */
  lagMax: 1.05,
  stop: 900,
  dt: 1 / 240,
}

/** Accelerations of a free swing, plus an external torque on the rope. */
export function swingAcc(s: Swing, torque: number): [number, number] {
  const { g, l1, l2, m1, m2, c1, c2 } = SWING
  const d = s.a1 - s.a2
  const den = 2 * m1 + m2 - m2 * Math.cos(2 * d)
  const acc1 =
    (-g * (2 * m1 + m2) * Math.sin(s.a1) -
      m2 * g * Math.sin(s.a1 - 2 * s.a2) -
      2 * Math.sin(d) * m2 * (s.w2 * s.w2 * l2 + s.w1 * s.w1 * l1 * Math.cos(d))) /
    (l1 * den)
  const acc2 =
    (2 *
      Math.sin(d) *
      (s.w1 * s.w1 * l1 * (m1 + m2) + g * (m1 + m2) * Math.cos(s.a1) + s.w2 * s.w2 * l2 * m2 * Math.cos(d))) /
    (l2 * den)
  return [acc1 - c1 * s.w1 + torque, acc2 - c2 * (s.w2 - s.w1)]
}

/** The charm alone, hanging from a ring that is being moved (a drag). */
export function charmAcc(s: Swing, acc1: number): number {
  const { g, l1, l2, c2 } = SWING
  // Ring acceleration in y-up coordinates.
  const ax = l1 * (acc1 * Math.cos(s.a1) - s.w1 * s.w1 * Math.sin(s.a1))
  const ay = l1 * (acc1 * Math.sin(s.a1) + s.w1 * s.w1 * Math.cos(s.a1))
  return -((g + ay) * Math.sin(s.a2) + ax * Math.cos(s.a2)) / l2 - c2 * (s.w2 - s.w1)
}

/** One fixed step (semi-implicit Euler). Free unless a drag target is given. */
export function stepSwing(s: Swing, torque: number, dragTo: number | null): void {
  const dt = SWING.dt
  let acc1: number
  let acc2: number
  if (dragTo === null) {
    ;[acc1, acc2] = swingAcc(s, torque)
  } else {
    // The hand holds the rope on a stiff, critically damped spring.
    acc1 = SWING.hand * (dragTo - s.a1) - 2 * Math.sqrt(SWING.hand) * s.w1
    acc2 = charmAcc(s, acc1)
  }
  // The ring's eye stops the charm from turning more than about 60 degrees
  // off the rope: past that it meets a soft, lossy stop instead of spinning.
  const lag = s.a2 - s.a1
  const over = Math.abs(lag) - SWING.lagMax
  if (over > 0) acc2 -= Math.sign(lag) * (SWING.stop * over + 14 * Math.abs(s.w2 - s.w1))
  s.w1 += acc1 * dt
  s.w2 += acc2 * dt
  // Soft stops far past anything the hero needs, so a wild fling stays sane.
  const lim = 1.25
  if (s.a1 > lim && s.w1 > 0) s.w1 *= 0.9
  if (s.a1 < -lim && s.w1 < 0) s.w1 *= 0.9
  s.a1 += s.w1 * dt
  s.a2 += s.w2 * dt
}

/** Swing energy expressed as the amplitude (radians) it would reach. */
export function amplitudeOf(s: Swing): number {
  const w0sq = SWING.g / (SWING.l1 + SWING.l2)
  const e = (s.w1 * s.w1) / (2 * w0sq) + (1 - Math.cos(s.a1))
  return Math.acos(Math.max(-1, 1 - e))
}

/** Pumping torque that steers the swing toward a target amplitude. */
export function pumpTorque(s: Swing, target: number): number {
  const err = target - amplitudeOf(s)
  const k = Math.max(-0.7, Math.min(0.9, 9 * err))
  return (k * s.w1) / (Math.abs(s.w1) + 0.25)
}
// #endregion physics

// #region wipe
// The wipe line runs through the pivot P at angle a. A point X is on the right
// of it when its own angle seen from P (from straight down) is larger than a.
export type Pt = [number, number]

export function angleFrom(p: Pt, x: Pt): number {
  return Math.atan2(x[0] - p[0], x[1] - p[1])
}

/** The part of a w x h box on the right of the line, as a polygon. */
export function rightOfLine(p: Pt, a: number, w: number, h: number): Pt[] {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const f = (q: Pt) => (q[0] - p[0]) * c - (q[1] - p[1]) * s
  const box: Pt[] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ]
  const out: Pt[] = []
  for (let i = 0; i < 4; i++) {
    const A = box[i]!
    const B = box[(i + 1) % 4]!
    const fa = f(A)
    const fb = f(B)
    if (fa >= 0) out.push(A)
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb)
      out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t])
    }
  }
  return out
}

/** Angular span [min, max] of a rectangle as seen from the pivot. */
export function spanOf(p: Pt, x0: number, y0: number, x1: number, y1: number): [number, number] {
  const as = [angleFrom(p, [x0, y0]), angleFrom(p, [x1, y0]), angleFrom(p, [x1, y1]), angleFrom(p, [x0, y1])]
  return [Math.min(...as), Math.max(...as)]
}

/**
 * Face L (answer) lies left of the line and face R (problem) right of it.
 * L is hidden in a region when the line sits left of the whole region, i.e.
 * the rope angle is below the region's smallest angle; R is hidden when it is
 * above the largest.
 */
export function hiddenSide(a: number, span: [number, number]): "L" | "R" | null {
  if (a < span[0]) return "L"
  if (a > span[1]) return "R"
  return null
}
// #endregion wipe

const css =
  ".pwh-root{position:relative;width:100%;overflow:hidden;container-type:size;isolation:isolate;--pwh-g:clamp(16px,3.4cqw,48px);font-family:var(--font-onest),ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}" +
  ".pwh-face{position:absolute;inset:0;overflow:hidden}" +
  ".pwh-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;z-index:0;pointer-events:none;user-select:none;-webkit-user-drag:none}" +
  ".pwh-veil{position:absolute;inset:0;z-index:0;pointer-events:none}" +
  ".pwh-veil--bone{background:linear-gradient(180deg,rgb(248 245 234 / .72),rgb(248 245 234 / .12) 34%,rgb(248 245 234 / .22) 66%,rgb(248 245 234 / .82))}" +
  ".pwh-veil--dark{background:linear-gradient(180deg,rgb(7 17 15 / .9),transparent 170px),linear-gradient(0deg,rgb(7 17 15 / .92),transparent 160px)}" +
  ".pwh-wash{position:absolute;inset:0;z-index:1;pointer-events:none;background:radial-gradient(120% 80% at 50% -12%,rgba(255,255,255,.1),rgba(255,255,255,0) 62%),radial-gradient(90% 60% at 50% 115%,rgba(0,0,0,.14),rgba(0,0,0,0) 70%)}" +
  ".pwh-bar{position:absolute;left:var(--pwh-g);right:var(--pwh-g);top:var(--pwh-g);height:44px;z-index:2;display:flex;align-items:center;justify-content:space-between}" +
  ".pwh-logo{font-family:var(--font-baloo),sans-serif;font-size:31px;line-height:1;letter-spacing:-.03em;font-weight:800;text-decoration:none;color:inherit;white-space:nowrap}" +
  ".pwh-links{position:absolute;left:50%;top:0;height:44px;transform:translateX(-50%);display:flex;align-items:center;gap:clamp(16px,2.4cqw,36px);margin:0;padding:0;list-style:none}" +
  ".pwh-links a{color:inherit;text-decoration:none;font-size:16.5px;font-weight:600;line-height:1;white-space:nowrap;background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;padding:3px 0;transition:background-size .3s}" +
  ".pwh-links a:hover,.pwh-links a:focus-visible{background-size:100% 1px}" +
  ".pwh-tools{display:flex;align-items:center;gap:6px}" +
  ".pwh-tool{appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:16px;font-weight:600;line-height:1;height:44px;padding:0 12px;border-radius:999px;display:inline-flex;align-items:center;gap:8px;cursor:pointer;white-space:nowrap;text-decoration:none}" +
  ".pwh-tool:hover{background:color-mix(in srgb,currentColor 10%,transparent)}" +
  ".pwh-tool svg{width:18px;height:18px;flex:none}" +
  ".pwh-menu{display:none}" +
  ".pwh-face--dark .pwh-head{text-shadow:0 2px 28px rgba(0,0,0,.5)}" +
  ".pwh-head{position:absolute;left:var(--pwh-g);right:var(--pwh-g);top:42%;transform:translateY(-50%);z-index:2;margin:0;text-align:center;white-space:pre-line;font-family:var(--font-baloo),'Arial Black',Impact,sans-serif;font-weight:800;line-height:.9;letter-spacing:-.02em;pointer-events:none;user-select:none;-webkit-user-select:none}" +
  ".pwh-line{display:block}" +
  ".pwh-foot{position:absolute;left:var(--pwh-g);right:var(--pwh-g);bottom:var(--pwh-g);z-index:2;display:flex;flex-direction:column;align-items:center;gap:18px}" +
  ".pwh-tagline{margin:0;font-size:15px;line-height:1.4;text-align:center;opacity:.86;max-width:36em}" +
  ".pwh-cta{display:inline-flex;align-items:center;gap:10px;height:48px;padding:0 26px;border-radius:999px;font-size:15px;font-weight:600;line-height:1;text-decoration:none;white-space:nowrap;transition:transform .25s cubic-bezier(.2,.9,.25,1)}" +
  ".pwh-cta:hover{transform:translateY(-2px)}" +
  ".pwh-cta svg{width:16px;height:16px;transition:transform .25s}" +
  ".pwh-cta:hover svg{transform:translateX(3px)}" +
  ".pwh-shade{position:absolute;left:0;top:0;width:72px;transform-origin:0 0;pointer-events:none;background:linear-gradient(to left,rgba(0,0,0,.22),rgba(0,0,0,.06) 40%,rgba(0,0,0,0))}" +
  ".pwh-rope{position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;overflow:visible}" +
  ".pwh-charmbox{position:absolute;left:0;top:0;z-index:5;filter:drop-shadow(9px 14px 9px rgba(0,0,0,.34)) drop-shadow(2px 3px 2px rgba(0,0,0,.24))}" +
  ".pwh-charm{position:relative;display:block;padding:0;margin:0;border:0;background:transparent;cursor:grab;touch-action:none;transform-origin:50% 1%;-webkit-tap-highlight-color:transparent}" +
  ".pwh-charm:active{cursor:grabbing}" +
  ".pwh-copy{position:absolute;inset:0;z-index:3;pointer-events:none}" +
  ".pwh-copy .pwh-cta{pointer-events:auto}" +
  ".pwh-head--overlay{color:var(--cream);text-shadow:0 2px 14px rgb(7 17 15 / .38)}" +
  ".pwh-head--overlay-ink{color:var(--ink);text-shadow:0 2px 16px rgb(248 245 234 / .3);-webkit-text-stroke:0}" +
  ".pwh-foot--overlay .pwh-tagline{color:var(--cream);text-shadow:0 1px 8px rgb(7 17 15 / .8),0 1px 1px rgb(7 17 15 / .6)}" +
  ".pwh-charm-hint{position:absolute;left:50%;top:auto;bottom:calc(100% + 6px);transform:translateX(-50%);padding:3px 8px;border-radius:999px;background:var(--cream);color:var(--ink);font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;pointer-events:none;white-space:nowrap;opacity:.82}" +
  ".pwh-charm img{position:absolute;left:0;top:0;display:block;width:100%;height:100%;max-width:none;object-fit:contain;pointer-events:none;-webkit-user-drag:none;padding:12%;box-sizing:border-box;border-radius:50%;background:radial-gradient(circle at 32% 24%,rgb(255 255 255 / .96),var(--cream) 62%,rgb(248 245 234 / .84));box-shadow:0 10px 28px rgba(0,0,0,.3),inset 0 0 0 1px rgba(7,17,15,.12)}" +
  ".pwh-root a:focus-visible,.pwh-root button:focus-visible{outline:2px solid currentColor;outline-offset:3px}" +
  ".pwh-charm:focus-visible{outline-color:var(--muted)}" +
  ".pwh-sheet{position:absolute;inset:0;z-index:7;display:flex;flex-direction:column;padding:var(--pwh-g);box-sizing:border-box;overflow-y:auto;transform:translateY(-102%);transition:transform .5s cubic-bezier(.2,.9,.25,1),visibility 0s .5s;visibility:hidden}" +
  ".pwh-sheet[data-open=true]{transform:translateY(0);visibility:visible;transition:transform .5s cubic-bezier(.2,.9,.25,1)}" +
  ".pwh-sheet-splash{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}" +
  ".pwh-sheet-splash::before{content:\"\";position:absolute;top:-4%;right:-8%;width:76vmin;height:76vmin;border-radius:50%;background:radial-gradient(circle at 45% 45%,rgb(71 215 184 / .4),rgb(71 215 184 / .1) 48%,transparent 70%);filter:blur(10px);opacity:0;transform:scale(.2)}" +
  ".pwh-sheet[data-open=true] .pwh-sheet-splash::before{animation:pwh-splash .95s cubic-bezier(.16,1,.3,1) forwards}" +
  ".pwh-sheet-splash::after{content:\"\";position:absolute;top:22%;right:18%;width:9px;height:9px;border-radius:50%;background:var(--mint);opacity:0;box-shadow:34px 40px 0 -2px rgb(71 215 184 / .55),-26px 22px 0 -3px rgb(71 215 184 / .4),10px 74px 0 -3px rgb(71 215 184 / .3)}" +
  ".pwh-sheet[data-open=true] .pwh-sheet-splash::after{animation:pwh-drop .8s cubic-bezier(.16,1,.3,1) .08s forwards}" +
  "@keyframes pwh-splash{0%{opacity:0;transform:scale(.2)}30%{opacity:1}100%{opacity:0;transform:scale(1.35)}}" +
  "@keyframes pwh-drop{0%{opacity:0;transform:translateY(-8px) scale(.4)}35%{opacity:1}100%{opacity:0;transform:translateY(22px) scale(1)}}" +
  ".pwh-sheet > *{position:relative;z-index:1}" +
  ".pwh-sheet-splash{position:absolute;z-index:0}" +
  ".pwh-sheet-top{height:44px;display:flex;align-items:center;justify-content:space-between}" +
  ".pwh-sheet ul{list-style:none;margin:auto 0;padding:0;display:flex;flex-direction:column;gap:6px;min-height:0}" +
  ".pwh-sheet ul a{color:inherit;text-decoration:none;font-family:var(--font-baloo),'Arial Black',sans-serif;font-weight:800;font-size:clamp(34px,11cqw,64px);line-height:1.05;text-transform:uppercase}" +
  ".pwh-in{animation:pwh-rise .9s cubic-bezier(.2,.9,.25,1) both}" +
  "@keyframes pwh-rise{from{opacity:0;transform:translateY(38%)}to{opacity:1;transform:none}}" +
  ".pwh-fade{animation:pwh-fade .8s ease both}" +
  "@keyframes pwh-fade{from{opacity:0}to{opacity:1}}" +
  "@container (max-width:1120px){.pwh-links{display:none}.pwh-menu{display:inline-flex}}" +
  "@container (max-width:520px){.pwh-logo{font-size:25px}.pwh-tool{padding:0 8px}.pwh-tagline{font-size:14px}}" +
  "@media (max-width:900px){.pwh-head--overlay{top:50%}}" +
  "@media (max-height:620px){.pwh-sheet ul a{font-size:clamp(24px,7cqw,40px);line-height:1.1}.pwh-sheet ul{margin:12px 0}}" +
  "@media (prefers-reduced-motion:reduce){.pwh-in,.pwh-fade{animation:none}.pwh-sheet,.pwh-sheet[data-open=true],.pwh-cta,.pwh-cta svg,.pwh-links a{transition:none}}"

type Fit = { q: number[]; a: number[]; w: number; h: number }

function lines(s: string) {
  return s.split("\n")
}

const MenuIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
    <path d="M4 8h16M4 16h16" />
  </svg>
)
const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)
const ArrowIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)

export function PendulumWipeHero({
  height = "100svh",
  brand = "Lavô",
  links = DEFAULT_LINKS,
  questions = DEFAULT_QUESTIONS,
  answers = DEFAULT_ANSWERS,
  tagline = "Higienização e reforma de estofados, com o sistema que organiza do orçamento à entrega.",
  ctaLabel = "Começar grátis",
  ctaHref = "/cadastro",
  beforeImage,
  afterImage,
  beforeImageMobile,
  afterImageMobile,
  charm = CHARM,
  autoplay = true,
  className,
}: PendulumWipeHeroProps) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const faceLRef = React.useRef<HTMLDivElement>(null)
  const faceRRef = React.useRef<HTMLDivElement>(null)
  const shadeRef = React.useRef<HTMLDivElement>(null)
  const ropeRef = React.useRef<SVGLineElement>(null)
  const ropeShRef = React.useRef<SVGLineElement>(null)
  const ropeHiRef = React.useRef<SVGLineElement>(null)
  const boxRef = React.useRef<HTMLDivElement>(null)
  const charmRef = React.useRef<HTMLButtonElement>(null)
  const menuBtnRef = React.useRef<HTMLButtonElement>(null)
  const sheetRef = React.useRef<HTMLDivElement>(null)

  // L = light face (answers), R = dark face (questions), each with its line index.
  const [faces, setFaces] = React.useState({ L: 0, R: 0 })
  const [side, setSide] = React.useState<"a" | "q">("q")
  const [fit, setFit] = React.useState<Fit | null>(null)
  const [size, setSize] = React.useState({ w: 0, h: 0 })
  const [menu, setMenu] = React.useState(false)

  // Everything the animation loop reads lives here, so the loop never restarts.
  const live = React.useRef({
    s: { a1: -0.5, w1: 0, a2: -0.5, w2: 0 } as Swing,
    faces: { L: 0, R: 0 },
    side: "q" as "a" | "q",
    armed: { L: false, R: false },
    w: 0,
    h: 0,
    fit: null as Fit | null,
    drag: null as null | { id: number; to: number; hist: [number, number][]; moved: number; x0: number; y0: number },
    lastUser: -1e9,
    t0: 0,
    reduced: false,
    autoplay,
    nq: questions.length,
    na: answers.length,
    hover: null as null | [number, number, number],
  })

  React.useEffect(() => {
    live.current.autoplay = autoplay
    live.current.nq = questions.length
    live.current.na = answers.length
  }, [autoplay, questions, answers])

  // Geometry: the pivot sits above the top centre; the charm rests at 66%.
  const geo = React.useCallback((w: number, h: number, reduced: boolean) => {
    // Cord long enough to feel heavy, and a pivot high enough that the whole
    // frame clears at about 41 degrees even on a narrow phone.
    const base = Math.max(0.72 * h, Math.min(1.9 * h, 1.25 * w))
    const g = Math.max(16, Math.min(48, w * 0.034))
    // With reduced motion the cord rests in the left gutter, clear of every word.
    const charmSize = Math.max(78, Math.min(142, h * 0.15, w * 0.2))
    const px = reduced ? g + charmSize / 2 : w / 2
    const py = Math.min(0.66 * h - base, -(w / 2) / Math.tan(0.72))
    const L = 0.66 * h - py
    return { L, p: [px, py] as Pt, charm: charmSize }
  }, [])

  // Size each headline to its own text, once the fonts are in.
  React.useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    let alive = true
    const measure = () => {
      const r = el.getBoundingClientRect()
      const w = r.width
      const h = r.height
      const g = Math.max(16, Math.min(48, w * 0.034))
      const ctx = document.createElement("canvas").getContext("2d")
      if (!ctx) return
      ctx.font = "800 100px 'Baloo 2', 'Arial Black', sans-serif"
      const avail = w - 2 * g - 8
      const sizeOf = (t: string) => {
        const ls = lines(t)
        let widest = 0
        for (const l of ls) widest = Math.max(widest, ctx.measureText(l).width)
        const s = Math.max(28, Math.min((avail / widest) * 100, w * 0.125, (h * 0.3) / (ls.length * 0.9)))
        return { s, w: (widest * s) / 100, h: ls.length * 0.92 * s }
      }
      const q = questions.map(sizeOf)
      const a = answers.map(sizeOf)
      const all = q.concat(a)
      // The swap zone is the largest box any line takes, so a face is only
      // rewritten while every candidate would be hidden.
      const out: Fit = {
        q: q.map((x) => x.s),
        a: a.map((x) => x.s),
        w: Math.max(...all.map((x) => x.w)),
        h: Math.max(...all.map((x) => x.h)),
      }
      if (!alive) return
      live.current.fit = out
      live.current.w = w
      live.current.h = h
      setFit(out)
      setSize({ w, h })
    }
    measure()
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    if (fonts) {
      Promise.all([fonts.load("800 100px 'Baloo 2'"), fonts.load("600 16px 'Onest'")])
        .then(measure)
        .catch(() => {})
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      alive = false
      ro.disconnect()
    }
  }, [questions, answers])

  // The loop.
  React.useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const st = live.current
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    st.reduced = mq.matches
    const onMq = () => {
      st.reduced = mq.matches
    }
    mq.addEventListener("change", onMq)

    let raf = 0
    let last = performance.now()
    st.t0 = last
    let acc = 0
    let visible = true
    const io = new IntersectionObserver((es) => {
      visible = es[0] ? es[0].isIntersecting : true
    })
    io.observe(el)

    if (st.reduced) {
      st.s.a1 = 0
      st.s.a2 = 0
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dtw = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = st.w
      const h = st.h
      const f = st.fit
      if (!w || !h || !f || !visible) return
      const { L, p, charm: cs } = geo(w, h, st.reduced)
      const s = st.s
      const t = (now - st.t0) / 1000

      // --- control: pump just past the headline zone while idle -----------
      const cx = w / 2
      const cy = h * 0.42
      const zone = spanOf(p, cx - f.w / 2, cy - f.h / 2, cx + f.w / 2, cy + f.h / 2)
      const maxAmp = Math.asin(Math.max(0.08, (w / 2 - cs / 2 - 12) / Math.max(1, L)))
      const copyAmp = Math.min(maxAmp, Math.max(-zone[0], zone[1]) + 0.06)
      const idle = now - st.lastUser > 3200 && !st.drag
      let torque = 0
      if (!st.reduced && !st.drag && st.autoplay && idle && t > 1.6) torque = pumpTorque(s, Math.min(1.05, copyAmp + 0.03))

      // --- integrate -------------------------------------------------------
      acc += dtw
      let steps = 0
      while (acc >= SWING.dt && steps < 40) {
        stepSwing(s, torque, st.drag ? st.drag.to : null)
        acc -= SWING.dt
        steps++
      }
      if (steps >= 40) acc = 0

      // --- copy: a face changes only while hidden over the whole zone -------
      const a = s.a1
      const nextSide: "a" | "q" = a >= 0 ? "a" : "q"
      if (nextSide !== st.side) {
        st.side = nextSide
        setSide(nextSide)
      }
      const hid = hiddenSide(a, zone)
      let changed = false
      if (hid === "L") {
        if (st.armed.L) {
          st.faces = { L: (st.faces.L + 1) % st.na, R: st.faces.R }
          st.armed.L = false
          changed = true
        }
      } else st.armed.L = true
      if (hid === "R") {
        if (st.armed.R) {
          st.faces = { L: st.faces.L, R: (st.faces.R + 1) % st.nq }
          st.armed.R = false
          changed = true
        }
      } else st.armed.R = true
      if (changed) setFaces({ ...st.faces })

      // --- draw ------------------------------------------------------------
      const drop = st.reduced ? 1 : dropIn(t)
      const rl = L * drop
      const rx = p[0] + rl * Math.sin(a)
      const ry = p[1] + rl * Math.cos(a)
      const poly = rightOfLine(p, a, w, h)
      const fr = faceRRef.current
      if (fr) {
        fr.style.clipPath = poly.length
          ? "polygon(" + poly.map((q) => q[0].toFixed(2) + "px " + q[1].toFixed(2) + "px").join(",") + ")"
          : "polygon(0 0,0 0,0 0)"
      }
      const polyL = rightOfLine(p, a + Math.PI, w, h)
      const fl = faceLRef.current
      if (fl) {
        fl.style.clipPath = polyL.length
          ? "polygon(" + polyL.map((q) => q[0].toFixed(2) + "px " + q[1].toFixed(2) + "px").join(",") + ")"
          : "polygon(0 0,0 0,0 0)"
      }
      const sh = shadeRef.current
      if (sh) {
        sh.style.height = (L + h * 2).toFixed(0) + "px"
        sh.style.transform =
          "translate(" + p[0].toFixed(2) + "px," + p[1].toFixed(2) + "px) rotate(" + (-a).toFixed(5) + "rad) translateX(-100%)"
      }
      const rope = ropeRef.current
      const ropeSh = ropeShRef.current
      const ropeHi = ropeHiRef.current
      if (rope && ropeSh && ropeHi) {
        // The sheen sits on the lit (upper-left) side of the cord, so it still
        // reads on the dark face.
        const hx = -0.7 * Math.cos(a)
        const hy = 0.7 * Math.sin(a)
        for (const [ln, dx, dy] of [
          [rope, 0, 0],
          [ropeSh, 7, 11],
          [ropeHi, hx, hy],
        ] as [SVGLineElement, number, number][]) {
          ln.setAttribute("x1", (p[0] + dx).toFixed(2))
          ln.setAttribute("y1", (p[1] + dy).toFixed(2))
          ln.setAttribute("x2", (rx + dx).toFixed(2))
          ln.setAttribute("y2", (ry + dy).toFixed(2))
        }
      }
      const box = boxRef.current
      const ch = charmRef.current
      if (box && ch) {
        box.style.transform = "translate(" + (rx - cs / 2).toFixed(2) + "px," + (ry - cs * 0.012).toFixed(2) + "px)"
        ch.style.transform = "rotate(" + (-s.a2).toFixed(5) + "rad)"
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      mq.removeEventListener("change", onMq)
    }
  }, [geo])

  // Menu sheet: Escape closes, focus moves in and back out.
  React.useEffect(() => {
    if (!menu) return
    const root = rootRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const behind = Array.from(root?.querySelectorAll<HTMLElement>(".pwh-face, .pwh-charmbox") ?? [])
    behind.forEach((element) => element.setAttribute("inert", ""))
    const first = sheetRef.current?.querySelector<HTMLElement>("a")
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false)
        window.setTimeout(() => menuBtnRef.current?.focus(), 80)
        return
      }
      if (e.key !== "Tab") return
      const focusables = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])
      if (!focusables.length) return
      const firstItem = focusables[0]
      const lastItem = focusables[focusables.length - 1]
      if (!firstItem || !lastItem) return
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault()
        firstItem.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      behind.forEach((element) => element.removeAttribute("inert"))
      window.removeEventListener("keydown", onKey)
    }
  }, [menu])

  // --- input ---------------------------------------------------------------
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = rootRef.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }

  const kick = (dir: number, amount: number) => {
    const st = live.current
    st.s.w1 += dir * amount
    st.lastUser = performance.now()
  }
  const tugDir = () => {
    const s = live.current.s
    return s.w1 !== 0 ? Math.sign(s.w1) : -Math.sign(s.a1 || 1)
  }

  const onCharmDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = live.current
    if (!st.w) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { p } = geo(st.w, st.h, st.reduced)
    const q = local(e)
    const a = angleFrom(p, q)
    st.drag = { id: e.pointerId, to: a, hist: [[performance.now(), a]], moved: 0, x0: q[0], y0: q[1] }
    st.lastUser = performance.now()
  }
  const onCharmMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = live.current
    const d = st.drag
    if (!d || d.id !== e.pointerId) return
    const { p } = geo(st.w, st.h, st.reduced)
    const q = local(e)
    const a = Math.max(-1.2, Math.min(1.2, angleFrom(p, q)))
    d.to = a
    d.moved = Math.max(d.moved, Math.hypot(q[0] - d.x0, q[1] - d.y0))
    const now = performance.now()
    d.hist.push([now, a])
    while (d.hist.length > 2 && now - d.hist[0]![0] > 90) d.hist.shift()
    st.lastUser = now
  }
  const onCharmUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = live.current
    const d = st.drag
    if (!d || d.id !== e.pointerId) return
    st.drag = null
    st.lastUser = performance.now()
    if (d.moved < 6) {
      // A tap is a tug: send it the way it is already going.
      kick(tugDir(), 0.75)
      return
    }
    const h0 = d.hist[0]!
    const h1 = d.hist[d.hist.length - 1]!
    const dt = (h1[0] - h0[0]) / 1000
    if (dt > 0.008) st.s.w1 = Math.max(-3.2, Math.min(3.2, (h1[1] - h0[1]) / dt))
  }

  // Brushing the cord or charm with the mouse nudges it along.
  const onRootMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = live.current
    if (st.drag || e.pointerType !== "mouse" || !st.w) return
    const { L, p } = geo(st.w, st.h, st.reduced)
    const q = local(e)
    const prev = st.hover
    const now = performance.now()
    st.hover = [q[0], q[1], now]
    if (!prev || now - prev[2] > 80) return
    const a = st.s.a1
    const c = Math.cos(a)
    const s = Math.sin(a)
    const along = (q[0] - p[0]) * s + (q[1] - p[1]) * c
    const across = (q[0] - p[0]) * c - (q[1] - p[1]) * s
    if (along < 0 || along > L * 1.08 || Math.abs(across) > 26) return
    const mv = (q[0] - prev[0]) * c - (q[1] - prev[1]) * s
    st.s.w1 += Math.max(-0.12, Math.min(0.12, (mv / L) * 1.6))
    st.lastUser = now
  }

  const onCharmKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault()
      kick(e.key === "ArrowLeft" ? -1 : 1, 0.6)
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      kick(tugDir(), 0.75)
    }
  }

  const { charm: charmSize } = geo(size.w || 1440, size.h || 900, false)
  const overlayAnswers = side === "a"
  const overlayList = overlayAnswers ? answers : questions
  const overlayIndex = overlayAnswers ? faces.L % Math.max(1, answers.length) : faces.R % Math.max(1, questions.length)
  const overlaySize = fit ? (overlayAnswers ? fit.a[overlayIndex] : fit.q[overlayIndex]) : 0

  const renderFace = (side: "L" | "R") => {
    const bone = side === "L"
    const bg = bone ? BONE : INK
    const fg = bone ? INK : BONE
    const photo = bone ? afterImage : beforeImage
    const photoMobile = bone ? afterImageMobile : beforeImageMobile
    // The dark face is the one people interact with; the light face is its
    // mirror image and stays out of the accessibility tree and tab order.
    const tab = bone ? -1 : undefined
    return (
      <div
        ref={bone ? faceLRef : faceRRef}
        className={"pwh-face" + (bone ? " pwh-face--bone" : " pwh-face--dark")}
        aria-hidden={bone ? true : undefined}
        style={{ background: bg, color: fg, zIndex: bone ? 0 : 2 }}
      >
        {photo ? (
          <picture>
            {photoMobile ? <source media="(max-width: 900px), (max-aspect-ratio: 6/5)" srcSet={photoMobile} /> : null}
            <img className="pwh-photo" src={photo} alt="" draggable={false} />
          </picture>
        ) : null}
        {photo ? <div className={"pwh-veil " + (bone ? "pwh-veil--bone" : "pwh-veil--dark")} aria-hidden="true" /> : null}
        <div className="pwh-wash" />
        <header className="pwh-bar pwh-fade">
          <a className="pwh-logo" href="#topo" tabIndex={tab}>
            {brand}
          </a>
          <nav aria-label="Principal">
            <ul className="pwh-links">
              {links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} tabIndex={tab}>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="pwh-tools">
            <a className="pwh-tool" href="/entrar" tabIndex={tab}>
              Entrar
            </a>
            <button
              ref={bone ? undefined : menuBtnRef}
              type="button"
              className="pwh-tool pwh-menu"
              tabIndex={tab}
              aria-expanded={menu}
              aria-label="Menu"
              onClick={() => setMenu(true)}
            >
              <MenuIcon />
            </button>
          </div>
        </header>
      </div>
    )
  }

  return (
    <div
      ref={rootRef}
      className={"pwh-root" + (className ? " " + className : "")}
      onPointerMove={onRootMove}
      style={
        {
          height,
          width: "100%",
          "--color-background": INK,
          "--color-foreground": BONE,
          background: INK,
          color: BONE,
        } as React.CSSProperties
      }
    >
      <style>{css}</style>
      {renderFace("L")}
      <div ref={shadeRef} className="pwh-shade" style={{ zIndex: 1 }} />
      {renderFace("R")}
      <div className="pwh-copy">
        <h1
          className={"pwh-head pwh-head--overlay" + (overlayAnswers ? " pwh-head--overlay-ink" : "")}
          style={{
            fontSize: overlaySize ? overlaySize.toFixed(2) + "px" : "11cqw",
            visibility: fit ? "visible" : "hidden",
          }}
        >
          {lines(overlayList[overlayIndex] ?? "").map((line, index) => (
            <span key={index} className="pwh-line pwh-in" style={{ animationDelay: (0.55 + index * 0.09).toFixed(2) + "s" }}>
              {line}
            </span>
          ))}
        </h1>
        <div className="pwh-foot pwh-foot--overlay">
          <p className="pwh-tagline">{tagline}</p>
          <a className="pwh-cta" href={ctaHref} style={{ background: "var(--mint)", color: "var(--ink)" }}>
            {ctaLabel}
            <ArrowIcon />
          </a>
        </div>
      </div>
      <svg className="pwh-rope" aria-hidden="true">
        <line ref={ropeShRef} stroke="rgba(0,0,0,.28)" strokeWidth={3.4} strokeLinecap="round" />
        <line ref={ropeRef} stroke="rgba(71,215,184,.7)" strokeWidth={2.4} strokeLinecap="round" />
        <line ref={ropeHiRef} stroke="rgba(255,255,255,.55)" strokeWidth={0.8} strokeLinecap="round" />
      </svg>
      <div ref={boxRef} className="pwh-charmbox" style={{ width: charmSize, height: charmSize }}>
        <button
          ref={charmRef}
          type="button"
          className="pwh-charm"
          aria-label="Balançar o pêndulo para revelar o outro lado"
          onPointerDown={onCharmDown}
          onPointerMove={onCharmMove}
          onPointerUp={onCharmUp}
          onPointerCancel={onCharmUp}
          onKeyDown={onCharmKey}
          style={{ width: charmSize, height: charmSize }}
        >
          <img src={charm} alt="" width={Math.round(charmSize)} height={Math.round(charmSize)} draggable={false} />
        </button>
        <span className="pwh-charm-hint" aria-hidden="true">arraste</span>
      </div>
      <div
        ref={sheetRef}
        className="pwh-sheet"
        data-open={menu}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        style={{ background: INK, color: BONE }}
      >
        <span className="pwh-sheet-splash" aria-hidden="true" />
        <div className="pwh-sheet-top">
          <span className="pwh-logo">{brand}</span>
          <button
            type="button"
            className="pwh-tool"
            aria-label="Fechar menu"
            tabIndex={menu ? undefined : -1}
            onClick={() => {
              setMenu(false)
              window.setTimeout(() => menuBtnRef.current?.focus(), 80)
            }}
          >
            <CloseIcon />
          </button>
        </div>
        <ul>
          {links.map((l) => (
            <li key={l.href}>
              <a href={l.href} tabIndex={menu ? undefined : -1} onClick={() => setMenu(false)}>
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <a
          className="pwh-cta"
          href={ctaHref}
          tabIndex={menu ? undefined : -1}
          onClick={() => setMenu(false)}
          style={{ background: BONE, color: INK, alignSelf: "flex-start" }}
        >
          {ctaLabel}
          <ArrowIcon />
        </a>
      </div>
      <p style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", margin: 0 }} aria-live="polite">
        {lines(questions[faces.R % questions.length] ?? "").join(" ") + " " + lines(answers[faces.L % answers.length] ?? "").join(" ")}
      </p>
    </div>
  )
}

// Drop-in: the cord pays out from 55% to full length with a springy landing.
function dropIn(t: number) {
  const u = Math.max(0, t - 0.15)
  if (u <= 0) return 0.55
  const k = 1 - Math.exp(-5.2 * u) * Math.cos(7.5 * u)
  return 0.55 + 0.45 * Math.min(1.04, k)
}

export default PendulumWipeHero
