// 週刊コロコロコミック（小学館） https://www.corocoro.jp/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
import { makeListSite, pick, names } from '../list-site.mjs';
import { decodeHtml } from '../lib.mjs';
const m = makeListSite({
  site: { site_id: 'corocoro', name: '週刊コロコロコミック', url: 'https://www.corocoro.jp/', host: 'www.corocoro.jp', publisher: '小学館', browser: true },
  link: /^\/title\/(\d+)$/, url: id => `https://www.corocoro.jp/title/${id}`,
  pages: ['https://www.corocoro.jp/rensai'], tabs: true,
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+?) の作品サムネイル"/), author: () => '' },
  // ページの題名は「作品名 作者名 | 週刊コロコロコミック」。作品名の部分は一覧と同じなので、残りが作者
  read: (h, t) => { const s = pick(h, /<title>([\s\S]*?)<\/title>/).split(' | ')[0]; return t && s.startsWith(t) ? s.slice(t.length).trim() : ''; },
});
export const { site, idFromUrl, listSerials, listFinished, readTitle } = m;

// 新人賞「コロコロ次世代マンガGP」の受賞作。1つの作品ページに、受賞作が1話ずつ並んでいる（2026-12-30に確認：robots.txt なし）
// 話の名前「曽山一寿賞 入選「作品名」 作者名」から、作品名と作者を取る。作品ごとのURLはないので、受賞作のページのURLを使う
const AWARD = 'https://www.corocoro.jp/title/951';
export function awardCards(html) {
  const out = new Map();
  for (const m of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)) {
    const img = m[1].match(/alt="([^"]*?)\s*の話サムネイル"[^>]*?\ssrc="([^"]*\/chapter\/(\d+)\.[^"]*)"/);
    const t = img && decodeHtml(img[1]).match(/^([^「]*)「(.+)」\s*(.*)$/);
    if (!t) continue;
    const d = decodeHtml(m[1].replace(/></g, '> <')).match(/(20\d{2})\/(\d{2})\/(\d{2})/);
    out.set(`gp-${img[3]}`, { title: t[2].trim(), url: AWARD, author: names(t[3]).join('、'), thumb: decodeHtml(img[2]), published: d ? d[0] : undefined, listOnly: true, award: true });
  }
  return out;
}
export async function listOneshots(b) {
  const out = await m.listOneshots(b);
  try {
    const page = await b.visit(AWARD);
    await page.waitForTimeout(3000);
    // まんなかの話は、最初は畳まれている
    const more = page.getByText('途中話を表示する', { exact: true }).first();
    if (await more.count()) { await more.click(); await page.waitForTimeout(3000); }
    const got = awardCards(await page.content());
    console.log(`  新人賞のページ：${got.size}件${got.size ? '' : '（画面の作りが変わった可能性があります）'}`);
    for (const [id, v] of got) out.set(id, v);
  } catch (e) { console.log(`  新人賞のページを読めませんでした：${e.message}`); }
  return out;
}
