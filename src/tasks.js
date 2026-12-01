// tasks.js — the three training environments. Pure logic only:
// no DOM, no Three.js here, so the exact same code that runs in the
// browser also runs in the Node test suite (tests/run_tests.mjs).
//
// Every task follows the same contract, which is what makes the
// project scalable — a new task is one new entry in TASKS:
//   inputSize / outputSize   brain wiring for this task
//   maxSteps                 episode length cap
//   createState(seed)        fresh episode state
//   sensors(state)           number[] the brain sees
//   step(state, outputs)     advance one tick -> { reward, done }
//   describe(state)          plain values the 3D renderer draws

import { makeRng } from './brain.js';

/* ------------------------------------------------------------------ */
/* Maze — a generated 3D maze. The fly starts in one corner and is     */
/* rewarded for getting closer to the glowing goal, punished for       */
/* bumping walls and wasting time. The maze is generated with a        */
/* recursive backtracker, so it is always solvable, and it is the      */
/* same maze every episode (fixed seed) so learning is about the       */
/* maze, not about luck.                                               */
/* ------------------------------------------------------------------ */

const MAZE_CELLS = 6;               // 6x6 cells -> 13x13 wall grid
const MAZE_SEED = 42;

function generateMaze(seed) {
  const n = MAZE_CELLS, size = n * 2 + 1;
  const grid = Array.from({ length: size }, () => new Array(size).fill(1));
  const rng = makeRng(seed);
  const stack = [[0, 0]];
  grid[1][1] = 0;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .filter(([dx, dy]) => {
        const nx = cx + dx, ny = cy + dy;
        return nx >= 0 && ny >= 0 && nx < n && ny < n && grid[ny * 2 + 1][nx * 2 + 1] === 1;
      });
    if (!dirs.length) { stack.pop(); continue; }
    const [dx, dy] = dirs[Math.floor(rng() * dirs.length)];
    const nx = cx + dx, ny = cy + dy;
    grid[cy * 2 + 1 + dy][cx * 2 + 1 + dx] = 0; // knock the wall between
    grid[ny * 2 + 1][nx * 2 + 1] = 0;
    stack.push([nx, ny]);
  }
  return grid;
}

const mazeTask = {
  id: 'maze',
  name: 'Solve the Maze',
  emoji: '🧩',
  tagline: 'Find the glowing goal in a 3D maze',
  inputSize: 9,
  outputSize: 2,
  maxSteps: 900,
  createState() {
    const grid = generateMaze(MAZE_SEED);
    return {
      grid, size: grid.length,
      x: 1.5, y: 1.5, heading: 0,
      goalX: grid.length - 1.5, goalY: grid.length - 1.5,
      steps: 0, bumps: 0, reached: false,
      startDist: Math.hypot(grid.length - 3, grid.length - 3),
      prevDist: Math.hypot(grid.length - 3, grid.length - 3),
    };
  },
  _isWall(s, x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx < 0 || cy < 0 || cx >= s.size || cy >= s.size) return true;
    return s.grid[cy][cx] === 1;
  },
  _ray(s, angle, maxDist = 4) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    for (let d = 0.1; d < maxDist; d += 0.05) {
      if (this._isWall(s, s.x + dx * d, s.y + dy * d)) return d / maxDist;
    }
    return 1;
  },
  sensors(s) {
    const dist = Math.hypot(s.goalX - s.x, s.goalY - s.y);
    const goalAngle = Math.atan2(s.goalY - s.y, s.goalX - s.x);
    let rel = goalAngle - s.heading;
    while (rel > Math.PI) rel -= 2 * Math.PI;
    while (rel < -Math.PI) rel += 2 * Math.PI;
    return [
      this._ray(s, s.heading - 1.0), this._ray(s, s.heading - 0.5),
      this._ray(s, s.heading), this._ray(s, s.heading + 0.5),
      this._ray(s, s.heading + 1.0),
      Math.sin(rel), Math.cos(rel),
      Math.min(dist / s.startDist, 1), 1, // last = bias-like constant input
    ];
  },
  step(s, out) {
    s.steps++;
    s.heading += out[0] * 0.22;
    const speed = (out[1] * 0.5 + 0.5) * 0.16 + 0.02;
    const nx = s.x + Math.cos(s.heading) * speed;
    const ny = s.y + Math.sin(s.heading) * speed;
    let reward = -0.02, done = false;
    if (this._isWall(s, nx, ny)) { s.bumps++; reward -= 0.3; }
    else { s.x = nx; s.y = ny; }
    const dist = Math.hypot(s.goalX - s.x, s.goalY - s.y);
    reward += (s.prevDist - dist) * 2.0;   // reward: closer. punishment: further.
    s.prevDist = dist;
    if (dist < 0.55) { reward += 100; s.reached = true; done = true; }
    if (s.steps >= this.maxSteps) done = true;
    return { reward, done };
  },
  describe(s) {
    return { x: s.x, y: s.y, heading: s.heading, goalX: s.goalX, goalY: s.goalY, grid: s.grid, reached: s.reached };
  },
};

