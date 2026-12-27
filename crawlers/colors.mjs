// 作品ごとの「メイン色」と「差し色」を、作品の画像（サイトの一覧に出ている作品画像）から取り出す。
// 画像は色を数えるためだけに1回読み、保存しない。結果は作品ごとに colors: [メイン色, 差し色] として巡回の結果に書く。
// 画像が変わったとき（URLが変わったとき）だけ取り直す。1回の巡回で取るのは limit 件まで（残りは次回）。
import { paletteOf } from './palette.mjs';
import { USER_AGENT, sleep } from './lib.mjs';

const GAP_MS = Number(process.env.IMAGE_GAP_MS || 1500);
const keyOf = u => u.replace(/[?#].*$/, '');

export async function colorize(state, limit = 400) {
  const wait = Object.values(state.titles).filter(t => t.thumb && t.colors_from !== keyOf(t.thumb));
  // 連載と新しい読切を先に。前からある読切は数が多いので、1サイト1回40件ずつ少しずつ取る
  const todo = [...wait.filter(t => !t.list_only || t.kind === '連載'), ...wait.filter(t => t.list_only && t.kind !== '連載').slice(0, 40)].slice(0, limit);
  let ok = 0, bad = 0;
  const deadline = Number(process.env.CRAWL_DEADLINE || 0) * 1000;
  for (const t of todo) {
    if (deadline > 0 && Date.now() > deadline) break; // 時間の上限（run.mjs と同じ）
    try {
      const res = await fetch(t.thumb, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      t.colors = await paletteOf(Buffer.from(await res.arrayBuffer()));
      t.colors_from = keyOf(t.thumb);
      delete t.colors_error;
      ok++;
    } catch (e) {
      t.colors_error = String(e.message || e).slice(0, 120);
      bad++;
    }
    await sleep(GAP_MS);
  }
  const left = Object.values(state.titles).filter(t => t.thumb && t.colors_from !== keyOf(t.thumb)).length;
  console.log(`色：${ok}件取り出し・失敗 ${bad}件・残り ${left}件`);
  return { ok, bad, left };
}
