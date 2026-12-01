// render3d.js — Three.js scenes for the three tasks.
// The logic lives in tasks.js; this file only draws describe() output.
// One renderer, three stage groups; switching tasks swaps the stage.

import * as THREE from 'three';
import { TASKS } from './tasks.js';

const MAT = {
  wall: new THREE.MeshStandardMaterial({ color: 0x7c5cd6, roughness: 0.85 }),
  floor: new THREE.MeshStandardMaterial({ color: 0x232038, roughness: 1 }),
  goal: new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xff9f1c, emissiveIntensity: 1.6 }),
  grass: new THREE.MeshStandardMaterial({ color: 0x3f9e4d, roughness: 1 }),
  road: new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.95 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x7a4a21, roughness: 1 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 1 }),
  sand: new THREE.MeshStandardMaterial({ color: 0xe0b36a, roughness: 1 }),
  cactus: new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.9 }),
  dino: new THREE.MeshStandardMaterial({ color: 0x66bb6a, roughness: 0.8 }),
  flyBody: new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.6 }),
  flyEye: new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.3 }),
  wing: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
  metal: new THREE.MeshStandardMaterial({ color: 0x90a4ae, roughness: 0.35, metalness: 0.7 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x212121, roughness: 0.9 }),
  rider: new THREE.MeshStandardMaterial({ color: 0xef5350, roughness: 0.8 }),
  bird: new THREE.MeshStandardMaterial({ color: 0x5e35b1, roughness: 0.8 }),
};

function makeFly(scale = 1) {
  const fly = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), MAT.flyBody);
  body.scale.set(1.35, 0.9, 0.9);
  fly.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), MAT.flyBody);
  head.position.set(0.42, 0.06, 0);
  fly.add(head);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), MAT.flyEye);
    eye.position.set(0.52, 0.1, 0.1 * side);
    fly.add(eye);
    const wing = new THREE.Mesh(new THREE.CircleGeometry(0.34, 14), MAT.wing);
    wing.position.set(-0.05, 0.3, 0.16 * side);
    wing.rotation.x = -0.7;
    wing.name = `wing${side}`;
    fly.add(wing);
  }
  fly.scale.setScalar(scale);
  fly.userData.wings = [fly.getObjectByName('wing-1'), fly.getObjectByName('wing1')];
  return fly;
}

function flapWings(fly, t) {
  for (const w of fly.userData.wings) if (w) w.rotation.z = Math.sin(t * 40) * 0.5;
}

