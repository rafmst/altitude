import { useEffect, useRef } from "react";

const painting = "/welcome-night-painting-v2.png";
const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() { uv = position * .5 + .5; gl_Position = vec4(position, 0., 1.); }
`;
const fragmentSource = `
precision mediump float;
uniform sampler2D painting;
uniform vec2 viewport;
uniform float imageAspect;
uniform float time;
varying vec2 uv;
vec2 eddy(vec2 p, vec2 center, float radius, float phase) {
  vec2 d = p - center;
  float weight = exp(-dot(d,d) / (radius * radius));
  float angle = sin(time * .48 + phase) * .045 * weight;
  return vec2(-d.y, d.x) * angle;
}
void main() {
  float aspect = viewport.x / viewport.y;
  vec2 p = vec2(uv.x, 1. - uv.y);
  p = (p - .5) * vec2(min(aspect/imageAspect, 1.), min(imageAspect/aspect, 1.)) + .5;
  vec3 original = texture2D(painting, p).rgb;
  // Protect the golden mark while the surrounding painted currents gently flow.
  float gold = smoothstep(.1, .35, original.r - original.b);
  vec2 flow = eddy(p, vec2(.17,.16), .22, 0.)
            + eddy(p, vec2(.84,.2), .26, 1.7)
            + eddy(p, vec2(.25,.57), .3, 3.)
            + eddy(p, vec2(.73,.56), .28, .8);
  flow += vec2(sin(p.y*27.+time*.42), cos(p.x*23.+time*.36)) * .0009;
  vec3 color = texture2D(painting, clamp(p + flow * (1.-gold*.94), .001, .999)).rgb;
  float glint = sin(time*.9 + p.x*13. + p.y*9.) * .025;
  color *= 1. + glint * smoothstep(.4,.8,original.r+original.g-original.b);
  // A broken, bristled reveal passes across the actual oil-painted surface.
  float bristles = sin(p.y*570.)*.012 + sin(p.y*191.+p.x*61.)*.018;
  float reveal = smoothstep(p.x+p.y*.16+bristles-.16, p.x+p.y*.16+bristles+.16, time*.58);
  color = mix(vec3(.028,.06,.12), color, reveal);
  gl_FragColor = vec4(color, 1.);
}
`;

/** Animate the raster painting's currents without replacing its real paint texture. */
export function StarryWelcomePainting({ onReady }: { onReady: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    let disposed = false;
    let frame = 0;
    let observer: ResizeObserver | undefined;
    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let texture: WebGLTexture | null = null;
    const shaders: WebGLShader[] = [];
    const image = new Image();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stopMotion = () => {
      cancelAnimationFrame(frame);
      surface.classList.remove("painting-canvas-ready");
    };
    const shader = (type: number, source: string) => {
      if (!gl) return null;
      const result = gl.createShader(type);
      if (!result) return null;
      shaders.push(result);
      gl.shaderSource(result, source);
      gl.compileShader(result);
      return gl.getShaderParameter(result, gl.COMPILE_STATUS) ? result : null;
    };
    image.onload = () => {
      if (disposed) return;
      ready.current();
      if (reducedMotion.matches) return;
      gl = surface.getContext("webgl", { alpha: false, antialias: false });
      if (!gl) return;
      const vertex = shader(gl.VERTEX_SHADER, vertexSource);
      const fragment = shader(gl.FRAGMENT_SHADER, fragmentSource);
      program = gl.createProgram();
      if (!vertex || !fragment || !program) return;
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const position = gl.getAttribLocation(program, "position");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      gl.uniform1i(gl.getUniformLocation(program, "painting"), 0);
      gl.uniform1f(
        gl.getUniformLocation(program, "imageAspect"),
        image.width / image.height,
      );
      const viewport = gl.getUniformLocation(program, "viewport");
      const time = gl.getUniformLocation(program, "time");
      const resize = () => {
        if (!gl) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
        surface.width = Math.round(surface.clientWidth * ratio);
        surface.height = Math.round(surface.clientHeight * ratio);
        gl.viewport(0, 0, surface.width, surface.height);
        gl.uniform2f(viewport, surface.width, surface.height);
      };
      resize();
      observer = new ResizeObserver(resize);
      observer.observe(surface);
      const start = performance.now();
      const draw = (now: number) => {
        if (!gl || disposed || gl.isContextLost()) return;
        gl.uniform1f(time, (now - start) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        surface.classList.add("painting-canvas-ready");
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    };
    image.onerror = () => {
      if (!disposed) ready.current();
    };
    image.src = painting;
    surface.addEventListener("webglcontextlost", stopMotion);
    reducedMotion.addEventListener("change", stopMotion);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      surface.removeEventListener("webglcontextlost", stopMotion);
      reducedMotion.removeEventListener("change", stopMotion);
      if (gl) {
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        shaders.forEach((item) => gl?.deleteShader(item));
      }
    };
  }, []);
  return (
    <div className="starry-painting" aria-hidden="true">
      <img src={painting} alt="" className="painting-original" />
      <canvas ref={canvas} className="painting-canvas" />
      <div className="painting-shade" />
    </div>
  );
}
