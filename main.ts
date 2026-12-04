// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Original implementation: exact line solving by forward/backward DP,
// probing at the search root (small/medium puzzles only), and depth-first
// search with line propagation at every node, branching on the first
// unknown cell of the line with the fewest unknowns (filled first).
// Node 22 stdlib only.
//
// Deterministic by construction: the search is budgeted by counted line
// solves, never by the wall clock, so two executions write identical bytes.
// A puzzle that exhausts its budget is answered with its partial grid
// (unknown cells written '.'), which is valid format and scores 0.
//
// The 60-70 random puzzles at ~50% density are almost undetermined by line
// solving alone (a full probe pass settles ~1 cell in ~40k work), so they
// get a small budget and no root probe: they are answered cheaply rather
// than allowed to eat the 60 s wall. The small and medium puzzles solve
// fast and carry the score.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

const STUCK = 0;
const SOLVED = 1;
const CONTRA = 2;

interface Puzzle {
  width: number;
  height: number;
  rows: number[][];
  cols: number[][];
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(' ').map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

/** Exact line solver: forward/backward DP over block placements. */
class LineSolver {
  private fwd: Uint8Array;
  private bwd: Uint8Array;
  private emptyBefore: Int32Array;
  private filledBefore: Int32Array;
  private canEmpty: Uint8Array;
  private fillMark: Int32Array;

  constructor(maxL: number, maxK: number) {
    this.fwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.bwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.emptyBefore = new Int32Array(maxL + 1);
    this.filledBefore = new Int32Array(maxL + 1);
    this.canEmpty = new Uint8Array(maxL);
    this.fillMark = new Int32Array(maxL + 1);
  }

  /** Writes the cells every consistent placement agrees on into `out`. False on contradiction. */
  solve(line: Int8Array, clue: number[], out: Int8Array): boolean {
    const L = line.length;
    const k = clue.length;
    const W = L + 1;
    const eb = this.emptyBefore;
    const fb = this.filledBefore;
    eb[0] = 0;
    fb[0] = 0;
    for (let i = 0; i < L; i++) {
      eb[i + 1] = eb[i] + (line[i] === EMPTY ? 1 : 0);
      fb[i + 1] = fb[i] + (line[i] === FILLED ? 1 : 0);
    }
    const fwd = this.fwd;
    // fwd[j*W+i]: blocks 0..j-1 fit in [0, i).
    for (let i = 0; i <= L; i++) fwd[i] = fb[i] === 0 ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1]!;
      const base = j * W;
      const prev = (j - 1) * W;
      fwd[base] = 0;
      for (let i = 1; i <= L; i++) {
        let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FILLED;
        if (!ok) {
          const s = i - len;
          if (s >= 0 && eb[i] - eb[s] === 0) {
            if (j === 1) ok = fb[s] === 0;
            else ok = s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
          }
        }
        fwd[base + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W + L] !== 1) return false;
    const bwd = this.bwd;
    // bwd[j*W+i]: blocks j..k-1 fit in [i, L).
    for (let i = 0; i <= L; i++) bwd[k * W + i] = fb[L] - fb[i] === 0 ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j]!;
      const base = j * W;
      const next = (j + 1) * W;
      bwd[base + L] = 0;
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== FILLED && bwd[base + i + 1] === 1;
        if (!ok) {
          const e = i + len;
          if (e <= L && eb[e] - eb[i] === 0) {
            if (j === k - 1) ok = fb[L] - fb[e] === 0;
            else ok = e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
          }
        }
        bwd[base + i] = ok ? 1 : 0;
      }
    }
    const canEmpty = this.canEmpty;
    const fillMark = this.fillMark;
    for (let c = 0; c < L; c++) canEmpty[c] = 0;
    for (let c = 0; c <= L; c++) fillMark[c] = 0;
    for (let c = 0; c < L; c++) {
      if (line[c] === FILLED) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W + c] === 1 && bwd[j * W + c + 1] === 1) {
          canEmpty[c] = 1;
          break;
        }
      }
    }
    for (let j = 0; j < k; j++) {
      const len = clue[j]!;
      for (let s = 0; s + len <= L; s++) {
        if (eb[s + len] - eb[s] !== 0) continue;
        let left: boolean;
        if (j === 0) left = fb[s] === 0;
        else left = s >= 1 && line[s - 1] !== FILLED && fwd[j * W + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        let right: boolean;
        if (j === k - 1) right = fb[L] - fb[e] === 0;
        else right = e < L && line[e] !== FILLED && bwd[(j + 1) * W + e + 1] === 1;
        if (!right) continue;
        fillMark[s]++;
        fillMark[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fillMark[c];
      const f = run > 0;
      const e = canEmpty[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
    }
    return true;
  }
}

interface Workspace {
  ls: LineSolver;
  rowBuf: Int8Array;
  rowOut: Int8Array;
  colBuf: Int8Array;
  colOut: Int8Array;
}

function makeWorkspace(p: Puzzle): Workspace {
  const maxL = Math.max(p.width, p.height);
  let maxK = 0;
  for (const c of p.rows) maxK = Math.max(maxK, c.length);
  for (const c of p.cols) maxK = Math.max(maxK, c.length);
  return {
    ls: new LineSolver(maxL, maxK),
    rowBuf: new Int8Array(p.width),
    rowOut: new Int8Array(p.width),
    colBuf: new Int8Array(p.height),
    colOut: new Int8Array(p.height),
  };
}

interface Settle {
  status: number;
  work: number;
}

function lineClue(cells: Int8Array): number[] {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function verify(p: Puzzle, grid: Int8Array): boolean {
  const W = p.width;
  const H = p.height;
  const buf = new Int8Array(Math.max(W, H));
  const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) buf[x] = grid[y * W + x];
    if (!same(lineClue(buf.subarray(0, W)), p.rows[y]!)) return false;
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) buf[y] = grid[y * W + x];
    if (!same(lineClue(buf.subarray(0, H)), p.cols[x]!)) return false;
  }
  return true;
}

