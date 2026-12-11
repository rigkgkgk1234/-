// 도트 아이콘 — 픽셀 글꼴에 없거나 기기에 따라 컬러 이모지로 바뀌는 기호(🔒 ✦ ✕ ♥ ♪)를 대신하는 작은 그림
// 글자 크기에 맞춘 정수 배율(--ipx)로 키워서 픽셀이 고르게 보이게 함
import { makeCanvas } from './util.js';

const PAL = {
  k: '#1a1420', // 어두운 구멍
  s: '#a8a0b4', // 쇠고리
  S: '#6a6474', // 쇠고리 그늘
  g: '#e0a048', // 금빛 몸통
  y: '#ffd890', // 금빛 밝은 면
  d: '#9a6430', // 금빛 그늘
  a: '#f0b860', // 호박빛
  w: '#fff2d6', // 흰빛
  m: '#9a92a0', // 흐린 회색
  r: '#e0685a', // 붉은빛
  R: '#a83a3a', // 붉은 그늘
};

// 한 글자 = 한 픽셀, '.' = 빈칸
const ICONS = {
  lock: [
    '..sss..',
    '.s...S.',
    '.s...S.',
    'ggggggg',
    'gyyyyyg',
    'gggkggg',
    'gggkggg',
    'ddddddd',
  ],
  spark: [
    '...a...',
    '...a...',
    '..aya..',
    'aaywyaa',
    '..aya..',
    '...a...',
    '...a...',
  ],
  close: [
    'mm...mm',
    'mmm.mmm',
    '.mmmmm.',
    '..mmm..',
    '.mmmmm.',
    'mmm.mmm',
    'mm...mm',
  ],
  heart: [
    '.rr.rr.',
    'rwrrrrr',
    'rrrrrrR',
    '.rrrrR.',
    '..rrR..',
    '...R...',
  ],
  note: [
    '..kk..',
    '..k.k.',
    '..k..k',
    '..k...',
    'kkk...',
    'kkk...',
  ],
};

const cache = {};
export function iconCanvas(name) {
  if (cache[name]) return cache[name];
  const rows = ICONS[name];
  if (!rows) return null;
  const [c, g] = makeCanvas(rows[0].length, rows.length);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!PAL[ch]) return;
      g.fillStyle = PAL[ch];
      g.fillRect(x, y, 1, 1);
    })
  );
  return (cache[name] = c);
}

// 글 속에 넣는 아이콘
export function iconHTML(name, label = '') {
  const rows = ICONS[name];
  if (!rows) return '';
  return `<i class="pxi pxi-${name}" style="--iw:${rows[0].length};--ih:${rows.length}"${label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"'}></i>`;
}

// 대본 · 문구 속 {i:이름} 표시를 아이콘으로 (이미 HTML 이스케이프한 글에 씀)
export function iconTokens(html) {
  return html.replace(/\{i:(\w+)\}/g, (m, n) => (ICONS[n] ? iconHTML(n) : m));
}

// 아이콘 그림을 CSS 로 등록 (한 번만)
export function installIcons() {
  if (document.getElementById('pxi-style')) return;
  const css = Object.keys(ICONS)
    .map((n) => `.pxi-${n}{background-image:url(${iconCanvas(n).toDataURL()})}`)
    .join('\n');
  const st = document.createElement('style');
  st.id = 'pxi-style';
  st.textContent = css;
  document.head.append(st);
}
