// 키보드 상태 + 한 번 눌림 이벤트 전달
export class Input {
  constructor(onPress) {
    this.keys = new Set();
    this.ctrl = false;
    this.onPress = onPress;
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Control') this.ctrl = true;
      // 음량 막대 같은 입력칸에서는 방향키를 그 칸이 쓰게 둠
      if (e.target && e.target.tagName === 'INPUT') return;
      if (!e.repeat) {
        if (this.onPress(e)) e.preventDefault();
      } else if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Control') this.ctrl = false;
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.ctrl = false;
    });
  }
  down(...ks) {
    return ks.some((k) => this.keys.has(k.toLowerCase()));
  }
}
