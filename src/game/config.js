// 調整パラメーター。ゲームの数値はこのファイルだけ触れば変えられる。
// 【名前】＝意味。単位のないものは倍率。座標は論理画面 360×640 の px。
// ボット（tools/bot.mjs）は CFG を上書きして回せる: node tools/bot.mjs --set quota.a=60

export const CFG = {
  dayLen: 75,                 //【1日の長さ】秒
  // 【ノルマ】a + b×(日-1) + c×(日-1)×(日-2) に wave を掛ける。元ゲーム「改」の新ノルマ: 63→125→226→233→338…
  quota: { a: 70, b: 55, c: 4 },
  wave: [1.2, 0.9, 1],        //【日ごとの波】日÷3の余り 0=おまつり(山) 1=ゆったり(平地) 2=ふつう
  quotaMin: 10,
  retryCut: 0.15,             //【やり直しでノルマをおまけする割合】
  retryMax: 0.45,             //【おまけの上限】
  festCust: 0.6,              //【おまつりの来客間隔】倍率
  festBonus: [20, 5],         //【おまつりクリアボーナス】a + b×日 コイン

  // ---- パズル ----
  puzzle: {
    cols: 7, rows: 4,         //【盤面】拡張で 8列→9列→5行
    maxCols: 9,
    typesEarly: 4,            //【DAY1〜2のフルーツ種類】
    typesFrom: 4,             //【5種になる日】元ゲームは3日目。おまつり＋霜と重なって山が急だったので4日目（ゆったり）へ（要判断）
    bigMatch: 5,              //【まとめ消しの個数】これ以上で全解凍＋1こおまけ
    frozenFrom: 2,            //【凍ったピースが出る日】
    frozenRate: [0.03, 0.04, 0.2], //【凍ったピースの出現率】a + b×(日-1)、上限c
    nextDayFreeze: 4,         //【翌日に凍らせる数】min(これ, 日)
    hint: [6, 4, 2.5, 1],     //【ヒントの待ち時間】ヒントルーペLv0〜3
    hintFrozenMul: 2,         //【凍結だけのときのヒント待ち】倍率（6秒→12秒）
    pickGap: 4,               //【オートピッカーの間隔】秒（Lvごとに速く）
  },
  frost: [11, 1, 4],          //【霜がひろがる間隔】2日目a秒、1日ごとにb秒短く、下限c秒
  frostMax: 0.5,              //【霜がひろがる上限】盤面に占める割合

  // ---- 工場 ----
  factory: {
    gravity: 900,
    beltSpeed: 55,            //【ベルトの速さ】px/秒
    hard: 0.15,               //【1日ごとのかたさ上昇】
    hpWhole: 6,               //【フルーツのHP】まるごと。かけらは 6×割合^1.6
    hpFrozen: 8,              //【凍ったフルーツのHP】
    minFrac: 1 / 13,          //【これより細かくは切れない】
    bladeRpm: 7,              //【ミキサーの回転】rad/秒
    bladeCd: 0.2,             //【同じフルーツを刃が叩く間隔】秒
    floorSlope: 900,          //【瓶の底のかたむき】刃のほうへ寄せる力 px/秒²
    maxBodies: 64,            //【工場に入るフルーツの上限】これを超えるとパズルが止まる
    iceMax: 40,               //【工場の氷の上限】超えると古いものから溶ける
    slotsA: 3, slotsB: 2,     //【カッター取り付け位置】ベルトA/B
    maxSlotsA: 5, maxSlotsB: 3,
    startCutters: [null, null, null, 2, null], //【最初のカッター】2=2つ切り
  },
  stop: { cut: 0.07, ice: 0.1, blade: 0.045, player: 0.06 }, //【ヒットストップ】秒

  // ---- ゼリー受け（タンク） ----
  tank: {
    cap: 14,                  //【容量】フルーツ何個ぶんのゼリーで「いっぱい」か（氷は数えない）
    capPerPart: 6,            //【大型ゼリー受け1つで増える容量】
    gravity: 520,
    damp: 2.2,                //【ゼリーの減衰】大きいほど早く止まる
    radius: 12.5,             //【ゼリーの大きさ】フルーツ1個ぶんの半径 px
    iceMax: 40,               //【氷ゼリーの上限】超えると古いものから溶ける
    spawnVy: 140,             //【落ちてくる速さ】px/秒
    makeNeeded: true,         //【満杯でも欲しい味は作れる】ゼリー受けが満杯でも、客が欲しいのに受け・工場・落下中のどこにも足りない味だけはマッチできる（足りた分で止まる）。false=元のとおり全部止める（詰み防止・要判断13）
  },

  // ---- お客さんと吸引コップ ----
  cup: {
    size: 2,                  //【コップ1杯】フルーツ何個ぶん
    range: 140,               //【吸引の届く距離】px
    pull: 1500,               //【吸引の強さ】px/秒²（距離0のとき）
    catch: 22,                //【吸い込み口の大きさ】px（ゼリー半径に足す）。ストローの先がゼリーの中まで届くイメージ
    rate: 2.6,                //【吸い込む速さ】フルーツ何個ぶん/秒
    iceMul: 0.55,             //【氷ゼリーの引かれやすさ】倍率
    iceAccept: 0.45,          //【コップが氷を受け入れる上限】コップに対する割合
    repel: 260,               //【違う味を吸い込み口からどかす力】px/秒²（詰まり防止の弱い演出）
    slip: 0.15,               //【吸われているゼリーのすり抜けやすさ】ほかのゼリーとの押し合いの強さ。1=すり抜けない
    boostDur: 1.4,            //【客タップのブースト時間】秒
    boostPull: 1.8, boostRange: 1.35, boostRate: 1.5, //【ブースト倍率】強さ/距離/速さ
    pumpStep: 0.3,            //【吸引強化パーツ1つあたり】全客の強さ・距離・速さ +割合
  },
  cust: {
    seats: 3, maxSeats: 5,
    firstCd: [0.6, 2.2, 4],   //【開店直後の来店】秒
    gap: [0.8, 2],            //【来客間隔】秒（乱数の幅）÷(1+0.08×日)
    inT: 0.4, serveT: 0.8, leaveT: 0.5, //【来店・受け取り・退店の時間】秒（この間その席はふさがる）
    gapDay: 0.08,
    patience: 26,             //【待ち時間】秒。日ごとに1秒短く（最大8秒）
    patienceDayMax: 8,
    twoFrom: 4, twoRate: 0.3, //【2つの味のどちらでもよい客】出る日と確率
    wantBias: 0.35,           //【タンクにある味を欲しがる確率】0=完全ランダム（要判断: 報告参照）
    wantBiasFull: 0.85,       //【ゼリー受けがいっぱいに近いときの確率】5割→9割で wantBias からこれへ。詰み防止
    partialPay: 0,            //【途中で帰った客が払う割合】0=払わない（要判断）
  },
  price: {
    base: 6,                  //【1杯の基礎価格】ボット検証で決定（元ゲームの好物100%相当は12。自動販売で杯数が多いので半分）
    dayGrow: 0.1,             //【1日ごとの値上がり】
    ice: 1.5,                 //【氷ぴったり(2〜4割)ボーナス】
    iceNear: 1.2,             //【氷ほどよく(0.8〜5割)】
    iceOver: 0.8,             //【氷おおすぎ(5割超)】
    comboWin: 3.2, comboStep: 0.1, comboMax: 0.5, //【れんぞく販売】
  },
  gacha: { cost: 40, step: 15, sell: 15 },  //【パーツガチャ】最初の値段、1回ごとの値上がり、カッター売却
  // 【まねきねこ】元ゲーム「改」と同じ。一定のリズムでタップすると来客が速くなる
  //  間隔 gapMin〜gapMax 秒のタップが、前回の間隔の ±tol 以内でつづくと combo+1。combo が minCombo 以上なら
  //  1回ごとに来客速度 +step（上限 max）。lapse 秒タップがないと combo が切れ、毎秒 decay ずつ戻る
  neko: { gapMin: 0.18, gapMax: 1.1, tol: 0.22, minCombo: 3, step: 0.03, max: 0.35, lapse: 1.6, decay: 0.12 },
  stock: { ice: 0.3 },        //【ゼリーカップ】氷ゼリーをコップの何割まで一緒にすくうか（0.3＝氷ぴったりボーナス）
  // 【店ランク】通算の販売杯数。元ゲームは 0/12/30/60/110/180 杯。本作は1日の杯数が多い（20〜60杯）ので約3倍
  ranks: [[0, 'はじめての屋台'], [30, '路地裏の人気屋台'], [90, '商店街の名物店'], [180, '行列のできる店'], [330, 'となり町まで評判の店'], [540, '伝説のゼリー工場']],
};