/* ------------------------------------------------------------------ */
/* Bicycle — ride along a winding scenic road without falling.         */
/* A bicycle is an inverted pendulum: it constantly wants to fall      */
/* sideways, and the only cure is steering into the fall. Sensors      */
/* are lean, lean speed, steering, speed, road error and the bend      */
/* ahead. Reward = staying up and moving; falling ends the episode.    */
/* ------------------------------------------------------------------ */

const bicycleTask = {
  id: 'bicycle',
  name: 'Ride the Bicycle',
  emoji: '🚲',
  tagline: 'Balance, steer and keep pedalling on a winding road',
  inputSize: 6,
  outputSize: 2,
  maxSteps: 1400,
  createState(seed = 7) {
    return {
      x: 0, y: 0, heading: 0, lean: 0.08, leanVel: 0, steer: 0,
      speed: 4, steps: 0, fell: false, rng: makeRng(seed),
      gustPhase: seed,
    };
  },
  roadY(x) { return 6 * Math.sin(x * 0.03); },
  _desiredHeading(x) { return Math.atan(0.18 * Math.cos(x * 0.03)); },
  sensors(s) {
    let err = s.heading - this._desiredHeading(s.x);
    while (err > Math.PI) err -= 2 * Math.PI;
    while (err < -Math.PI) err += 2 * Math.PI;
    return [
      s.lean * 3, s.leanVel * 1.5, s.steer * 2,
      s.speed / 9, err * 2, (s.y - this.roadY(s.x)) / 6,
    ];
  },
  step(s, out) {
    const dt = 0.05;
    s.steps++;
    // Steering: output is a target the bars turn toward.
    const steerTarget = out[0] * 0.55;
    s.steer += (steerTarget - s.steer) * 0.35;
    // Pedalling: output above/below 0 speeds up / brakes.
    s.speed += (out[1] * 1.6 - 0.25) * dt;
    s.speed = Math.max(0, Math.min(9, s.speed));
    // Wind gusts push the bike sideways, deterministically per episode.
    const gust = 0.22 * Math.sin(s.steps * 0.021 + s.gustPhase)
               + 0.12 * Math.sin(s.steps * 0.11 + s.gustPhase * 2);
    // Lean physics: gravity topples (lean grows), steering into the
    // lean at speed rights the bike, damping settles it.
    const speedFactor = Math.min(s.speed / 5, 1.4);
    const leanAcc = s.lean * 5.2 - s.steer * 4.6 * speedFactor - s.leanVel * 0.55 + gust;
    s.leanVel += leanAcc * dt;
    s.lean += s.leanVel * dt;
    // Where the bike actually goes.
    s.heading += s.steer * s.speed * dt * 0.45 + s.lean * dt * 0.6;
    s.x += Math.cos(s.heading) * s.speed * dt;
    s.y += Math.sin(s.heading) * s.speed * dt;

    let reward = 0.12 + s.speed * 0.012 - Math.abs(s.lean) * 0.25 - Math.abs(s.y - this.roadY(s.x)) * 0.01;
    let done = false;
    if (Math.abs(s.lean) > 0.62 || s.speed < 0.4) { reward -= 10; s.fell = true; done = true; }
    if (s.steps >= this.maxSteps) done = true;
    return { reward, done };
  },
  describe(s) {
    return { x: s.x, y: s.y, heading: s.heading, lean: s.lean, steer: s.steer, speed: s.speed, fell: s.fell, distance: s.x, roadY: this.roadY(s.x) };
  },
};

