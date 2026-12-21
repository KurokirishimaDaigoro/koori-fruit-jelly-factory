// 種つき乱数。ボット検証で同じ展開を再現できるよう、ゲーム内の乱数はすべてここを通す。
export function makeRng(seed = 1) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: n => Math.floor(next() * n),
    pick: arr => arr[Math.floor(next() * arr.length)],
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
