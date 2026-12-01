# Contributing

Thanks for your interest — this project is meant to be played with, forked
and extended. Everyone is welcome.

## Run it locally

No build step, no dependencies:

```bash
python3 -m http.server 8000   # or any static file server
# open http://localhost:8000
```

The only network dependency is the Three.js CDN; training, saving and the
brain itself all run locally in the browser tab.

## Verify your changes

```bash
node tests/run_tests.mjs
```

The suite trains every task in both brain modes headlessly and checks that
learning improves over a random brain and over generation 0, that a saved
brain loads back with identical behaviour, and that the maze is solvable.
Please make sure it passes before opening a pull request (it takes ~40 s).

## Add a new task

This is the most welcome kind of contribution — the project is built for it:

1. Add one entry to `TASKS` in `src/tasks.js` implementing
   `createState / sensors / step / describe` (about 60 lines; copy Dino).
   Keep it pure logic — no DOM, no rendering — so the tests can train it.
2. Add a stage builder and an update branch in `src/render3d.js`.
3. Add a button in `index.html`.
4. Extend `tests/run_tests.mjs` coverage comes for free: it iterates `TASK_LIST`.

Brain, trainer, save/load format, charts and autosave then work for your
task unchanged. See `docs/HOW_IT_WORKS.md` for the full picture.

## Ground rules

- **Honesty about the biology.** The connectome data is real (FlyWire,
  CC BY 4.0); the learning is a model on top of it. If you add a feature,
  describe what is real, what is scaled down and what is an analogy —
  there is a "What this is *not*" section in the docs for a reason.
- **Keep the brain format stable.** Save files carry a `format` and
  `version`; if you must break them, bump `BRAIN_VERSION` in
  `src/brain.js` and say so in the commit message.
- **Commits:** small, logical, self-contained, with a message that says
  what changed and why.
- **Credit the data.** Anything derived from the connectome keeps the
  FlyWire attribution (Dorkenwald et al., Nature 2024).

## Ideas to pick up

- A fourth task (Rubik's cube readout? a car on a track?)
- Import a real extracted subcircuit (`tools/extract_flywire_subcircuit.py`)
  as an alternative brain topology
- A spiking (leaky integrate-and-fire) brain mode alongside the current one
- Head-to-head tournament mode: two saved brains, same task, who wins?