export class Renderer3D {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87b5e5);
    this.scene.fog = new THREE.Fog(0x87b5e5, 40, 140);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(12, 20, 8);
    this.scene.add(sun, new THREE.AmbientLight(0xffffff, 0.75));
    this.stages = {};
    this.current = null;
    this.resize();
  }

  resize() {
    const w = this.renderer.domElement.clientWidth || 800;
    const h = this.renderer.domElement.clientHeight || 500;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setTask(taskId) {
    if (this.current) this.scene.remove(this.stages[this.current].group);
    if (!this.stages[taskId]) this.stages[taskId] = this._buildStage(taskId);
    this.current = taskId;
    this.scene.add(this.stages[taskId].group);
    // Per-stage sky mood.
    const sky = { maze: 0x1d1b2e, bicycle: 0x87b5e5, dino: 0xf7d9a0 }[taskId];
    this.scene.background.set(sky);
    this.scene.fog.color.set(sky);
  }

  _buildStage(taskId) {
    if (taskId === 'maze') return this._buildMaze();
    if (taskId === 'bicycle') return this._buildBicycle();
    return this._buildDino();
  }

  /* Maze ---------------------------------------------------------- */
  _buildMaze() {
    const group = new THREE.Group();
    const { grid, size } = TASKS.maze.createState();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), MAT.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(size / 2, 0, size / 2);
    group.add(floor);
    const wallGeo = new THREE.BoxGeometry(1, 1.6, 1);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (grid[y][x] === 1) {
        const w = new THREE.Mesh(wallGeo, MAT.wall);
        w.position.set(x + 0.5, 0.8, y + 0.5);
        group.add(w);
      }
    }
    const goal = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), MAT.goal);
    goal.position.set(size - 1.5, 0.6, size - 1.5);
    group.add(goal);
    const fly = makeFly(0.8);
    group.add(fly);
    group.position.set(-size / 2, 0, -size / 2);
    this.camera.position.set(0, 15, 10);
    return { group, fly, goal, size };
  }

  /* Bicycle --------------------------------------------------------- */
  _buildBicycle() {
    const group = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(760, 300), MAT.grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(330, -0.02, 0);
    group.add(ground);
    // Road ribbon following the same curve the logic uses.
    const task = TASKS.bicycle;
    const pts = [];
    for (let x = -20; x < 700; x += 4) pts.push([x, task.roadY(x)]);
    const roadGeo = new THREE.BufferGeometry();
    const verts = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], W = 3.4;
      verts.push(x1, 0, -y1 - W, x1, 0, -y1 + W, x2, 0, -y2 - W, x2, 0, -y2 - W, x1, 0, -y1 + W, x2, 0, -y2 + W);
    }
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    roadGeo.computeVertexNormals();
    group.add(new THREE.Mesh(roadGeo, MAT.road));
    // Trees and hills for the scenery.
    const rng = Math.random;
    for (let i = 0; i < 130; i++) {
      const x = rng() * 700 - 10;
      const side = rng() < 0.5 ? -1 : 1;
      const z = -(task.roadY(x)) + side * (7 + rng() * 26);
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.4, 7), MAT.trunk);
      trunk.position.y = 0.7;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.6, 8), MAT.leaf);
      crown.position.y = 2.6;
      tree.add(trunk, crown);
      tree.position.set(x, 0, z);
      tree.scale.setScalar(0.8 + rng() * 0.9);
      group.add(tree);
    }
    for (let i = 0; i < 9; i++) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(16 + rng() * 14, 9 + rng() * 8, 7),
        new THREE.MeshStandardMaterial({ color: 0x6a8f5f, roughness: 1 }));
      hill.position.set(rng() * 700, 0, (rng() < 0.5 ? -1 : 1) * (45 + rng() * 40));
      group.add(hill);
    }
    // The bike + rider, with a fly pilot on the helmet for charm.
    const bike = new THREE.Group();
    const leanGroup = new THREE.Group();
    bike.add(leanGroup);
    for (const wx of [-0.62, 0.62]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 10, 24), MAT.tyre);
      wheel.position.set(wx, 0.36, 0);
      leanGroup.add(wheel);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.09), MAT.rider);
    frame.position.y = 0.62; frame.rotation.z = 0.1;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.55, 8), MAT.metal);
    post.position.set(-0.35, 0.85, 0);
    const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), MAT.metal);
    bars.rotation.x = Math.PI / 2; bars.position.set(0.55, 0.98, 0);
    bars.name = 'bars';
    const riderBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 4, 10), MAT.rider);
    riderBody.position.set(-0.05, 1.25, 0); riderBody.rotation.z = -0.5;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.4 }));
    helmet.position.set(0.28, 1.62, 0);
    const pilot = makeFly(0.32);
    pilot.position.set(0.28, 1.86, 0);
    leanGroup.add(frame, post, bars, riderBody, helmet, pilot);
    group.add(bike);
    return { group, bike, leanGroup, bars, pilot };
  }

  /* Dino ------------------------------------------------------------ */
  _buildDino() {
    const group = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 60), MAT.sand);
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = 6;
    group.add(ground);
    // Distant dunes + a low sun.
    for (let i = 0; i < 7; i++) {
      const dune = new THREE.Mesh(new THREE.ConeGeometry(10 + i * 2, 3.5, 7), MAT.sand);
      dune.position.set(-30 + i * 16, 0, 16 + (i % 3) * 4);
      group.add(dune);
    }
    const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffdf6b }));
    sunMesh.position.set(24, 7.5, 22);
    group.add(sunMesh);
    // Dino with a fly pilot.
    const dino = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.7, 4, 10), MAT.dino);
    body.rotation.z = Math.PI / 2 - 0.25; body.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.42), MAT.dino);
    head.position.set(0.75, 1.45, 0);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.0, 8), MAT.dino);
    tail.rotation.z = Math.PI / 2 + 0.5; tail.position.set(-0.95, 1.05, 0);
    const legGeo = new THREE.BoxGeometry(0.16, 0.55, 0.16);
    const leg1 = new THREE.Mesh(legGeo, MAT.dino); leg1.position.set(0.25, 0.28, 0.12); leg1.name = 'leg1';
    const leg2 = new THREE.Mesh(legGeo, MAT.dino); leg2.position.set(-0.2, 0.28, -0.12); leg2.name = 'leg2';
    const pilot = makeFly(0.3);
    pilot.position.set(0.1, 1.75, 0);
    dino.add(body, head, tail, leg1, leg2, pilot);
    group.add(dino);
    // A pool of obstacle meshes reused every frame.
    const obstacles = [];
    for (let i = 0; i < 10; i++) {
      const ob = new THREE.Group();
      const cactus = new THREE.Group();
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.4, 8), MAT.cactus);
      stem.position.y = 0.7;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 7), MAT.cactus);
      arm.position.set(0.3, 0.9, 0); arm.rotation.z = 0.5;
      cactus.add(stem, arm);
      const bird = new THREE.Group();
      const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), MAT.bird);
      bBody.scale.set(1.4, 0.8, 0.8);
      const wingGeo = new THREE.PlaneGeometry(0.85, 0.3);
      const w1 = new THREE.Mesh(wingGeo, MAT.wing); w1.position.set(0, 0.2, 0.4); w1.name = 'bw1';
      const w2 = new THREE.Mesh(wingGeo, MAT.wing); w2.position.set(0, 0.2, -0.4); w2.name = 'bw2';
      bird.add(bBody, w1, w2);
      ob.add(cactus, bird);
      ob.userData = { cactus, bird };
      ob.visible = false;
      group.add(ob);
      obstacles.push(ob);
    }
    return { group, dino, pilot, obstacles, leg1, leg2 };
  }

  /* Per-frame update -------------------------------------------------- */
  update(taskId, d, t) {
    const stage = this.stages[taskId];
    if (!stage) return;
    if (taskId === 'maze') {
      stage.fly.position.set(d.x, 0.55 + Math.sin(t * 3) * 0.06, d.y);
      stage.fly.rotation.y = -d.heading;
      flapWings(stage.fly, t);
      stage.goal.scale.setScalar(1 + Math.sin(t * 4) * 0.15);
      this.camera.position.lerp(new THREE.Vector3(d.x - stage.size / 2, 13.5, d.y - stage.size / 2 + 9.5), 0.08);
      this.camera.lookAt(d.x - stage.size / 2, 0, d.y - stage.size / 2);
    } else if (taskId === 'bicycle') {
      stage.bike.position.set(d.x, 0, -d.y);
      stage.bike.rotation.y = -d.heading;
      stage.leanGroup.rotation.x = d.lean;
      stage.bars.rotation.z = d.steer * 0.7;
      flapWings(stage.pilot, t);
      const back = new THREE.Vector3(
        d.x - Math.cos(d.heading) * 6.5, 3.1, -d.y + Math.sin(d.heading) * 6.5);
      this.camera.position.lerp(back, 0.12);
      this.camera.lookAt(d.x + Math.cos(d.heading) * 4, 0.8, -d.y - Math.sin(d.heading) * 4);
    } else {
      const runCycle = Math.sin(t * 14) * 0.5;
      stage.dino.position.y = d.y * 0.85;
      stage.dino.scale.y = d.ducking ? 0.62 : 1;
      stage.leg1.rotation.x = d.y > 0.05 ? 0 : runCycle;
      stage.leg2.rotation.x = d.y > 0.05 ? 0 : -runCycle;
      flapWings(stage.pilot, t);
      stage.obstacles.forEach((ob, i) => {
        const o = d.obstacles[i];
        if (!o) { ob.visible = false; return; }
        ob.visible = true;
        ob.position.set(o.relX * 0.32, 0, 0);
        ob.userData.cactus.visible = !o.bird;
        ob.userData.bird.visible = o.bird;
        if (o.bird) {
          ob.position.y = 1.15;
          ob.userData.bird.getObjectByName('bw1').rotation.x = Math.sin(t * 18) * 0.7;
          ob.userData.bird.getObjectByName('bw2').rotation.x = -Math.sin(t * 18) * 0.7;
        } else {
          ob.position.y = 0;
          ob.scale.y = o.h / 1.0;
        }
      });
      this.camera.position.set(-6.5, 3.4, 8.5);
      this.camera.lookAt(3, 1, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
