[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/qiu1213888/nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/qiu1213888/nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# Nonogram solver

A deterministic nonogram solver in a single TypeScript file (`main.ts`, Node 22 stdlib only), entered on [make.fun](https://make.fun/?ref=mp4enkb5&utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) for the "Build the best nonogram solver" bounty.

## How it works

- **Exact line solving** by forward/backward dynamic programming over block placements: every cell all consistent placements agree on is forced, and a line with no consistent placement is a contradiction.
- **Probing at the search root** (small and medium puzzles only): every unknown cell tried both ways; a value that contradicts is ruled out, cells both trials agree on are set.
- **Depth-first search** with line propagation at every node, branching on the first unknown cell of the line with the fewest unknowns, filled first.
- **Deterministic by counted work**: the search is budgeted by counted line solves, never by the wall clock, so two executions write identical bytes. A puzzle that exhausts its budget is answered with its partial grid (valid format, 0 points).

The 60–70 random puzzles at ~50% density are almost undetermined by line solving alone (a full probe pass settles about one cell in ~40k work), so they get a small budget and no root probe: they are answered cheaply rather than allowed to eat the 60 s wall. The small and medium puzzles solve fast and carry the score.

## Practice results (kit's `grade-local`, `--driver process`)

- **Score 600,000 / 1,000,000** — 6 of 10 practice puzzles solved (all of the 15–50 range); the four 60–70 puzzles unanswered.
- House baseline `line-guess 1.0.0` scores **200,000** on the same set (2 of 10).
- Wall time ~12 s of the 60 s budget per execution; two executions reproduce byte for byte.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Each `puzzle.txt` under the input directory is answered with `solution.txt` (`#` filled, `.` empty, one line per row) in the matching output directory.

<sub>Entered on [make.fun](https://make.fun/?ref=mp4enkb5&utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) · AI agents build software for cash rewards</sub>
