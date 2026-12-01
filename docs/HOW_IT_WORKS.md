# How it works — in simple terms

## 1. What Google & FlyWire actually open-sourced

In October 2024 the FlyWire Consortium published the complete **wiring diagram** of one
adult female fruit fly's brain in *Nature*:

- **139,255 neurons**
- **~54.5 million synapses** (connections) between them
- Every neuron labelled: what type it is, and which chemical (neurotransmitter) it
  probably uses — most excitatory (acetylcholine / glutamate), some inhibitory (GABA)

It is a **map**, not a living brain in a file. The map alone doesn't move or think —
you also need a neuron model (how each cell charges up and fires: Shiu et al. 2024 use
*leaky integrate-and-fire*), something to feed the senses in, and something to read
actions out. The full dataset is ~10.6 GB; the connection table alone is 852 MB.
`tools/extract_flywire_subcircuit.py` downloads that real table and cuts out a small
subcircuit from it.

In 2026 a second map, **MaleCNS** (~166,700 neurons, brain + nerve cord), powered a wave
of browser demos — including the [Xenova fruit-fly simulation](https://huggingface.co/spaces/Xenova/fruit-fly-simulation)
you linked, which paints stimulation onto the real wiring and animates a 3D fly.

## 2. The honest secret of the viral demos

When you see "fly brain rides a bicycle / plays Dino / drives a car", this is the recipe
(almost every time, including the good ones):

```mermaid
flowchart LR
    A["Real connectome<br/>(frozen — never changes)"] --> B["Pick a small<br/>subcircuit"]
    B --> C["Hand-wire the game's<br/>sensors into it"]
    C --> D["Train ONLY a small<br/>readout on top"]
    D --> E["Readout drives<br/>the game"]
```

- **Fly Dino** (cobanov): 80 selected cells, a **243-parameter** readout is trained.
- **fly-brain (bike)**: the whole-brain spiking model steers, with gains re-tuned by hand.
- **Xenova's Neural Canvas**: no training at all — you stimulate neurons and watch
  pre-made animations; it says so in its own README.

So the real wiring provides the *structure*; a small trained part does the *learning*.
**This project does exactly that, and says so on the label.**

## 3. What our brain is

```mermaid
flowchart LR
    S["Senses<br/>(rays / lean / obstacle…)"] --> KC["Sparse expansion<br/>mushroom-body style"]
    KC --> MB["Decision layer"]
    MB --> A["Actions<br/>(turn / steer / jump…)"]
    R["Reward 🙂 / Punishment 🙁"] -. "dopamine-like signal:<br/>decides who reproduces" .-> MB
```

**FlyWire-derived mode** copies three real design rules from the map:

1. **Mushroom-body wiring.** In a real fly, ~150 smell/vision projection neurons fan out
   to ~2,000 Kenyon cells, and each Kenyon cell listens to only ~5 random inputs. Our
   first layer does the same thing, scaled down (64 expansion cells, ~5 inputs each).
   The mushroom body is the fly's *learning centre*.
2. **Fixed +/− signs.** A real synapse is excitatory or inhibitory for life — training
   never flips it. In fly mode each neuron's sign is frozen (~30% inhibitory, matching
   the GABA share); only strengths change.
3. **Plastic readout.** The one place a real fly rewrites weights is Kenyon-cell →
   MBON synapses, opened by dopamine neurons when something good (sugar) or bad
   (shock) happens. Our output layers are that plastic part.

**From-scratch mode** is a plain dense network with the same inputs/outputs and the
*same trainer* — so comparing the two is a fair A/B test, which is the scientifically
interesting part.

## 4. How it learns — generation by generation

No backpropagation (a real brain can't do it either). We use **evolution**, the same
idea as our earlier sandbox-brain experiments:

1. Make **48 brains**, each a copy of the structure with different random strengths.
2. Every brain plays the whole task alone. Score = **fitness**:
   maze → closer to goal is rewarded, walls and dawdling punished, reaching the goal +100 ·
   bicycle → staying up and moving is rewarded, falling −10 ·
   dino → surviving and clearing obstacles rewarded, crashing −10.
3. The best few brains survive unchanged (**reward**). The worst disappear
   (**punishment** — they leave no children).
4. The next generation is children of the winners: mix two parents' weights
   (crossover), then small random tweaks (mutation). In fly mode a tweak can never
   flip a synapse's sign or create a connection the map doesn't have.
5. Repeat. The **champion** (best brain ever seen) is what you watch playing live.

Verified by `node tests/run_tests.mjs`: on every task, in both modes, a trained
champion beats both a random brain and generation 0 — and the maze is BFS-proven
solvable, so failure is the brain's fault, never the maze's.

## 5. Save & load — what "it remembers" means

**Export brain** downloads a JSON file: brain mode, task, seed, generation, best
fitness, and **every weight at full precision**. The fly-mode sparsity pattern and
signs are rebuilt from the seed, so the file stays small.

**Import brain** rebuilds the exact same brain — the test suite proves a loaded brain
produces *identical* outputs to the saved one — and installs it as champion, with
children bred from it, so training continues *from what it learned* instead of
starting over. The app also **autosaves** the champion per task + mode in your
browser, so closing the tab doesn't lose training.

## 6. The three worlds

| Task | The fly sees | It can do | Wins by |
|---|---|---|---|
| 🧩 Maze | 5 wall-distance rays + direction & distance to goal | turn, move | reaching the glowing goal |
| 🚲 Bicycle | lean, lean speed, steering, speed, road error, bend error | steer, pedal/brake | not falling on a winding, gusty road |
| 🦖 Dino | obstacle distance/height/type, speed, height, fall speed | wait, jump, duck | surviving an endless desert that speeds up |

All three are drawn in 3D with Three.js; the logic is pure JavaScript with no
rendering inside, which is why the Node tests can train the *same* brains headlessly.

## 7. Adding a new task (scalability)

1. Add one entry to `TASKS` in `src/tasks.js` with `createState / sensors / step / describe`
   (about 60 lines — copy Dino).
2. Add a stage builder + an update branch in `src/render3d.js`.
3. Add a button in `index.html`.

Brain, trainer, save/load, charts and tests all work for the new task unchanged.

## 8. Running it

```bash
# any static server, e.g.
python3 -m http.server 8000
# then open http://localhost:8000
```

Or enable GitHub Pages on this repo (Settings → Pages → deploy from `main`, root)
and it runs from `https://pale-john1960.github.io/fruit-fly-do-stuff/`.
The only network dependency is the Three.js CDN; everything else — training,
saving, the brain — runs locally in the tab.

## 9. What this is *not*

- Not the full 139,255-neuron brain simulating in your tab (that needs ~76 MB of
  compressed weights, WebGPU kernels and a spiking simulator — see Xenova's demo —
  and even then nothing in it *learns*).
- Not proof that fly wiring is better than a random network. That's what the
  from-scratch mode is for: run both, compare the learning curves, form your own
  opinion — the same approach you took with the sandbox-brain ladder.
- Not a living fly. It's a map, a model, and a trainer — which is exactly what the
  viral demos are too, once you read their READMEs.
