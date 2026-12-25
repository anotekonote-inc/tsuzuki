// マンガワン（小学館） https://manga-one.com/
// 規約：robots.txt なし。利用規約に巡回を名指しで禁じる条文はないが、包括条文（第6条1項(8)(14)(15)）があるため、
//       間をあけ、事実だけを取る。内部API（/api/client）を直接呼ぶのは規約の禁止事項（第6条1項(6)）に触れうるので使わない。
// 取るもの：連載一覧（作品名・最新話の更新日）、作品ページ（作者・更新曜日・話の番号・サブタイトル・日付・先読か）、
//           単行本（巻と発売日）、読切一覧。
export const site = {
  site_id: 'manga-one',
  name: 'マンガワン',
  url: 'https://manga-one.com/',
  host: 'manga-one.com',
  publisher: '小学館',
};

const BASE = 'https://manga-one.com';

// URLから作品IDを取り出す（https://manga-one.com/manga/2275/chapter/361366 → 2275）
export const idFromUrl = (url) => (url.match(/manga-one\.com\/manga\/(\d+)/) || [])[1] || null;

// 連載一覧：作品ID → { title, url, list_date }（list_date は「12/21」のような最新話の日付。変わったら詳しく見に行く）
export async function listSerials(b) {
  const page = await b.visit(`${BASE}/titles/rensai`);
  const rows = await page.$$eval('a[href*="/manga/"]', els => els.map(e => [e.getAttribute('href'), e.innerText.replace(/\s+/g, ' ').trim(), [...e.querySelectorAll('img')].map(i => i.getAttribute('src') || '').find(u => /title_list/.test(u)) || '']));
  const out = new Map();
  for (const [href, text, thumb] of rows) {
    const m = href.match(/^\/manga\/(\d+)\/chapter\/(\d+)/);
    if (!m || out.has(m[1])) continue;
    const d = text.match(/(\d{1,2}\/\d{1,2})更新！?/);
    const title = text.replace(/^毎日無料\s*\d+(?:回|話)\s*/, '').replace(/\s*\d{1,2}\/\d{1,2}更新！?.*$/, '').trim();
    if (!title) continue;
    out.set(m[1], { title, url: BASE + href, list_date: d ? d[1] : '', thumb: thumb || undefined });
  }
  return out;
}

// 読切一覧（タグ「読切」）
export async function listOneshots(b) {
  const page = await b.visit(`${BASE}/search/result?tag-id=81&label=${encodeURIComponent('読切')}`);
  // 「よく検索されている作品」の欄より前だけを読む
  const rows = await page.evaluate(() => {
    const stop = [...document.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent.trim() === 'よく検索されている作品');
    return [...document.querySelectorAll('a[href*="/manga/"]')]
      .filter(a => !stop || (a.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING))
      .map(a => [a.getAttribute('href'), (a.querySelector('p,h2,h3,span')?.innerText || a.innerText).split('\n')[0].trim()]);
  });
  const out = new Map();
  for (const [href, title] of rows) {
    const m = href.match(/^\/manga\/(\d+)\/chapter\/(\d+)/);
    if (m && !out.has(m[1]) && title) out.set(m[1], { title, url: BASE + href });
  }
  return out;
}

