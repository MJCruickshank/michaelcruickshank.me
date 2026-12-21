// Homepage sequence: a WebGL terrain of Heard Island driven by scroll position.
// Needs three.js r128 loaded before this file. Paths are relative to index.html.
(function () {
  'use strict';
  if (!window.THREE) return;
  var THREE = window.THREE;
  var $ = function (id) { return document.getElementById(id); };
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- scroll → sequence position
  // u runs 0..4: 0–1 hero (terrain rises), 1–2 geospatial (optical pass), 2–3 OSINT (radar pass), 3+ fiction (fog).
  var trackEls = Array.prototype.slice.call(document.querySelectorAll('.track'));
  var tracks = [];
  function measure() {
    tracks = trackEls.map(function (el) { return { top: el.offsetTop, h: el.offsetHeight }; });
  }
  function scrollU() {
    var y = window.scrollY || window.pageYOffset || 0;
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (y < t.top + t.h || i === tracks.length - 1) return i + Math.max(0, (y - t.top) / t.h);
    }
    return 0;
  }
  function seg(x, a, b) { return Math.min(1, Math.max(0, (x - a) / (b - a))); }
  function ease(x) { return x * x * (3 - 2 * x); }

  // Where each effect sits on u. A pinned block holds until about u = i + 0.56, then the next one scrolls in.
  var TIMING = { rise: [0.03, 0.5], optical: [0.62, 1.28], radar: [1.6, 2.26], fog: [2.5, 3.05] };
  var EXAGGERATION = 1.5;

  // Simulated vessel detections on the radar image. x east and z south of the scene centre in km, all in open sea;
  // heading in radians; score is the label shown. The shader draws exactly four: to change the count, also change the 4 in uShips[4] and in its loop.
  var SHIPS = [
    { x: -14.5, z: 2.0, heading: 0.5, score: '0.97' },
    { x: -9.0, z: 10.6, heading: 1.1, score: '0.88' },
    { x: 0.5, z: -11.0, heading: 0.2, score: '0.96' },
    { x: 14.0, z: 9.8, heading: 2.4, score: '0.79' }
  ];
  var BOX = 0.62; // half-size of a detection box, km

  // Camera keys: [u, azimuth, polar angle, distance factor, target height km].
  var KEYS = [
    [0.0, -0.52, 1.30, 1.00, 0.2],   // low over the sea, flat grid ahead
    [0.55, -0.36, 1.10, 0.96, 0.6],  // the risen wireframe
    [1.3, -0.06, 0.66, 1.04, 0.3],   // high, looking down: the optical pass
    [2.3, 0.52, 1.04, 0.92, 0.6],    // swung east, oblique: the radar pass
    [3.1, 0.80, 1.33, 0.84, 1.1],    // low again, into the fog
    [5.0, 0.90, 1.36, 0.82, 1.1]
  ];
  function cameraAt(u) {
    var k = 0;
    while (k < KEYS.length - 2 && u > KEYS[k + 1][0]) k++;
    var a = KEYS[k], b = KEYS[k + 1], t = ease(seg(u, a[0], b[0])), out = [];
    for (var i = 1; i < 5; i++) out.push(a[i] + (b[i] - a[i]) * t);
    return out;
  }

  // ---------------------------------------------------------------- shaders
  var NOISE = [
    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',
    'float fbm(vec2 p){float a=0.5,s=0.0;for(int k=0;k<4;k++){s+=a*vnoise(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return s;}'
  ].join('\n');

  // Fog climbs the screen from the bottom edge, with a ragged front. It is patchy: in the thin patches the dark
  // scene shows through. fogGuard keeps it thick where type sits (the copy, the nav, the readout).
  var FOG_FUNCS = [
    'uniform float uWide;',
    'float fogAt(vec2 uv){vec2 p=vec2(uv.x*uAspect,uv.y);float n=fbm(p*1.6+vec2(uTime*0.02,uTime*0.008));',
    '  return smoothstep(0.0,1.0,uFog*2.4-uv.y+(n-0.5)*0.7-0.05);}',
    'float fogGuard(vec2 uv,float n){vec2 q=uv+(n-0.5)*0.16;',
    '  float copy=mix(smoothstep(0.80,0.66,q.y),smoothstep(0.66,0.44,q.x),uWide);',
    '  float top=mix(smoothstep(0.86,0.93,q.y),smoothstep(0.80,0.91,q.y),uWide);',
    '  float bottom=uWide*smoothstep(0.20,0.10,q.y);',
    '  return max(copy,max(top,bottom));}',
    'float fogDensity(vec2 uv){vec2 p=vec2(uv.x*uAspect,uv.y);',
    '  float n=fbm(p*1.05+vec2(-uTime*0.012,uTime*0.006)+5.3);',
    '  float thin=mix(0.24,1.0,smoothstep(0.36,0.60,n));',
    '  return fogAt(uv)*mix(thin,1.0,fogGuard(uv,n));}',
    // rgb: what lies behind the terrain. a: fog density there, 0..1.
    'vec4 fogBack(vec2 uv){if(uFog<=0.0001)return vec4(0.0);vec2 p=vec2(uv.x*uAspect,uv.y);',
    '  float n=fbm(p*2.3+vec2(-uTime*0.015,3.7));float d=fogDensity(uv);',
    '  return vec4(mix(vec3(0.86,0.88,0.90),vec3(0.97,0.975,0.98),n)*d,d);}'
  ].join('\n');

  // Shared by the surface and the grid lines, so both agree on what has been imaged and what has melted.
  var TERRAIN_COMMON = [
    'precision highp float;',
    'uniform float uOpt,uSar,uFog,uTime,uHasOpt,uHasSar;',
    'uniform vec2 uHalf;',
    'varying vec2 vUv;varying vec2 vXZ;varying float vH;',
    NOISE,
    // Pass directions on the ground (x east, z south): the optical pass runs south-south-west, the radar pass north-north-west.
    'const vec2 DIR_A=vec2(-0.292,0.956);',
    'const vec2 DIR_B=vec2(-0.292,-0.956);',
    'float alongP(vec2 p,vec2 d){float e=abs(d.x)*uHalf.x+abs(d.y)*uHalf.y;return (dot(p,d)+e)/(2.0*e);}',
    'float along(vec2 d){return alongP(vXZ,d);}',
    'float front(float p){return mix(-0.04,1.04,p);}',
    'float imaged(float s,float f){return 1.0-smoothstep(f-0.0012,f+0.0012,s);}',
    'float edgeFade(){vec2 q=1.0-abs(vXZ)/uHalf;return smoothstep(0.0,0.10,q.x)*smoothstep(0.0,0.13,q.y);}',
    // Fog takes the sea and the low ground first and the summit last.
    'float melted(){if(uFog<=0.0001)return 0.0;float n=fbm(vXZ*0.21+vec2(uTime*0.012,0.0));float T=mix(-0.2,1.25,uFog);',
    '  return (1.0-smoothstep(T-0.14,T+0.05,0.6*clamp(vH/2.75,0.0,1.0)+0.4*n))*step(0.0001,uFog);}'
  ].join('\n');

  var TERRAIN_VERT = [
    'uniform float uScaleY;attribute float aShade;',
    'varying vec2 vUv;varying vec2 vXZ;varying float vH;varying float vShade;',
    'void main(){vUv=uv;vXZ=position.xz;vH=position.y;vShade=aShade;',
    '  vec3 p=position;p.y*=uScaleY;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}'
  ].join('\n');

  var SURFACE_FRAG = TERRAIN_COMMON + [
    'uniform sampler2D tOpt,tSar;uniform vec2 uRes;uniform float uAspect,uDpr;uniform vec3 uShips[4];varying float vShade;',
    FOG_FUNCS,
    'void main(){',
    '  float sA=along(DIR_A),fA=front(uOpt),mA=imaged(sA,fA)*uHasOpt;',
    '  float sB=along(DIR_B),fB=front(uSar),mB=imaged(sB,fB)*uHasSar;',
    '  vec3 col=vec3(0.0);',
    '  col=mix(col,texture2D(tOpt,vUv).rgb,mA);',
    '  col=mix(col,texture2D(tSar,vUv).rgb,mB);',
    // Simulated vessels in the radar image: a bright return with faint cross-shaped sidelobes, and a detection box
    // that closes onto each one just after the pass has imaged it. uShips = (x km east, z km south, heading).
    '  if(uSar>0.0){float px=max(fwidth(vXZ.x),fwidth(vXZ.y))*uDpr,blob=0.0,box=0.0;',
    '    for(int i=0;i<4;i++){vec2 c=uShips[i].xy;vec2 d=vXZ-c;',
    '      if(abs(d.x)<1.7&&abs(d.y)<1.7){float a=uShips[i].z;',
    '        vec2 r=vec2(cos(a)*d.x+sin(a)*d.y,cos(a)*d.y-sin(a)*d.x);',
    '        blob+=1.5*exp(-(r.x*r.x/0.012+r.y*r.y/0.0016));',
    '        blob+=0.28*(exp(-abs(d.x)/0.22)*exp(-d.y*d.y/0.0006)+exp(-abs(d.y)/0.22)*exp(-d.x*d.x/0.0006));',
    '        float seen=smoothstep(0.0,0.03,fB-alongP(c,DIR_B)-0.012);',
    '        vec2 q=abs(d)-mix(1.5,0.62,seen);float e=abs(max(q.x,q.y));',
    '        box=max(box,(1.0-smoothstep(px*0.3,px*0.95,e))*seen);}}',
    '    col+=vec3(blob)*mB;col=mix(col,vec3(1.0,0.69,0.13),box*mB);}',
    // The scan line itself, and a short afterglow on ground that has just been imaged.
    '  float liveA=step(0.002,uOpt)*step(uOpt,0.998),liveB=step(0.002,uSar)*step(uSar,0.998);',
    '  float glowA=exp(-max(fA-sA,0.0)*30.0)*mA*(1.0-smoothstep(0.9,1.0,uOpt));',
    '  float glowB=exp(-max(fB-sB,0.0)*30.0)*mB*(1.0-smoothstep(0.9,1.0,uSar));',
    '  col*=1.0+0.55*glowA+0.55*glowB;',
    '  col+=vec3(exp(-abs(sA-fA)*420.0)*liveA+exp(-abs(sB-fB)*420.0)*liveB);',
    // Fade the scene's edge into whatever lies behind it, then let the fog take the ground: the sea disappears
    // outright, high ground lingers as a pale ghost, and where the fog is thin the land stays darker and clearer.
    '  vec4 back=fogBack(gl_FragCoord.xy/uRes);',
    '  col=mix(back.rgb,col,edgeFade());',
    '  vec3 ghost=mix(col,vec3(0.72,0.75,0.79),mix(0.5,0.85,back.a));',
    '  float land=smoothstep(0.2,1.0,vShade);',
    '  float keep=land*(0.6*smoothstep(0.06,0.7,clamp(vH/2.75,0.0,1.0))+0.4*(1.0-back.a));',
    '  col=mix(col,mix(back.rgb,ghost,keep),melted());',
    '  gl_FragColor=vec4(col,1.0);}'
  ].join('\n');

  var LINE_FRAG = TERRAIN_COMMON + [
    'uniform float uLine;varying float vShade;',
    'void main(){',
    '  float mA=imaged(along(DIR_A),front(uOpt))*uHasOpt;',
    '  float mB=imaged(along(DIR_B),front(uSar))*uHasSar;',
    '  float a=uLine*vShade*edgeFade()*mix(1.0,0.16,mA)*(1.0-mB)*(1.0-melted());',
    '  gl_FragColor=vec4(vec3(1.0),a);}'
  ].join('\n');

  var QUAD_VERT = 'varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,0.0,1.0);}';
  var FOG_COMMON = 'precision highp float;uniform float uFog,uTime,uAspect;varying vec2 vUv;\n' + NOISE + '\n' + FOG_FUNCS;
  var FOG_BACK_FRAG = FOG_COMMON + 'void main(){gl_FragColor=vec4(fogBack(vUv).rgb,1.0);}';
  var FOG_FRONT_FRAG = FOG_COMMON + [
    'void main(){float d=fogDensity(vUv);vec2 p=vec2(vUv.x*uAspect,vUv.y);',
    '  float n=fbm(p*1.2+vec2(uTime*0.03,-uTime*0.01)+11.0);',
    '  gl_FragColor=vec4(vec3(0.965,0.97,0.975),d*(0.10+0.42*n));}'
  ].join('\n');

  // ---------------------------------------------------------------- scene
  var canvas = $('stage'), renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true }); } catch (e) { return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  var camera = new THREE.PerspectiveCamera(35, 1, 0.05, 800);

  var U = {
    uScaleY: { value: 0.05 * EXAGGERATION }, uOpt: { value: 0 }, uSar: { value: 0 }, uFog: { value: 0 }, uTime: { value: 0 },
    uHasOpt: { value: 0 }, uHasSar: { value: 0 }, uHalf: { value: new THREE.Vector2(20, 14) },
    tOpt: { value: null }, tSar: { value: null }, uLine: { value: 0.5 },
    uRes: { value: new THREE.Vector2(1, 1) }, uAspect: { value: 1 }, uWide: { value: 1 }, uDpr: { value: 1 },
    uShips: { value: SHIPS.map(function (s) { return new THREE.Vector3(s.x, s.z, s.heading); }) }
  };

  var quad = new THREE.PlaneGeometry(2, 2);
  var fogBack = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VERT, fragmentShader: FOG_BACK_FRAG, depthTest: false, depthWrite: false }));
  var fogFront = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VERT, fragmentShader: FOG_FRONT_FRAG, depthTest: false, depthWrite: false, transparent: true }));
  fogBack.renderOrder = -10; fogFront.renderOrder = 10;
  fogBack.frustumCulled = fogFront.frustumCulled = false;
  fogBack.visible = fogFront.visible = false;
  scene.add(fogBack, fogFront);

  var ready = false, baseDist = 60, target = new THREE.Vector3(0, 0.4, 1), terrain = null;

  // Labels for the detections are page elements, placed each frame over the projected boxes.
  var marks = SHIPS.map(function (s) {
    var el = document.createElement('span');
    el.className = 'mark';
    el.innerHTML = '<span>Vessel </span>' + s.score;
    $('marks').appendChild(el);
    return el;
  });
  // The place name: in the corner readout for most of the page, over the summit during the radar stage.
  var peakMark = document.createElement('span');
  peakMark.className = 'mark peak';
  peakMark.textContent = 'Heard Island 53.10°S 73.52°E';
  $('marks').appendChild(peakMark);
  var hudPlace = document.querySelector('#hud span');
  var probe = new THREE.Vector3();
  // True when the terrain stands between the camera and a point on the sea.
  function hidden(x, z, scaleY) {
    var c = camera.position, top = 2.8 * scaleY, tMax = Math.min(1, top / Math.max(c.y, 0.01));
    for (var k = 1; k <= 48; k++) {
      var t = tMax * k / 48, px = x + (c.x - x) * t, pz = z + (c.z - z) * t;
      var i = Math.floor((px / terrain.kmX + 0.5) * terrain.w), j = Math.floor((pz / terrain.kmZ + 0.5) * terrain.h);
      if (i < 0 || j < 0 || i >= terrain.w || j >= terrain.h) return false;
      if (terrain.elev[j * terrain.w + i] * terrain.unit / 1000 * scaleY > c.y * t + 0.03) return true;
    }
    return false;
  }
  function placeMarks(sar, fog) {
    var w = window.innerWidth, h = window.innerHeight, half = U.uHalf.value;
    var extent = 0.292 * half.x + 0.956 * half.y, frontB = -0.04 + 1.08 * sar, fade = 1 - seg(fog, 0.02, 0.2);
    for (var n = 0; n < SHIPS.length; n++) {
      var s = SHIPS[n];
      var along = (-0.292 * s.x - 0.956 * s.z + extent) / (2 * extent);
      var o = ease(seg(frontB - along - 0.012, 0, 0.03)) * fade;
      if (o > 0.01 && hidden(s.x, s.z, U.uScaleY.value)) o = 0;
      if (o > 0.01) {
        var left = 1e9, topY = 1e9;
        for (var q = 0; q < 4; q++) {
          probe.set(s.x + (q & 1 ? BOX : -BOX), 0, s.z + (q & 2 ? BOX : -BOX)).project(camera);
          left = Math.min(left, (probe.x * 0.5 + 0.5) * w);
          topY = Math.min(topY, (-probe.y * 0.5 + 0.5) * h);
        }
        marks[n].style.transform = 'translate(' + left.toFixed(1) + 'px,' + (topY - 14).toFixed(1) + 'px)';
      }
      marks[n].style.opacity = o.toFixed(2);
    }
    // Same rule for the place label: it appears once the radar pass has crossed the summit and leaves with the fog.
    var pk = terrain.peak;
    var po = ease(seg(frontB - (-0.292 * pk.x - 0.956 * pk.z + extent) / (2 * extent) - 0.012, 0, 0.03)) * fade;
    if (po > 0.01) {
      probe.set(pk.x, pk.y * U.uScaleY.value, pk.z).project(camera);
      peakMark.style.transform = 'translate(' + ((probe.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-probe.y * 0.5 + 0.5) * h).toFixed(1) + 'px) translate(-50%,-100%)';
    }
    peakMark.style.opacity = po.toFixed(2);
    hudPlace.style.opacity = (1 - po).toFixed(2);
  }
  var wide = true;
  function layout() {
    var w = window.innerWidth, h = window.innerHeight;
    wide = w > 820;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Move the island out from under the copy: to the right on wide screens, upward on phones.
    var dx = wide ? w * 0.235 : 0, dy = wide ? h * 0.02 : -h * 0.24;
    camera.setViewOffset(w, h, -dx, -dy, w, h);
    camera.updateProjectionMatrix();
    U.uAspect.value = w / h;
    U.uWide.value = wide ? 1 : 0;
    U.uDpr.value = renderer.getPixelRatio();
    renderer.getDrawingBufferSize(U.uRes.value);
    var free = wide ? w * 0.5 : w * 1.02;
    baseDist = 30 * h / (2 * Math.tan(camera.fov * Math.PI / 360) * free * 0.9);
    measure();
  }

  function build(dem) {
    var stride = window.innerWidth < 720 ? 2 : 1;           // lighter mesh on phones
    var W = Math.floor(dem.width / stride), H = Math.floor(dem.height / stride);
    var bin = atob(dem.data), raw = new Uint8Array(bin.length);
    for (var b = 0; b < bin.length; b++) raw[b] = bin.charCodeAt(b);
    var elev = new Uint16Array(raw.buffer);

    var phi = (dem.north + dem.south) / 2 * Math.PI / 180;
    var kmX = (dem.east - dem.west) * (111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi)) / 1000;
    var kmZ = (dem.north - dem.south) * (111132.92 - 559.82 * Math.cos(2 * phi)) / 1000;
    U.uHalf.value.set(kmX / 2, kmZ / 2);
    terrain = { elev: elev, w: dem.width, h: dem.height, unit: dem.unit_m, kmX: kmX, kmZ: kmZ };
    // The summit, where the place label sits during the radar stage.
    var top = 0;
    for (var e = 1; e < elev.length; e++) if (elev[e] > elev[top]) top = e;
    terrain.peak = {
      x: ((top % dem.width + 0.5) / dem.width - 0.5) * kmX,
      z: ((Math.floor(top / dem.width) + 0.5) / dem.height - 0.5) * kmZ,
      y: elev[top] * dem.unit_m / 1000
    };

    var n = W * H, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), shade = new Float32Array(n);
    for (var j = 0, k = 0; j < H; j++) {
      for (var i = 0; i < W; i++, k++) {
        var m = elev[j * stride * dem.width + i * stride] * dem.unit_m;
        var fx = (i * stride + 0.5 * stride) / dem.width, fy = (j * stride + 0.5 * stride) / dem.height;
        pos[k * 3] = (fx - 0.5) * kmX; pos[k * 3 + 1] = m / 1000; pos[k * 3 + 2] = (fy - 0.5) * kmZ;
        uv[k * 2] = fx; uv[k * 2 + 1] = 1 - fy;
        shade[k] = m > 0.5 ? 1 : 0.2;                       // grid lines over the sea are dimmer
      }
    }
    var tri = new Uint32Array((W - 1) * (H - 1) * 6), t = 0;
    for (var y = 0; y < H - 1; y++) for (var x = 0; x < W - 1; x++) {
      var a = y * W + x, c = a + W;
      tri[t++] = a; tri[t++] = c; tri[t++] = a + 1; tri[t++] = a + 1; tri[t++] = c; tri[t++] = c + 1;
    }
    var posAttr = new THREE.BufferAttribute(pos, 3), uvAttr = new THREE.BufferAttribute(uv, 2), shadeAttr = new THREE.BufferAttribute(shade, 1);
    function geometry(index) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', posAttr); g.setAttribute('uv', uvAttr); g.setAttribute('aShade', shadeAttr);
      g.setIndex(new THREE.BufferAttribute(index, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 40);
      return g;
    }
    // Grid: every 335 m, following every surface vertex so the lines sit exactly on the relief.
    var step = Math.round(6 / stride), rows = [], cols = [], q;
    for (q = 0; q < H; q += step) rows.push(q);
    for (q = 0; q < W; q += step) cols.push(q);
    var seg2 = new Uint32Array((rows.length * (W - 1) + cols.length * (H - 1)) * 2), p = 0, r, s, v;
    for (r = 0; r < rows.length; r++) for (s = 0, v = rows[r] * W; s < W - 1; s++, v++) { seg2[p++] = v; seg2[p++] = v + 1; }
    for (r = 0; r < cols.length; r++) for (s = 0, v = cols[r]; s < H - 1; s++, v += W) { seg2[p++] = v; seg2[p++] = v + W; }

    var surface = new THREE.Mesh(geometry(tri), new THREE.ShaderMaterial({
      uniforms: U, vertexShader: TERRAIN_VERT, fragmentShader: SURFACE_FRAG, side: THREE.DoubleSide, extensions: { derivatives: true },
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    }));
    var lines = new THREE.LineSegments(geometry(seg2), new THREE.ShaderMaterial({
      uniforms: U, vertexShader: TERRAIN_VERT, fragmentShader: LINE_FRAG, transparent: true, depthWrite: false
    }));
    scene.add(surface, lines);

    var loader = new THREE.TextureLoader();
    [['assets/terrain/optical.jpg', 'tOpt', 'uHasOpt'], ['assets/terrain/sar.jpg', 'tSar', 'uHasSar']].forEach(function (d) {
      loader.load(d[0], function (tex) {
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        U[d[1]].value = tex; U[d[2]].value = 1; kick();
      });
    });
    ready = true;
  }

  // ---------------------------------------------------------------- frame
  var uNow = 0, running = false, t0 = performance.now();
  var hud = $('hud-layer'), scrim = $('scrim'), hudText = '';
  var copies = trackEls.map(function (el) { return el.querySelector('.copy'); });
  // Each block of copy fades in as it arrives at its pinned position and out before it would scroll under the nav.
  function copyOpacity(i, u) {
    var t = tracks[i], pinEnd = i + (t.h - window.innerHeight) / t.h;
    var fadeIn = i === 0 ? 1 : ease(seg(u, i - 0.16, i - 0.02));
    var fadeOut = i === tracks.length - 1 ? 1 : 1 - ease(seg(u, pinEnd - 0.1, pinEnd - 0.005));
    return Math.min(fadeIn, fadeOut);
  }
  function frame() {
    running = false;
    var uGoal = scrollU();
    if (reduced) uNow = uGoal; else uNow += (uGoal - uNow) * 0.14;
    var settling = Math.abs(uGoal - uNow) > 0.0004;
    if (!settling) uNow = uGoal;

    var rise = ease(seg(uNow, TIMING.rise[0], TIMING.rise[1]));
    var opt = seg(uNow, TIMING.optical[0], TIMING.optical[1]);
    var sar = seg(uNow, TIMING.radar[0], TIMING.radar[1]);
    var fog = seg(uNow, TIMING.fog[0], TIMING.fog[1]);
    U.uScaleY.value = EXAGGERATION * (0.05 + 0.95 * rise);
    U.uLine.value = 0.5 + 0.5 * rise;
    U.uOpt.value = opt; U.uSar.value = sar; U.uFog.value = fog;
    if (!reduced) U.uTime.value = (performance.now() - t0) / 1000;
    fogBack.visible = fogFront.visible = fog > 0;

    var c = cameraAt(uNow), d = baseDist * c[2];
    target.y = c[3];
    camera.position.set(target.x + d * Math.sin(c[1]) * Math.sin(c[0]), target.y + d * Math.cos(c[1]), target.z + d * Math.sin(c[1]) * Math.cos(c[0]));
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (terrain) placeMarks(sar, fog);

    // Page furniture that follows the sequence.
    scrim.style.opacity = (ease(seg(uNow, 0.55, 0.95)) * (1 - ease(seg(fog, 0, 0.6)))).toFixed(3);
    for (var i = 0; i < copies.length; i++) {
      var o = copyOpacity(i, uNow);
      copies[i].style.opacity = o.toFixed(3);
      copies[i].style.visibility = o < 0.02 ? 'hidden' : 'visible';
    }
    document.body.classList.toggle('fog-low', fog > 0.5);
    document.body.classList.toggle('fog-high', fog > 0.86);
    var label = fog > 0.5 ? 'Cloud cover 100%'
      : sar > 0.5 ? 'SAR · Sentinel-1 IW HH · 2026-12-15 · detections simulated'
      : opt > 0.5 ? 'Optical · Sentinel-2 L1C · 2021-05-25'
      : 'Elevation · Copernicus DEM GLO-30';
    if (label !== hudText) { hud.textContent = hudText = label; }

    if (ready) renderer.render(scene, camera);
    if (settling || (fog > 0 && !reduced)) kick();   // keep going while easing, and while the fog drifts
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(frame); } }

  layout();
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', function () { layout(); kick(); });
  window.addEventListener('load', function () { measure(); kick(); });
  frame();

  fetch('assets/terrain/dem.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (dem) { build(dem); kick(); })
    .catch(function (e) { console.error('Terrain did not load', e); });

  window.__home = { kick: kick, uniforms: U };
})();
