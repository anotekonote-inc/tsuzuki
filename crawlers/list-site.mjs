// 「連載一覧のページだけを読む」サイト用の共通部品。サイトごとのファイル（crawlers/sites/*.mjs）は、設定だけを書く。
//
// 読むもの：作品名・URL・作者・更新日・連載の曜日（一覧に出ている事実だけ）。紹介文は取らない。画像は色を数えるためだけに使い、保存しない。
// 負担を減らす工夫：
//   - 毎日の見回りは一覧の先頭の数ページだけ（light）。全ページを見るのは初回と週1回の総点検（full）だけ
//   - 作者が一覧に出ていないサイトは、作品ページを「初めて見つけた作品だけ・1回だけ・1日の上限つき」で開く
//
// 設定
//   site     … サイトの情報（browser: true ならブラウザで開く。それ以外は、ページをそのまま読む）
//   link     … 作品へのリンクの形（1つめのかっこが作品ID）
//   url      … 作品ID → 作品のURL
//   pages    … 一覧のURLの配列、または { url: n => URL, light: 毎日見るページ数, max: 上限 }
//   fields   … title / author / date / schedule / thumb / kind を、カードのHTMLから取り出す関数（書いたものだけ標準の読み方と差し替え）
//   read     … (html) => 作者名。書くと、作品ページを1回だけ開く
//   tabs     … 曜日タブを順に押して、見えている作品を読む（ブラウザのサイトだけ）
import { decodeHtml, openFetcher } from './lib.mjs';

const DAYS = ['月', '火', '水', '木', '金', '土', '日'];
export const pick = (html, ...res) => { for (const re of res) { const m = html.match(re); const s = m && decodeHtml(m[1]).replace(/\s+/g, ' ').trim(); if (s) return s; } return ''; };

// 「漫画：A 原作：B」「A(漫画) / B(原作)」などを、名前だけの並びにする
const ROLE = '漫画|マンガ|まんが|作画|原作|コミカライズ|コミック|キャラクター原案|キャラクターデザイン|原案|脚本|構成|ネーム|著者?|作者?|作家名?|監修|協力|企画・?原案|企画|イラスト|シナリオ|絵|文';
export function names(s) {
  return [...new Set((s || '').replace(/[(（]c[)）]/gi, '')
    .replace(new RegExp(`[(（\\[［【](?:${ROLE})(?:[・/／](?:${ROLE}))*[)）\\]］】]`, 'g'), '、')
    .replace(new RegExp(`(^|[\\s　、,/／|｜・])(?:${ROLE})(?:[・/／](?:${ROLE}))*\\s*[：:]`, 'g'), '、')
    .split(/[、,/／|｜\t]|\s&\s/).map(x => x.trim()).filter(x => x && x.length <= 30))].slice(0, 4);
}

// 「12/27」「2026年 12月25日」「2026.12.25」などを 2026/12/27 の形に。年がないときは、未来にならない年にする
export function toDate(s, now = new Date()) {
  let m = (s || '').match(/(20\d{2})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})/);
  if (m) return `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
  m = (s || '').match(/(\d{1,2})\s*[/月]\s*(\d{1,2})/);
  if (!m) return '';
  const jst = new Date(now.getTime() + 9 * 3600e3);
  const md = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`;
  const today = jst.toISOString().slice(5, 10).replace('-', '/');
  return `${jst.getUTCFullYear() - (md > today ? 1 : 0)}/${md}`;
}

// サイトのジャンル名を、アプリの成分の言葉にそろえる（読者層やレーベルの名前など、当てはまらないものは捨てる）
const GENRES = { ファンタジー: 'ファンタジー', 異世界: '異世界', 転生: '異世界', バトル: 'バトル', アクション: 'バトル', 恋愛: '恋愛', ラブストーリー: '恋愛', ラブコメ: 'ラブコメ', ギャグ: 'ギャグ', コメディ: 'コメディ', 日常: '日常', スポーツ: 'スポーツ', 学園: '学園', お仕事: 'お仕事', グルメ: 'グルメ', 料理: 'グルメ', ミステリー: 'ミステリー', サスペンス: 'サスペンス', ホラー: 'ホラー', SF: 'SF', 歴史: '歴史', 時代劇: '歴史', ヒューマンドラマ: 'ヒューマンドラマ', 動物: '動物', 音楽: '音楽', 百合: '百合', BL: 'BL', エッセイ: 'エッセイ', 悪役令嬢: '悪役令嬢' };
export const genres = (names) => [...new Set((names || []).flatMap(n => decodeHtml(n).normalize('NFKC').split(/[・／/、]/)).map(n => GENRES[n.trim()]).filter(Boolean))];

const absolute = (u, base) => { try { return new URL(decodeHtml(u), base).href; } catch { return ''; } };
const thumbOf = html => {
  for (const tag of html.match(/<img\b[^>]*>|data-bg="[^"]+"/g) || []) {
    const m = tag.match(/\b(?:data-original|data-src|data-bg)="([^"]+)"/) || tag.match(/\ssrc="([^"]+)"/);
    if (m && !/^data:|\.svg|\.gif|dummy|badge|icon/i.test(m[1])) return m[1];
  }
  return '';
};

