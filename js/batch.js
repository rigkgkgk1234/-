// InstancedMesh 묶음 렌더 (매 프레임 begin → add → end)
import * as THREE from '../lib/three-bundle.js';

const _o = new THREE.Object3D();
const _c = new THREE.Color();

export class Batch {
  constructor(scene, geo, mat, cap, { shadow = false, receive = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = receive;
    this.mesh.frustumCulled = false;
    this.cap = cap;
    this.n = 0;
    this.mesh.setColorAt(0, _c.set(1, 1, 1));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  begin() {
    this.n = 0;
  }
  // col: THREE.Color | [r,g,b] | 숫자(밝기)
  add(x, y, z, ry = 0, s = 1, col = null, rx = 0, rz = 0, sy = s, sz = s) {
    if (this.n >= this.cap) return;
    _o.position.set(x, y, z);
    _o.rotation.set(rx, ry, rz);
    _o.scale.set(s, sy, sz);
    _o.updateMatrix();
    this.mesh.setMatrixAt(this.n, _o.matrix);
    if (col === null) _c.setRGB(1, 1, 1);
    else if (typeof col === 'number') _c.setRGB(col, col, col);
    else if (col.isColor) _c.copy(col);
    else _c.setRGB(col[0], col[1], col[2]);
    this.mesh.setColorAt(this.n, _c);
    this.n++;
  }
  addMatrix(m, col) {
    if (this.n >= this.cap) return;
    this.mesh.setMatrixAt(this.n, m);
    if (col) this.mesh.setColorAt(this.n, col);
    else this.mesh.setColorAt(this.n, _c.setRGB(1, 1, 1));
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
