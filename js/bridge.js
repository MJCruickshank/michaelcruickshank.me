// OSINT & Geospatial page banner: a wireframe of the Crimean Bridge's arch section that dissolves into
// smoke as the page scrolls, and then settles into a Sentinel-1 radar image of the same stretch of the
// bridge, turned so the bridge runs left to right. Needs three.js r128 loaded before this file.
//
// The model is drawn from published dimensions and the road's alignment in OpenStreetMap; it is a sketch,
// not a survey. Distances are in metres. x runs along the bridge (Kerch on the left, Taman on the right),
// y is up, z is across the bridge toward the viewer, who stands on the Black Sea side.
(function () {
  'use strict';
  var canvas = document.getElementById('bridge');
  if (!canvas || !window.THREE) return;
  var THREE = window.THREE;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- the bridge
  // Road centreline from OpenStreetMap (© OpenStreetMap contributors): [metres along, metres across],
  // measured from the middle of the shipping arch, along a bearing of 150°. Positive "across" is north-east.
  var ROAD_LINE = [[-2234, -435.5], [-2068, -319.5], [-1888, -217.6], [-1682, -129.2], [-1447, -57.5],
    [-1215, -16.9], [-1051, -3.8], [-753, 1.5], [-115, 0], [114, 0.4], [1990, 1.3], [2400, 1.5]];
  var RAIL_OFFSET = 55;       // the rail bridge runs parallel on the north-east side (assumed spacing)
  var ARCH_SPAN = 227, ARCH_RISE = 45, CLEARANCE = 35, LOW_DECK = 14;
  var PIER_SPACING = 55;
  var EXAGGERATION = 1.5;     // heights are stretched so the structure reads at this scale
  var FROM = -1790, TO = 2335; // the stretch covered by the radar image

  // The radar image fills this window of ground, in the same along/across metres (30:7, like the banner).
  var WINDOW = { x0: -1850, x1: 2390, y0: -505.33, y1: 484 };

  function across(x) {        // road centreline, smoothly through the OpenStreetMap points
    var p = ROAD_LINE, n = p.length, i = 0;
    while (i < n - 2 && x > p[i + 1][0]) i++;
    var a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n - 1, i + 2)];
    var t = Math.min(1, Math.max(0, (x - b[0]) / (c[0] - b[0])));
    var m1 = (c[1] - a[1]) / (c[0] - a[0]) * (c[0] - b[0]), m2 = (d[1] - b[1]) / (d[0] - b[0]) * (c[0] - b[0]);
    var t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c[1] + (t3 - t2) * m2;
  }
  function deckHeight(x) {    // high over the shipping channel, easing down toward both shores
    var d = Math.max(0, Math.abs(x) - ARCH_SPAN / 2);
    return LOW_DECK + (CLEARANCE - LOW_DECK) * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, d / 1400)));
  }

  var verts = [];             // x, y, z triples; every two make one line
  function line(ax, ay, az, bx, by, bz) { verts.push(ax, ay * EXAGGERATION, az, bx, by * EXAGGERATION, bz); }
  // A point on a deck: `side` metres to the viewer's side of that deck's centreline, `up` metres above the water.
  function at(x, offset, side, up) {
    var slope = (across(x + 2) - across(x - 2)) / 4, len = Math.sqrt(1 + slope * slope);
    var shift = offset - side;                                  // metres toward the north-east
    return [x - slope / len * shift, up, -(across(x) + shift / len)];
  }
  function join(a, b) { line(a[0], a[1], a[2], b[0], b[1], b[2]); }

  function deck(offset, width, depth) {
    var half = width / 2, step = 13.75, x, a, b;
    for (x = FROM; x < TO; x += step) {
      [[half, 0], [-half, 0], [half, -depth], [-half, -depth]].forEach(function (e) {
        a = at(x, offset, e[0], deckHeight(x) + e[1]); b = at(x + step, offset, e[0], deckHeight(x + step) + e[1]);
        join(a, b);
      });
    }
    // Piers: a pair of columns, a cap, and a tie across the deck. None stand under the arch.
    for (x = ARCH_SPAN / 2; x < TO; x += PIER_SPACING) pier(x);
    for (x = -ARCH_SPAN / 2; x > FROM; x -= PIER_SPACING) pier(x);
    function pier(px) {
      var top = deckHeight(px) - depth, inset = half * 0.62;
      join(at(px, offset, inset, 0), at(px, offset, inset, top));
      join(at(px, offset, -inset, 0), at(px, offset, -inset, top));
      join(at(px, offset, half, top), at(px, offset, -half, top));
      join(at(px, offset, half, top + depth), at(px, offset, -half, top + depth));
    }
    // The arch: two ribs leaning toward each other, braced across the top, with hangers down to the deck.
    var parts = 20, r = ARCH_SPAN / 2;
    function rib(k, side) {
      var x2 = -r + ARCH_SPAN * k / parts, lift = 1 - Math.pow(x2 / r, 2);
      return at(x2, offset, side * half * (1 - 0.45 * lift), deckHeight(x2) + ARCH_RISE * lift);
    }
    for (var k = 0; k < parts; k++) {
      join(rib(k, 1), rib(k + 1, 1)); join(rib(k, -1), rib(k + 1, -1));
      if (k > 0) {
        var hx = -r + ARCH_SPAN * k / parts;
        join(rib(k, 1), at(hx, offset, half, deckHeight(hx)));
        join(rib(k, -1), at(hx, offset, -half, deckHeight(hx)));
        if (k > 3 && k < parts - 3 && k % 2 === 0) join(rib(k, 1), rib(k, -1));
      }
    }
  }
  deck(0, 23, 3.4);                 // road
  deck(RAIL_OFFSET, 14, 4.2);       // rail
  var structureCount = verts.length / 3;
  // The water: a few faint lines either side, so the piers have something to stand in.
  [-150, -95, -40, 130, 200].forEach(function (off) {
    for (var x = FROM; x < TO; x += 55) if (hashNumber(x * 0.37 + off) > 0.35) join(at(x, off, 0, 0), at(x + 34, off, 0, 0));
  });
  function hashNumber(v) { var s = Math.sin(v * 127.1) * 43758.5453; return s - Math.floor(s); }

  var wirePos = new Float32Array(verts), wireCount = wirePos.length / 3;
  var wireDim = new Float32Array(wireCount);
  for (var v = 0; v < wireCount; v++) wireDim[v] = v < structureCount ? 1 : 0.32;

  // ---------------------------------------------------------------- shaders
  var NOISE3 = [
    'float hash3(vec3 p){p=fract(p*vec3(0.1031,0.1030,0.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}',
    'float vnoise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    '  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),',
    '             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}',
    // How far a point of the model has dissolved (0..1), and where the drifting smoke has carried it.
    'uniform float uT,uTime;',
    'float dissolve(vec3 p){return smoothstep(0.0,0.42,clamp(uT*1.5-0.5*vnoise3(p*0.0036+3.1),0.0,1.0));}',
    'vec3 drift(vec3 p,float smoke){vec3 w=p*0.005+vec3(0.0,-uTime*0.05,uTime*0.03);',
    '  vec3 flow=vec3(vnoise3(w+11.3),vnoise3(w+47.7),vnoise3(w+83.1))-0.5;',
    '  return p+flow*230.0*smoke+vec3(0.0,(25.0+70.0*uT)*smoke,0.0);}'
  ].join('\n');

  var WIRE_VERT = NOISE3 + [
    'attribute float aDim;varying float vAlpha;',
    'void main(){float smoke=dissolve(position);',
    '  gl_Position=projectionMatrix*modelViewMatrix*vec4(drift(position,smoke),1.0);',
    '  vAlpha=aDim*(1.0-smoothstep(0.08,0.62,smoke));}'
  ].join('\n');
  var WIRE_FRAG = 'precision mediump float;varying float vAlpha;void main(){gl_FragColor=vec4(vec3(1.0),vAlpha);}';

  // One point per pixel of the radar image. A few of them ("puffs") start on the model and carry the smoke;
  // the rest condense out of it. Each ends on its pixel, as bright as that pixel.
  var GRAIN_VERT = NOISE3 + [
    'attribute vec3 aStart;attribute vec2 aTarget;attribute float aBright,aSeed,aPuff;',
    'uniform float uDpr,uScale,uCell;uniform vec2 uFit;',
    'varying float vAlpha;varying float vSoft;',
    'void main(){',
    '  float smoke=dissolve(aStart);',
    // The image arrives from left to right, the way a radar pass lays it down.
    '  float re=smoothstep(0.5,1.0,uT*1.5-0.3*(aTarget.x*0.5+0.5)-0.12*aSeed);re=re*re*(3.0-2.0*re);',
    '  vec2 goal=aTarget*uFit;',
    '  vec4 c=projectionMatrix*modelViewMatrix*vec4(drift(aStart,smoke),1.0);',
    '  vec2 loose=mix(goal+(vec2(fract(aSeed*17.3),fract(aSeed*71.9))-0.5)*vec2(0.10,0.5),c.xy/c.w,aPuff);',
    // Each puff also wanders off the structure, so the smoke spreads instead of tracing the deck.
    '  loose+=aPuff*(vec2(fract(aSeed*29.7),fract(aSeed*53.3))-0.5)*vec2(0.08,0.62)*smoke;',
    '  gl_Position=vec4(mix(loose,goal,re),0.0,1.0);',
    // Each pixel is drawn as a soft dot 3.2 cells wide, weighted so that neighbours add up to an even tone.
    '  float cell=uCell*uDpr*3.2;',
    '  gl_PointSize=mix(aPuff*uDpr*uScale*mix(6.0,46.0,smoke)*(0.55+0.9*aSeed)+(1.0-aPuff)*cell,cell,re);',
    '  float puff=0.016*smoothstep(0.03,0.5,smoke)*aPuff;',
    '  vAlpha=mix(puff,aBright*0.42,re*re);vSoft=mix(14.0,14.2,re);}'
  ].join('\n');
  var GRAIN_FRAG = 'precision mediump float;varying float vAlpha;varying float vSoft;void main(){vec2 d=gl_PointCoord-0.5;gl_FragColor=vec4(vec3(0.96,0.97,1.0),vAlpha*exp(-dot(d,d)*vSoft));}';

  var QUAD_VERT = 'varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,0.0,1.0);}';
  var HAZE_FRAG = [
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
    '  gl_FragColor=vec4(vec3(0.93,0.95,0.97)*smoothstep(0.36,0.85,d)*edge*uSmoke,1.0);}'
  ].join('\n');

  // ---------------------------------------------------------------- scene
  var renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true }); } catch (e) { return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  // A long lens from the south-west, a little above the deck and a little off square, centred on the arches.
  var camera = new THREE.PerspectiveCamera(10, 4, 200, 9000);
  var look = new THREE.Vector3(0, 42, -RAIL_OFFSET / 2), away = 1560, yaw = 0.13, pitch = 0.21;
  camera.position.set(look.x + away * Math.sin(yaw) * Math.cos(pitch), look.y + away * Math.sin(pitch), look.z + away * Math.cos(yaw) * Math.cos(pitch));
  camera.lookAt(look);

  var U = {
    uT: { value: 0 }, uTime: { value: 0 }, uSmoke: { value: 0 }, uAspect: { value: 4 },
    uDpr: { value: 1 }, uScale: { value: 1 }, uCell: { value: 2 }, uFit: { value: new THREE.Vector2(1, 1) }
  };
  function material(vert, frag) {
    return new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: frag,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  var haze = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VERT, fragmentShader: HAZE_FRAG, depthTest: false, depthWrite: false }));
  haze.frustumCulled = false; haze.renderOrder = -1;
  scene.add(haze);

  var wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.BufferAttribute(wirePos, 3));
  wireGeo.setAttribute('aDim', new THREE.BufferAttribute(wireDim, 1));
  var wire = new THREE.LineSegments(wireGeo, material(WIRE_VERT, WIRE_FRAG));
  wire.frustumCulled = false; wire.renderOrder = 1;
  scene.add(wire);

  // Read the radar image and make one point per lit pixel.
  var IMAGE = { w: 720, h: 168 };
  var picture = new Image();
  picture.onload = function () {
    var data;
    try {
      var c = document.createElement('canvas'); c.width = IMAGE.w; c.height = IMAGE.h;
      var g = c.getContext('2d'); g.drawImage(picture, 0, 0, IMAGE.w, IMAGE.h);
      data = g.getImageData(0, 0, IMAGE.w, IMAGE.h).data;
    } catch (e) { return; }
    var lit = [];
    for (var p = 0; p < IMAGE.w * IMAGE.h; p++) if (data[p * 4] > 10) lit.push(p);
    var n = lit.length, start = new Float32Array(n * 3), goal = new Float32Array(n * 2);
    var bright = new Float32Array(n), seed = new Float32Array(n), puff = new Float32Array(n);
    for (var q = 0; q < n; q++) {
      var px = lit[q] % IMAGE.w, py = Math.floor(lit[q] / IMAGE.w);
      goal[q * 2] = (px + 0.5) / IMAGE.w * 2 - 1;
      goal[q * 2 + 1] = 1 - (py + 0.5) / IMAGE.h * 2;
      bright[q] = data[lit[q] * 4] / 255;
      seed[q] = hashNumber(q * 0.731 + 0.17);
      // A puff starts somewhere on the structure near the arches; other points only need a place for the noise.
      var from = Math.floor(hashNumber(q * 1.913 + 5.1) * structureCount) * 3;
      puff[q] = (q % 9 === 0 && Math.abs(wirePos[from]) < 1150) ? 1 : 0;
      if (!puff[q]) from = Math.floor(hashNumber(q * 2.371 + 9.7) * structureCount) * 3;
      start[q * 3] = wirePos[from]; start[q * 3 + 1] = wirePos[from + 1]; start[q * 3 + 2] = wirePos[from + 2];
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(start, 3));
    geo.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    geo.setAttribute('aTarget', new THREE.BufferAttribute(goal, 2));
    geo.setAttribute('aBright', new THREE.BufferAttribute(bright, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aPuff', new THREE.BufferAttribute(puff, 1));
    var grain = new THREE.Points(geo, material(GRAIN_VERT, GRAIN_FRAG));
    grain.frustumCulled = false; grain.renderOrder = 0;
    scene.add(grain);
    kick();
  };
  picture.src = 'assets/crimean-bridge-sar.png';

  function layout() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    U.uAspect.value = w / h;
    U.uDpr.value = renderer.getPixelRatio();
    U.uScale.value = Math.min(1.6, Math.max(0.4, h / 275));
    // The image keeps its 30:7 shape: full width, centred, with empty bands above and below on taller banners.
    var imageHeight = Math.min(h, w * 7 / 30), imageWidth = imageHeight * 30 / 7;
    U.uFit.value.set(imageWidth / w, imageHeight / h);
    U.uCell.value = imageWidth / IMAGE.w;
  }

  // ---------------------------------------------------------------- scroll → progress
  function smooth(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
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
    U.uSmoke.value = 0.5 * smooth(0.06, 0.42, now) * (1 - smooth(0.6, 1, now));
    renderer.render(scene, camera);
    // Keep drawing while easing, and while there is smoke on screen to drift.
    if (settling || (now > 0.01 && now < 0.995 && onScreen && !reduced)) kick();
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

  window.__bridge = { uniforms: U, kick: kick };
})();
