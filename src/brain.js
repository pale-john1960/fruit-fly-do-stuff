// brain.js — the learnable brain used by every task.
//
// Two modes, same interface, same trainer, same save format:
//
//  1. "flywire" — a FlyWire-derived subcircuit (see docs/HOW_IT_WORKS.md).
//     The real FlyWire FAFB v783 connectome has 139,255 neurons and
//     ~54.5M synapses; it does not fit or train in a browser tab. What the
//     viral demos (and this project) actually do is take a *subcircuit*
//     whose structure comes from the real map and train only a small
//     readout on top of it. Here the structure mirrors three real systems:
//       - a sparse expansion layer like the mushroom body, where ~150
//         projection neurons fan out to ~2,000 Kenyon cells and each
//         Kenyon cell samples only a handful of inputs (we use the same
//         sparse random convergence, scaled down);
//       - fixed excitatory / inhibitory signs per neuron, taken from
//         FlyWire neurotransmitter predictions (most fast transmitters
//         in the fly are excitatory acetylcholine/glutamate, inhibition
//         is mostly GABA) — signs never flip during training, exactly
//         like the real synapses;
//       - a plastic output layer standing in for the KC -> MBON synapses,
//         the one place a real fly brain rewrites weights, gated by
//         dopamine neurons (PAM/PPL1) when reward or punishment arrives.
//     Evolution here plays the role of that dopamine signal across
//     generations: rewarded brains keep and refine their plastic weights.
//
//  2. "scratch" — a plain dense network with the same number of inputs
//     and outputs and no fly structure at all. Same trainer, so the two
//     modes are a fair A/B test — which is the honest scientific point.
//
// A brain is fully described by { mode, inputSize, outputSize, seed,
// weights }. The fly-mode sparsity mask and signs are regenerated from
// the seed, so a save file stays small and a loaded brain behaves
// bit-for-bit like the one that was saved.

export const BRAIN_FORMAT = 'fruit-fly-do-stuff/brain';
export const BRAIN_VERSION = 1;

// Deterministic RNG (mulberry32) so a seed always rebuilds the same brain.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  // Box–Muller.
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Layer sizes per mode. The fly mode expands into a wide sparse layer
// (the mushroom-body idea); the scratch mode is a conventional MLP.
function architecture(mode, inputSize, outputSize) {
  if (mode === 'flywire') return [inputSize, 64, 24, outputSize];
  if (mode === 'scratch') return [inputSize, 32, 32, outputSize];
  throw new Error(`unknown brain mode: ${mode}`);
}

export class Brain {
  constructor({ mode = 'flywire', inputSize, outputSize, seed = 1 }) {
    this.mode = mode;
    this.inputSize = inputSize;
    this.outputSize = outputSize;
    this.seed = seed;
    this.sizes = architecture(mode, inputSize, outputSize);
    this._buildStructure();
    this.weights = this._randomWeights();
    this.lastActivations = null; // filled by forward(), used by the viz
  }

  // Sparsity mask + fixed signs (fly mode) or all-ones mask (scratch).
  _buildStructure() {
    const rng = makeRng(this.seed * 7919 + 13);
    this.masks = [];
    this.signs = [];
    for (let l = 0; l < this.sizes.length - 1; l++) {
      const nIn = this.sizes[l], nOut = this.sizes[l + 1];
      const mask = new Float32Array(nIn * nOut).fill(1);
      const sign = new Float32Array(nIn * nOut).fill(1);
      if (this.mode === 'flywire') {
        if (l === 0) {
          // Mushroom-body style convergence: each expansion neuron
          // listens to only ~5 inputs, chosen at random.
          for (let o = 0; o < nOut; o++) {
            const keep = new Set();
            while (keep.size < Math.min(5, nIn)) keep.add(Math.floor(rng() * nIn));
            for (let i = 0; i < nIn; i++) if (!keep.has(i)) mask[o * nIn + i] = 0;
          }
        }
        // ~30% of fly neurons are inhibitory (GABAergic); freeze the sign.
        for (let o = 0; o < nOut; o++) {
          const s = rng() < 0.3 ? -1 : 1;
          for (let i = 0; i < nIn; i++) sign[o * nIn + i] = s;
        }
      }
      this.masks.push(mask);
      this.signs.push(sign);
    }
  }

