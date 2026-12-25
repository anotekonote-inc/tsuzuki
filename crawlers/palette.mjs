// 画像から「メイン色」と「差し色」の2色を取り出す（スポイトの代わり）。
// 画像は保存しない。小さく縮めて色だけを数え、色コード（#RRGGBB）を2つ返す。
//   メイン色：画像の中でいちばん面積の大きい色のまとまり。ただし白・黒・灰色の背景が大半でも、
//             色みのあるまとまりが十分（18%以上）あれば、そちらを優先する（表紙の白地や枠を避けるため）。
//   差し色　：メイン色と見た目がはっきり違う（色の差20以上）まとまりのうち、「面積×鮮やかさ」が最大のもの。
import sharp from 'sharp';

const toLab = ([r, g, b]) => {
  const f = c => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const [R, G, B] = [f(r), f(g), f(b)];
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const g3 = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  [x, y, z] = [g3(x), g3(y), g3(z)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

export async function paletteOf(buf) {
  const { data, info } = await sharp(buf).flatten({ background: '#ffffff' }).resize(48, 68, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < data.length; i += info.channels) px.push([data[i], data[i + 1], data[i + 2]]);
  const lab = px.map(toLab);
  // k-means（6色）。初期値は明るさ順に均等に選ぶ
  const K = 8;
  const order = lab.map((l, i) => i).sort((a, b) => lab[a][0] - lab[b][0]);
  let cent = Array.from({ length: K }, (_, k) => lab[order[Math.floor((k + 0.5) * order.length / K)]].slice());
  let assign = new Array(lab.length).fill(0);
  for (let it = 0; it < 12; it++) {
    assign = lab.map(p => { let best = 0, bd = Infinity; cent.forEach((c, k) => { const d = dist(p, c); if (d < bd) { bd = d; best = k; } }); return best; });
    cent = cent.map((c, k) => {
      const m = lab.filter((_, i) => assign[i] === k);
      return m.length ? [0, 1, 2].map(j => m.reduce((s, p) => s + p[j], 0) / m.length) : c;
    });
  }
  const groups = cent.map((c, k) => {
    const idx = assign.map((a, i) => (a === k ? i : -1)).filter(i => i >= 0);
    // まとまりの平均だと色が濁るので、まとまりの中で「いちばん多い実際の色」（色を32段階に丸めて数える）を代表にする
    const bins = new Map();
    for (const i of idx) { const key = px[i].map(v => v >> 3).join(','); const e = bins.get(key) || [0, 0, 0, 0]; e[0]++; e[1] += px[i][0]; e[2] += px[i][1]; e[3] += px[i][2]; bins.set(key, e); }
    const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0] || [1, 0, 0, 0];
    const rgb = [top[1] / top[0], top[2] / top[0], top[3] / top[0]];
    return { lab: c, rgb, share: idx.length / px.length, chroma: Math.hypot(c[1], c[2]) };
  }).filter(g => g.share > 0.02).sort((a, b) => b.share - a.share);
  // メイン色：面積だけでなく、色みの強さも少し重く見る（肌や地の色より、その作品らしい色を選びやすくする）
  const score = g => g.share * (0.35 + Math.min(g.chroma, 60) / 50);
  const main = [...groups].sort((a, b) => score(b) - score(a))[0];
  // 差し色：メイン色と見た目がはっきり違うまとまりのうち、鮮やかさを重く見て選ぶ（小さすぎるまとまりは除く）
  const rest = groups.filter(g => g !== main && g.share >= 0.03 && dist(g.lab, main.lab) > 25);
  const accent = rest.sort((a, b) => Math.sqrt(b.share) * (b.chroma + 6) - Math.sqrt(a.share) * (a.chroma + 6))[0] || groups.find(g => g !== main) || main;
  return [hex(main.rgb), hex(accent.rgb)];
}
