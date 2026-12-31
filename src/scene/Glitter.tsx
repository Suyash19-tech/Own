import { useEffect, useRef } from 'react';

/**
 * Every flake is worked out from its seed and the clock, so nothing is stored between frames.
 * aSeed.w below 0 marks a flake that has already landed.
 */
const VERT = /* glsl */ `
attribute vec4 aSeed;
attribute vec3 aLook;
uniform float uTime, uDpr;
varying float vLight, vTurn, vThin;
varying vec3 vTint;

float heap(float x) {
  return 0.6 + 0.22 * sin(x * 5.1 + 0.8) + 0.13 * sin(x * 11.7 + 2.0) + 0.05 * sin(x * 27.0);
}

void main() {
  float landed = step(aSeed.w, 0.0);
  float speed = abs(aSeed.w);
  float x = aSeed.x, y, fade;
  float spin;

  if (landed > 0.5) {
    // Thick along the floor, thinning quickly upwards.
    float h = -log(1.0 - aSeed.y * 0.985) * 0.052 * heap(x);
    y = h;
    fade = 0.9;
    spin = aSeed.z * 40.0 + uTime * (0.12 + speed * 0.3);
  } else {
    float fall = fract(aSeed.y + uTime * speed);
    // Slows on the way down, so flakes gather towards the bottom.
    y = 1.04 - 1.06 * (1.0 - pow(1.0 - fall, 1.55));
    x += sin(uTime * 0.35 + aSeed.z * 40.0) * 0.012 + sin(uTime * 0.13 + aSeed.x * 9.0) * 0.01;
    fade = mix(0.95, 0.5, smoothstep(0.1, 0.8, y)) * smoothstep(0.0, 0.04, fall) * smoothstep(1.0, 0.93, fall);
    spin = aSeed.z * 40.0 + uTime * (0.7 + aLook.z * 1.6);
  }

  // A flake is a tiny mirror: mostly grey, and bright for the moment it faces the light.
  float face = abs(cos(spin));
  vLight = fade * (0.16 + 0.24 * face + 1.1 * pow(face, 22.0));
  vThin = 0.35 + 0.65 * abs(sin(spin * 0.7 + 1.0));
  vTurn = aSeed.z * 6.283 + spin * 0.25;
  vTint = mix(vec3(0.80, 0.82, 0.86), vec3(1.0, 0.99, 0.97), aLook.y);
  gl_Position = vec4(x * 2.0 - 1.0, y * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = max(1.5, aLook.x * uDpr);
}`;

const FRAG = /* glsl */ `
precision mediump float;
varying float vLight, vTurn, vThin;
varying vec3 vTint;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vTurn), s = sin(vTurn);
  p = mat2(c, -s, s, c) * p;
  p.y /= vThin;
  p = abs(p);
  float hex = max(p.x * 0.866 + p.y * 0.5, p.y);
  float a = (1.0 - smoothstep(0.55, 0.85, hex)) * min(vLight, 1.0);
  gl_FragColor = vec4(vTint * a, a);
}`;

/** Silver glitter: falls from the top of the window and lies in a drift along the bottom. */
export function Glitter() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(sh));
      gl.attachShader(program, sh);
      gl.deleteShader(sh);
    }
    gl.bindAttribLocation(program, 0, 'aSeed');
    gl.bindAttribLocation(program, 1, 'aLook');
    gl.linkProgram(program);
    gl.useProgram(program);
    const at = { time: gl.getUniformLocation(program, 'uTime'), dpr: gl.getUniformLocation(program, 'uDpr') };

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let count = 0;
    let dpr = 1;
    let time = 20;
    let last = 0;
    let frame = 0;

    /** As many flakes as the window has room for, so a phone and a wide screen look alike. */
    const scatter = (w: number, h: number) => {
      const falling = Math.round(Math.min(w * h * 0.00042, 900));
      const landed = Math.round(Math.min(w * h * 0.0042, 9000));
      count = falling + landed;
      const data = new Float32Array(count * 7);
      for (let i = 0; i < count; i++) {
        const r = Math.random;
        const speed = i < falling ? 0.018 + r() * 0.03 : -(0.2 + r());
        const size = 1.1 + r() ** 3 * 1.1;
        data.set([r(), r(), r(), speed, size, r(), r()], i * 7);
      }
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    };

    const paint = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(at.time, time);
      gl.uniform1f(at.dpr, dpr);
      gl.drawArrays(gl.POINTS, 0, count);
    };
    const loop = (now: number) => {
      if (last) time += Math.min((now - last) / 1000, 0.05);
      last = now;
      paint();
      frame = requestAnimationFrame(loop);
    };

    let width = 0;
    const size = new ResizeObserver(() => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      dpr = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      // A phone's address bar changes the height as you scroll; only a new width scatters again.
      if (w !== width) scatter(w, h);
      width = w;
      paint();
    });
    size.observe(canvas);
    if (!still) frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      gl.deleteProgram(program);
      gl.deleteBuffer(buf);
    };
  }, []);

  return <canvas className="glitter" ref={ref} aria-hidden="true" />;
}