/* ------------------------------------------------------------------ */
/* Dino — the Chrome offline dinosaur, in 3D. Jump cacti, duck         */
/* under birds. Reward is distance survived; crashing is the           */
/* punishment. Obstacles come from a seeded pattern that changes       */
/* every episode, so the brain learns the *skill*, not one course.     */
/* ------------------------------------------------------------------ */

const dinoTask = {
  id: 'dino',
  name: 'Play Dino',
  emoji: '🦖',
  tagline: 'Jump the cacti, duck the birds, survive the desert run',
  inputSize: 6,
  outputSize: 3,
  maxSteps: 3000,
  createState(seed = 1) {
    const rng = makeRng(seed * 2654435761 % 2147483647);
    const obstacles = [];
    let ox = 55;
    for (let i = 0; i < 400; i++) {
      const bird = rng() < 0.25;
      obstacles.push({ x: ox, bird, h: bird ? 0.9 : (rng() < 0.5 ? 1.0 : 1.55), passed: false });
      ox += 38 + rng() * 45;
    }
    return {
      dist: 0, y: 0, vy: 0, ducking: false, speed: 6.5,
      steps: 0, crashed: false, obstacles, nextIdx: 0, jumped: 0,
    };
  },
  _next(s) { return s.obstacles[s.nextIdx] || null; },
  sensors(s) {
    const o = this._next(s);
    const gap = o ? Math.max(o.x - s.dist, 0) : 99;
    return [
      Math.min(gap / 55, 1),
      o ? o.h / 1.6 : 0,
      o && o.bird ? 1 : -1,
      s.speed / 13,
      s.y / 3,
      s.vy / 11,
    ];
  },
  step(s, out) {
    s.steps++;
    s.speed = Math.min(16, 6.5 + s.dist * 0.0025);
    const action = out.indexOf(Math.max(...out)); // 0 wait, 1 jump, 2 duck
    s.ducking = action === 2 && s.y === 0;
    if (action === 1 && s.y === 0) { s.vy = 10; s.jumped++; }
    if (s.y > 0 || s.vy !== 0) {
      s.y += s.vy * 0.07;
      s.vy -= 0.85;
      if (s.y <= 0) { s.y = 0; s.vy = 0; }
    }
    const prevRel = o => o.x - s.dist;
    const before = this._next(s) ? prevRel(this._next(s)) : null;
    s.dist += s.speed * 0.16;
    let reward = 0.1 + s.speed * 0.004, done = false;
    const o = this._next(s);
    if (o) {
      const rel = o.x - s.dist;
      // Crossing check, not a window check: at top speed the dino moves
      // >2 units per step and could jump clean over a narrow window
      // without ever being "inside" it.
      if (before !== null && before > 0 && rel <= 0) {
        const hit = o.bird ? (!s.ducking && s.y < 1.35) : (s.y < o.h);
        if (hit) { reward -= 10; s.crashed = true; done = true; }
      }
      if (rel <= -0.8) { o.passed = true; s.nextIdx++; reward += 1; }
    }
    if (s.steps >= this.maxSteps) done = true;
    return { reward, done };
  },
  describe(s) {
    const visible = s.obstacles
      .filter(o => o.x - s.dist > -5 && o.x - s.dist < 70)
      .map(o => ({ relX: o.x - s.dist, bird: o.bird, h: o.h }));
    return { y: s.y, ducking: s.ducking, speed: s.speed, distance: s.dist, crashed: s.crashed, obstacles: visible };
  },
};

export const TASKS = { maze: mazeTask, bicycle: bicycleTask, dino: dinoTask };
export const TASK_LIST = [mazeTask, bicycleTask, dinoTask];

// Run one full episode of a brain on a task; returns total fitness.
export function evaluate(brain, task, seed = 1) {
  const state = task.createState(seed);
  let fitness = 0;
  for (let t = 0; t < task.maxSteps; t++) {
    const { reward, done } = task.step(state, brain.forward(task.sensors(state)));
    fitness += reward;
    if (done) break;
  }
  return fitness;
}
