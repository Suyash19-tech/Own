import { useEffect, useRef } from 'react';

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uFlare, uFull;
uniform vec3 uMix;

const vec3 SKY = vec3(0.20, 0.36, 1.0);
const vec3 MINT = vec3(0.36, 0.96, 0.82);
const vec3 ROSE = vec3(1.0, 0.36, 0.62);
const vec3 AMBER = vec3(1.0, 0.72, 0.30);
const vec3 PEARL = vec3(0.62, 0.70, 1.0);

float field(vec3 p, float t) {
  float a = sin(p.x * 1.7 + t * 0.42 + sin(p.y * 2.0 - t * 0.31) * 1.3);
  float b = sin(p.y * 2.1 - t * 0.33 + sin(p.z * 1.8 + t * 0.27) * 1.5);
  float c = sin(p.z * 1.5 + p.x * 1.1 + t * 0.21);
  return clamp(0.5 + (a + b * 0.9 + c * 0.6) * 0.2, 0.08, 0.92);
}

vec3 paint(vec3 p, float t) {
  vec3 well = mix(SKY, MINT, smoothstep(0.25, 0.75, field(p.zxy * 1.15 + 3.0, t)));
  float w = field(p, t);
  float a = uMix.x, b = uMix.x + uMix.y;
  vec3 c = mix(well, ROSE, smoothstep(a - 0.1, a + 0.1, w));
  c = mix(c, AMBER, smoothstep(b - 0.1, b + 0.1, w));
  return mix(mix(PEARL, SKY, w * 0.7), c, uFull);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / min(uRes.x, uRes.y) * 1.42;
  float r = length(uv);
  float px = 2.84 / min(uRes.x, uRes.y);
  vec3 n = vec3(uv, sqrt(max(0.0, 1.0 - r * r)));
  vec3 c = paint(n, uTime);
  c *= 0.9 + 0.24 * smoothstep(-0.9, 0.8, n.y + n.x * -0.25);
  float f = 1.0 - n.z;
  c = mix(c, vec3(0.94, 0.97, 1.0), pow(f, 2.6) * 0.75);
  vec3 h = normalize(vec3(-0.42, 0.62, 1.15));
  c += pow(max(dot(n, h), 0.0), 60.0) * 0.5;
  c += pow(max(dot(n, normalize(vec3(0.5, -0.75, 0.55))), 0.0), 9.0) * 0.16;
  c *= 1.0 + uFlare * 0.45;
  float body = 1.0 - smoothstep(1.0 - px * 1.5, 1.0, r);

  vec3 rim = paint(vec3(normalize(uv + 1e-4), 0.0), uTime);
  float halo = exp(-(r - 1.0) * 5.5) * (0.42 + uFlare * 0.4) * smoothstep(1.42, 1.05, r);
  gl_FragColor = vec4(mix(rim * halo, c, body), mix(halo * 0.55, 1.0, body));
}`;

interface Props {
  /** how many notes sit in each part of the report */
  well: number;
  wrong: number;
  improve: number;
}

/** The report at a glance: the orb takes its colours from what has been written so far. */
export function Orb({ well, wrong, improve }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const goal = useRef({ well, wrong, improve });
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const before = goal.current.well + goal.current.wrong + goal.current.improve;
    goal.current = { well, wrong, improve };
    if (well + wrong + improve !== before) kick.current();
  }, [well, wrong, improve]);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(sh));
      gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const at = { res: u('uRes'), time: u('uTime'), flare: u('uFlare'), full: u('uFull'), mix: u('uMix') };

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let mix = [1, 0, 0];
    let full = 0;
    let flare = 0;
    let time = 4;
    let last = 0;
    let frame = 0;

    const draw = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      time += dt;
      const g = goal.current;
      const total = g.well + g.wrong + g.improve;
      const k = still ? 1 : 1 - Math.exp(-dt * 1.8);
      if (total) mix = [g.well, g.wrong, g.improve].map((v, i) => mix[i] + (v / total - mix[i]) * k);
      full += ((total ? 1 : 0) - full) * k;
      flare *= Math.exp(-dt * 1.7);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.res, canvas.width, canvas.height);
      gl.uniform1f(at.time, time);
      gl.uniform1f(at.flare, flare);
      gl.uniform1f(at.full, full);
      gl.uniform3f(at.mix, mix[0], mix[1], mix[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) frame = requestAnimationFrame(draw);
    };
    kick.current = () => {
      if (still) draw(performance.now());
      else flare = 1;
    };
    const size = new ResizeObserver(() => {
      const d = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(canvas.clientWidth * d);
      canvas.height = Math.round(canvas.clientHeight * d);
      if (still) draw(performance.now());
    });
    size.observe(canvas);
    if (!still) frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      kick.current = () => {};
      gl.deleteProgram(program);
      gl.deleteBuffer(buf);
    };
  }, []);

  return <canvas className="orb" ref={ref} aria-hidden="true" />;
}