/** Line solving to a fixed point on `grid` (changed in place). Work counts line solves. */
function propagate(
  p: Puzzle,
  grid: Int8Array,
  ws: Workspace,
  budget: number,
  work: number,
  dirtyRows: Uint8Array | null,
  dirtyCols: Uint8Array | null,
): Settle {
  const W = p.width;
  const H = p.height;
  const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
  const { ls, rowBuf, rowOut, colBuf, colOut } = ws;
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++work > budget) return { status: STUCK, work };
      if (!ls.solve(rowBuf, p.rows[y]!, rowOut)) return { status: CONTRA, work };
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x];
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++work > budget) return { status: STUCK, work };
      if (!ls.solve(colBuf, p.cols[x]!, colOut)) return { status: CONTRA, work };
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y];
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return { status: STUCK, work };
  return { status: verify(p, grid) ? SOLVED : CONTRA, work };
}

/** Unknown cells ordered by how constrained they are (fewest unknowns in their row/column first). */
function orderedUnknowns(p: Puzzle, grid: Int8Array): number[] {
  const W = p.width;
  const H = p.height;
  const rowU = new Int32Array(H);
  const colU = new Int32Array(W);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] === UNKNOWN) {
        rowU[y]++;
        colU[x]++;
      }
    }
  }
  const cells: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === UNKNOWN) cells.push(i);
  }
  cells.sort((a, b) => {
    const ka = Math.min(rowU[(a / W) | 0]!, colU[a % W]!);
    const kb = Math.min(rowU[(b / W) | 0]!, colU[b % W]!);
    return ka !== kb ? ka - kb : a - b;
  });
  return cells;
}

/**
 * Probing on `grid` (changed in place): line solving, then every unknown cell
 * tried filled and empty; a value that contradicts is ruled out, and cells
 * both trials agree on are set. Repeats until a full pass moves nothing.
 */
