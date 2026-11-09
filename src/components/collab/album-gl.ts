// 사진첩 3D 갤러리 (three.js, 사진첩을 열 때만 불러온다).
// 사진은 폴라로이드처럼 흰 테두리를 두르고 시간 순서로 떠 있는 길을 따라 놓인다. 끌거나 옆으로 밀어 지나간다.
// 홀로그램 사진(holo 1~3)은 보는 각도와 시간에 따라 무지개 · 반짝이 · 프리즘 빛이 흐른다.
import type * as T from 'three';

export interface GlPhoto {
  thumb: string;
  w: number;
  h: number;
  holo: number;
  /** 같은 날끼리 묶는 번호와 이름 (DAY 01 · 12.6) */
  group: number;
  label: string;
}

export interface Gallery {
  focus(i: number): void;
  destroy(): void;
}

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uLoaded;
uniform float uHolo;
uniform float uTime;
uniform float uSeed;
uniform vec2 uTilt;
uniform vec4 uRect;
uniform float uFocus;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;

vec3 hsv(float h, float s, float v) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  bool inside = vUv.x > uRect.x && vUv.x < uRect.z && vUv.y > uRect.y && vUv.y < uRect.w;
  vec2 iuv = (vUv - uRect.xy) / (uRect.zw - uRect.xy);
  // 테두리: 살짝 결이 있는 흰 종이
  vec3 paper = vec3(0.975, 0.968, 0.952) - hash(floor(vUv * 220.0)) * 0.025;
  vec3 photo = mix(vec3(0.82, 0.85, 0.9), texture2D(uMap, iuv).rgb, uLoaded);
  vec3 col = inside ? photo : paper;

  // 보는 각도: 카드가 기울수록 빛 띠가 흐른다
  float ang = dot(vN.xy, vec2(0.7, 0.4)) + dot(vView.xy, vec2(0.9, 0.5)) + uTilt.x * 0.35 + uTilt.y * 0.2;

  if (uHolo > 0.5 && uHolo < 1.5) {
    // 무지개 포일: 대각선 무지개 + 물결 무늬. 테두리까지 은박처럼
    float h = fract(vUv.x * 0.9 + vUv.y * 0.55 + ang * 1.4 + uTime * 0.04 + uSeed);
    float wave = 0.5 + 0.5 * sin((vUv.x * 18.0 + vUv.y * 9.0) + ang * 6.0 + uTime * 0.8);
    vec3 foil = hsv(h, 0.55, 1.0);
    float k = inside ? 0.28 + 0.22 * wave : 0.62;
    col = mix(col, col * 0.55 + foil * 0.75, k);
  } else if (uHolo > 1.5 && uHolo < 2.5) {
    // 반짝이: 작은 별가루가 번갈아 반짝인다
    vec2 cell = floor(vUv * vec2(70.0, 90.0));
    float r = hash(cell + uSeed * 10.0);
    float tw = pow(max(0.0, sin(uTime * 2.6 + r * 40.0 + ang * 5.0)), 18.0);
    float spark = step(0.86, r) * tw;
    vec3 tint = hsv(fract(r * 3.0 + ang), 0.4, 1.0);
    col = mix(col, col + tint * 0.12, 0.6);
    col += vec3(spark) * (inside ? 0.9 : 0.6);
    if (!inside) col = mix(col, hsv(fract(vUv.y + ang + uTime * 0.05), 0.35, 1.0), 0.35);
  } else if (uHolo > 2.5) {
    // 프리즘: 빛 띠가 대각선으로 지나가며 색이 갈라진다
    float t = fract(uTime * 0.12 + uSeed) * 2.6 - 0.8 + ang * 0.6;
    float d = vUv.x * 0.8 + vUv.y * 0.6 - t;
    vec3 band = vec3(exp(-pow((d - 0.03) * 9.0, 2.0)), exp(-pow(d * 9.0, 2.0)), exp(-pow((d + 0.03) * 9.0, 2.0)));
    col += band * vec3(1.0, 0.85, 1.0) * 0.75;
    col = mix(col, col * hsv(fract(d * 1.5 + 0.6), 0.25, 1.15), 0.5);
  }
  // 가운데 온 사진은 조금 더 밝게
  col *= 0.82 + 0.18 * uFocus;
  gl_FragColor = vec4(col, 1.0);
}`;

/** 글자 그림 (날짜 이름표) */
function labelTexture(THREE: typeof T, text: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '700 54px ui-monospace, "JetBrains Mono", Menlo, monospace';
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.textBaseline = 'middle';
  g.fillText(text, 8, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function mountGallery(host: HTMLElement, photos: GlPhoto[], onPick: (i: number) => void): Promise<Gallery> {
  const THREE = await import('three');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'album-gl';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  // 별가루 (배경)
  const N = 260;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = Math.random() * (photos.length * 1.5 + 12) - 6;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 6;
    pos[i * 3 + 2] = -1.5 - Math.random() * 6;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false }));
  scene.add(stars);

  // 사진 카드: 시간 순서로 길을 따라. 날이 바뀌면 조금 띄우고 이름표
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const cards: { mesh: T.Mesh; mat: T.ShaderMaterial; x: number; y: number; z: number; ry: number; rz: number }[] = [];
  const disposables: { dispose(): void }[] = [starGeo, stars.material as T.Material];
  let x = 0;
  let lastGroup = -999;
  const H = 1.0;
  photos.forEach((p, i) => {
    if (p.group !== lastGroup) {
      if (i) x += 0.7;
      const lt = labelTexture(THREE, p.label);
      const lm = new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthWrite: false });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), lm);
      label.position.set(x + 0.05, 0.8, -0.2);
      scene.add(label);
      disposables.push(lt, lm, label.geometry);
      lastGroup = p.group;
    }
    const ar = Math.min(1.6, Math.max(0.62, p.w / p.h));
    // 폴라로이드: 사진 둘레 테두리, 아래는 넓게
    const m = 0.06;
    const pw = H * ar * 0.84;
    const ph = H * 0.84;
    const W = pw + m * 2;
    const HH = ph + m + 0.16;
    const geo = new THREE.PlaneGeometry(W, HH);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uMap: { value: null },
        uLoaded: { value: 0 },
        uHolo: { value: p.holo },
        uTime: { value: 0 },
        uSeed: { value: (i * 0.618) % 1 },
        uTilt: { value: new THREE.Vector2() },
        uRect: { value: new THREE.Vector4(m / W, 0.16 / HH, (m + pw) / W, (0.16 + ph) / HH) },
        uFocus: { value: 0 },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.i = i;
    x += W / 2;
    const c = { mesh, mat, x, y: Math.sin(i * 1.3) * 0.14, z: Math.cos(i * 0.9) * 0.18, ry: Math.sin(i * 2.1) * 0.22, rz: Math.sin(i * 3.7) * 0.06 };
    x += W / 2 + 0.22;
    cards.push(c);
    scene.add(mesh);
    disposables.push(geo, mat);
    loader.load(p.thumb, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      mat.uniforms.uMap.value = tex;
      mat.uniforms.uLoaded.value = 1;
      disposables.push(tex);
    });
  });
  const maxX = Math.max(0, (cards.at(-1)?.x ?? 0) - (cards[0]?.x ?? 0));
  const startX = cards[0]?.x ?? 0;

  // 카메라: 끌어서 옆으로 (관성). 처음엔 가장 최근 사진
  let camX = startX + maxX;
  let target = camX;
  let placed = false;
  let vel = 0;
  const tilt = new THREE.Vector2();
  const tiltTo = new THREE.Vector2();
  const clamp = (v: number) => Math.min(startX + maxX, Math.max(startX, v));

  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 좁은 화면은 조금 뒤로
    camera.position.z = w < 560 ? 3.9 : 3.1;
    camera.updateProjectionMatrix();
    // 처음엔 가장 최근 사진이 오른쪽 가까이 오게 (앞의 사진들도 함께 보이게)
    if (!placed) {
      placed = true;
      const half = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z * camera.aspect;
      camX = target = clamp(startX + maxX - half * 0.45);
    }
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // 끌기: 가로로 끌 때만 (세로 스크롤은 페이지로)
  let down: { x: number; y: number; cam: number; t: number; moved: boolean } | null = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY, cam: target, t: performance.now(), moved: false };
  };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    tiltTo.set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    if (!down) return;
    const dx = e.clientX - down.x;
    if (Math.abs(dx) > 6) down.moved = true;
    if (down.moved) {
      const k = 3.2 / r.width;
      const next = clamp(down.cam - dx * k * (camera.position.z / 1.6));
      vel = next - target;
      target = next;
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!down) return;
    const wasMove = down.moved;
    down = null;
    if (wasMove) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(cards.map((c) => c.mesh))[0];
    if (hit) onPick(hit.object.userData.i as number);
  };
  const onWheel = (e: WheelEvent) => {
    // 트랙패드 가로 밀기만 (세로 휠은 페이지 스크롤)
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    target = clamp(target + e.deltaX * 0.006);
  };
  const onLeave = () => {
    down = null;
    tiltTo.set(0, 0);
  };
  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // 화면 밖이면 쉰다
  let visible = true;
  const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting));
  io.observe(host);

  const clock = new THREE.Clock();
  let raf = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    const t = reduced ? 0 : clock.getElapsedTime();
    if (!down && Math.abs(vel) > 0.0005) {
      target = clamp(target + vel);
      vel *= 0.9;
    }
    camX += (target - camX) * 0.12;
    tilt.lerp(tiltTo, 0.08);
    camera.position.x = camX + tilt.x * 0.08;
    camera.position.y = 0.05 - tilt.y * 0.06;
    camera.lookAt(camX, 0.02, 0);
    for (const c of cards) {
      const d = c.x - camX;
      const f = Math.max(0, 1 - Math.abs(d) / 1.6);
      // 가운데 온 사진은 앞으로 나와 똑바로, 멀어질수록 뒤로 비스듬히
      c.mesh.position.set(c.x, c.y * (1 - f) + (reduced ? 0 : Math.sin(t * 0.8 + c.x) * 0.02), c.z * (1 - f) + f * 0.35 - Math.min(1.2, Math.abs(d) * 0.12));
      c.mesh.rotation.set(0, c.ry * (1 - f) - Math.sign(d) * Math.min(0.5, Math.abs(d) * 0.08), c.rz * (1 - f));
      c.mat.uniforms.uTime.value = t;
      c.mat.uniforms.uFocus.value = f;
      c.mat.uniforms.uTilt.value.copy(tilt);
    }
    stars.position.x = camX * 0.6;
    renderer.render(scene, camera);
  };
  frame();

  return {
    focus(i: number) {
      const c = cards[i];
      if (c) target = clamp(c.x);
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
