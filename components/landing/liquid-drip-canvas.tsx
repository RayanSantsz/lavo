"use client";

import { useEffect, useRef } from "react";

/**
 * LiquidDripCanvas — a lightweight WebGL "liquid drip" backdrop.
 *
 * Reimplements the look of the Framer LiquidDripFX component with no extra
 * dependencies: a slow field of metaball-like blobs that hang from the top
 * and drip downward. It only animates while `active` is true and yields a
 * static frame when the visitor prefers reduced motion. Falls back to a CSS
 * glow when WebGL is unavailable.
 */

const VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  uv.y = 1.0 - uv.y;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = u_time * 0.35;

  // Liquid edge: a slow wave hanging from the top of the screen.
  float edge =
    0.105 +
    0.045 * sin(uv.x * 7.0 + t) +
    0.025 * sin(uv.x * 15.0 - t * 1.3) +
    0.03 * fbm(vec2(uv.x * 4.0, t * 0.6));

  float body = smoothstep(edge + 0.012, edge - 0.012, uv.y);

  // Five gooey strands that stretch and retract below the edge.
  float drip = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float x = 0.10 + fi * 0.20 + 0.025 * sin(t * 0.9 + fi * 1.7);
    float len = 0.10 + 0.13 * abs(sin(fi * 1.9 + t * 0.55));
    vec2 c = vec2(x * aspect, edge + len * 0.55);
    vec2 q = (uv - c) * vec2(11.0, 3.1);
    float d = length(q);
    float strand = smoothstep(0.115, 0.035, d);
    float drop = smoothstep(0.045, 0.015, length((uv - c - vec2(0.0, len * 0.36)) * vec2(8.0, 5.0)));
    drip = max(drip, max(strand * 0.85, drop));
  }

  float mass = max(body, drip);
  float rim = smoothstep(0.055, 0.0, abs(uv.y - edge)) * 0.7;

  vec3 mint = vec3(0.298, 0.878, 0.749);
  vec3 deep = vec3(0.020, 0.110, 0.095);
  vec3 col = mix(mint, deep, smoothstep(0.0, 0.42, uv.y - edge));
  col += mint * 0.25 * smoothstep(0.55, 0.95, fbm(p * 5.0 + t)) * mass;

  float alpha = (mass * 0.5 + rim * 0.45) * u_intensity;
  alpha *= smoothstep(0.0, 0.03, uv.y);

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

type LiquidDripCanvasProps = {
  active?: boolean;
  intensity?: number;
  className?: string;
};

export function LiquidDripCanvas({ active = true, intensity = 1.2, className }: LiquidDripCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: false });
    if (!gl) {
      canvas.dataset.fallback = "true";
      return;
    }

    const vertex = compile(gl, gl.VERTEX_SHADER, VERT);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) {
      canvas.dataset.fallback = "true";
      return;
    }

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      canvas.dataset.fallback = "true";
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uIntensity = gl.getUniformLocation(program, "u_intensity");

    let raf = 0;
    let start = 0;
    let width = 0;
    let height = 0;

    function resize() {
      if (!canvas || !gl) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width * dpr));
      height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    }

    function draw(time: number) {
      if (!gl) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uIntensity, intensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function loop(now: number) {
      if (!start) start = now;
      if (activeRef.current) {
        resize();
        draw((now - start) / 1000);
      }
      raf = window.requestAnimationFrame(loop);
    }

    if (reduce) {
      resize();
      draw(1.2);
    } else {
      raf = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(raf);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    };
  }, [intensity]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
