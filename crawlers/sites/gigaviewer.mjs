// GigaViewer（はてな）で作られたサイトの共通部品。少年ジャンプ＋・サンデーうぇぶり など。
// これらのサイトは、作品ごとに公式のRSS（/rss/series/<作品ID>）を出している。RSSは、更新を機械で受け取るために
// サイト自身が用意している窓口なので、画面を開くより負担が小さい。ブラウザは使わない。
// 取るもの：連載一覧（作品名・作者・曜日）、RSS（話の番号・日付・無料になる日）。画像や作品紹介の文章は保存しない。
import { decodeHtml, jstDate } from '../lib.mjs';

// awards：新人賞の受賞作が並ぶページ（'/newcomer' など）。書いたサイトだけ、読切として読む
export function makeGigaViewer(site, { awards = [] } = {}) {
  const BASE = site.url.replace(/\/$/, "");
  const idFromUrl = () => null; // URLの話IDから作品IDは分からないので、URLメモではページを開いて調べる（下の readTitle）

  // 連載一覧。サイトごとに画面の作りが少しずつ違うので、どのサイトにもある「作品の画像のURLに入っている作品ID」で見分ける。
  //   作品ID → 作品のRSS（/rss/series/<作品ID>）が分かるので、話のページを開かなくてよい。
  //   「完結」「連載終了」「読切」の見出しの下は読まない（いまは連載中だけ）。
  // 更新の見分け：サイト全体のRSS（/rss）に、最近更新された話と作品名が出る。そこに出た作品だけ、毎日読む。
  async function listSerials(b, known = {}) {
    const pages = [];
    let html;
    try { html = await b.get(`${BASE}/series`); pages.push(html); } catch { html = await b.get(`${BASE}/`); pages.push(html); }
    // 曜日別などの一覧ページ（/series/friday など）も読む
    const subs = [...new Set([...html.matchAll(/href="(?:https?:\/\/[^"/]+)?(\/series\/[a-z_]+)"/g)].map(m => m[1]))]
      .filter(p => !/oneshot|finished|trial|ynjn|newcomer|kanketsu|complete/.test(p)).slice(0, 10);
    for (const p of subs) { try { pages.push(await b.get(BASE + p)); } catch { /* なければ飛ばす */ } }

    const out = new Map();
    const GENERIC = /^(|作品サムネイル|サムネイル|看板作品|thumbnail|新着|NEW|更新)$/i;
    for (const page of pages) {
      // 見出し（曜日・完結など）の位置
      const heads = [...page.matchAll(/<h[1-4][^>]*>([\s\S]{0,120}?)<\/h[1-4]>/g)].map(m => [m.index, decodeHtml(m[1])]).filter(([, t]) => t && t.length < 40);
      const sectionAt = i => { let t = ''; for (const [at, h] of heads) { if (at > i) break; if (/曜|完結|終了|読切|読み切り|連載|作品|月刊|短期|ほか/.test(h)) t = h; } return t; };
      for (const m of page.matchAll(/series-[\w-]*thumbnail[\w-]*(?:%2F|\/)(\d+)-/g)) {
        const sid = m[1];
        if (out.has(sid)) continue;
        const before = page.slice(Math.max(0, m.index - 3000), m.index);
        // 先読みの <link rel="preload"> の中の画像は、作品の並びではないので飛ばす
        if (/^<link\b/.test(before.slice(before.lastIndexOf('<')))) continue;
        const imgStart = before.lastIndexOf('<img');
        const tag = page.slice(m.index - (before.length - imgStart), page.indexOf('>', m.index) + 1);
        const after = page.slice(m.index, m.index + 2500);
        const hrefs = [...before.matchAll(/href="(https?:\/\/[^"]+\/episode\/\d+)"/g)];
        const named = [...before.matchAll(/data-series-name="([^"]+)"|class="[^"]*series-title-([^"\s]+)/g)].map(x => [0, x[1] || x[2]]);
        const alt = decodeHtml((tag.match(/alt="([^"]*)"/) || [])[1] || '');
        const titled = decodeHtml((after.match(/class="[^"]*(?:series-list-title|series-title|item-series-title|title)[^"]*"[^>]*>([\s\S]{0,300}?)<\/(?:h\d|p|div|span)>/) || [])[1] || '');
        const title = !GENERIC.test(alt) ? alt : named.length ? decodeHtml(named[named.length - 1][1]) : titled;
        if (!title || GENERIC.test(title)) continue;
        const section = sectionAt(m.index);
        if (/完結|連載終了|読切|読み切り|終了作品/.test(section)) continue;
        const day = section.match(/^([月火水木金土日])曜/);
        const url = hrefs.length ? hrefs[hrefs.length - 1][1] : null;
        // 話が別のサイトに置かれている作品（例：コミックバンチKaiの作品はくらげバンチにある）は、そのサイトのRSSを読む
        const origin = url ? new URL(url).origin : BASE;
        // 作品の画像（色を取るためだけに使う。保存はしない）
        const src = decodeHtml((tag.match(/data-src="([^"]+)"/) || tag.match(/\ssrc="(https?:[^"]+series-[^"]+)"/) || [])[1] || '');
        out.set(sid, { title, url: url || `${BASE}/rss/series/${sid}`, schedule: day ? `毎週${day[1]}曜` : '', rss: `${origin}/rss/series/${sid}`, thumb: /^https?:/.test(src) ? src : undefined });
      }
    }
    // 画像のURLに作品IDが入っていない作品（特別な画像を使っている作品など）は、話のURLと作品名で拾う。
    // 作品IDは前回までの結果から作品名で探し、なければ話のページを1回開いて調べる
    const titles = new Set([...out.values()].map(v => v.title));
    const byTitle = new Map(Object.entries(known).map(([k, t]) => [t.title, k]));
    for (const page of pages) {
      let section = '';
      const re2 = /<h[23][^>]*>([^<]{0,80})<\/h[23]>|<a[^>]+href="(https?:\/\/[^"]+\/episode\/\d+)"[^>]*>([\s\S]{0,1800}?)<\/a>/g;
      for (const m of page.matchAll(re2)) {
        if (m[1] !== undefined) { const t = decodeHtml(m[1]); if (t) section = t; continue; }
        if (/完結|連載終了|読切|読み切り|終了作品/.test(section)) continue;
        const title = decodeHtml((m[3].match(/alt="([^"]+)"/) || [])[1] || '');
        if (!title || titles.has(title) || /series-[\w-]*thumbnail[\w-]*(?:%2F|\/)\d+-/.test(m[3])) continue;
        let sid = byTitle.get(title);
        if (!sid) {
          try { sid = ((await b.get(m[2])).match(/\/rss\/series\/(\d+)/) || [])[1]; } catch { sid = null; }
        }
        if (!sid || out.has(sid)) continue;
        titles.add(title);
        const day = section.match(/^([月火水木金土日])曜/);
        out.set(sid, { title, url: m[2], schedule: day ? `毎週${day[1]}曜` : '', rss: `${new URL(m[2]).origin}/rss/series/${sid}` });
      }
    }
    // サイト全体のRSSで、最近更新された作品を見分ける（作品名で照らし合わせる）
    try {
      const rss = await b.get(`${BASE}/rss`);
      const latest = new Map();
      for (const it of rss.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const name = decodeHtml((it[1].match(/<description>([\s\S]*?)<\/description>/) || [])[1]);
        const date = decodeHtml((it[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1]);
        if (name && !latest.has(name)) latest.set(name, date);
      }
      for (const v of out.values()) if (latest.has(v.title)) v.list_date = latest.get(v.title);
    } catch { /* 全体のRSSがないサイトは、週1回の総点検だけで見直す */ }
    return out;
  }

  // 読切の一覧（/series/oneshot）。ページは1枚だけで、新しい順に並んでいる。
  //   画像のURLに付いた登録日時（?17…）で新しさを見分け、直近 RECENT_DAYS 日の読切だけRSSを読んで公開日を調べる。
  //   それより前の読切は、一覧に出ている作品名・作者・URLだけを使う（1つずつ開かない。サイトの負担を増やさないため）
  const RECENT_DAYS = 45;
  // 作品の画像を手がかりに、一覧の1作品ずつ（作品名・作者・URL・画像）を取り出す。keep(位置) が false の作品は飛ばす
  function cards(page, keep = () => true) {
    const out = new Map();
    const marks = [...page.matchAll(/series-[\w-]*thumbnail[\w-]*(?:%2F|\/)(\d+)-[0-9a-f]+(?:(?:%3F|\?)(\d{10}))?/g)];
    for (const [n, m] of marks.entries()) {
      const sid = m[1];
      if (out.has(sid) || !keep(m.index)) continue;
      const before = page.slice(Math.max(0, m.index - 3000), m.index);
      if (/^<link\b/.test(before.slice(before.lastIndexOf('<')))) continue;
      const imgStart = m.index - (before.length - before.lastIndexOf('<img'));
      const tag = page.slice(imgStart, page.indexOf('>', m.index) + 1);
      // 次の作品の画像が始まるところまでを、この作品の説明とみなす
      const nextMark = marks.slice(n + 1).find(x => x[1] !== sid);
      const after = page.slice(m.index, Math.min(m.index + 3000, nextMark ? nextMark.index : Infinity));
      const url = [...before.matchAll(/href="(https?:\/\/[^"]+\/episode\/\d+)"/g)].at(-1)?.[1] || (after.match(/href="(https?:\/\/[^"]+\/episode\/\d+)"/) || [])[1];
      const pick = re => decodeHtml((after.match(re) || [])[1] || '');
      const alt = decodeHtml((tag.match(/alt="([^"]*)"/) || [])[1] || '');
      const title = (/^(|作品サムネイル|サムネイル|thumbnail)$/i.test(alt) ? '' : alt)
        || pick(/class="[^"]*title[^"]*"[^>]*>([\s\S]{0,300}?)<\/(?:h\d|p|div|span)>/) || pick(/<h[2-4][^>]*>([\s\S]{0,300}?)<\/h[2-4]>/);
      if (!title || !url) continue;
      const src = decodeHtml((tag.match(/data-src="([^"]+)"/) || tag.match(/\ssrc="(https?:[^"]+series-[^"]+)"/) || [])[1] || '');
      out.set(sid, { title, url, author: pick(/class="[^"]*author[^"]*"[^>]*>([\s\S]{0,200}?)<\/(?:h\d|p|div|span)>/),
        rss: `${new URL(url).origin}/rss/series/${sid}`, thumb: /^https?:/.test(src) ? src : undefined, at: m[2] ? Number(m[2]) * 1000 : 0 });
    }
    return out;
  }

  async function readOneshots(b) {
    let page;
    try { page = await b.get(`${BASE}/series/oneshot`); } catch { return new Map(); }
    if (!/読切|読み切り/.test(page.replace(/<nav[\s\S]*?<\/nav>/g, ''))) return new Map();
    const out = cards(page);
    for (const v of out.values()) { v.listOnly = !(v.at && Date.now() - v.at < RECENT_DAYS * 864e5); delete v.at; }
    return out;
  }

  // 新人賞のページ。作品の画像に作品IDがあれば cards で、なければ（うぇぶりの形）受賞作の枠から、作品名・作者・URLを取る。
  //   枠の形には作品IDがないので、話のIDから「ep話のID」と名付ける。
  //   初めて読む回は、一覧に出ている情報だけを使う（数百件を1つずつ開かないため）。そのあとに増えた作品だけ、RSSを読んで公開日を調べる。
  function awardItems(page) {
    const out = new Map();
    for (const m of page.matchAll(/<li class="award-item">([\s\S]*?)<\/li>/g)) {
      const pick = re => decodeHtml((m[1].match(re) || [])[1] || '');
      const url = pick(/href="(https?:\/\/[^"]+\/episode\/\d+)"/);
      const title = pick(/class="series-title"[^>]*>([\s\S]*?)<\/h\d>/) || pick(/alt="([^"]*)"/);
      if (!url || !title) continue;
      const src = pick(/data-src="(https?:[^"]+)"/);
      out.set(`ep${url.match(/(\d+)$/)[1]}`, { title, url, author: pick(/class="author"[^>]*>([\s\S]*?)<\/p>/), thumb: src || undefined });
    }
    return out;
  }
  async function listOneshots(b, { titles = {}, serials = new Map() } = {}) {
    const out = await readOneshots(b);
    const urls = new Set([...out.values(), ...serials.values()].map(v => v.url));
    // 前の回に別の一覧で見つけた作品（作品IDの付いたもの）と同じURLなら、二重に足さない
    for (const [id, t] of Object.entries(titles)) if (!id.startsWith('ep')) urls.add(t.url);
    const first = !Object.values(titles).some(t => t.award);
    for (const path of awards) {
      let page;
      try { page = await b.get(BASE + path); } catch (e) { console.log(`  新人賞のページ ${path} を読めませんでした：${e.message}`); continue; }
      let found = cards(page);
      if (!found.size) found = awardItems(page);
      console.log(`  新人賞のページ ${path}：${found.size}件`);
      if (!found.size) console.log('  ※受賞作が1件も読めません。画面の作りが変わった可能性があります');
      for (const [id, { at, ...v }] of found) {
        const old = titles[id];
        // 連載になった作品は、連載のまま扱う
        if (out.has(id) || serials.has(id) || old?.ended || (old?.kind === '連載' && old.chapters?.length > 2) || (id.startsWith('ep') && urls.has(v.url))) continue;
        const recent = at && Date.now() - at < RECENT_DAYS * 864e5;
        v.listOnly = !(recent || (old ? !old.list_only : !first));
        v.award = true;
        out.set(id, v);
      }
    }
    return out;
  }

  // 完結した連載。完結だけの一覧ページ（/series/finished）か、連載一覧の「完結」の見出しの下から拾う。
  // 一覧に出ている作品名・作者・URLだけを使い、1作品ずつは開かない
  async function listFinished(b) {
    let out = new Map();
    try { out = cards(await b.get(`${BASE}/series/finished`)); } catch {
      try {
        const page = await b.get(`${BASE}/series`);
        const heads = [...page.matchAll(/<h[1-4][^>]*>([\s\S]{0,120}?)<\/h[1-4]>/g)].map(m => [m.index, decodeHtml(m[1])]).filter(([, t]) => t && t.length < 40);
        out = cards(page, i => { let t = ''; for (const [at, h] of heads) { if (at > i) break; if (/曜|完結|終了|読切|読み切り|連載|作品|月刊|短期|ほか/.test(h)) t = h; } return /完結|連載終了|終了作品/.test(t); });
      } catch { /* 一覧がなければ飛ばす */ }
    }
    for (const v of out.values()) { v.listOnly = true; delete v.at; }
    return out;
  }

  // 作品のRSSを読む。作品IDが分からなければ、話のページを1回開いてRSSの場所を調べる
  async function readTitle(b, url, known = {}) {
    // 一覧から推した作品IDのRSSが見つからないとき（画像のIDと作品IDが違う作品がある）は、話のページでRSSの場所を調べ直す
    const findRss = async () => {
      if (!/\/episode\/\d+/.test(url)) throw new Error('RSSの場所が見つかりませんでした');
      const page = await b.get(url);
      const r = (page.match(/href="([^"]*\/rss\/series\/\d+)"/) || [])[1];
      if (!r) throw new Error('RSSの場所が見つかりませんでした');
      return r;
    };
    let rss = known.rss || await findRss();
    let xml;
    try { xml = await b.get(rss); }
    catch (e) { if (!/HTTP 404/.test(e.message)) throw e; rss = await findRss(); xml = await b.get(rss); }
    const chTitle = decodeHtml((xml.match(/<channel>\s*<title>([\s\S]*?)<\/title>/) || [])[1]);
    const title = (chTitle.match(/（(.+)）$/) || [])[1] || chTitle;
    const now = Date.now();
    const chapters = [];
    const authors = new Set();
    for (const it of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const x = it[1];
      const get = tag => decodeHtml((x.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [])[1]);
      const raw = get('title');
      const link = get('link');
      const free = get('giga:freeTermStartDate');
      const author = get('author'); if (author) author.split(/[/／,、]/).forEach(a => a.trim() && authors.add(a.trim()));
      // 「[110話]ケントゥリア」→ 第110話。番号がない回（「番外編」など）は題名をそのまま使う
      const num = raw.match(/^\[(?:第)?(\d+(?:\.\d+)?)話(?:\s*[-‐]\s*(\d+))?\]/);
      // 「[第1話]副題」「第1話 副題」のどちらの書き方にも合わせる
      const br = raw.match(/^\[([^\]]*)\]\s*(.*)$/);
      const plain = raw.match(/^(第?\d+(?:\.\d+)?話(?:[-‐（(]\d+[)）]?)?)\s*(.*)$/);
      let label = br ? br[1] : plain ? plain[1] : raw;
      let sub = br ? br[2] : plain ? plain[2] : '';
      if (num) label = `第${num[1]}話${num[2] ? `（${num[2]}）` : ''}`;
      chapters.push({
        cid: (link.match(/episode\/(\d+)/) || [])[1] || null,
        label, subtitle: sub && sub.trim() !== title ? sub.trim() : '',
        date: jstDate(free || get('pubDate')),
        badge: free && new Date(free).getTime() > now ? '先読' : null,
      });
    }
    chapters.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.cid || '').localeCompare(b.cid || ''));
    return { title, authors: [...authors], chapters, volumes: [], total: chapters.length, rss, schedule: known.schedule || '', next_update: null };
  }

  return { site: { ...site, browser: false }, idFromUrl, listSerials, listOneshots, listFinished, readTitle };
}
