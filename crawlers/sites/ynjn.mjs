// ヤンジャン＋（集英社） https://ynjn.jp/
// robots.txt（2026-12-27 確認）：Meta の学習用クローラーだけを拒否。理由として「作品一覧を短時間に大量取得して負荷を上げるため」とある。
//   → 1日1回、雑誌ごとの連載一覧（9ページ）と読切一覧（1ページ）だけを、間をあけて開く。作品ページは初めて見つけた作品だけを1回、1日40件まで。
// 利用規約（同日確認）：巡回を名指しで禁じる条文はない。「個人的に利用する以外の目的」を禁じる包括条文がある（ジャンプ＋と同じ）。
//   → 公開の発表前に弁護士へ確認する予定（2026-12-27 ユーザー決定）。止めるときは groups.mjs から外す。
// 話の公開日はページに出ていないので取らない。内部の通信（API）は直接使わない。
const BASE = 'https://ynjn.jp';
export const site = { site_id: 'ynjn', name: 'ヤンジャン＋', url: BASE + '/', host: 'ynjn.jp', publisher: '集英社', maxPerRun: 40 };
export const idFromUrl = u => (u.match(/ynjn\.jp\/title\/(\d+)/) || [])[1] || null;
const LABELS = [1, 2, 3, 6, 12, 13, 22, 23, 25];
// 連載日（雑誌の発売日）。ほかの雑誌は分からないので空のまま
const DAYS = { 'ヤングジャンプ': '毎週木曜', 'ウルトラジャンプ': '毎月19日前後' };

const readCards = (page) => page.$$eval('a[href^="/title/"]', els => els.map(a => {
  const box = a.closest('li,article') || a.parentElement;
  const img = a.querySelector('img') || box.querySelector('img');
  return [a.getAttribute('href'), (box.querySelector('h2,h3,h4')?.innerText || a.innerText || '').split('\n')[0].trim(), img?.currentSrc || img?.src || ''];
}));

export async function listSerials(b) {
  const out = new Map();
  for (const n of LABELS) {
    let page;
    try { page = await b.visit(`${BASE}/labels/${n}`); await page.waitForSelector('a[href^="/title/"]', { timeout: 15000 }); } catch { continue; }
    const text = await page.evaluate(() => document.body.innerText);
    if (!text.includes('連載作品一覧')) continue;
    const label = (text.match(/\n([^\n]+)\n+公式サイトへ/) || [])[1] || '';
    for (const [href, title, thumb] of await readCards(page)) {
      const id = (href.match(/^\/title\/(\d+)/) || [])[1];
      if (id && title && !out.has(id)) out.set(id, { title, url: `${BASE}/title/${id}`, schedule: DAYS[label] || '', list_date: '', thumb: /^https:/.test(thumb) ? thumb : undefined });
    }
  }
  return out;
}

export async function listOneshots(b) {
  const out = new Map();
  try {
    const page = await b.visit(`${BASE}/titles/free?d=3&sort=new`);
    await page.waitForSelector('a[href^="/title/"]', { timeout: 15000 });
    if (!/読切/.test(await page.evaluate(() => document.body.innerText.slice(0, 600)))) return out;
    for (const [href, title, thumb] of await readCards(page)) {
      const id = (href.match(/^\/title\/(\d+)/) || [])[1];
      if (id && title && !out.has(id)) out.set(id, { title, url: `${BASE}/title/${id}`, listOnly: true, thumb: /^https:/.test(thumb) ? thumb : undefined });
    }
  } catch { /* 一覧が開けないときは、連載だけにする */ }
  return out;
}

// 作品ページ：作者名だけを読む（「LINEで送る」の下に、作品名・作者名の順で出ている）
export async function readTitle(b, url) {
  const page = await b.visit(url);
  await page.waitForFunction(() => document.body.innerText.includes('LINEで送る'), null, { timeout: 15000 });
  const lines = (await page.evaluate(() => document.body.innerText)).split('LINEで送る')[1].split('\n').map(s => s.trim()).filter(Boolean);
  return { title: lines[0], authors: (lines[1] || '').split(/[/／,、]/).map(s => s.trim()).filter(s => s && s.length < 30).slice(0, 4), chapters: [], volumes: [], total: null, schedule: '', next_update: null, generic: true };
}
