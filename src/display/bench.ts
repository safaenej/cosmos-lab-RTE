/* The optical bench: a 3D drawing driven by the same setup as the calculation.
   Lengths along the path are to scale. Widths are magnified by one common factor, shown on the page.
   Photons are drawn with the real probability laws: free path, albedo, phase function. */
import type { Path, Phase, Problem, Surface } from '../types.js';
import { phaseFn, sampler, type Sampler } from '../physics/phase.js';
import { samplePoint } from '../physics/surfaces.js';

type Vec = [number, number, number];
type Label = 'source' | 'medium' | 'detector';
type Fate = 'direct' | 'detected' | 'scattered' | 'missed' | 'absorbed';
/** q: corners of the path, L: distance at each corner, s: distance travelled, v: speed. */
interface Photon {
  q: Vec[];
  L: number[];
  fate: Fate;
  s: number;
  v: number;
}
/** k: magnification of widths, R0 and tan: radius and opening of the drawn beam. */
interface Scene {
  c: Drawn;
  tau: number;
  k: number;
  rel: number;
  pick: Path[];
  vac: number;
  color: THREE.Color;
  smp: Sampler;
  R0: number;
  tan: number;
}
type Drawn = Omit<Problem, 'phase'>;
/** c: setup in metres, rel: signal over the signal without medium, vac: signal without medium for 1 W. */
export interface BenchInput {
  c: Drawn;
  tau: number;
  rgb: number[];
  phase: Phase;
  pick: Path[];
  vac: number;
  rel: number;
}
export interface Bench {
  /** Returns the magnification of widths relative to the path. */
  update(o: BenchInput): number;
  photons(v: boolean): void;
  detected(v: boolean): void;
  redraw(): void;
}
const mix = (a: Vec, b: Vec, t: number): Vec => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];

