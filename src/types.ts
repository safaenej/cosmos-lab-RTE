/* Shared types. All lengths in metres, angles in radians, power in watts. */

/* ---------- source and detector ---------- */
export type Shape = 'disk' | 'gauss' | 'ring' | 'rect' | 'point';
/** A flat surface. r: radius (1/e² radius for 'gauss'), rin: inner radius of a ring, w and h: sides of a rectangle. */
export interface Surface {
  shape: Shape;
  r: number;
  rin: number;
  w: number;
  h: number;
}
export type Emission = 'collimated' | 'cone' | 'lambert';
/** theta0: half-angle of the emission cone. */
export interface Source extends Surface {
  emission: Emission;
  theta0: number;
}
/** x, y: sideways shift. fov: half-angle of the field of view. */
export interface Detector extends Surface {
  x: number;
  y: number;
  fov: number;
}

/* ---------- phase function ---------- */
export interface TablePhase {
  type: 'table';
  log: Float64Array;
  g: number;
}
export interface DoubleHG {
  type: 'dhg';
  g1: number;
  g2: number;
  a: number;
}
export type Phase = { type: 'iso' } | { type: 'rayleigh' } | { type: 'hg'; g: number } | DoubleHG | TablePhase;
/** cos(angle) → value */
export type PhaseFunction = (mu: number) => number;

/* ---------- medium ---------- */
export type Sizes =
  { type: 'mono'; d: number } | { type: 'lognormal'; d: number; gsd: number } | { type: 'table'; d: number[]; w: number[] };
export interface Concentration {
  type: 'mass' | 'number' | 'volume';
  v: number;
}
interface MediumValues {
  mode: 'tau' | 'coef' | 'mass' | 'particles';
  tau: number;
  kappa: number;
  sigma: number;
  omega: number;
  mass: number;
  mec: number;
  phase: Phase | { type: 'mie' };
}
/** Medium whose phase function comes from particle sizes. rho and conc are given in mode 'particles'. */
export interface SizedMedium extends MediumValues {
  sized: true;
  want: 'mie' | 'hg' | 'dhg';
  nHost: number;
  n: number;
  k: number;
  sizes: Sizes;
  rho?: number;
  conc?: Concentration;
}
export type MediumInput = (MediumValues & { sized?: undefined }) | SizedMedium;

/** Size-averaged optical properties of the particles. */
export interface Bulk {
  cext: number;
  csca: number;
  volume: number;
  g: number;
  omega: number;
  reff: number;
  xmax: number;
  phase: TablePhase;
}
export interface Moments {
  g: number;
  h: number;
  l: number;
  dhg: DoubleHG | null;
}
/** What the calculation needs: beta (1/m), omega, phase function. */
export interface Medium {
  beta: number;
  omega: number;
  phase: Phase;
  g: number;
  bulk?: Bulk | null;
  mom?: Moments | null;
  N?: number;
  fv?: number;
  mec?: number;
}

/* ---------- setup ---------- */
/** L: source to detector. The medium fills z1 to z2. */
export interface Geometry {
  source: Source;
  det: Detector;
  L: number;
  z1: number;
  z2: number;
}
export interface Problem extends Geometry {
  omega: number;
  phase: Phase;
}
export type EngineName = 'ref' | 'gen';
export interface Setup extends Geometry {
  engine: EngineName;
  lambda: number;
  medium: MediumInput;
}

/* ---------- results, for 1 W emitted ---------- */
/** [value, standard error] */
export type Estimate = [number, number];
export interface Fluxes {
  vac: Estimate;
  bl: Estimate[];
  ss: Estimate[];
}
/** Path scattered once: source x, y; scattering point x, y, z; detector x, y. */
export type Path = number[];
export interface PointResult extends Fluxes {
  ang: number[];
  angDirect: number[];
  depth: number[];
}

/* ---------- validated models ---------- */
export interface BatchOptions {
  nBL: number;
  nSS: number;
  seed: number;
  bins?: number;
  k0?: number;
}
/** Sums over the random draws; sums of several batches can be added. */
export interface Sums {
  nBL: number;
  nSS: number;
  hits: number;
  v: number;
  v2: number;
  b: Float64Array;
  b2: Float64Array;
  s: Float64Array;
  s2: Float64Array;
  angD: Float64Array;
  ang: Float64Array;
  dep: Float64Array;
}
export interface Summary extends PointResult {
  hits: number;
  draws: number;
}
export interface Models {
  batch(c: Geometry, phase: Phase, betas: number[], omega: number, o: BatchOptions): Sums;
  add(A: Sums | null, B: Sums): Sums;
  summary(R: Sums): Summary;
}
/** One flux calculation asked from the validated models, for several extinction coefficients. */
export interface Item {
  c: Geometry;
  phase: Phase;
  omega: number;
  betas: number[];
}

/* ---------- messages between the page and the workers ---------- */
export type SweepKey = 'tau' | 'L' | 'fov' | 'theta0' | 'detSize' | 'srcSize' | 'offset' | 'g' | 'lambda' | 'diameter';
export interface BatchJob extends Item {
  id: number;
  job: 'batch';
  w: number;
  key: number;
  item: number;
  o: BatchOptions;
}
export interface PointJob {
  id: number;
  job: 'point';
  c: Setup;
}
export interface SweepJob {
  id: number;
  job: 'sweep';
  c: Setup;
  key: SweepKey;
  xs: number[];
}
export interface RetrieveJob {
  id: number;
  job: 'retrieve';
  c: Setup;
}
export type Job = BatchJob | PointJob | SweepJob | RetrieveJob;

export interface BatchReply {
  id: number;
  job: 'batch';
  key: number;
  item: number;
  w: number;
  R: Sums;
  error?: undefined;
}
export interface PointReply {
  id: number;
  job: 'point';
  r: PointResult;
  tau: number;
  md: Omit<Medium, 'phase'>;
  phase: Phase;
  error?: undefined;
  /** phase function: [angle in degrees, value] */
  ph: [number, number][];
  /** share of scattered light within 5° */
  c5: number;
  pick: Path[];
}
export interface RowInput {
  x: number;
  tau: number;
  beta: number;
  omega: number;
  g: number;
}
export interface Row extends RowInput {
  vac: number;
  bl: Estimate;
  ss: Estimate;
}
export type SweepReply = { id: number; job: 'sweep'; key: SweepKey; error?: undefined } & (
  { rows: Row[]; items?: undefined } | { rows: RowInput[]; items: Item[] }
);
export interface RetrieveBase {
  id: number;
  job: 'retrieve';
  taus: number[];
  H: number;
  omega: number;
  mec?: number;
  error?: undefined;
}
export interface Curves {
  bl: number[];
  tot: number[];
  ss: number[];
  vac: number;
}
export type RetrieveReply = RetrieveBase & ((Curves & { items?: undefined }) | { items: Item[] });
export interface ErrorReply {
  id: number;
  job: Job['job'];
  error: string;
}
export type Reply = BatchReply | PointReply | SweepReply | RetrieveReply | ErrorReply;
