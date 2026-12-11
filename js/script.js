// 대본 언어 해석기
//  == 라벨            장면 시작
//  화자/표정: 대사     대화 (표정 생략 가능, 화자@외형id 로 다른 얼굴 사용)
//  그 밖의 줄          서술
//  * 선택지 {조건|잠금 사유} [효과, 효과]   선택지 (*! 는 시간 초과 시 기본값)
//  @if 조건 / @elif / @else   조건 분기 (들여쓰기 2칸)
//  @명령 인자…         그 밖의 명령
//  // 주석
export function parseScript(src, file = 'script') {
  const raw = src.split(/\r?\n/);
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i];
    if (!s.trim() || s.trim().startsWith('//')) continue;
    const ind = s.match(/^ */)[0].length;
    lines.push({ ind, text: s.trim(), no: i + 1 });
  }
  const story = { labels: {}, blocks: {}, file, errors: [] };
  let bid = 0;
  const newBlock = (label, nodes) => {
    const id = `${label}#${bid++}`;
    story.blocks[id] = nodes;
    nodes.id = id;
    return id;
  };
  let i = 0;
  while (i < lines.length) {
    const L = lines[i];
    const m = L.text.match(/^==\s*([\w.]+)\s*$/);
    if (!m) {
      story.errors.push(`${file}:${L.no} 라벨 밖의 줄: ${L.text}`);
      i++;
      continue;
    }
    const label = m[1];
    if (story.labels[label]) story.errors.push(`${file}:${L.no} 라벨 중복: ${label}`);
    i++;
    bid = 0;
    const [nodes, ni] = parseBlock(lines, i, 0, label);
    i = ni;
    story.labels[label] = newBlock(label, nodes);
    // 안쪽 블록 등록
    const reg = (ns) => {
      for (const n of ns) {
        if (n.t === 'choice') for (const o of n.opts) { o.b = newBlock(label, o.block); reg(o.block); }
        if (n.t === 'if') for (const br of n.branches) { br.b = newBlock(label, br.block); reg(br.block); }
      }
    };
    reg(nodes);
  }

  function parseBlock(lines, i, ind, label) {
    const nodes = [];
    let pendingTimed = null, pendingPrompt = null;
    while (i < lines.length) {
      const L = lines[i];
      if (L.text.startsWith('==')) break;
      if (L.ind < ind) break;
      if (L.ind > ind) {
        story.errors.push(`${file}:${L.no} 들여쓰기 오류: ${L.text}`);
        i++;
        continue;
      }
      const t = L.text;
      const at = `${file}:${L.no}`;
      if (t.startsWith('* ') || t.startsWith('*! ')) {
        const opts = [];
        while (i < lines.length && lines[i].ind === ind && (lines[i].text.startsWith('* ') || lines[i].text.startsWith('*! '))) {
          const o = parseOption(lines[i].text, `${file}:${lines[i].no}`);
          i++;
          const [blk, ni] = parseBlock(lines, i, ind + 2, label);
          o.block = blk;
          i = ni;
          opts.push(o);
        }
        nodes.push({ t: 'choice', opts, timed: pendingTimed, prompt: pendingPrompt, at });
        pendingTimed = pendingPrompt = null;
        continue;
      }
      if (t.startsWith('? ')) {
        pendingPrompt = t.slice(2).trim();
        i++;
        continue;
      }
      if (t.startsWith('@if ')) {
        const branches = [{ cond: t.slice(4).trim(), at }];
        i++;
        let [blk, ni] = parseBlock(lines, i, ind + 2, label);
        branches[0].block = blk;
        i = ni;
        while (i < lines.length && lines[i].ind === ind && (lines[i].text.startsWith('@elif ') || lines[i].text === '@else')) {
          const lt = lines[i].text;
          const br = { cond: lt === '@else' ? null : lt.slice(6).trim(), at: `${file}:${lines[i].no}` };
          i++;
          [blk, ni] = parseBlock(lines, i, ind + 2, label);
          br.block = blk;
          i = ni;
          branches.push(br);
        }
        for (const br of branches) if (br.cond) checkCond(br.cond, br.at);
        nodes.push({ t: 'if', branches, at });
        continue;
      }
      if (t.startsWith('@note')) {
        const title = t.slice(5).trim();
        i++;
        const body = [];
        while (i < lines.length && lines[i].ind > ind) {
          body.push(lines[i].text);
          i++;
        }
        nodes.push({ t: 'note', title, text: body.join('\n'), at });
        continue;
      }
      if (t.startsWith('@timed')) {
        pendingTimed = parseFloat(t.slice(6)) || 8;
        i++;
        continue;
      }
      if (t.startsWith('@')) {
        const sp = t.indexOf(' ');
        const name = sp < 0 ? t.slice(1) : t.slice(1, sp);
        const args = sp < 0 ? '' : t.slice(sp + 1).trim();
        nodes.push({ t: 'cmd', name, args, argv: args ? args.split(/\s+/) : [], at, id: at });
        i++;
        continue;
      }
      const sm = t.match(/^([가-힣A-Za-z0-9 ?]{1,12}?)(?:@([a-z_0-9]+))?(?:\/([가-힣]+))?:\s+(.+)$/);
      if (sm) {
        nodes.push({ t: 'say', who: sm[1].trim(), look: sm[2] || null, expr: sm[3] || null, text: sm[4], id: at });
      } else {
        nodes.push({ t: 'nar', text: t, id: at });
      }
      i++;
    }
    return [nodes, i];
  }

  function parseOption(t, at) {
    const def = t.startsWith('*!');
    let s = t.replace(/^\*!?\s+/, '');
    let fx = [], cond = null, lock = null;
    const fm = s.match(/\[([^\]]*)\]\s*$/);
    if (fm) {
      fx = fm[1].split(',').map((x) => x.trim()).filter(Boolean);
      s = s.slice(0, fm.index).trim();
    }
    const cm = s.match(/\{([^}]*)\}\s*$/);
    if (cm) {
      const parts = cm[1].split('|');
      cond = parts[0].trim();
      lock = parts[1] ? parts[1].trim() : null;
      // 세 번째 칸: 잠긴 선택지를 보여 줄 조건 (없으면 늘 보여 줌)
      var vis = parts[2] ? parts[2].trim() : null;
      s = s.slice(0, cm.index).trim();
      checkCond(cond, at);
      if (vis) checkCond(vis, at);
    }
    return { text: s, fx, cond, lock, vis: vis || null, def, at };
  }

  function checkCond(c, at) {
    try {
      compileCond(c);
    } catch (e) {
      story.errors.push(`${at} 조건식 오류 "${c}": ${e.message}`);
    }
  }
  return story;
}

