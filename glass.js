// Liquid glass, rendered on the GPU. Each glass element is a rounded lens:
// light is bent with Snell's law at its curved rim, split slightly into colours,
// and dimmed just enough behind text to stay readable on any wallpaper.
(() => {
  const canvas = document.getElementById('gl');
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) return;

  const vs = 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }';
  const fs = `precision highp float;
  uniform sampler2D sharp, soft; uniform vec2 view, img; uniform float time, dpr, radius, ink, merge;
  uniform vec4 rect, rect2; uniform int mode; uniform vec3 tint;

  vec2 cover(vec2 px){ float s = max(view.x/img.x, view.y/img.y); return (px - view*.5)/(img*s) + .5; }
  // Only a few soft patches of the picture ripple; the rest stays still.
  vec2 live(vec2 px){
    vec2 d = vec2(0.);
    for(int i=0;i<4;i++){
      float f = float(i);
      vec2 c = view*vec2(.5+.42*sin(time*.11+f*1.9), .5+.4*cos(time*.09+f*2.7));
      float m = exp(-dot(px-c,px-c)/pow(min(view.x,view.y)*.2,2.));
      d += m*14.*dpr*vec2(sin(px.y*.012/dpr+time*1.1+f), cos(px.x*.012/dpr+time*.9+f));
    }
    return px + d;
  }
  vec3 scene(vec2 px){
    vec3 c = texture2D(sharp, cover(live(px))).rgb;
    // Colour wash taken from the picture itself, drifting slowly.
    vec2 u = px/view;
    vec3 a = texture2D(soft, vec2(.2,.3)).rgb, b = texture2D(soft, vec2(.8,.7)).rgb;
    float wa = 1. - smoothstep(0.,.7,distance(u, vec2(.2+.2*sin(time*.13), .25+.15*cos(time*.17))));
    float wb = 1. - smoothstep(0.,.7,distance(u, vec2(.8+.18*cos(time*.11), .75+.2*sin(time*.15))));
    c = mix(c, clamp(a*1.45,0.,1.), wa*.28); c = mix(c, clamp(b*1.45,0.,1.), wb*.28);
    return c*.88;
  }
  float box(vec2 p, vec4 r, float k){ vec2 h = r.zw*.5; vec2 q = abs(p - r.xy - h) - h + k; return length(max(q,0.)) + min(max(q.x,q.y),0.) - k; }
  float sdf(vec2 p){
    float a = box(p, rect, radius);
    if(merge < .5) return a;
    float b = box(p, rect2, radius), k = 46.*dpr, h = clamp(.5+.5*(b-a)/k, 0., 1.);
    return mix(b,a,h) - k*h*(1.-h);   // two drops of liquid joining
  }
  void main(){
    vec2 px = vec2(gl_FragCoord.x, view.y - gl_FragCoord.y);
    if(mode == 0){ gl_FragColor = vec4(scene(px),1.); return; }
    float d = sdf(px); if(d > 1.) discard;
    vec2 e = vec2(1.5,0.);
    vec2 n = normalize(vec2(sdf(px+e.xy)-sdf(px-e.xy), sdf(px+e.yx)-sdf(px-e.yx)) + 1e-5);
    float bevel = min(26.*dpr, min(rect.z,rect.w)*.45);
    float x = clamp(1. + d/bevel, 0., 1.);                 // 0 = flat centre, 1 = rim
    vec3 normal = normalize(vec3(n * x*x, sqrt(max(1. - x*x*x*x, .02))));
    vec3 col;
    for(int i=0;i<3;i++){
      vec3 ray = refract(vec3(0.,0.,-1.), normal, 1./(1.45 + float(i)*.04));
      vec2 at = px + ray.xy / max(-ray.z,.2) * bevel * 1.6;
      col[i] = mix(scene(at), texture2D(soft, cover(at)).rgb, .2)[i];
    }
    float lum = dot(texture2D(soft, cover(rect.xy + rect.zw*.5)).rgb, vec3(.299,.587,.114));
    col *= mix(1., min(1., .2/max(lum,.001)), ink);        // contrast for text
    col = mix(col, tint, mode == 2 ? .55 : .05);
    float light = dot(n, normalize(vec2(-.6,-.8)));
    col += pow(x,5.) * (.1 + .5*pow(max(light,0.),3.) + .28*pow(max(-light,0.),3.));
    col += smoothstep(-1.5*dpr,0.,d) * .16;
    gl_FragColor = vec4(col, 1. - smoothstep(-1.,1.,d));
  }`;

  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const U = {};
  for (const n of ['sharp', 'soft', 'view', 'img', 'time', 'dpr', 'radius', 'ink', 'merge', 'rect', 'rect2', 'mode', 'tint']) U[n] = gl.getUniformLocation(prog, n);

  function texture(unit, source) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  let size = [1, 1];

  function use(source, w, h) {
    const k = Math.min(1, 2048 / Math.max(w, h));
    const sharp = make(Math.round(w * k), Math.round(h * k));
    sharp.getContext('2d').drawImage(source, 0, 0, sharp.width, sharp.height);
    const soft = make(Math.max(2, Math.round(w / Math.max(w, h) * 96)), Math.max(2, Math.round(h / Math.max(w, h) * 96)));
    const c = soft.getContext('2d'); c.filter = 'blur(3px)';
    c.drawImage(sharp, -4, -4, soft.width + 8, soft.height + 8);
    size = [sharp.width, sharp.height];
    texture(0, sharp); texture(1, soft);
  }

  function gradient(accent) {
    const c = make(1280, 800), g = c.getContext('2d');
    g.fillStyle = '#0a0a12'; g.fillRect(0, 0, 1280, 800);
    for (const [x, y, r, col] of [[180, 80, 620, accent], [1150, 420, 600, '#0a84ff'], [560, 850, 560, '#ff375f'], [700, 250, 300, '#30d5c8']]) {
      const s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, col); s.addColorStop(1, col + '00');
      g.fillStyle = s; g.fillRect(0, 0, 1280, 800);
    }
    use(c, 1280, 800);
  }

  let current = null;
  let motionEnabled = true;
  window.Glass = {
    motion(enabled) { motionEnabled = Boolean(enabled); },
    wallpaper(url, accent) {
      const key = url || accent;
      if (key === current) return;
      current = key;
      gradient(accent);
      if (!url) return;
      const im = new Image();
      im.onload = () => { if (current === key) use(im, im.width, im.height); };
      im.src = url;
    },
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SELECTOR = '.search #q, #recent a, #tabs, #pill, .pin, #open-settings';
  function frame(now) {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform1i(U.sharp, 0); gl.uniform1i(U.soft, 1);
    gl.uniform2f(U.view, w, h); gl.uniform2f(U.img, ...size);
    gl.uniform1f(U.dpr, dpr); gl.uniform1f(U.time, calm.matches || !motionEnabled ? 0 : now / 1000);
    gl.disable(gl.SCISSOR_TEST); gl.uniform1i(U.mode, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.SCISSOR_TEST);
    const slot = document.querySelector('.slot')?.getBoundingClientRect();
    const scale = (r) => [r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr];
    for (const el of document.querySelectorAll(SELECTOR)) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
      const held = slot && el.classList.contains('held');
      let [x0, y0, x1, y1] = [r.left - 2, r.top - 2, r.right + 2, r.bottom + 2];
      if (held) [x0, y0, x1, y1] = [Math.min(x0, slot.left) - 30, Math.min(y0, slot.top) - 30, Math.max(x1, slot.right) + 30, Math.max(y1, slot.bottom) + 30];
      gl.scissor(x0 * dpr, h - y1 * dpr, (x1 - x0) * dpr, (y1 - y0) * dpr);
      gl.uniform4f(U.rect, ...scale(r));
      gl.uniform4f(U.rect2, ...(held ? scale(slot) : [0, 0, 0, 0]));
      gl.uniform1f(U.merge, held ? 1 : 0);
      gl.uniform1f(U.radius, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.height / 2, r.width / 2) * dpr);
      gl.uniform1f(U.ink, el.id === 'q' ? 1 : .6);
      const accent = el.id === 'pill';
      gl.uniform1i(U.mode, accent ? 2 : 1);
      if (accent) {
        const hex = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
        gl.uniform3f(U.tint, ...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
      } else gl.uniform3f(U.tint, 1, 1, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    requestAnimationFrame(frame);
  }
  document.body.classList.add('webgl');
  requestAnimationFrame(frame);
})();
