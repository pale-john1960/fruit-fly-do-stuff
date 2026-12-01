// main.js — UI wiring: training loop, live replay of the champion,
// brain-activity and fitness visualisations, save / load / autosave.

import { Brain, Evolution } from './brain.js';
import { TASKS, TASK_LIST } from './tasks.js';
import { Renderer3D } from './render3d.js';

const $ = id => document.getElementById(id);
const els = {
  status: $('status'), gen: $('stat-gen'), best: $('stat-best'),
  last: $('stat-last'), brainInfo: $('brain-info'), modeNote: $('mode-note'),
  brainCanvas: $('brain-canvas'), chartCanvas: $('chart-canvas'),
  trainBtn: $('btn-train'), speed: $('speed'),
};

let taskId = 'maze';
let mode = 'flywire';
let evo = null;
let training = false;
let episodeSeed = 100;

// Live replay of the current champion in the 3D scene.
let replay = null; // { brain, state }
const REPLAY_STEPS = { maze: 2, bicycle: 1, dino: 2 };

const renderer = new Renderer3D($('scene'));
addEventListener('resize', () => renderer.resize());

function freshEvolution() {
  const task = TASKS[taskId];
  evo = new Evolution({
    mode, inputSize: task.inputSize, outputSize: task.outputSize,
    populationSize: 48, seed: 5,
  });
  replay = null;
  setStatus(`Fresh ${mode === 'flywire' ? 'FlyWire-derived' : 'scratch'} brain for ${task.name}. Press Train.`);
  refreshBrainInfo();
  drawChart();
}

function refreshBrainInfo() {
  const sample = evo.population[0];
  els.brainInfo.textContent =
    `${sample.synapseCount.toLocaleString()} synapses · ${sample.parameterCount.toLocaleString()} trainable values · population ${evo.populationSize}`;
  els.modeNote.textContent = mode === 'flywire'
    ? 'FlyWire-derived: sparse mushroom-body expansion, fixed excitatory/inhibitory signs from the real map, plastic readout. The full real brain is 139,255 neurons / ~54.5M synapses (FlyWire FAFB v783) — this is a trainable subcircuit of it, the same approach as the viral demos.'
    : 'From scratch: a plain dense network, no fly structure. Same trainer, same task — a fair A/B test against the fly brain.';
}

function setStatus(msg) { els.status.textContent = msg; }

/* Training ------------------------------------------------------------ */
let genSeedCounter = 0;
async function trainLoop() {
  if (!training) return;
  const task = TASKS[taskId];
  const seedBase = 100 + (genSeedCounter++ % 5);
  evo.step(brain => {
    const state = task.createState(seedBase);
    let fitness = 0;
    for (let t = 0; t < task.maxSteps; t++) {
      const r = task.step(state, brain.forward(task.sensors(state)));
      fitness += r.reward;
      if (r.done) break;
    }
    return fitness;
  });
  const lastEntry = evo.history[evo.history.length - 1];
  els.gen.textContent = evo.generation;
  els.best.textContent = evo.bestFitness.toFixed(1);
  els.last.textContent = `best ${lastEntry.best.toFixed(1)} · avg ${lastEntry.average.toFixed(1)}`;
  drawChart();
  autosave();
  // Let the browser breathe between generations (one generation of
  // 48 full episodes is a few hundred ms of CPU).
  const delay = Math.max(0, 420 - Number(els.speed.value) * 60);
  setTimeout(trainLoop, delay);
}

function autosave() {
  const data = evo.serialize(taskId);
  if (data) localStorage.setItem(`ffb:${taskId}:${mode}`, JSON.stringify(data));
}

function restoreAutosave() {
  try {
    const raw = localStorage.getItem(`ffb:${taskId}:${mode}`);
    if (!raw) return false;
    evo = Evolution.fromSaved(JSON.parse(raw));
    replay = null;
    els.gen.textContent = evo.generation;
    els.best.textContent = evo.bestFitness.toFixed(1);
    setStatus(`Restored your autosaved brain (generation ${evo.generation}, best fitness ${evo.bestFitness.toFixed(1)}). Press Train to keep going, or watch it play.`);
    refreshBrainInfo();
    drawChart();
    return true;
  } catch { return false; }
}

/* Replay + visualisation ---------------------------------------------- */
function stepReplay() {
  const task = TASKS[taskId];
  const brain = evo.best || evo.population[0];
  if (!replay || replay.brain !== brain) {
    replay = { brain, state: task.createState(episodeSeed++) };
  }
  let done = false;
  for (let i = 0; i < REPLAY_STEPS[taskId] && !done; i++) {
    const r = task.step(replay.state, brain.forward(task.sensors(replay.state)));
    done = r.done;
  }
  if (done) replay.state = task.createState(episodeSeed++);
  return task.describe(replay.state);
}