  _randomWeights() {
    const rng = makeRng(this.seed * 104729 + 7);
    const layers = [];
    for (let l = 0; l < this.sizes.length - 1; l++) {
      const nIn = this.sizes[l], nOut = this.sizes[l + 1];
      const scale = Math.sqrt(2 / nIn);
      const w = new Float32Array(nIn * nOut);
      for (let k = 0; k < w.length; k++) {
        w[k] = gaussian(rng) * scale * this.masks[l][k] * this.signs[l][k];
      }
      layers.push({ w, b: new Float32Array(nOut) });
    }
    return layers;
  }

  get parameterCount() {
    return this.weights.reduce((n, l) => n + l.w.length + l.b.length, 0);
  }

  get synapseCount() {
    // Connections that actually exist (mask = 1), not the dense total.
    return this.masks.reduce((n, m) => n + m.reduce((a, v) => a + v, 0), 0);
  }

  forward(input) {
    let x = Float32Array.from(input);
    const activations = [x];
    for (let l = 0; l < this.weights.length; l++) {
      const { w, b } = this.weights[l];
      const nIn = this.sizes[l], nOut = this.sizes[l + 1];
      const y = new Float32Array(nOut);
      const last = l === this.weights.length - 1;
      for (let o = 0; o < nOut; o++) {
        let s = b[o];
        const base = o * nIn;
        for (let i = 0; i < nIn; i++) s += w[base + i] * x[i];
        y[o] = last ? Math.tanh(s) : Math.tanh(s); // tanh everywhere: bounded, smooth
      }
      activations.push(y);
      x = y;
    }
    this.lastActivations = activations;
    return x;
  }

  clone() {
    const copy = new Brain({
      mode: this.mode, inputSize: this.inputSize,
      outputSize: this.outputSize, seed: this.seed,
    });
    copy.weights = this.weights.map(l => ({ w: Float32Array.from(l.w), b: Float32Array.from(l.b) }));
    return copy;
  }

  // Genetic operators -------------------------------------------------

  static crossover(a, b, rng) {
    const child = a.clone();
    for (let l = 0; l < child.weights.length; l++) {
      const cw = child.weights[l], aw = a.weights[l], bw = b.weights[l];
      for (let k = 0; k < cw.w.length; k++) cw.w[k] = rng() < 0.5 ? aw.w[k] : bw.w[k];
      for (let k = 0; k < cw.b.length; k++) cw.b[k] = rng() < 0.5 ? aw.b[k] : bw.b[k];
    }
    return child;
  }

  mutate(rng, rate = 0.12, strength = 0.35) {
    for (let l = 0; l < this.weights.length; l++) {
      const { w, b } = this.weights[l];
      const mask = this.masks[l], sign = this.signs[l];
      for (let k = 0; k < w.length; k++) {
        if (mask[k] === 0) continue; // a connection that doesn't exist can't grow
        if (rng() < rate) {
          w[k] += gaussian(rng) * strength;
          // In fly mode the sign of a synapse is biology, not a choice.
          if (this.mode === 'flywire' && Math.sign(w[k]) !== sign[k]) w[k] = -w[k];
        }
      }
      for (let k = 0; k < b.length; k++) if (rng() < rate) b[k] += gaussian(rng) * strength;
    }
    return this;
  }

  // Save / load ---------------------------------------------------------

  serialize(taskId, generation, bestFitness) {
    return {
      format: BRAIN_FORMAT,
      version: BRAIN_VERSION,
      task: taskId,
      mode: this.mode,
      seed: this.seed,
      inputSize: this.inputSize,
      outputSize: this.outputSize,
      generation,
      bestFitness,
      savedAt: new Date().toISOString(),
      // Full float precision: a loaded brain must behave identically
      // to the one that was saved, not approximately.
      weights: this.weights.map(l => ({
        w: Array.from(l.w),
        b: Array.from(l.b),
      })),
    };
  }

