// Bio page banner: a wireframe mountain range that dissolves into smoke as the page scrolls,
// then partly reforms as a chirp, a waveform whose frequency rises from left to right like the
// electromagnetic spectrum. Needs three.js r128 loaded before this file.
(function () {
  'use strict';
  var canvas = document.getElementById('range');
  if (!canvas || !window.THREE) return;
  var THREE = window.THREE;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var bands = document.querySelector('.bands');

  // ---------------------------------------------------------------- settings
  var COLS = 620, ROWS = 44;        // terrain samples along and across the range
  var HALF_X = 11, HALF_Z = 3;      // half-size of the terrain, world units
  var COLUMN_EVERY = 6;             // draw one cross-line for every 6 samples along the range
  var REFORM_SHARE = 0.42;          // share of the terrain rows that gather into the waveform; the rest stay smoke
  var CAMERA = { x: 0, y: 5.2, z: 23, lookY: 1.75, fov: 12 };
  var PUFF_EVERY = 4;               // one smoke puff for every 4 samples along the range

  // ---------------------------------------------------------------- terrain
  function hash(ix, iy) { var s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function ridged(x, y) {
    var amp = 0.5, sum = 0, f = 1;
    for (var o = 0; o < 5; o++) {
      var n = 1 - Math.abs(2 * vnoise(x * f, y * f) - 1);
      sum += amp * n * n; f *= 2.03; amp *= 0.5;
    }
    return sum;
  }
  function smooth(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  // One long range: a crest line running left to right, with peaks of varying height along it.
  function height(x, z) {
    var crest = Math.exp(-Math.pow((z + 0.2) / 1.25, 2));
    var along = 0.45 + 0.55 * vnoise(x * 0.31 + 7.3, 2.1);
    var ends = smooth(HALF_X, HALF_X * 0.72, Math.abs(x));
    var peaks = Math.pow(ridged(x * 0.4 + 3.1, z * 0.7 + 1.7), 1.3);
    return 3.6 * crest * along * peaks * ends + 0.07 * vnoise(x * 1.6 + 11, z * 1.6 + 5);
  }

  var count = COLS * ROWS;
  var heights = new Float32Array(count);
  var pos = new Float32Array(count * 3), target = new Float32Array(count * 2);
  var rowKey = new Float32Array(count), seed = new Float32Array(count), vis = new Float32Array(count), fade = new Float32Array(count);
  var rowHash = [];
  for (var r = 0; r < ROWS; r++) rowHash.push(hash(r * 3.7 + 1.3, 9.1));
  function xAt(i) { return -HALF_X + 2 * HALF_X * i / (COLS - 1); }
  function zAt(j) { return -HALF_Z + 2 * HALF_Z * j / (ROWS - 1); }
  for (var j = 0, k = 0; j < ROWS; j++) {
    for (var i = 0; i < COLS; i++, k++) {
      var x = xAt(i), z = zAt(j), h = height(x, z);
      heights[k] = h;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      rowKey[k] = rowHash[j];
      seed[k] = hash(i * 0.73 + 2.1, j * 1.91 + 4.7);
      fade[k] = smooth(0, 0.07, i / (COLS - 1)) * smooth(1, 0.93, i / (COLS - 1)) * smooth(0, 0.1, j / (ROWS - 1)) * smooth(1, 0.82, j / (ROWS - 1));
    }
  }
  function heightAt(x, z) {
    var fi = (x + HALF_X) / (2 * HALF_X) * (COLS - 1), fj = (z + HALF_Z) / (2 * HALF_Z) * (ROWS - 1);
    if (fi < 0 || fj < 0 || fi > COLS - 1 || fj > ROWS - 1) return -1;
    var i0 = Math.min(COLS - 2, Math.floor(fi)), j0 = Math.min(ROWS - 2, Math.floor(fj)), a = fi - i0, b = fj - j0, q = j0 * COLS + i0;
    return (heights[q] * (1 - a) + heights[q + 1] * a) * (1 - b) + (heights[q + COLS] * (1 - a) + heights[q + COLS + 1] * a) * b;
  }
  // The camera never moves, so which points are hidden behind a ridge can be worked out once.
  // This stands in for hidden-line removal and lets the hidden lines fade in as the range dissolves.
  for (k = 0; k < count; k++) {
    var px = pos[k * 3], py = pos[k * 3 + 1], pz = pos[k * 3 + 2], seen = 1;
    var tMax = Math.min(1, (4.2 - py) / (CAMERA.y - py));
    for (var s = 1; s <= 70; s++) {
      var t = tMax * s / 70;
      var hx = heightAt(px + (CAMERA.x - px) * t, pz + (CAMERA.z - pz) * t);
      if (hx < 0) break;
      if (hx > py + (CAMERA.y - py) * t + 0.015) { seen = 0; break; }
    }
    vis[k] = seen;
  }

  // The waveform: an exponential chirp of `cycles` cycles whose frequency rises `ratio`-fold from left to right.
  // Terrain columns are spread evenly in phase, so every cycle gets the same number of points.
  var wave = { cycles: 0, ratio: 0 };
  function setWave(cycles, ratio) {
    if (wave.cycles === cycles) return false;
    wave.cycles = cycles; wave.ratio = ratio;
    var ln = Math.log(ratio);
    for (var j2 = 0, q = 0; j2 < ROWS; j2++) {
      for (var i2 = 0; i2 < COLS; i2++, q++) {
        var u = i2 / (COLS - 1);
        var xw = Math.log(1 + u * (ratio - 1)) / ln;      // 0..1 across the banner
        target[q * 2] = xw * 2 - 1;
        target[q * 2 + 1] = -Math.cos(2 * Math.PI * cycles * u);
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- shaders
  var NOISE3 = [
    'float hash3(vec3 p){p=fract(p*vec3(0.1031,0.1030,0.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}',
    'float vnoise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    '  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),',
    '             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}'
  ].join('\n');

  // Shared by lines and smoke puffs: where a terrain point is at this moment of the sequence.
  //   smoke 0..1  how far the point has dissolved        keep 0|1  whether its row gathers into the waveform
  //   re    0..1  how far it has gathered                 scr       its position on screen
  var MOTION = [
    'attribute vec2 aTarget;attribute float aRow,aSeed,aVis,aFade;',
    'uniform float uT,uTime,uAmp,uReform,uDpr,uScale;uniform vec2 uPx;',
    NOISE3,
    'float s,smoke,keep,re;vec2 scr;',
    'void motion(){',
    '  vec3 p=position;',
    // Neighbouring points go at nearly the same moment, so the range comes apart in patches, not as static.
    '  s=clamp(uT*1.5-0.5*vnoise3(p*0.3+3.1),0.0,1.0);',
    '  smoke=smoothstep(0.0,0.42,s);',
    '  keep=step(aRow,uReform);',
    '  re=keep*smoothstep(0.52,1.0,s);re=re*re*(3.0-2.0*re);',
    // A slow turbulent drift that also rises. Points that will not reform keep rising.
    '  vec3 w=p*0.42+vec3(0.0,-uTime*0.05,uTime*0.03);',
    '  vec3 flow=vec3(vnoise3(w+11.3),vnoise3(w+47.7),vnoise3(w+83.1))-0.5;',
    '  vec3 q=p+flow*3.0*smoke*(1.0-re);',
    '  q.y+=smoke*(1.0-re)*(0.3+1.3*s*(1.0-keep));',
    '  vec4 c=projectionMatrix*modelViewMatrix*vec4(q,1.0);',
    // The waveform is a fixed place on screen. Rows land a pixel or so apart, which gives the line its weight.
    '  float ang=aRow*91.0;',
    '  vec2 goal=vec2(aTarget.x*0.955,aTarget.y*uAmp)+vec2(cos(ang),sin(ang))*uPx*fract(aRow*37.0)*1.6;',
    '  scr=mix(c.xy/c.w,goal,re);',
    '}'
  ].join('\n');

  // Lines: the wireframe fades out as it dissolves; the rows that reform fade back in as the waveform.
  // Cross-lines (uColumn = 1) do not come back.
  var LINE_VERT = MOTION + [
    'uniform float uColumn;varying float vAlpha;',
    'void main(){motion();gl_Position=vec4(scr,0.0,1.0);',
    '  float hidden=mix(aVis,1.0,smoothstep(0.0,0.3,smoke));',
    '  float body=(1.0-smoothstep(0.08,0.62,smoke))*hidden*aFade;',
    '  vAlpha=mix(body,0.85,pow(re,1.4)*(1.0-uColumn));}'
  ].join('\n');
  var LINE_FRAG = 'precision mediump float;varying float vAlpha;void main(){gl_FragColor=vec4(vec3(1.0),vAlpha);}';

  // Smoke: soft puffs that swell where the wireframe was. Puffs on reforming rows are used up by the waveform;
  // the others thin out but linger.
  var PUFF_VERT = MOTION + [
    'varying float vAlpha;',
    'void main(){motion();',
    // Each puff also wanders off its row a little, so the smoke does not keep the grid's stripes.
    '  vec2 stray=(vec2(fract(aSeed*17.3),fract(aSeed*71.9))-0.5)*vec2(0.05,0.34)*smoke*(1.0-re);',
    '  gl_Position=vec4(scr+stray,0.0,1.0);',
    '  gl_PointSize=uDpr*uScale*mix(6.0,46.0,smoke)*(0.55+0.9*aSeed);',
    '  float swell=smoothstep(0.03,0.5,smoke);',
    '  float linger=mix(mix(1.0,0.5,smoothstep(0.55,1.0,s)),1.0-smoothstep(0.5,0.95,s),keep);',
    '  vAlpha=0.024*swell*linger*mix(aFade,1.0,0.5);}'
  ].join('\n');
  var PUFF_FRAG = 'precision mediump float;varying float vAlpha;void main(){vec2 d=gl_PointCoord-0.5;gl_FragColor=vec4(vec3(0.95,0.97,1.0),vAlpha*exp(-dot(d,d)*14.0));}';

  var SMOKE_VERT = 'varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,0.0,1.0);}';
  var SMOKE_FRAG = [
    'precision highp float;uniform float uSmoke,uTime,uAspect;varying vec2 vUv;',
    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',
    'float fbm(vec2 p){float a=0.5,s=0.0;for(int k=0;k<5;k++){s+=a*vnoise(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return s;}',
    'void main(){',
    '  if(uSmoke<=0.001){gl_FragColor=vec4(0.0,0.0,0.0,1.0);return;}',
    '  vec2 p=vec2(vUv.x*uAspect,vUv.y);',
    '  float n=fbm(p*1.3+vec2(uTime*0.02,-uTime*0.06));',
    '  float d=fbm(p*2.6+vec2(-uTime*0.015,-uTime*0.1)+n*1.8);',
    '  float edge=smoothstep(0.0,0.22,vUv.y)*smoothstep(1.0,0.72,vUv.y)*smoothstep(0.0,0.08,vUv.x)*smoothstep(1.0,0.92,vUv.x);',
    '  float a=smoothstep(0.36,0.85,d)*edge*uSmoke;',
    '  gl_FragColor=vec4(vec3(0.93,0.95,0.97)*a,1.0);}'
  ].join('\n');

  // ---------------------------------------------------------------- scene
  var renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true }); } catch (e) { return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  var camera = new THREE.PerspectiveCamera(CAMERA.fov, 4, 1, 80);
  camera.position.set(CAMERA.x, CAMERA.y, CAMERA.z);
  camera.lookAt(0, CAMERA.lookY, 0);

  var U = {
    uT: { value: 0 }, uTime: { value: 0 }, uAmp: { value: 0.6 }, uReform: { value: REFORM_SHARE },
    uPx: { value: new THREE.Vector2(0.001, 0.001) }, uSmoke: { value: 0 }, uAspect: { value: 4 }, uDpr: { value: 1 }, uScale: { value: 1 }
  };

  var smokeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms: U, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, depthTest: false, depthWrite: false }));
  smokeQuad.frustumCulled = false; smokeQuad.renderOrder = -1;
  scene.add(smokeQuad);

  var attrs = {
    position: new THREE.BufferAttribute(pos, 3), aTarget: new THREE.BufferAttribute(target, 2),
    aRow: new THREE.BufferAttribute(rowKey, 1), aSeed: new THREE.BufferAttribute(seed, 1),
    aVis: new THREE.BufferAttribute(vis, 1), aFade: new THREE.BufferAttribute(fade, 1)
  };
  var targetAttr = attrs.aTarget;
  function geometry(index) {
    var g = new THREE.BufferGeometry();
    for (var name in attrs) g.setAttribute(name, attrs[name]);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    return g;
  }
  function material(vert, frag, column) {
    var u = {};
    for (var key in U) u[key] = U[key];                     // shared values
    u.uColumn = { value: column };
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: vert, fragmentShader: frag,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  var rowSegs = [], colSegs = [], puffs = [], a2;
  for (j = 0; j < ROWS; j++) for (i = 0, a2 = j * COLS; i < COLS - 1; i++, a2++) rowSegs.push(a2, a2 + 1);
  for (i = 0; i < COLS; i += COLUMN_EVERY) for (j = 0, a2 = i; j < ROWS - 1; j++, a2 += COLS) colSegs.push(a2, a2 + COLS);
  for (j = 0; j < ROWS; j++) for (i = (j % 2) * 2; i < COLS; i += PUFF_EVERY) puffs.push(j * COLS + i);
  var layers = [
    new THREE.Points(geometry(puffs), material(PUFF_VERT, PUFF_FRAG, 0)),
    new THREE.LineSegments(geometry(colSegs), material(LINE_VERT, LINE_FRAG, 1)),
    new THREE.LineSegments(geometry(rowSegs), material(LINE_VERT, LINE_FRAG, 0))
  ];
  layers.forEach(function (layer, n) { layer.frustumCulled = false; layer.renderOrder = n; scene.add(layer); });

  function layout() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    var size = renderer.getDrawingBufferSize(new THREE.Vector2());
    U.uPx.value.set(2 / size.x, 2 / size.y).multiplyScalar(renderer.getPixelRatio());
    U.uAspect.value = w / h;
    U.uDpr.value = renderer.getPixelRatio();
    U.uScale.value = Math.min(1.6, Math.max(0.4, h / 275));    // puffs sized to the banner, so small screens are not smothered
    // Fewer, slower cycles on narrow screens so the fast end stays drawable.
    var cycles = Math.round(Math.min(31, Math.max(12, w / 38)));
    if (setWave(cycles, 4 + 5 * (cycles - 12) / 19)) targetAttr.needsUpdate = true;
  }

  // ---------------------------------------------------------------- scroll → progress
  // 0 at the top of the page; 1 once the banner has scrolled up to just under the top of the window.
  function goal() {
    var y = window.scrollY || window.pageYOffset || 0;
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    var topOnPage = canvas.getBoundingClientRect().top + y;
    var end = Math.min(Math.max(160, topOnPage - 70), Math.max(60, maxScroll * 0.92));
    return Math.min(1, Math.max(0, (y - 6) / (end - 6)));
  }

  var now = 0, running = false, onScreen = true, t0 = performance.now();
  function frame() {
    running = false;
    var g = goal();
    if (reduced) now = g; else now += (g - now) * 0.12;
    var settling = Math.abs(g - now) > 0.0005;
    if (!settling) now = g;
    U.uT.value = now;
    if (!reduced) U.uTime.value = (performance.now() - t0) / 1000;
    U.uSmoke.value = 0.5 * smooth(0.06, 0.42, now) * (1 - 0.55 * smooth(0.6, 1, now));
    if (bands) bands.style.opacity = smooth(0.8, 1, now).toFixed(2);
    renderer.render(scene, camera);
    // Keep drawing while easing, and while there is smoke on screen to drift.
    if (settling || (now > 0.01 && onScreen && !reduced)) kick();
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(frame); } }

  layout();
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', function () { layout(); kick(); });
  window.addEventListener('load', function () { layout(); kick(); });
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) { onScreen = entries[0].isIntersecting; if (onScreen) kick(); }).observe(canvas);
  }
  frame();

  window.__range = { uniforms: U, kick: kick };
})();