export const W = 360, H = 640;

export const FRUITS = [
  { id: 'strawberry', name: 'いちご', color: '#ff4d6d', jelly: [255, 92, 122] },
  { id: 'orange', name: 'オレンジ', color: '#ff9f1c', jelly: [255, 170, 46] },
  { id: 'melon', name: 'メロン', color: '#9bd66b', jelly: [176, 226, 96] },
  { id: 'blueberry', name: 'ブルーベリー', color: '#6c5ce7', jelly: [124, 92, 232] },
  { id: 'lemon', name: 'レモン', color: '#ffe14d', jelly: [255, 232, 102] },
];

// パーツ。impl:false のものはまだ実装していないのでガチャ・ごほうびに出さない
export const PARTS = [
  { id: 'cut2', name: 'カッター', rar: 'N', w: 26, desc: 'ベルトの上でフルーツを2つに切る', cut: 2, cat: 'cut' },
  { id: 'cut3', name: 'トリプルカッター', rar: 'R', w: 13, desc: 'フルーツを3つに切る', cut: 3, cat: 'cut' },
  { id: 'cut4', name: 'ダイサー', rar: 'SR', w: 6, desc: 'フルーツを4つに切る', cut: 4, cat: 'cut' },
  { id: 'rail', name: '増設レール', rar: 'R', w: 9, desc: 'カッターを取り付けられる場所が1つふえる', max: 3, cat: 'cut' },
  { id: 'belt', name: '高速ベルト', rar: 'N', w: 16, desc: 'ベルトコンベアーの速さ +30%', max: 5, cat: 'mix' },
  { id: 'power', name: 'パワーブレード', rar: 'N', w: 16, desc: 'ミキサーの刃の威力 +40%', max: 6, cat: 'mix' },
  { id: 'rpm', name: 'ターボモーター', rar: 'R', w: 10, desc: 'ミキサーの回転 +25%', max: 4, cat: 'mix' },
  { id: 'arms', name: 'ツインブレード', rar: 'SR', w: 4, desc: 'ミキサーの刃が1本ふえる', max: 2, cat: 'mix' },
  { id: 'tank', name: '大型ゼリー受け', rar: 'N', w: 11, desc: 'ゼリー受けの容量 +3杯ぶん', max: 4, cat: 'mix' },
  { id: 'sign', name: 'ネオン看板', rar: 'R', w: 8, desc: 'ゼリーの値段 +15%', max: 5, cat: 'shop' },
  { id: 'bench', name: 'まちあいベンチ', rar: 'N', w: 8, desc: 'お客さんが長く待ってくれる', max: 4, cat: 'shop' },
  { id: 'glass', name: 'アイスグラス', rar: 'R', w: 6, desc: '氷ぴったりボーナスが強くなる', max: 3, cat: 'shop' },
  { id: 'bell', name: '呼び込みベル', rar: 'N', w: 11, desc: 'お客さんが来る間隔 -25%', max: 4, cat: 'shop' },
  { id: 'seat', name: '増席カウンター', rar: 'R', w: 7, desc: 'お客さんの席が1つふえる', max: 2, cat: 'shop' },
  { id: 'pump', name: '吸引ポンプ', rar: 'SR', w: 5, desc: '全員のコップの吸引が強く・遠くまで・速くなる', max: 3, cat: 'shop' },
  { id: 'stock', name: 'ゼリーカップ', rar: 'R', w: 9, desc: 'ゼリー受けでいちばん多い味を1杯分ストックして、合うお客さんに渡せる', max: 3, cat: 'shop' },
  { id: 'wide', name: '盤面拡張', rar: 'R', w: 8, desc: 'パズルの盤面がひろがる（列→列→行）', max: 3, cat: 'pz' },
  { id: 'hold', name: 'ホールド枠', rar: 'R', w: 8, desc: '盤面のピースを1つ抜き取ってしまえる。しまったピースは盤面のピースと入れかえて戻せる', max: 3, cat: 'pz' },
  { id: 'hint', name: 'ヒントルーペ', rar: 'N', w: 9, desc: 'ヒントが光るまでの待ち時間が短くなる（6秒→4秒→2.5秒→1秒）', max: 3, cat: 'pz' },
  { id: 'pick', name: 'オートピッカー', rar: 'SR', w: 5, desc: 'おすすめのマッチを自動でタップ。重ねると速くなる', max: 3, cat: 'pz' },
  { id: 'syn', name: 'シリーズ磁石', rar: 'R', w: 7, desc: '持っているパーツと同じ系統がガチャやごほうびで出やすくなる', max: 3, cat: 'etc' },
];
export const CATN = { cut: 'カット系', mix: 'ミキサー系', shop: 'お店系', pz: 'パズル系' };
