// 렌더러 · 카메라 · 조명 · 후처리(블룸) · 그래픽 품질
import * as THREE from '../lib/three-bundle.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from '../lib/three-bundle.js';
import { clamp } from './util.js';

export const QUALITY = {
  high: { pr: 2, shadows: true, bloom: true, bloomScale: 0.5 },
  medium: { pr: 1.5, shadows: false, bloom: true, bloomScale: 0.4 },
  low: { pr: 1, shadows: false, bloom: false, bloomScale: 0.3 },
};

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#120d1c');
    this.scene.fog = new THREE.Fog('#120d1c', 22, 48);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 200);
    this.camTarget = new THREE.Vector3();
    this.shake = 0;
    this.shakeOn = true;
    this.pitch = (56 * Math.PI) / 180;

    // 조명
    this.hemi = new THREE.HemisphereLight('#9a8cff', '#2a1a20', 1.15);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffd9b0', 1.6);
    this.sun.position.set(8, 20, 6);
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -22;
    sc.right = sc.top = 22;
    sc.near = 1;
    sc.far = 60;
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    // 플레이어 랜턴 빛
    this.lantern = new THREE.PointLight('#ffb070', 28, 14, 1.6);
    this.scene.add(this.lantern);

    // 후처리
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.62, 0.45, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.qualityName = 'medium';
    this.setQuality(this.qualityName);
  }

  setQuality(name) {
    this.qualityName = name;
    this.q = QUALITY[name];
    this.renderer.shadowMap.enabled = this.q.shadows;
    this.sun.castShadow = this.q.shadows;
    this.scene.traverse((o) => {
      if (o.material) o.material.needsUpdate = true;
    });
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.q.pr);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w * pr * this.q.bloomScale, h * pr * this.q.bloomScale);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    // 세로 화면에선 시야를 넓혀 좌우가 충분히 보이도록
    this.camera.fov = this.aspect < 1 ? 58 : 45;
    this.camera.updateProjectionMatrix();
    // 가로·세로 모두 일정 범위가 보이도록 카메라 거리 결정
    const vt = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const ht = vt * this.aspect;
    this.camDist = clamp(Math.max(5.8 / ht, 6.8 / vt), 14, 26);
  }

  follow(x, z, dt, snap = false) {
    const t = this.camTarget;
    const k = snap ? 1 : 1 - Math.exp(-6 * dt);
    t.x += (x - t.x) * k;
    t.z += (z - t.z) * k;
    const d = this.camDist;
    let sx = 0, sz = 0;
    if (this.shake > 0 && this.shakeOn) {
      sx = (Math.random() - 0.5) * this.shake;
      sz = (Math.random() - 0.5) * this.shake;
    }
    this.shake = Math.max(0, this.shake - dt * 3);
    this.camera.position.set(t.x + sx, Math.sin(this.pitch) * d, t.z + Math.cos(this.pitch) * d + sz);
    this.camera.lookAt(t.x + sx, 0, t.z + sz);
    this.sun.position.set(t.x + 8, 20, t.z + 6);
    this.sun.target.position.set(t.x, 0, t.z);
  }

  addShake(v) {
    this.shake = Math.min(1.2, this.shake + v);
  }

  render() {
    if (this.q.bloom) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  // 3D → 화면 좌표 (DOM 오버레이용)
  project(x, y, z, out) {
    const p = this._pv || (this._pv = new THREE.Vector3());
    p.set(x, y, z).project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-p.y * 0.5 + 0.5) * window.innerHeight;
    out.vis = p.z < 1;
    return out;
  }
}
