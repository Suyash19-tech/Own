import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { ENTRY, entryPull, entryShift, FOV, ORB, RINGS } from './stage';

export type View = 'entry' | 'inside';

export interface Strand {
  id: string;
  color: string;
  /** updates this week, drawn as beads on the thread */
  beads: number;
}

type Project = (id: string, x: number, y: number) => void;

/** Where each member's thread enters. 270 is the open side facing the camera. */
const ANGLES = [202, 338, 92, 148, 36, 176, 8, 118];

const VIEWS: Record<View, { pos: [number, number, number]; target: [number, number, number] }> = {
  entry: ENTRY,
  inside: { pos: [0, 2.6, 3.4], target: [0, 1.75, 0] },
};

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);

function terraceHeight(r: number): number {
  let h = 0;
  for (const ring of RINGS) h = THREE.MathUtils.lerp(h, ring.height, THREE.MathUtils.smoothstep(r, ring.inner - 0.75, ring.inner + 0.1));
  return h;
}

function threadCurve(angle: number, lane: number): THREE.CatmullRomCurve3 {
  const path: [number, number][] = [
    [30, -0.5], [17, -0.22], [11, -0.06], [8, 0.02], [5.8, 0.02], [4, 0.12], [2.9, 0.5], [2.25, 1.15], [1.95, 2.0], [1.8, 2.9], [1.62, 3.7],
  ];
  const polar = new THREE.CatmullRomCurve3(path.map(([r, a]) => new THREE.Vector3(r, a, 0)));
  const base = THREE.MathUtils.degToRad(angle);
  const points = Array.from({ length: 90 }, (_, i) => {
    const t = i / 89;
    const p = polar.getPoint(t);
    const spread = 0.05 + 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + (1 - t) * 0.12;
    const r = Math.max(1.5, p.x + lane * spread * 0.55);
    const a = base + p.y + (lane * spread * 0.9) / Math.max(r, 2.5);
    const y = r > 11 ? terraceHeight(10) * Math.max(0, 1 - (r - 11) / 9) + 0.16 : terraceHeight(r) + 0.14;
    return new THREE.Vector3(Math.cos(a) * r, y, -Math.sin(a) * r);
  });
  return new THREE.CatmullRomCurve3(points);
}

const threadShader = {
  vertexShader: /* glsl */ `
    varying float vU;
    void main() {
      vU = uv.x;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uTime, uDraw, uPulse, uLane;
    varying float vU;
    void main() {
      if (vU > uDraw) discard;
      float flow = pow(0.5 + 0.5 * sin(vU * 26.0 - uTime * 1.5 + uLane * 1.7), 10.0);
      float head = exp(-pow((vU - uPulse) * 16.0, 2.0));
      float tip = uDraw < 1.0 ? exp(-pow((vU - uDraw) * 22.0, 2.0)) : 0.0;
      float energy = 0.98 + flow * 0.55 + head * 4.0 + tip * 2.5;
      vec3 c = mix(uColor, vec3(1.0), clamp(head * 0.6 + flow * 0.18, 0.0, 0.8));
      float fade = smoothstep(0.0, 0.22, vU);
      gl_FragColor = vec4(c * energy, fade);
    }`,
};

const orbShader = {
  vertexShader: /* glsl */ `
    varying vec3 vN, vV, vP;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      vP = position;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uFlare;
    varying vec3 vN, vV, vP;
    void main() {
      float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
      vec3 p = vP * 1.7;
      float w = sin(p.x * 1.6 + uTime * 0.45 + sin(p.y * 2.1 - uTime * 0.3) * 1.3)
              + sin(p.y * 2.2 - uTime * 0.35 + sin(p.z * 1.7 + uTime * 0.25) * 1.5);
      w = w * 0.25 + 0.5;
      vec3 mint = vec3(0.32, 0.93, 0.80);
      vec3 sky = vec3(0.23, 0.36, 1.0);
      vec3 rose = vec3(1.0, 0.45, 0.76);
      vec3 c = mix(sky, mint, smoothstep(0.15, 0.75, w));
      c = mix(c, rose, smoothstep(0.55, 1.0, w + p.y * 0.12 - 0.1) * 0.8);
      c = mix(c, vec3(1.0), pow(f, 2.2) * 0.85);
      vec3 h = normalize(normalize(vV) + normalize(vec3(-0.5, 0.9, 0.35)));
      c += pow(max(dot(normalize(vN), h), 0.0), 90.0) * 1.5;
      gl_FragColor = vec4(c * (1.0 + uFlare * 1.2), 1.0);
    }`,
};

