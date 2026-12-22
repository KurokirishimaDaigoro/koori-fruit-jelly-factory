// 論理画面 360×640 上の配置。当たり判定もこの座標で行う（描画側は拡大縮小するだけ）。
// 上=パズル 0..200 / 中=工場 200..440 / 下=お店 440..640（ゼリー受け＋客の列）
import { W, H, CFG } from './config.js';
import { clamp } from './rng.js';

export function computeLayout(G) {
  const L = { W, H };
  L.pH = 200;
  L.fy = L.pH; L.fH = 240; L.fBot = L.fy + L.fH;
  L.sy = L.fBot; L.sH = H - L.sy;

  L.cols = G.cols; L.rows = G.rows;
  L.cell = Math.floor(Math.min((W - 14) / L.cols, (L.pH - 14) / L.rows));
  L.gx = (W - L.cell * L.cols) / 2; L.gy = (L.pH - L.cell * L.rows) / 2;

  // 工場（元ゲームと同じ組み方）: ベルトA 左→右 → ベルトB 右→左 → ミキサーの瓶（左）
  L.R = clamp(W / 25, 11, 16);
  L.jarL = 10; L.jarR = Math.round(W * 0.58);
  L.beltAy = L.fy + L.fH * 0.21; L.A0 = 10; L.A1 = W - 62;
  L.beltBy = L.fy + L.fH * 0.48; L.B0 = L.jarR - 26; L.B1 = W - 8;
  L.bot = L.fBot - 8;
  const la = L.A1 - L.A0, lb = L.B1 - L.B0;
  const nA = G.nA, nB = G.nB;
  L.slots = [];
  for (let k = 0; k < nA; k++) L.slots.push({ b: 'A', x: L.A0 + la * (0.3 + 0.56 * k / (nA - 1)), y: L.beltAy });
  for (let k = 0; k < nB; k++) L.slots.push({ b: 'B', x: L.B0 + lb * (nB === 2 ? 0.56 - 0.32 * k : 0.7 - 0.5 * k / (nB - 1)), y: L.beltBy });
  L.rects = [
    { x: L.A0, y: L.beltAy, w: la, h: 8, v: 1 },
    { x: L.B0, y: L.beltBy, w: lb, h: 8, v: -1 },
    { x: L.jarR, y: L.beltBy + 3, w: W - L.jarR, h: L.bot - L.beltBy },
  ];
  L.bx = (L.jarL + L.jarR) / 2; L.by = L.bot - 15;
  L.bl = (L.jarR - L.jarL) * 0.34;

  // ゼリー受け: 瓶の底から落ちたゼリーがここに溜まる。底に各席の吸い込み口
  L.tx0 = 8; L.tx1 = W - 8; L.ty0 = L.sy + 4; L.ty1 = L.sy + 108;
  // 客の列
  L.cy = L.ty1 + 8; // 客エリア上端
  // 行列の受け皿（マスつき・折り返し）。工場の右下、ベルトBの下の壁（物理では入れない場所）に置く。
  // 先頭（k=0）はいちばん下の列の左はし＝お店にいちばん近い所。下の列から右→左→右…とへび型に埋まり、上へ列が増える
  L.tray = { x0: L.jarR + 6, x1: W - 6, y0: L.beltBy + 12, y1: L.bot - 2, head: 13 }; // head: 上の見出し（行列 n/cap）の高さ
  L.qSlot = (k, cap) => {
    const T = L.tray, per = CFG.queue.perRow, rows = Math.max(1, Math.ceil(cap / per));
    const r = Math.floor(k / per), i = k % per, col = r % 2 ? per - 1 - i : i;
    const sx = (T.x1 - T.x0) / per, sy = (T.y1 - T.y0 - T.head) / rows;
    return { x: T.x0 + sx * (col + 0.5), y: T.y1 - sy * (r + 0.5), s: Math.min(sx, sy), rows };
  };
  const n = G.seats;
  L.seatSp = Math.min(0.32, 0.95 / n);
  L.seatX = i => W * (0.5 + (i - (n - 1) / 2) * L.seatSp);
  // 吸い込み口: 器の形（CFG.tank.bowl.on）ではボウルの底に並ぶ（ボウルの底→横長の管→各席のストロー）。前の箱では各席の真上
  const BW = CFG.tank.bowl, sp = Math.min(34, (BW.bottom - 30) / Math.max(1, n - 1));
  L.nozzle = BW.on ? i => ({ x: W / 2 + (i - (n - 1) / 2) * sp, y: L.ty1 }) : i => ({ x: L.seatX(i), y: L.ty1 });
  // まねきねこ（お店の右下すみ）。タップ判定もこの範囲
  L.neko = { x: W - 16, y: H - 22, hit: { x0: W - 32, y0: H - 46, x1: W, y1: H } };
  return L;
}