export function createBench(canvas: HTMLCanvasElement, onLabels: (p: Record<Label, [number, number]>) => void): Bench {
  const T = THREE,
    still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  R.outputEncoding = T.sRGBEncoding;
  R.setClearColor(0x1f2427);
  const scene = new T.Scene();
  scene.fog = new T.Fog(0x1f2427, 15, 34);
  const cam = new T.PerspectiveCamera(30, 2, 0.1, 80),
    Y0 = 0,
    FLOOR = -2.35,
    X0 = -6,
    LX = 12;
  let yaw = -0.42,
    pitch = 0.2,
    dist = 20,
    S: Scene | null = null,
    showP = true,
    showD = true,
    t0 = 0,
    vis = true;
  const photons: Photon[] = [];

  scene.add(new T.HemisphereLight(0x9fb4c4, 0x14181b, 0.55));
  const key = new T.DirectionalLight(0xffffff, 0.75);
  key.position.set(3, 8, 6);
  scene.add(key);
  const rim = new T.DirectionalLight(0x9cc4e6, 0.5);
  rim.position.set(-6, 3, -7);
  scene.add(rim);
  const lampA = new T.PointLight(0xffffff, 1.2, 9),
    lampB = new T.PointLight(0xffffff, 0.6, 6);
  scene.add(lampA, lampB);

  /* optical table with its grid of threaded holes */
  const g = document.createElement('canvas');
  g.width = g.height = 256;
  const x = g.getContext('2d')!;
  x.fillStyle = '#1a1f23';
  x.fillRect(0, 0, 256, 256);
  for (const i of [64, 192])
    for (const j of [64, 192]) {
      x.fillStyle = '#2c3439';
      x.beginPath();
      x.arc(i, j, 15, 0, 7);
      x.fill();
      x.fillStyle = '#07090a';
      x.beginPath();
      x.arc(i, j, 11, 0, 7);
      x.fill();
    }
  const tex = new T.CanvasTexture(g);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(16, 7);
  tex.anisotropy = 8;
  tex.encoding = T.sRGBEncoding;
  const table = new T.Mesh(new T.PlaneGeometry(22, 9.6), new T.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.45 }));
  table.rotation.x = -Math.PI / 2;
  table.position.y = FLOOR; // not shown: the model has no floor
  const edge = new T.Mesh(new T.BoxGeometry(22, 0.5, 9.6), new T.MeshStandardMaterial({ color: 0x20262a, roughness: 0.5, metalness: 0.6 }));
  edge.position.y = FLOOR - 0.26;

  const metal = new T.MeshStandardMaterial({ color: 0x3a434a, roughness: 0.38, metalness: 0.75 }),
    steel = new T.MeshStandardMaterial({ color: 0x9aa5ad, roughness: 0.3, metalness: 0.85 });
  const add = (extra: THREE.ShaderMaterialParameters) => ({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, ...extra });
  const uni = {
    color: { value: new T.Color() },
    tau: { value: 1 },
    z1: { value: 0 },
    z2: { value: 1 },
    R0: { value: 0.1 },
    tan: { value: 0 },
    time: { value: 0 },
    vis: { value: 1 },
    show: { value: 1 },
    gauss: { value: 0 },
    dpr: { value: 1 },
  };
  /* irradiance of the direct beam along the path, compressed (power 0.42) so that weak light stays visible */
  const LAW = `uniform float tau,z1,z2,R0,tan;
    float direct(float s){ float q=clamp((s-z1)/max(1e-6,z2-z1),0.,1.); float r=R0/(R0+s*tan); return pow(exp(-tau*q)*r*r,.42); }`;

  /* beam: nested translucent shells */
  const beamMat = new T.ShaderMaterial(
    add({
      uniforms: uni,
      side: T.DoubleSide,
      vertexShader: `attribute float s; attribute float shell; varying float vs,vk; varying vec3 vn,vv; void main(){ vs=s; vk=shell; vec4 p=modelViewMatrix*vec4(position,1.); vn=normalMatrix*normal; vv=-p.xyz; gl_Position=projectionMatrix*p; }`,
      fragmentShader:
        LAW +
        `uniform vec3 color; uniform float vis; varying float vs,vk; varying vec3 vn,vv;
      void main(){ float f=abs(dot(normalize(vn),normalize(vv))); float inside=step(z1-1e-5,vs)*step(vs,z2+1e-5); float b=direct(vs)*mix(.3,vis,inside);
      gl_FragColor=vec4(mix(color,vec3(1.)*max(color.r,color.b),vk*.12*b)*b*pow(f,1.6)*mix(.34,.95,vk),1.); }`,
    }),
  );
  const beam = new T.Mesh(new T.BufferGeometry(), beamMat);
  beam.frustumCulled = false;
  scene.add(beam);

  /* light thrown on the table by the beam */
  const glow = new T.Mesh(
    new T.PlaneGeometry(12, 5, 60, 1),
    new T.ShaderMaterial(
      add({
        uniforms: uni,
        vertexShader: `varying vec2 q; void main(){ q=vec2(uv.x,uv.y*2.-1.); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader:
          LAW +
          `uniform vec3 color; uniform float vis; varying vec2 q; void main(){ float inside=smoothstep(z1-.02,z1+.02,q.x)*(1.-smoothstep(z2-.02,z2+.02,q.x)); gl_FragColor=vec4(color*direct(q.x)*exp(-q.y*q.y*5.)*mix(.05,.2,inside*vis)*smoothstep(0.,.05,q.x)*smoothstep(1.,.95,q.x),1.); }`,
      }),
    ),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = FLOOR + 0.012;

  /* suspended particles, lit by the local direct irradiance */
  const ND = 11000,
    dp = new Float32Array(ND * 3),
    ds = new Float32Array(ND);
  for (let i = 0; i < ND; i++) {
    dp[3 * i] = Math.random();
    dp[3 * i + 1] = Math.random();
    dp[3 * i + 2] = Math.random();
    ds[i] = Math.random();
  }
  const dg = new T.BufferGeometry();
  dg.setAttribute('position', new T.BufferAttribute(dp, 3));
  dg.setAttribute('seed', new T.BufferAttribute(ds, 1));
  const dust = new T.Points(
    dg,
    new T.ShaderMaterial(
      add({
        uniforms: uni,
        vertexShader:
          LAW +
          `attribute float seed; uniform float time,show,dpr,gauss,vis; varying float b; varying float a;
      void main(){ float s=mix(z1,z2,position.x); float y=fract(position.y-time*(.004+.012*seed)); vec3 p=vec3(${X0.toFixed(1)}+${LX.toFixed(1)}*s, mix(-4.6,4.6,y)+.05*sin(time*.7+seed*40.), mix(-5.5,5.5,position.z)+.07*sin(time*.5+seed*90.));
      float r=length(p.yz), w=R0+s*tan; float in_=gauss>.5?exp(-2.*r*r/(w*w)):1.-smoothstep(w*.92,w*1.06+.015,r); b=direct(s)*in_; a=step(seed,show)*smoothstep(0.,.3,y)*smoothstep(1.,.7,y)*smoothstep(0.,.25,position.z)*smoothstep(1.,.75,position.z);
      vec4 q=modelViewMatrix*vec4(p,1.); gl_PointSize=dpr*(1.7+2.4*fract(seed*7.)+b*2.2)*20./-q.z; gl_Position=projectionMatrix*q; }`,
        fragmentShader: `uniform vec3 color; uniform float vis; varying float b,a; void main(){ float vis2=vis; float d=length(gl_PointCoord-.5)*2.; float k=pow(max(0.,1.-d),1.6); gl_FragColor=vec4((vec3(.55,.62,.68)*.42+color*.10*vis2+mix(color,vec3(1.),.55*b)*b*2.4)*k*a,1.); }`,
      }),
    ),
  );
  dust.frustumCulled = false;
  scene.add(dust);

  /* photons: heads and trails */
  const NP = 110,
    SEG = 12,
    hp = new Float32Array(NP * 3),
    hc = new Float32Array(NP),
    hs = new Float32Array(NP),
    hk = new Float32Array(NP * 3),
    lk = new Float32Array(NP * SEG * 6),
    lp = new Float32Array(NP * SEG * 6),
    la = new Float32Array(NP * SEG * 2);
  const hg = new T.BufferGeometry();
  hg.setAttribute('position', new T.BufferAttribute(hp, 3));
  hg.setAttribute('a', new T.BufferAttribute(hc, 1));
  hg.setAttribute('sz', new T.BufferAttribute(hs, 1));
  hg.setAttribute('col', new T.BufferAttribute(hk, 3));
  const heads = new T.Points(
    hg,
    new T.ShaderMaterial(
      add({
        uniforms: uni,
        vertexShader: `attribute float a,sz; attribute vec3 col; uniform float dpr; varying float k; varying vec3 color; void main(){ k=a; color=col; vec4 q=modelViewMatrix*vec4(position,1.); gl_PointSize=dpr*sz*20./-q.z; gl_Position=projectionMatrix*q; }`,
        fragmentShader: `varying vec3 color; varying float k; void main(){ float d=length(gl_PointCoord-.5)*2.; float c=pow(max(0.,1.-d),2.2); gl_FragColor=vec4(mix(color,vec3(1.),c*c*.4),min(1.,c*k*1.5)); }`,
      }),
    ),
  );
  heads.material.blending = T.NormalBlending;
  heads.renderOrder = 6;
  heads.frustumCulled = false;
  scene.add(heads);
  const lg = new T.BufferGeometry();
  lg.setAttribute('position', new T.BufferAttribute(lp, 3));
  lg.setAttribute('a', new T.BufferAttribute(la, 1));
  lg.setAttribute('col', new T.BufferAttribute(lk, 3));
  const lineMat = new T.ShaderMaterial(
    add({
      uniforms: uni,
      vertexShader: `attribute float a; attribute vec3 col; varying float k; varying vec3 color; void main(){ k=a; color=col; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 color; varying float k; void main(){ gl_FragColor=vec4(color,min(1.,k)); }`,
    }),
  );
  lineMat.blending = T.NormalBlending;
  const trails = new T.LineSegments(lg, lineMat);
  trails.frustumCulled = false;
  trails.renderOrder = 5;
  scene.add(trails);
  const detected = new T.LineSegments(new T.BufferGeometry(), lineMat);
  detected.frustumCulled = false;
  detected.renderOrder = 4;
  scene.add(detected);

  const parts = new T.Group();
  scene.add(parts);
  const halo = () => ({ map: soft(), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const flare = new T.Sprite(new T.SpriteMaterial(halo())),
    spot = new T.Sprite(new T.SpriteMaterial(halo()));
  scene.add(flare, spot);
  function soft(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const q = c.getContext('2d')!,
      r = q.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.18, 'rgba(255,255,255,.55)');
    r.addColorStop(0.5, 'rgba(255,255,255,.12)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = r;
    q.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }

  const shapeOf = (s: Surface, k: number) => {
    const p = new T.Shape();
    if (s.shape === 'rect') {
      const w = (s.w * k) / 2,
        h = (s.h * k) / 2;
      p.moveTo(-w, -h);
      p.lineTo(w, -h);
      p.lineTo(w, h);
      p.lineTo(-w, h);
      p.closePath();
    } else {
      p.absarc(0, 0, Math.max(0.012, (s.shape === 'point' ? 0 : s.r) * k), 0, 2 * Math.PI, false);
      if (s.shape === 'ring') {
        const q = new T.Path();
        q.absarc(0, 0, s.rin * k, 0, 2 * Math.PI, true);
        p.holes.push(q);
      }
    }
    return p;
  };
  const half = (s: Surface): number => (s.shape === 'rect' ? Math.max(s.w, s.h) / 2 : s.shape === 'point' ? 0 : s.r);

  function build(S: Scene): void {
    while (parts.children.length) {
      const m = parts.children.pop() as Partial<THREE.Mesh>;
      m.geometry && m.geometry.dispose();
    }
    const { c, k } = S,
      src = c.source,
      det = c.det,
      put = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0) => {
        const m = new T.Mesh(geo, mat);
        m.position.set(px, py, pz);
        m.rotation.set(rx, ry, rz);
        parts.add(m);
      };
    // source
    const rs = Math.max(0.3, half(src) * k * 1.3),
      laser = src.emission !== 'lambert',
      len = laser ? 1.9 : 0.55;
    if (laser) {
      put(new T.CylinderGeometry(rs, rs, len, 48), metal, X0 - len / 2 - 0.03, Y0, 0, 0, 0, Math.PI / 2);
      put(new T.CylinderGeometry(rs * 1.12, rs * 1.12, 0.16, 48), steel, X0 - 0.12, Y0, 0, 0, 0, Math.PI / 2);
      put(new T.CylinderGeometry(rs * 1.05, rs * 1.05, 0.1, 48), steel, X0 - len * 0.72, Y0, 0, 0, 0, Math.PI / 2);
    } else {
      put(new T.CylinderGeometry(rs * 1.25, rs * 1.25, 0.14, 48), steel, X0 - 0.1, Y0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 5; i++)
        put(new T.CylinderGeometry(rs * 1.1, rs * 1.1, 0.05, 40), metal, X0 - 0.24 - i * 0.1, Y0, 0, 0, 0, Math.PI / 2);
    }
    put(
      new T.ShapeGeometry(shapeOf(src, k), 48),
      new T.MeshBasicMaterial({ color: S.color.clone().lerp(new T.Color(1, 1, 1), 0.55), side: T.DoubleSide }),
      X0 + 0.004,
      Y0,
      0,
      0,
      Math.PI / 2,
    );
    // detector, facing the source
    const dy = Y0 + det.y * k,
      dz = -det.x * k,
      rd = Math.max(0.3, half(det) * k * 1.22),
      XD = X0 + LX;
    if (det.shape === 'rect') {
      put(new T.BoxGeometry(0.75, det.h * k * 1.2 + 0.16, det.w * k * 1.2 + 0.16), metal, XD + 0.4, dy, dz);
    } else {
      put(new T.CylinderGeometry(rd, rd, 0.75, 56), metal, XD + 0.4, dy, dz, 0, 0, Math.PI / 2);
      put(new T.CylinderGeometry(rd * 1.06, rd * 1.06, 0.12, 56), steel, XD + 0.1, dy, dz, 0, 0, Math.PI / 2);
    }
    const lit = Math.pow(Math.min(1, S.rel), 0.3);
    put(
      new T.ShapeGeometry(shapeOf(det, k), 56),
      new T.MeshBasicMaterial({ color: new T.Color(0x24343f).lerp(new T.Color(0x9fb0ba), 0.45 * lit), side: T.DoubleSide }),
      XD + 0.02,
      dy,
      dz,
      0,
      Math.PI / 2,
    );
    // field of view: rays that graze the acceptance cone
    const pts: number[] = [],
      reach = 1.7,
      slope = Math.min(3, (Math.tan(Math.min(1.5, det.fov)) * k * c.L) / LX),
      hd = det.shape === 'rect' ? [(det.h * k) / 2, (det.w * k) / 2] : [det.r * k, det.r * k];
    for (const s of [-1, 1]) {
      pts.push(
        XD,
        dy + s * hd[0],
        dz,
        XD - reach,
        dy + s * (hd[0] + reach * slope),
        dz,
        XD,
        dy,
        dz + s * hd[1],
        XD - reach,
        dy,
        dz + s * (hd[1] + reach * slope),
      );
    }
    const fg = new T.BufferGeometry();
    fg.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    const fl = new T.LineSegments(
      fg,
      new T.LineDashedMaterial({ color: 0xaebac2, dashSize: 0.09, gapSize: 0.07, transparent: true, opacity: 0.6 }),
    );
    fl.computeLineDistances();
    parts.add(fl);
    // medium: entrance and exit planes only, because it has no side walls
    const a = X0 + (LX * c.z1) / c.L + 0.02,
      b = X0 + (LX * c.z2) / c.L - 0.02,
      pl: number[] = [];
    for (const x of [a, b])
      for (const [y0, z0, y1, z1] of [
        [1.1, -2.45, 2.31, -2.45],
        [2.31, -2.45, 2.31, -1.2],
        [2.31, 1.2, 2.31, 2.45],
        [2.31, 2.45, 1.1, 2.45],
        [-1.1, 2.45, -2.31, 2.45],
        [-2.31, 2.45, -2.31, 1.2],
        [-2.31, -1.2, -2.31, -2.45],
        [-2.31, -2.45, -1.1, -2.45],
      ])
        pl.push(x, y0, z0, x, y1, z1);
    const pg = new T.BufferGeometry();
    pg.setAttribute('position', new T.Float32BufferAttribute(pl, 3));
    parts.add(new T.LineSegments(pg, new T.LineBasicMaterial({ color: 0x8fa6b5, transparent: true, opacity: 0.45 })));
  }

  function shells(S: Scene): void {
    // beam geometry for the drawn opening angle
    const { c, k } = S,
      s = c.source,
      n = 80,
      m = 40,
      P: number[] = [],
      N: number[] = [],
      Sx: number[] = [],
      K: number[] = [],
      I: number[] = [],
      W = s.shape === 'rect' ? (s.w * k) / 2 : 0,
      Hh = s.shape === 'rect' ? (s.h * k) / 2 : 0,
      sh = s.shape === 'gauss' ? [0.3, 0.6, 1] : s.shape === 'rect' ? [0.55, 1] : [0.5, 1];
    sh.forEach((f, j) => {
      const base = P.length / 3;
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          g = u * S.tan;
        for (let q = 0; q <= m; q++) {
          const t = (2 * Math.PI * q) / m,
            ct = Math.cos(t),
            st = Math.sin(t);
          let y: number, z: number;
          if (W) {
            const e = 0.28,
              sy = Math.sign(st) * Math.abs(st) ** e,
              sz = Math.sign(ct) * Math.abs(ct) ** e;
            y = (Hh + g) * sy * f;
            z = (W + g) * sz * f;
          } else {
            const r = (S.R0 + g) * f;
            y = r * st;
            z = r * ct;
          }
          const l = Math.hypot(y, z);
          if (l > 6) {
            y *= 6 / l;
            z *= 6 / l;
          }
          P.push(X0 + LX * u, Y0 + y, z);
          N.push(0, st, ct);
          Sx.push(u);
          K.push(sh.length < 2 ? 0 : 1 - j / (sh.length - 1));
        }
      }
      for (let i = 0; i < n; i++)
        for (let q = 0; q < m; q++) {
          const a = base + i * (m + 1) + q,
            b = a + m + 1;
          I.push(a, b, a + 1, b, b + 1, a + 1);
        }
    });
    beam.geometry.dispose();
    const G = new T.BufferGeometry();
    G.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    G.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
    G.setAttribute('s', new T.Float32BufferAttribute(Sx, 1));
    G.setAttribute('shell', new T.Float32BufferAttribute(K, 1));
    G.setIndex(I);
    beam.geometry = G;
  }

  /* colour shows the fate of the light: direct to the detector, scattered into it, scattered elsewhere, or lost */
  const FATE: Record<Fate, Vec> = {
    direct: [0.12, 0.95, 0.3],
    detected: [1, 0.16, 0.12],
    scattered: [0.25, 0.56, 1],
    missed: [1, 0.78, 0.16],
    absorbed: [0.74, 0.3, 1],
  };
  const onDet = (S: Scene, p: number[]): boolean => {
    const q = S.c.det,
      x = p[0] - q.x,
      y = p[1] - q.y,
      r = Math.hypot(x, y);
    return q.shape === 'rect' ? Math.abs(x) <= q.w / 2 && Math.abs(y) <= q.h / 2 : r <= q.r && (q.shape !== 'ring' || r >= q.rin);
  };
  /* one photon, traced with the real laws, in metres */
  const map = (S: Scene, p: number[]): Vec => [X0 + (LX * p[2]) / S.c.L, Y0 + p[1] * S.k, -p[0] * S.k];
  function trace(S: Scene): Photon {
    const c = S.c,
      s = c.source,
      o = samplePoint(s, Math.random(), Math.random()),
      rnd = Math.random;
    let cs =
      s.emission === 'collimated' ? 1 : s.emission === 'lambert' ? Math.sqrt(1 - rnd()) : 1 - rnd() * 2 * Math.sin(s.theta0 / 2) ** 2;
    cs = Math.max(cs, 1e-3);
    const a = 2 * Math.PI * rnd(),
      sn = Math.sqrt(1 - cs * cs),
      d = [sn * Math.cos(a), sn * Math.sin(a), cs],
      P = [[o[0], o[1], 0]],
      at = (p: number[], l: number, q = d) => [p[0] + q[0] * l, p[1] + q[1] * l, p[2] + q[2] * l];
    const beta = S.tau / (c.z2 - c.z1),
      l = beta > 0 ? -Math.log(1 - rnd()) / beta : Infinity,
      p1 = at(P[0], c.z1 / cs + l);
    if (!(p1[2] < c.z2)) {
      const e = at(P[0], c.L / cs);
      P.push(e);
      return finish(S, P, cs >= Math.cos(c.det.fov) && onDet(S, e) ? 'direct' : 'missed');
    }
    P.push(p1);
    if (rnd() > c.omega) return finish(S, P, 'absorbed');
    const om = S.smp.omega(rnd()),
      mu = 1 - om,
      st = Math.sqrt(Math.max(0, om * (2 - om))),
      f = 2 * Math.PI * rnd(),
      ca = st * Math.cos(f),
      sa = st * Math.sin(f);
    const e =
      sn < 1e-6
        ? [ca, sa, mu]
        : [(ca * d[0] * cs) / sn - (sa * d[1]) / sn + d[0] * mu, (ca * d[1] * cs) / sn + (sa * d[0]) / sn + d[1] * mu, -ca * sn + cs * mu];
    const l2 = -Math.log(1 - rnd()) / beta,
      out = e[2] > 0 ? (c.z2 - p1[2]) / e[2] : (c.z1 - p1[2]) / e[2],
      end = e[2] > 0 ? (c.L - p1[2]) / e[2] : -p1[2] / e[2];
    const z = at(p1, l2 < out ? l2 : Math.min(end, 4 * c.L), e);
    P.push(z);
    if (l2 < out && rnd() > c.omega) return finish(S, P, 'absorbed'); // absorbed after one deflection
    return finish(S, P, l2 >= out && e[2] > 0 && e[2] >= Math.cos(c.det.fov) && onDet(S, z) ? 'detected' : 'scattered');
  }
  function finish(S: Scene, P: number[][], fate: Fate): Photon {
    const q = P.map(p => map(S, p));
    for (let i = 1; i < q.length; i++) {
      const r = Math.hypot(q[i][1], q[i][2]);
      if (r > 6) {
        const a = q[i - 1],
          ra = Math.hypot(a[1], a[2]),
          t = r > ra ? Math.min(1, Math.max(0.02, (6 - ra) / (r - ra))) : 1;
        q[i] = mix(a, q[i], t);
      }
    }
    const L = [0];
    for (let i = 1; i < q.length; i++) L.push(L[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1], q[i][2] - q[i - 1][2]));
    return { q, L, fate, s: 0, v: 5.2 };
  }
  /* light scattered into the detector is rare, so some photons follow the calculated paths that do arrive */
  const arriving = (S: Scene): Photon => {
    const q = S.pick[Math.floor(Math.random() * S.pick.length)];
    return finish(
      S,
      [
        [q[0], q[1], 0],
        [q[2], q[3], q[4]],
        [q[5], q[6], S.c.L],
      ],
      'detected',
    );
  };
  const straight = (S: Scene): Photon => {
    for (let n = 0; n < 60; n++) {
      const a = samplePoint(S.c.source, Math.random(), Math.random()),
        b =
          S.c.source.emission === 'collimated'
            ? a
            : samplePoint(S.c.det, Math.random(), Math.random()).map((v, i) => v + (i ? S.c.det.y : S.c.det.x)),
        L = S.c.L,
        cs = L / Math.hypot(b[0] - a[0], b[1] - a[1], L),
        e = S.c.source.emission;
      if (cs >= Math.cos(S.c.det.fov) && onDet(S, b) && (e !== 'cone' || cs >= Math.cos(S.c.source.theta0)))
        return finish(
          S,
          [
            [a[0], a[1], 0],
            [b[0], b[1], L],
          ],
          'direct',
        );
    }
    return trace(S);
  };
  const fresh = (S: Scene, i: number): Photon => (i < 16 && S.pick.length ? arriving(S) : i < 30 && S.vac > 0 ? straight(S) : trace(S));
  const along = (p: Photon, s: number): Vec => {
    s = Math.max(0, Math.min(s, p.L[p.L.length - 1]));
    let i = 1;
    while (i < p.L.length - 1 && s > p.L[i]) i++;
    const t = (s - p.L[i - 1]) / Math.max(1e-9, p.L[i] - p.L[i - 1]);
    return mix(p.q[i - 1], p.q[i], t);
  };

  function step(S: Scene, dt: number): void {
    for (let i = 0; i < NP; i++) {
      let p = photons[i];
      if (!p) {
        p = photons[i] = fresh(S, i);
        p.s = Math.random() * (p.L[p.L.length - 1] + 5) - 5;
      }
      p.s += p.v * dt;
      const end = p.L[p.L.length - 1],
        over = p.s - end;
      if (over > 1.6) {
        p = photons[i] = fresh(S, i);
        p.s = -Math.random() * (i < 30 ? 9 : 1.5);
      }
      const on = showP && p.s > 0,
        h = along(p, p.s),
        fade = over > 0 ? Math.max(0, 1 - over / (p.fate === 'absorbed' ? 1.2 : 0.7)) : 1,
        turned = (p.fate === 'scattered' || p.fate === 'detected') && p.s > p.L[1],
        flash = p.fate !== 'direct' && p.fate !== 'missed' ? Math.max(0, 1 - Math.abs(p.s - p.L[1]) / 0.35) : 0;
      const f = FATE[p.fate];
      hk.set(f, 3 * i);
      hp.set(h, 3 * i);
      hc[i] = on ? fade * (0.8 + flash) : 0;
      hs[i] = 7 + 13 * flash + (over > 0 && p.fate === 'absorbed' ? 6 * over : 0);
      for (let k = 0; k < SEG; k++) {
        const a = along(p, p.s - k * 0.12),
          b = along(p, p.s - (k + 1) * 0.12);
        lp.set(a, (i * SEG + k) * 6);
        lp.set(b, (i * SEG + k) * 6 + 3);
        lk.set(f, (i * SEG + k) * 6);
        lk.set(f, (i * SEG + k) * 6 + 3);
        const w = on ? fade * (turned ? 0.9 : 0.75) : 0;
        la[(i * SEG + k) * 2] = w * (1 - k / SEG) ** 1.5;
        la[(i * SEG + k) * 2 + 1] = w * (1 - (k + 1) / SEG) ** 1.5;
      }
    }
    for (const q of [
      hg.attributes.position,
      hg.attributes.a,
      hg.attributes.sz,
      hg.attributes.col,
      lg.attributes.col,
      lg.attributes.position,
      lg.attributes.a,
    ])
      q.needsUpdate = true;
  }

  function size(): void {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const px = R.getPixelRatio();
    if (canvas.width !== Math.round(w * px) || canvas.height !== Math.round(h * px)) {
      R.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    dist = Math.max(14.2, 31 / Math.max(0.5, cam.aspect) + 2.6);
  }
  function draw(now: number): void {
    const dt = Math.min(0.05, (now - t0) / 1000 || 0.016);
    t0 = now;
    if (!S) return;
    size();
    uni.time.value += dt;
    if (!still) step(S, dt);
    const cx = Math.cos(pitch) * Math.sin(yaw),
      cz = Math.cos(pitch) * Math.cos(yaw);
    cam.position.set(cx * dist, Math.sin(pitch) * dist - 0.2, cz * dist);
    cam.lookAt(0, -0.35, 0);
    uni.dpr.value = R.getPixelRatio();
    R.render(scene, cam);
    const at = (a: number, b: number, c: number): [number, number] => {
      const v = new T.Vector3(a, b, c).project(cam);
      return [(v.x + 1) / 2, (1 - v.y) / 2];
    };
    const m = (S.c.z1 + S.c.z2) / 2 / S.c.L;
    onLabels({ source: at(X0 - 0.7, 1.75, 0), medium: at(X0 + LX * m, 2.75, 0), detector: at(X0 + LX + 0.3, 1.75, 0) });
  }
  let raf = 0;
  const loop = (t: number): void => {
    raf = requestAnimationFrame(loop);
    if (vis && !document.hidden) draw(t);
  };
  const io = new IntersectionObserver(
    e => {
      vis = e[e.length - 1].isIntersecting;
    },
    { rootMargin: '400px' },
  );
  io.observe(canvas);
  let drag: [number, number, number, number] | null = null;
  canvas.addEventListener('pointerdown', e => {
    drag = [e.clientX, e.clientY, yaw, pitch];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    yaw = Math.max(-1.45, Math.min(1.45, drag[2] - (e.clientX - drag[0]) * 0.006));
    pitch = Math.max(-0.02, Math.min(1.2, drag[3] + (e.clientY - drag[1]) * 0.005));
    if (still) draw(performance.now());
  });
  for (const n of ['pointerup', 'pointercancel'] as const)
    canvas.addEventListener(n, () => {
      drag = null;
    });
  canvas.addEventListener('keydown', e => {
    const d = (
      { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] } as Record<string, number[] | undefined>
    )[e.key];
    if (d) {
      e.preventDefault();
      yaw = Math.max(-1.45, Math.min(1.45, yaw + d[0]));
      pitch = Math.max(-0.02, Math.min(1.2, pitch + d[1]));
      if (still) draw(performance.now());
    }
  });
  canvas.addEventListener('dblclick', () => {
    yaw = -0.42;
    pitch = 0.2;
  });

  return {
    update(o) {
      const c = o.c,
        w = Math.max(half(c.source), half(c.det), Math.hypot(c.det.x, c.det.y) + 0.5 * half(c.det), c.L * 1e-5),
        k = 1.15 / w;
      const S_: Scene = {
        c,
        tau: o.tau,
        k,
        rel: o.rel,
        pick: o.pick || [],
        vac: o.vac,
        color: new T.Color(...(o.rgb as Vec)),
        smp: sampler(phaseFn(o.phase)),
        tan: 0,
        R0: Math.max(0.028, half(c.source) * k),
      };
      const th = c.source.emission === 'collimated' ? 0 : c.source.emission === 'lambert' ? 1.05 : c.source.theta0;
      S_.tan = Math.min(60, Math.tan(th) * c.L * k);
      S = S_;
      {
        const v = Math.min(1, Math.max(0, o.vac || 0)) ** 0.5,
          d = (0.07 + 0.2 * v) / (1 + 0.25 * S.tan);
        uni.color.value.setRGB(...(FATE.direct.map((q, i) => d * ([0.31, 0.335, 0.35][i] + v * (q - [0.31, 0.335, 0.35][i]))) as Vec));
      } // the glow is direct light
      uni.tau.value = o.tau;
      uni.z1.value = c.z1 / c.L;
      uni.z2.value = c.z2 / c.L;
      uni.R0.value = S.R0;
      uni.tan.value = S.tan;
      uni.gauss.value = c.source.shape === 'gauss' ? 1 : 0;
      uni.vis.value = 0.42 + 0.58 * (1 - Math.exp(-2.5 * o.tau * c.omega));
      uni.show.value = 1 - Math.exp(-0.7 * o.tau);
      dust.visible = o.tau > 0;
      build(S);
      shells(S);
      photons.length = 0;
      lampA.color.copy(S.color);
      lampA.position.set(X0 + 0.7, 0.5, 0.8);
      lampB.color.copy(S.color);
      lampB.position.set(X0 + LX - 0.6, 0.3, 0.7);
      lampB.intensity = 0.9 * Math.pow(Math.min(1, o.rel), 0.4);
      flare.material.color.copy(S.color);
      flare.position.set(X0 + 0.05, Y0, 0);
      flare.scale.setScalar(Math.max(1.5, S.R0 * 3.4));
      const fall = Math.exp(-o.tau) * (S.R0 / (S.R0 + S.tan)) ** 2,
        rs = Math.min(5, S.R0 + S.tan);
      spot.material.color.copy(S.color).multiplyScalar(Math.min(1, 1.15 * fall ** 0.42));
      spot.position.set(X0 + LX - 0.03, Y0, 0);
      spot.scale.setScalar(rs * 2.6);
      const P: number[] = [],
        A: number[] = [],
        C: number[] = [];
      for (const q of o.pick || []) {
        const s = map(S, [q[0], q[1], 0]),
          p = map(S, [q[2], q[3], q[4]]),
          d = map(S, [q[5], q[6], c.L]);
        P.push(...s, ...p, ...p, ...d);
        A.push(0.06, 0.2, 0.5, 0.85);
        for (let i = 0; i < 4; i++) C.push(...FATE.detected);
      }
      for (let i = 0; i < 7 && S.vac > 0; i++) {
        const f = straight(S);
        if (f.fate !== 'direct') break;
        P.push(...f.q[0], ...f.q[1]);
        A.push(0.35, 0.8);
        C.push(...FATE.direct, ...FATE.direct);
      }
      detected.geometry.dispose();
      const G = new T.BufferGeometry();
      G.setAttribute('position', new T.Float32BufferAttribute(P, 3));
      G.setAttribute('a', new T.Float32BufferAttribute(A, 1));
      G.setAttribute('col', new T.Float32BufferAttribute(C, 3));
      detected.geometry = G;
      detected.visible = showD;
      if (still) {
        for (let i = 0; i < 40; i++) step(S, 0.2);
        draw(performance.now());
      } else if (!raf) raf = requestAnimationFrame(loop);
      return (k * c.L) / LX; // magnification of widths relative to the path
    },
    photons(v) {
      showP = v;
      if (still && S) {
        step(S, 0);
        draw(performance.now());
      }
    },
    detected(v) {
      showD = v;
      detected.visible = v;
      if (still && S) draw(performance.now());
    },
    redraw() {
      if (S) draw(performance.now());
    },
  };
}