function drawBrainViz() {
  const brain = (replay && replay.brain) || evo.population[0];
  const acts = brain.lastActivations;
  const ctx = els.brainCanvas.getContext('2d');
  const W = els.brainCanvas.width, H = els.brainCanvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!acts) return;
  const labels = mode === 'flywire'
    ? ['Senses', 'Mushroom body\n(Kenyon cells)', 'Decision', 'Action']
    : ['Input', 'Hidden', 'Hidden', 'Output'];
  acts.forEach((layer, li) => {
    const x = 40 + (W - 80) * (li / (acts.length - 1));
    const shown = Math.min(layer.length, 40);
    for (let i = 0; i < shown; i++) {
      const v = layer[Math.floor(i * layer.length / shown)];
      const y = 18 + (H - 46) * (shown === 1 ? 0.5 : i / (shown - 1));
      const r = 3 + Math.abs(v) * 3.4;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = v >= 0 ? `rgba(102,255,170,${0.25 + Math.abs(v) * 0.75})`
                             : `rgba(255,110,110,${0.25 + Math.abs(v) * 0.75})`;
      ctx.fill();
    }
    ctx.fillStyle = '#aab';
    ctx.font = '10px system-ui';
    ctx.textAlign = 'center';
    const label = labels[li] || '';
    label.split('\n').forEach((line, k) => ctx.fillText(line, x, H - 16 + k * 11));
    if (layer.length > shown) {
      ctx.fillText(`(${layer.length})`, x, 12);
    }
  });
}

function drawChart() {
  const ctx = els.chartCanvas.getContext('2d');
  const W = els.chartCanvas.width, H = els.chartCanvas.height;
  ctx.clearRect(0, 0, W, H);
  const hist = evo.history;
  if (hist.length < 2) return;
  const values = hist.map(h => h.best);
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min || 1;
  ctx.beginPath();
  hist.forEach((h, i) => {
    const x = (i / (hist.length - 1)) * (W - 8) + 4;
    const y = H - 6 - ((h.best - min) / range) * (H - 14);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#aab';
  ctx.font = '10px system-ui';
  ctx.fillText(`best fitness per generation (${min.toFixed(0)} → ${max.toFixed(0)})`, 6, 12);
}

function frame(t) {
  requestAnimationFrame(frame);
  const d = stepReplay();
  renderer.update(taskId, d, t / 1000);
  drawBrainViz();
}
requestAnimationFrame(frame);

/* Controls -------------------------------------------------------------- */
document.querySelectorAll('[data-task]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-task]').forEach(b => b.classList.toggle('active', b === btn));
    taskId = btn.dataset.task;
    renderer.setTask(taskId);
    if (!restoreAutosave()) freshEvolution();
    drawChart();
  });
});

document.querySelectorAll('[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
    mode = btn.dataset.mode;
    if (!restoreAutosave()) freshEvolution();
    drawChart();
  });
});

els.trainBtn.addEventListener('click', () => {
  training = !training;
  els.trainBtn.textContent = training ? '⏸ Pause training' : '▶ Train';
  els.trainBtn.classList.toggle('on', training);
  if (training) { setStatus(`Training ${TASKS[taskId].name} — generation by generation. Watch the champion play live below the chart.`); trainLoop(); }
});

$('btn-reset').addEventListener('click', () => {
  localStorage.removeItem(`ffb:${taskId}:${mode}`);
  freshEvolution();
  drawChart();
});

$('btn-export').addEventListener('click', () => {
  const data = evo.serialize(taskId) || evo.population[0].serialize(taskId, evo.generation, -Infinity);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `flybrain-${taskId}-${mode}-gen${data.generation}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  setStatus(`Exported the champion brain (generation ${data.generation}). Load it any time with Import — it will play exactly as it does now.`);
});

$('file-import').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const brain = Brain.deserialize(data); // validates format + version
    if (data.task && TASKS[data.task] && data.task !== taskId) {
      taskId = data.task;
      document.querySelectorAll('[data-task]').forEach(b => b.classList.toggle('active', b.dataset.task === taskId));
      renderer.setTask(taskId);
    }
    if (brain.inputSize !== TASKS[taskId].inputSize || brain.outputSize !== TASKS[taskId].outputSize) {
      throw new Error(`this brain is for a different task (needs ${brain.inputSize} inputs / ${brain.outputSize} outputs)`);
    }
    mode = brain.mode;
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    evo = Evolution.fromSaved(data);
    replay = null;
    els.gen.textContent = evo.generation;
    els.best.textContent = evo.bestFitness === -Infinity ? '—' : evo.bestFitness.toFixed(1);
    refreshBrainInfo();
    drawChart();
    setStatus(`Loaded brain from file — generation ${data.generation}, saved fitness ${Number(data.bestFitness).toFixed(1)}. It is the champion now: watch it play, or Train to improve it further.`);
  } catch (err) {
    setStatus(`Could not load that file: ${err.message}`);
  }
  e.target.value = '';
});

/* Boot ------------------------------------------------------------------- */
renderer.setTask(taskId);
if (!restoreAutosave()) freshEvolution();
drawChart();
