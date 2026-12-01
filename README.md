# 🪰 Fruit Fly Do Stuff

A brain built from the **real fruit-fly connectome** learns to **solve a maze**,
**ride a bicycle** and **play Dino** — generation by generation, in your browser,
in 3D. Export what it learned to a file, load it back any time, and it plays
exactly as it did when you saved it.

**▶ Run it:** serve this folder (`python3 -m http.server 8000`) and open
`http://localhost:8000`, or enable GitHub Pages on this repo.
**📖 How it works (simple terms, with diagrams):** [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md)

## What's inside

| Part | File |
|---|---|
| Brain — FlyWire-derived subcircuit + from-scratch mode, evolution trainer, save/load | `src/brain.js` |
| Tasks — maze, bicycle, Dino (pure logic, no rendering) | `src/tasks.js` |
| 3D stages — Three.js scenes for the three worlds | `src/render3d.js` |
| App — training loop, live champion replay, brain & fitness visualisation, import/export | `src/main.js` |
| Real-data tool — cut a subcircuit out of the actual FlyWire v783 table (852 MB) | `tools/extract_flywire_subcircuit.py` |
| Verification — learning is real, save/load is exact, maze is solvable | `tests/run_tests.mjs` |

## The honest one-paragraph version

FlyWire (Nature 2024) published the fruit fly's wiring diagram: 139,255 neurons,
~54.5M synapses, open data (CC BY 4.0). The viral "fly plays games" demos keep that
wiring frozen, pick a small subcircuit, wire game sensors in, and train only a tiny
readout on top. This project does the same thing openly: fly mode copies the real
design rules (sparse mushroom-body expansion, fixed excitatory/inhibitory signs,
a plastic dopamine-gated readout), a plain from-scratch network is included for a
fair A/B test, and both are trained by generational evolution with reward and
punishment. Details and sources: [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## Verify it yourself

```bash
node tests/run_tests.mjs        # ~40 s, no dependencies
# PASS maze is solvable · PASS save/load identical · PASS learning improves (×6)
```

## Credit

FlyWire Consortium — Dorkenwald et al., *Neuronal wiring diagram of an adult brain*,
Nature 2024. Neuron model inspiration: Shiu et al., Nature 2024. Community demos
studied: Xenova's *Neural Canvas*, cobanov's *Fly Dino*, *fly-brain (bike)*.
