// 입력: 가상 조이스틱(터치) · 키보드
export class Input {
  constructor(el, base, knob) {
    this.x = 0;
    this.z = 0;
    this.dash = false;
    this.base = base;
    this.knob = knob;
    this.id = null;
    this.keys = new Set();
    this.enabled = false;
    const R = 56;
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.id !== null) return;
      this.id = e.pointerId;
      this.ox = e.clientX;
      this.oy = e.clientY;
      base.style.left = this.ox + 'px';
      base.style.top = this.oy + 'px';
      knob.style.transform = 'translate(-50%,-50%)';
      base.classList.add('on');
      this.jx = 0;
      this.jy = 0;
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.id) return;
      let dx = e.clientX - this.ox, dy = e.clientY - this.oy;
      const d = Math.hypot(dx, dy);
      // 손가락이 멀리 가면 조이스틱이 따라옴
      if (d > R) {
        const k = (d - R) / d;
        this.ox += dx * k;
        this.oy += dy * k;
        base.style.left = this.ox + 'px';
        base.style.top = this.oy + 'px';
        dx = e.clientX - this.ox;
        dy = e.clientY - this.oy;
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      const m = Math.min(1, Math.hypot(dx, dy) / R);
      const dd = Math.hypot(dx, dy) || 1;
      const dz = m < 0.15 ? 0 : (m - 0.15) / 0.85;
      this.jx = (dx / dd) * dz;
      this.jy = (dy / dd) * dz;
    });
    const up = (e) => {
      if (e.pointerId !== this.id) return;
      this.id = null;
      this.jx = this.jy = 0;
      base.classList.remove('on');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'ShiftLeft') this.dash = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    this.jx = 0;
    this.jy = 0;
  }
  reset() {
    this.id = null;
    this.jx = this.jy = 0;
    this.base.classList.remove('on');
    this.keys.clear();
    this.dash = false;
  }
  poll() {
    const k = this.keys;
    let kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let kz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (kx || kz) {
      const l = Math.hypot(kx, kz);
      this.x = kx / l;
      this.z = kz / l;
    } else {
      this.x = this.jx;
      this.z = this.jy;
    }
  }
}