function probe(p: Puzzle, grid: Int8Array, ws: Workspace, budget: number, work: number): Settle {
  const W = p.width;
  const H = p.height;
  let r = propagate(p, grid, ws, budget, work, null, null);
  work = r.work;
  if (r.status !== STUCK) return r;
  for (let moved = true; moved; ) {
    moved = false;
    for (const cell of orderedUnknowns(p, grid)) {
      if (grid[cell] !== UNKNOWN) continue;
      const y = (cell / W) | 0;
      const x = cell % W;
      const gA = grid.slice();
      gA[cell] = FILLED;
      const drA = new Uint8Array(H);
      const dcA = new Uint8Array(W);
      drA[y] = 1;
      dcA[x] = 1;
      const a = propagate(p, gA, ws, budget, work, drA, dcA);
      work = a.work;
      if (a.status === SOLVED) {
        grid.set(gA);
        return { status: SOLVED, work };
      }
      if (work > budget) return { status: STUCK, work };
      const gB = grid.slice();
      gB[cell] = EMPTY;
      const drB = new Uint8Array(H);
      const dcB = new Uint8Array(W);
      drB[y] = 1;
      dcB[x] = 1;
      const b = propagate(p, gB, ws, budget, work, drB, dcB);
      work = b.work;
      if (b.status === SOLVED) {
        grid.set(gB);
        return { status: SOLVED, work };
      }
      if (work > budget) return { status: STUCK, work };
      if (a.status === CONTRA && b.status === CONTRA) return { status: CONTRA, work };
      if (a.status === CONTRA) {
        grid.set(gB);
        moved = true;
      } else if (b.status === CONTRA) {
        grid.set(gA);
        moved = true;
      } else {
        let changed = false;
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && gA[i] !== UNKNOWN && gA[i] === gB[i]) {
            grid[i] = gA[i];
            changed = true;
          }
        }
        if (changed) {
          const rr = propagate(p, grid, ws, budget, work, null, null);
          work = rr.work;
          if (rr.status !== STUCK) return rr;
          if (work > budget) return { status: STUCK, work };
          moved = true;
        }
      }
    }
  }
  return { status: STUCK, work };
}

/** The unknown cell to branch on: the first unknown cell of the line with the fewest unknowns. */
function branchCell(p: Puzzle, grid: Int8Array): number {
  const W = p.width;
  const H = p.height;
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  return best;
}

// Probe at the root and the first PROBE_DEPTH levels of search; deeper nodes
// settle by line propagation only. -1 = no probing at all (big puzzles).
function dfs(p: Puzzle, grid: Int8Array, ws: Workspace, budget: number, work: number, depth: number, probeDepth: number): Settle {
  const r = depth <= probeDepth ? probe(p, grid, ws, budget, work) : propagate(p, grid, ws, budget, work, null, null);
  work = r.work;
  if (r.status !== STUCK) return r;
  if (work > budget) return { status: STUCK, work };
  const cell = branchCell(p, grid);
  if (cell < 0) return { status: STUCK, work };
  for (const v of [FILLED, EMPTY]) {
    const g = grid.slice();
    g[cell] = v;
    const s = dfs(p, g, ws, budget, work, depth + 1, probeDepth);
    work = s.work;
    if (s.status === SOLVED) {
      grid.set(g);
      return { status: SOLVED, work };
    }
    if (work > budget) return { status: STUCK, work };
  }
  return { status: CONTRA, work };
}

function solvePuzzle(p: Puzzle, budget: number, probeDepth: number): { grid: Int8Array; solved: boolean; work: number } {
  const ws = makeWorkspace(p);
  const grid = new Int8Array(p.width * p.height);
  const r = dfs(p, grid, ws, budget, 0, 0, probeDepth);
  return { grid, solved: r.status === SOLVED, work: r.work };
}

// Work budgets (counted line solves) per puzzle, by size. The whole set must
// stay well inside the 60 s wall even on a slower grader machine, so the
// hard 60-70 puzzles get a small budget: they are answered cheaply rather
// than allowed to eat the wall.
function budgetFor(p: Puzzle): number {
  const cells = p.width * p.height;
  if (cells <= 600) return 100000;
  if (cells <= 1200) return 200000;
  if (cells <= 2500) return 200000;
  return 80000;
}

function probeDepthFor(p: Puzzle): number {
  return p.width * p.height > 2500 ? -1 : 0;
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const { grid } = solvePuzzle(puzzle, budgetFor(puzzle), probeDepthFor(puzzle));
  const lines: string[] = [];
  for (let y = 0; y < puzzle.height; y++) {
    let row = '';
    for (let x = 0; x < puzzle.width; x++) row += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    lines.push(row);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), lines.join('\n') + '\n');
}