// ページのHTMLを、作品へのリンクごとのかたまり（カード）に切り分ける
export function cardsOf(html, link, base) {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const at = [];
  for (const m of body.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
    const u = absolute(m[1], base); if (!u) continue;
    const id = (decodeURI(new URL(u).pathname + new URL(u).search).match(link) || [])[1];
    if (!id) continue;
    if (at.length && at.at(-1).id === id) continue; // 1つのカードに同じ作品へのリンクが2つあるとき
    at.push({ id, i: m.index });
  }
  return at.map((x, k) => ({ id: x.id, raw: html, html: body.slice(x.i, Math.min(at[k + 1]?.i ?? Infinity, x.i + 8000)), at: x.i, body }));
}

export function makeListSite(cfg) {
  const { site, link, url } = cfg;
  const std = {
    title: h => pick(h, /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/, /<\w+[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/\w+>/i, /<img[^>]+alt="([^"]+)"/),
    author: h => pick(h, /<\w+[^>]*class="[^"]*author[^"]*"[^>]*>([\s\S]*?)<\/\w+>/i),
    date: () => '', schedule: () => '', kind: () => '', tags: () => [], thumb: thumbOf,
  };
  const f = { ...std, ...cfg.fields };
  const add = (out, base, card, extra = {}) => {
    const h = card.html;
    const title = f.title(h, card);
    if (!title) return;
    const old = out.get(card.id);
    if (old) { if (extra.day && !old.days.includes(extra.day)) old.days.push(extra.day); return; }
    const date = toDate(f.date(h, card));
    // 1年以上更新のない作品は、連載が終わったとみなす
    const old1y = date && Date.now() - Date.parse(date.replaceAll('/', '-')) > 365 * 864e5;
    const thumb = f.thumb(h, card);
    out.set(card.id, { title, url: url(card.id), author: names(f.author(h, card)).join('、'), schedule: f.schedule(h, card), kind: f.kind(h, card) || (old1y ? '完結' : ''), date, days: extra.day ? [extra.day] : [],
      thumb: thumb ? absolute(thumb, base) : undefined, listOnly: !cfg.read, tags: genres(f.tags(h, card)) });
  };

  async function readTabs(b) {
    const out = new Map();
    const page = await b.visit(cfg.pages[0]);
    for (const day of DAYS) {
      await page.getByText(day, { exact: true }).first().click();
      await page.waitForTimeout(2500);
      // いま画面に見えている作品だけ（となりの曜日のページが重なって入っていることがあるため）
      const seen = new Set(await page.$$eval('a[href]', (els, sel) => els.filter(a => {
        const box = sel ? a.closest(sel) : a; if (!box) return false;
        const r = box.getBoundingClientRect(); return r.width > 0 && r.x >= -5 && r.x < innerWidth - 20;
      }).map(a => a.getAttribute('href')), cfg.panel || ''));
      for (const c of cardsOf(await page.content(), link, cfg.pages[0])) if ([...seen].some(u => (u.match(link) || [])[1] === c.id)) add(out, cfg.pages[0], c, { day });
    }
    return out;
  }

  async function readAll(b, mode) {
    if (cfg.tabs) return readTabs(b);
    const out = new Map();
    const paged = !Array.isArray(cfg.pages);
    const max = paged ? (mode === 'full' ? cfg.pages.max : cfg.pages.light) : cfg.pages.length;
    let ended = !paged;
    for (let n = 1; n <= max; n++) {
      const u = paged ? cfg.pages.url(n) : cfg.pages[n - 1];
      let html;
      try {
        if (site.browser) { const p = await b.visit(u, cfg.until); await p.waitForTimeout(cfg.wait || 1500); html = await p.content(); } else html = await b.get(u);
      } catch (e) { if (n === 1 || !e.final) throw e; ended = true; break; }
      const cards = cardsOf(html, link, u);
      const before = out.size;
      for (const c of cards) add(out, u, c);
      if (paged && out.size === before) { ended = true; break; }
    }
    out.partial = !ended; // 途中のページまでしか見ていない（一覧から消えたかどうかは判断できない）
    return out;
  }

  let all = null;
  const split = (kind) => {
    const m = new Map();
    for (const [id, x] of all) {
      if ((x.kind || '') !== kind) continue;
      const { days, kind: _k, tags, ...rest } = x;
      if (tags.length) rest.tags = tags;
      // 曜日タブは「その曜日の棚」で、毎週更新とは限らないので（推定）を付ける。2つ以上の曜日に出ている作品（毎日更新など）は、曜日を決めない
      m.set(id, { ...rest, schedule: rest.schedule || (days.length === 1 ? `毎週${days[0]}曜（推定）` : '') });
    }
    m.partial = all.partial;
    return m;
  };
  return {
    site: { browser: false, minList: 5, ...(cfg.read ? { readOnce: true, maxPerRun: 60 } : {}), ...site },
    idFromUrl: u => { try { const x = new URL(u); return x.hostname.endsWith(site.host.replace(/^www\./, '')) ? (decodeURI(x.pathname + x.search).match(link) || [])[1] || null : null; } catch { return null; } },
    listSerials: async (b, titles, mode) => { all = await readAll(b, mode); return split(''); },
    listOneshots: async () => split('読切'),
    listFinished: async () => split('完結'),
    readTitle: async (b, u, known = {}) => {
      const html = cfg.read ? await (cfg._get ||= openFetcher()).get(u) : '';
      return { title: cfg.readName ? cfg.readName(html) : '', authors: cfg.read ? names(cfg.read(html, known.title)) : [], chapters: [], volumes: [], total: null, schedule: '', next_update: null, generic: true, ...(cfg.done?.(html) ? { status: 'finished' } : {}) };
    },
  };
}