// 여러 파일을 하나로 합침
export function mergeStories(list) {
  const out = { labels: {}, blocks: {}, errors: [] };
  for (const s of list) {
    for (const k in s.labels) {
      if (out.labels[k]) out.errors.push(`라벨 중복(파일 사이): ${k}`);
      out.labels[k] = s.labels[k];
    }
    Object.assign(out.blocks, s.blocks);
    out.errors.push(...s.errors);
  }
  return out;
}

// ───── 조건식: a >= 3 && !b || c == 'x' ─────
const condCache = new Map();
export function compileCond(src) {
  if (condCache.has(src)) return condCache.get(src);
  const toks = [];
  const re = /\s*(>=|<=|==|!=|&&|\|\||[()!<>]|-?\d+(?:\.\d+)?|'[^']*'|[A-Za-z_][\w]*)/y;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(pos))) break;
      throw new Error('알 수 없는 문자: ' + src.slice(pos));
    }
    toks.push(m[1]);
    pos = re.lastIndex;
  }
  let k = 0;
  const peek = () => toks[k], next = () => toks[k++];
  const primary = () => {
    const t = next();
    if (t === undefined) throw new Error('식이 끝남');
    if (t === '(') {
      const e = or();
      if (next() !== ')') throw new Error(') 필요');
      return e;
    }
    if (t === '!') {
      const e = primary();
      return (r) => !truthy(e(r));
    }
    if (/^-?\d/.test(t)) {
      const v = parseFloat(t);
      return () => v;
    }
    if (t[0] === "'") {
      const v = t.slice(1, -1);
      return () => v;
    }
    if (/^[A-Za-z_]/.test(t)) {
      if (t === 'true') return () => true;
      if (t === 'false') return () => false;
      return (r) => r(t);
    }
    throw new Error('예상치 못한 ' + t);
  };
  const cmp = () => {
    let a = primary();
    while (['>=', '<=', '==', '!=', '>', '<'].includes(peek())) {
      const op = next(), b = primary(), A = a;
      a = (r) => {
        const x = A(r), y = b(r);
        switch (op) {
          case '>=': return num(x) >= num(y);
          case '<=': return num(x) <= num(y);
          case '>': return num(x) > num(y);
          case '<': return num(x) < num(y);
          case '==': return x == y || (num(x) === num(y) && typeof x !== 'string' && typeof y !== 'string');
          case '!=': return !(x == y);
        }
      };
    }
    return a;
  };
  const and = () => {
    let a = cmp();
    while (peek() === '&&') {
      next();
      const b = cmp(), A = a;
      a = (r) => truthy(A(r)) && truthy(b(r));
    }
    return a;
  };
  const or = () => {
    let a = and();
    while (peek() === '||') {
      next();
      const b = and(), A = a;
      a = (r) => truthy(A(r)) || truthy(b(r));
    }
    return a;
  };
  const fn = or();
  if (k !== toks.length) throw new Error('남은 토큰: ' + toks.slice(k).join(' '));
  condCache.set(src, fn);
  return fn;
}
const num = (v) => (typeof v === 'number' ? v : v === true ? 1 : !v ? 0 : parseFloat(v) || 0);
const truthy = (v) => !!v && v !== 0 && v !== '0';
export function evalCond(src, resolve) {
  if (!src) return true;
  return truthy(compileCond(src)(resolve));
}

// 조건식에 쓰인 변수 이름들 (검증 도구용)
export function condVars(src) {
  return (src.match(/'[^']*'|[A-Za-z_]\w*/g) || []).filter((t) => t[0] !== "'" && t !== 'true' && t !== 'false');
}