interface Thread {
  id: string;
  group: THREE.Group;
  materials: THREE.ShaderMaterial[];
  station: THREE.Object3D;
  beads: THREE.Mesh[];
  curve: THREE.CatmullRomCurve3;
  born: number;
  pulse: number;
}

export class Arena {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 220);
  private fog = new THREE.Fog('#c6ceff', 18, 46);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private rings: THREE.Mesh[] = [];
  private threads: Thread[] = [];
  private orb: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private halo: THREE.Mesh;
  private flare = 0;
  private nextPulse = 5;
  private turn = 0;
  private view: View = 'entry';
  private camPos = new THREE.Vector3(0, 17, 30);
  private camTarget = new THREE.Vector3(0, 0, 0);
  private shift = new THREE.Vector2();
  private pointer = new THREE.Vector2();
  private pointerSmooth = new THREE.Vector2();
  private time = 0;
  private last = 0;
  private frame = 0;
  private slow = 0;
  private dpr = Math.min(window.devicePixelRatio, 1.5);
  private strands: Strand[] = [];
  private disposed = false;
  /** stage already standing, because the film built it */
  private staged = false;
  private held = false;

  private canvas: HTMLCanvasElement;
  private still: boolean;
  private project: Project;

  constructor(canvas: HTMLCanvasElement, still: boolean, project: Project) {
    this.canvas = canvas;
    this.still = still;
    this.project = project;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.05).texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();

    this.scene.fog = this.fog;
    this.buildSky();
    this.buildLights();
    this.buildStage();

    this.orb = new THREE.Mesh(
      new THREE.SphereGeometry(ORB.r, 96, 64),
      new THREE.ShaderMaterial({ ...orbShader, uniforms: { uTime: { value: 0 }, uFlare: { value: 0 } } }),
    );
    this.orb.castShadow = true;
    this.halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.34, 0.035, 20, 160),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 0.12, envMapIntensity: 2 }),
    );
    this.scene.add(this.orb, this.halo);

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.65, 1.0);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    if (still) {
      this.time = 6;
      this.snapCamera();
    }
    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    document.addEventListener('visibilitychange', this.onVisible);
    if (!still) this.frame = requestAnimationFrame(this.tick);
  }

  private buildSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(110, 32, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uLow: { value: new THREE.Color('#c6ceff') },
          uMid: { value: new THREE.Color('#a4bdf6') },
          uTop: { value: new THREE.Color('#4f8fb4') },
        },
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uLow,uMid,uTop; varying vec3 vP;
          void main(){ vec3 c = mix(uLow,uMid,smoothstep(0.0,0.09,vP.y)); c = mix(c,uTop,smoothstep(0.05,0.3,vP.y)); gl_FragColor = vec4(c,1.0); }`,
      }),
    );
    this.scene.add(sky);
  }

  private buildLights() {
    const sun = new THREE.DirectionalLight('#fff4fb', 2.7);
    sun.position.set(-9, 15, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 7;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    const c = sun.shadow.camera;
    c.left = c.bottom = -14;
    c.right = c.top = 14;
    c.far = 45;
    const rose = new THREE.PointLight('#ff7cc8', 60, 22, 1.8);
    rose.position.set(8, 3.4, 4);
    const mint = new THREE.PointLight('#5ff5e0', 26, 9, 1.8);
    mint.position.set(0, 2.2, 0);
    this.scene.add(new THREE.HemisphereLight('#dfe6ff', '#6f7af0', 0.75), sun, rose, mint);
  }

  private buildStage() {
    const body = new THREE.MeshPhysicalMaterial({ color: '#8493fb', roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.3 });
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(90, 96).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: '#93a3ff', roughness: 0.62 }),
    );
    floor.receiveShadow = true;
    this.scene.add(floor);

    const bevel = 0.13;
    for (const ring of RINGS) {
      const half = THREE.MathUtils.degToRad(ring.gap / 2);
      const from = -Math.PI / 2 + half;
      const to = (3 * Math.PI) / 2 - half;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, ring.outer - bevel, from, to, false);
      shape.absarc(0, 0, ring.inner + bevel, to, from, true);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: ring.height, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 7, curveSegments: 120,
      });
      geo.rotateX(-Math.PI / 2).translate(0, -bevel, 0);
      const mesh = new THREE.Mesh(geo, body);
      mesh.castShadow = mesh.receiveShadow = true;
      this.rings.push(mesh);
      this.scene.add(mesh);
    }

    const profile = [
      [0, 0.34], [0.85, 0.34], [1.02, 0.4], [1.3, 0.42], [1.42, 0.36], [1.46, 0.24], [1.46, 0.12], [1.52, 0.04], [1.6, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const dish = new THREE.Mesh(
      new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(60), 128),
      new THREE.MeshPhysicalMaterial({
        color: '#d5dbff', metalness: 0.85, roughness: 0.2, iridescence: 1, iridescenceIOR: 1.6, envMapIntensity: 1.8, side: THREE.DoubleSide,
      }),
    );
    dish.castShadow = dish.receiveShadow = true;
    this.scene.add(dish);
  }

  setStrands(strands: Strand[]) {
    const same = strands.map((s) => s.id + s.color).join() === this.strands.map((s) => s.id + s.color).join();
    this.strands = strands;
    if (!same) {
      this.threads.forEach((t) => this.dropThread(t));
      this.threads = strands.slice(0, ANGLES.length).map((s, i) => this.makeThread(s, i));
    }
    this.threads.forEach((t) => this.setBeads(t, strands.find((s) => s.id === t.id)!));
    this.renderStill();
  }

  private makeThread(s: Strand, index: number): Thread {
    const group = new THREE.Group();
    const color = new THREE.Color(s.color);
    const materials = [-2, -1, 0, 1, 2].map((lane) => {
      const m = new THREE.ShaderMaterial({
        ...threadShader,
        transparent: true,
        uniforms: {
          uColor: { value: color }, uTime: { value: this.time }, uDraw: { value: this.still ? 1 : 0 }, uPulse: { value: -1 }, uLane: { value: lane },
        },
      });
      group.add(new THREE.Mesh(new THREE.TubeGeometry(threadCurve(ANGLES[index], lane), 260, lane === 0 ? 0.03 : 0.017, 6), m));
      return m;
    });

    const curve = threadCurve(ANGLES[index], 0);
    const station = new THREE.Group();
    const a = THREE.MathUtils.degToRad(ANGLES[index]);
    station.position.set(Math.cos(a) * 6.6, 1.16, -Math.sin(a) * 6.6);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.6, 0.24, 64),
      new THREE.MeshPhysicalMaterial({ color: '#b9c2ff', roughness: 0.3, clearcoat: 0.6 }),
    );
    base.castShadow = true;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 48, 32),
      new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.15, clearcoat: 1 }),
    );
    cap.position.y = 0.44;
    cap.castShadow = true;
    station.add(base, cap);
    group.add(station);
    this.scene.add(group);
    return { id: s.id, group, materials, station, beads: [], curve, born: this.time, pulse: -1 };
  }

  private setBeads(t: Thread, s: Strand) {
    const count = Math.min(s.beads, 12);
    while (t.beads.length > count) {
      const b = t.beads.pop()!;
      t.group.remove(b);
      b.geometry.dispose();
      (b.material as THREE.Material).dispose();
    }
    while (t.beads.length < count) {
      const c = new THREE.Color(s.color).lerp(new THREE.Color('#ffffff'), 0.35).multiplyScalar(1.5);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 16), new THREE.MeshBasicMaterial({ color: c }));
      t.beads.push(b);
      t.group.add(b);
    }
  }

  private dropThread(t: Thread) {
    this.scene.remove(t.group);
    t.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  /** Sets the finished stage and waits. The first draw compiles everything up front. */
  hold() {
    this.staged = this.held = true;
    this.snapCamera();
    this.draw();
  }

  play() {
    this.held = false;
  }

  setView(view: View) {
    this.view = view;
    if (this.still) {
      this.snapCamera();
      this.renderStill();
    }
  }

  private goal() {
    const v = VIEWS[this.view];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const entry = this.view === 'entry';
    const pull = entry ? entryPull(w, h) : 1;
    const target = new THREE.Vector3(...v.target);
    const pos = new THREE.Vector3(...v.pos).sub(target).multiplyScalar(pull).add(target);
    const shift = new THREE.Vector2(0, entry ? entryShift(w) : 0);
    return { pos, target, shift };
  }

  private snapCamera() {
    const g = this.goal();
    this.camPos.copy(g.pos);
    this.camTarget.copy(g.target);
    this.shift.copy(g.shift);
  }

  private applyCamera() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.position.copy(this.camPos);
    this.camera.position.x += this.pointerSmooth.x * 0.7;
    this.camera.position.y -= this.pointerSmooth.y * 0.35;
    this.camera.lookAt(this.camTarget);
    // Haze starts behind the stage however far the camera has pulled back.
    const d = this.camPos.distanceTo(this.camTarget);
    this.fog.near = d + 1;
    this.fog.far = d + 30;
    this.camera.setViewOffset(w, h, this.shift.x * w, this.shift.y * h, w, h);
    this.camera.updateMatrixWorld();
  }

  private update(dt: number) {
    const g = this.goal();
    const k = 1 - Math.exp(-dt * (this.view === 'inside' ? 2.8 : 1.9));
    this.camPos.lerp(g.pos, k);
    this.camTarget.lerp(g.target, k);
    this.shift.lerp(g.shift, k);
    this.pointerSmooth.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    this.flare *= Math.exp(-dt * 1.8);

    // Every few seconds one friend's thread lights the core.
    if (this.time > this.nextPulse && this.threads.length) {
      this.threads[this.turn++ % this.threads.length].pulse = 0.3;
      this.nextPulse = this.time + 3.4;
    }
    for (const t of this.threads) {
      if (t.pulse >= 0) {
        t.pulse += dt * 0.5;
        if (t.pulse >= 1) {
          t.pulse = -1;
          this.flare = 1;
        }
      }
    }
  }

  private pose() {
    const t = this.time;
    this.rings.forEach((r, i) => {
      const e = this.still || this.staged ? 1 : ease((t - 0.15 - i * 0.22) / 1.7);
      r.position.y = (e - 1) * (RINGS[i].height + 0.4);
    });
    const rise = this.still || this.staged ? 1 : ease((t - 0.7) / 1.8);
    this.orb.position.y = -1.2 + rise * (ORB.y + 1.2) + Math.sin(t * 0.8) * 0.06;
    this.orb.scale.setScalar(1 + this.flare * 0.07);
    this.orb.material.uniforms.uTime.value = t;
    this.orb.material.uniforms.uFlare.value = this.flare;
    this.halo.position.y = this.orb.position.y;
    this.halo.rotation.set(1.25 + Math.sin(t * 0.35) * 0.14, Math.sin(t * 0.27) * 0.24, 0);

    this.threads.forEach((th, i) => {
      const age = t - Math.max(th.born, (this.staged ? 0.5 : 0.9) + i * 0.25);
      const draw = this.still ? 1 : ease(age / 2.6);
      for (const m of th.materials) {
        m.uniforms.uTime.value = t;
        m.uniforms.uDraw.value = draw;
        m.uniforms.uPulse.value = th.pulse;
      }
      th.station.scale.setScalar(this.still ? 1 : Math.max(0.001, ease((age - 0.4) / 1.1)));
      th.beads.forEach((b, j) => {
        const u = 0.6 + j * 0.026;
        b.position.copy(th.curve.getPoint(u));
        b.scale.setScalar(draw > u ? 1 + Math.sin(t * 1.6 + j) * 0.1 : 0.001);
      });
    });
  }

  private draw() {
    this.pose();
    this.applyCamera();
    this.composer.render();
    const v = new THREE.Vector3();
    for (const t of this.threads) {
      v.copy(t.station.position);
      v.y += 1.05;
      v.project(this.camera);
      this.project(t.id, (v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight);
    }
  }

  private renderStill() {
    if (this.still && !this.disposed) this.draw();
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    if (this.held) return;
    const dt = Math.min(raw, 0.05);
    this.time += dt;
    this.update(dt);
    this.draw();
    this.watchSpeed(raw);
  };

  /** Steps quality down on machines that cannot hold a smooth frame rate. */
  private watchSpeed(raw: number) {
    if (this.time < 4 || raw > 0.12) return;
    this.slow = raw > 0.026 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow < 45) return;
    this.slow = 0;
    if (this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.4);
      this.resize();
    } else if (this.bloom.enabled) {
      this.bloom.enabled = false;
    }
  }

  private resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    if (this.still) this.snapCamera();
    this.renderStill();
  };

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  };

  private onVisible = () => {
    if (this.still) return;
    cancelAnimationFrame(this.frame);
    this.last = 0;
    if (!document.hidden) this.frame = requestAnimationFrame(this.tick);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.onPointer);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.scene.environment?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.canvas.removeAttribute('data-ready');
  }
}