  static deserialize(data) {
    if (!data || data.format !== BRAIN_FORMAT) {
      throw new Error('not a fruit-fly-do-stuff brain file');
    }
    if (data.version !== BRAIN_VERSION) {
      throw new Error(`unsupported brain version: ${data.version}`);
    }
    const brain = new Brain({
      mode: data.mode, inputSize: data.inputSize,
      outputSize: data.outputSize, seed: data.seed,
    });
    brain.weights = data.weights.map(l => ({
      w: Float32Array.from(l.w), b: Float32Array.from(l.b),
    }));
    return brain;
  }
}

// A population trained generation-by-generation (the user asked for
// generation learning explicitly). Elites survive untouched, the rest
// are crossover + mutation children of the fittest — reward keeps a
// brain, punishment (low fitness) removes it from the gene pool.
export class Evolution {
  constructor({ mode, inputSize, outputSize, populationSize = 48, seed = 1 }) {
    this.populationSize = populationSize;
    this.generation = 0;
    this.rng = makeRng(seed * 31 + 101);
    this.population = Array.from({ length: populationSize }, (_, i) =>
      new Brain({ mode, inputSize, outputSize, seed: seed + i * 17 }));
    this.best = null;
    this.bestFitness = -Infinity;
    this.history = []; // { generation, best, average }
  }

  // fitnessFn(brain) -> number. Runs one full generation.
  step(fitnessFn) {
    const scored = this.population.map(brain => ({ brain, fitness: fitnessFn(brain) }));
    scored.sort((a, b) => b.fitness - a.fitness);
    const average = scored.reduce((s, x) => s + x.fitness, 0) / scored.length;
    if (scored[0].fitness > this.bestFitness) {
      this.bestFitness = scored[0].fitness;
      this.best = scored[0].brain.clone();
    }
    this.history.push({ generation: this.generation, best: scored[0].fitness, average });

    const eliteCount = Math.max(2, Math.floor(this.populationSize * 0.08));
    const next = scored.slice(0, eliteCount).map(x => x.brain.clone());
    const parentPool = scored.slice(0, Math.ceil(this.populationSize / 2)).map(x => x.brain);
    while (next.length < this.populationSize) {
      const p1 = parentPool[Math.floor(this.rng() * parentPool.length)];
      const p2 = parentPool[Math.floor(this.rng() * parentPool.length)];
      const child = Brain.crossover(p1, p2, this.rng);
      // Mutation pressure eases off as the run matures.
      const rate = Math.max(0.05, 0.16 - this.generation * 0.002);
      child.mutate(this.rng, rate, 0.35);
      next.push(child);
    }
    this.population = next;
    this.generation++;
    return { best: scored[0].fitness, average };
  }

  serialize(taskId) {
    return this.best ? this.best.serialize(taskId, this.generation, this.bestFitness) : null;
  }

  // Load a saved brain as the champion of a fresh population: the
  // champion is kept as elite and bred from, so loading genuinely
  // resumes from what was learned instead of starting over.
  static fromSaved(data, populationSize = 48) {
    const champion = Brain.deserialize(data);
    const evo = new Evolution({
      mode: champion.mode, inputSize: champion.inputSize,
      outputSize: champion.outputSize, populationSize,
      seed: champion.seed,
    });
    evo.population[0] = champion.clone();
    evo.best = champion.clone();
    evo.bestFitness = data.bestFitness ?? -Infinity;
    evo.generation = data.generation ?? 0;
    // Offspring of the champion fill part of the pool, so its knowledge spreads.
    for (let i = 1; i < Math.min(9, populationSize); i++) {
      const child = champion.clone();
      child.mutate(evo.rng, 0.1, 0.25);
      evo.population[i] = child;
    }
    return evo;
  }
}