// 作品ページ：話の一覧（全ページ）と、作品の事実
export async function readTitle(b, url) {
  const page = await b.visit(url);
  // 表示件数を、選べるうちいちばん多いもの（最大100話ずつ）にする。選べないときはメニューを閉じて、10話ずつのまま全ページをめくる
  try {
    await page.getByText('10話ずつ', { exact: true }).first().click({ timeout: 5000 });
    await page.waitForTimeout(300);
    const opts = await page.evaluate(() => [...new Set([...document.querySelectorAll('button,li,a,span')].map(e => e.innerText.trim()).filter(t => /^\d+話ずつ$/.test(t)))]);
    const best = opts.map(t => Number(t.match(/\d+/)[0])).sort((a, b) => b - a)[0];
    if (best && best > 10) {
      await page.getByText(`${best}話ずつ`, { exact: true }).last().click({ timeout: 5000 });
      await page.waitForTimeout(1500);
    } else await page.keyboard.press('Escape');
  } catch { await page.keyboard.press('Escape').catch(() => {}); }
  // 開いたままのメニューの「透明な覆い」があれば閉じる
  if (await page.locator('div.fixed.left-0.top-0.h-screen.w-screen').count()) {
    await page.locator('div.fixed.left-0.top-0.h-screen.w-screen').first().click({ force: true }).catch(() => {});
  }

  const readItems = () => page.evaluate(() => {
    const items = [...document.querySelectorAll('div.cursor-pointer.block')].filter(d => d.querySelector('p.text-primary'));
    return items.map(d => {
      const ps = [...d.querySelectorAll('p')].map(p => p.innerText.trim());
      const img = d.querySelector('img')?.getAttribute('src') || '';
      const cid = (img.match(/chapter\/(\d+)\./) || [])[1] || null;
      const date = ps.find(t => /^\d{4}\/\d{2}\/\d{2}$/.test(t)) || null;
      const badge = [...d.querySelectorAll('span')].map(s => s.innerText.trim()).find(t => ['先読', '無料', '公開終了'].includes(t)) || null;
      return { cid, label: ps[0] || '', subtitle: ps[1] && ps[1] !== date ? ps[1] : '', date, badge };
    });
  });
  const shown = () => page.evaluate(() => (document.body.innerText.match(/表示中:\s*(\d+)\s*-\s*(\d+)話/) || []).slice(1).map(Number));

  const facts = await page.evaluate(() => {
    const t = document.body.innerText;
    const total = Number((t.match(/全([\d,]+)話/) || [])[1]?.replace(/,/g, '')) || null;
    const schedule = (t.match(/\n((?:毎週|隔週|毎月|月\d回|不定期|第\d[・、]第\d|完結)[^\n]{0,20})\n/) || [])[1] || '';
    const next = (t.match(/次回は(\d{1,2})月(\d{1,2})日に更新/) || []).slice(1).map(Number);
    const finished = /完結/.test((t.match(/お気に入り[\s\S]{0,0}/) || [''])[0]) || /\n完結\n/.test(t);
    return { total, schedule, next_update: next.length ? next : null, finished };
  });
  // 作者は「お気に入り」の欄の下、紹介文の後にある「A,B」の行。紹介文は保存しない
  const authors = await page.evaluate(() => {
    const t = document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    const i = t.indexOf('お気に入り');
    if (i < 0) return [];
    const j = t.findIndex((s, k) => k > i && /^(コミックス最新刊|ログインすると)/.test(s));
    const line = j > 0 ? t[j - 1] : '';
    return line && line.length < 80 ? line.split(/[,、]/).map(s => s.trim()).filter(Boolean) : [];
  });
  const title = await page.evaluate(() => (document.title.match(/\|\s*([^|]+?)\s*\|\s*マンガワン/) || document.title.match(/^(.+?)\s*\|/) || [])[1] || '');

  const chapters = [];
  const seen = new Set();
  for (let guard = 0; guard < 60; guard++) {
    for (const it of await readItems()) {
      const key = it.cid || it.label + it.date;
      if (!seen.has(key)) { seen.add(key); chapters.push(it); }
    }
    const [, to] = await shown();
    if (!to || (facts.total && to >= facts.total)) break;
    const next = page.getByText('次へ', { exact: true }).last();
    if (!(await next.isVisible().catch(() => false))) break;
    await page.waitForTimeout(Math.min(2000, Number(process.env.REQUEST_GAP_MS || 4000)));
    await next.click();
    await page.waitForFunction(prev => {
      const m = document.body.innerText.match(/表示中:\s*(\d+)\s*-\s*(\d+)話/);
      return m && Number(m[2]) !== prev;
    }, to, { timeout: 15000 }).catch(() => {});
  }

  // 単行本（「コミックス」の欄：作品名・巻・発売日）
  const volumes = await page.evaluate(() => {
    const t = document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    const out = [];
    for (let i = 1; i < t.length - 1; i++) {
      const m = t[i].match(/^(\d+)巻$/), d = t[i + 1].match(/^(\d{4})年(\d{1,2})月(\d{1,2})日発売/);
      if (m && d) out.push({ number: Number(m[1]), release_date: `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}` });
    }
    const uniq = new Map(out.map(v => [v.number, v]));
    return [...uniq.values()].sort((a, b) => a.number - b.number);
  });

  // 古い順に並べる（サイトは最新話から表示）
  chapters.sort((a, b) => (a.date || '').localeCompare(b.date || '') || Number(a.cid || 0) - Number(b.cid || 0));
  return { title, authors, ...facts, chapters, volumes };
}
