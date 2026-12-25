// pixivコミック（ピクシブ）の掲載誌の共通部品。 https://comic.pixiv.net/magazines/<番号>
// 確認（2026-12-25）：robots.txt は /images/page/ 以外を許可。pixivの開発者向けの決まりに
//   「クローラーなどのプログラムを使って作品を収集する行為」の禁止と「違反しない場合でも停止を求めることがある」がある。
//   漫画そのもの（画像）は集めず、作品名・話の番号・題名・日付・公式リンクだけを読む。停止を求められたらすぐ外す（ユーザー了承済み 2026-12-25）。
// 画面は開いた後に組み立てられるため、ブラウザで開いて読む。内部APIは直接呼ばない。画像は読み込まない。
const BASE = 'https://comic.pixiv.net';

export function makePixiv(magazineId, site) {
  const idFromUrl = (url) => (url.match(/comic\.pixiv\.net\/works\/(\d+)/) || [])[1] || null;

  async function listSerials(b) {
    const page = await b.visit(`${BASE}/magazines/${magazineId}`);
    // 下までスクロールすると続きが読み込まれる。数が増えなくなるまで（最大40回）
    let prev = -1;
    for (let i = 0; i < 40; i++) {
      const n = await page.locator('a[href^="/works/"]').count();
      if (n === prev) break;
      prev = n;
      await page.mouse.wheel(0, 20000);
      await page.waitForTimeout(1500);
    }
    const rows = await page.$$eval('a[href^="/works/"]', els => els.map(e => [e.getAttribute('href'), e.innerText.split('\n').map(s => s.trim()).filter(Boolean), e.querySelector('img')?.getAttribute('src') || '']));
    const out = new Map();
    const today = new Date(Date.now() + 9 * 3600e3);
    for (const [href, lines, thumb] of rows) {
      const id = (href.match(/^\/works\/(\d+)/) || [])[1];
      if (!id || out.has(id)) continue;
      const title = lines.find(l => !/^(無料増量中|\d+話無料|本日UP|\d+日前UP|新連載|完結|NEW)$/.test(l));
      if (!title) continue;
      const up = lines.find(l => /^(本日UP|\d+日前UP)$/.test(l));
      let list_date;
      if (up) { const d = new Date(today); d.setUTCDate(d.getUTCDate() - (up === '本日UP' ? 0 : Number(up.match(/\d+/)[0]))); list_date = d.toISOString().slice(0, 10); }
      out.set(id, { title, url: `${BASE}/works/${id}`, list_date, thumb: /^https:/.test(thumb) ? thumb : undefined });
    }
    return out;
  }

  async function readTitle(b, url) {
    const page = await b.visit(url);
    // 話が多い作品は「もっと見る」で続きが出る（最大30回）
    for (let i = 0; i < 30; i++) {
      const more = page.getByText(/^(もっと見る|さらに表示)$/).first();
      if (!(await more.isVisible().catch(() => false))) break;
      await more.click().catch(() => {});
      await page.waitForTimeout(1200);
    }
    const rows = await page.$$eval('a[href^="/viewer/stories/"]', els => els.map(e => [e.getAttribute('href'), e.innerText.split('\n').map(s => s.trim()).filter(Boolean)]));
    const seen = new Set(), chapters = [];
    for (const [href, lines] of rows) {
      const cid = (href.match(/stories\/(\d+)/) || [])[1];
      const dl = lines.find(l => /^更新日[:：]/.test(l));
      if (!cid || seen.has(cid) || !dl) continue; // 「最初から読む」などは飛ばす
      seen.add(cid);
      const m = dl.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
      const rest = lines.filter(l => l !== dl && !/^(本日UP|\d+日前UP|無料|先読み|NEW)$/.test(l));
      chapters.push({ cid, label: rest[0] || '', subtitle: rest[1] || '', date: m ? `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}` : null, badge: null });
    }
    chapters.sort((a, b) => (a.date || '').localeCompare(b.date || '') || Number(a.cid) - Number(b.cid));
    // 作者は作品名のすぐ下の行（作品紹介の文章は保存しない）
    const authors = await page.evaluate(() => {
      const t = document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean);
      const h = document.querySelector('h1')?.innerText.trim();
      const i = h ? t.indexOf(h) : -1;
      const line = i >= 0 ? t[i + 1] : '';
      return line && line.length < 60 && !/最初から読む|フォロー/.test(line) ? line.split(/[/／,、]/).map(s => s.trim()).filter(Boolean) : [];
    });
    return { title: '', authors, total: null, schedule: '', next_update: null, chapters, volumes: [] };
  }

  return { site: { ...site, minList: 1 }, idFromUrl, listSerials, readTitle };
}
