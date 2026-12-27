// やわらかスピリッツ（小学館） https://yawaspi.com/
// robots.txt：なし（2026-12-27 確認）。規約ページは見つからず（サイト内のリンクは小学館のプライバシーポリシーだけ）。403などの断りもない。
// 読むもの：連載一覧（/series/）・よみきり一覧（/shortstory/）・作品ページの「○年○月○日 第○話を更新しました」「次回更新日」。
import { decodeHtml } from '../lib.mjs';
const BASE = 'https://yawaspi.com';
export const site = { site_id: 'yawaspi', name: 'やわらかスピリッツ', url: BASE + '/', host: 'yawaspi.com', publisher: '小学館', browser: false };
export const idFromUrl = u => (u.match(/yawaspi\.com\/([\w-]+)(?:\/(?:index\.html)?)?$/) || [])[1] || null;
const NOT_WORK = /^(comicbooks|news|special|calendar|series|completion|shortstory|weekly_tryout|shu1_result|yawaspishinren\w*)$/;
const pad = s => s.replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, (_, y, m, d) => `${y}/${m.padStart(2, '0')}/${d.padStart(2, '0')}`);

export async function listSerials(b) {
  const out = new Map();
  const html = await b.get(`${BASE}/`);
  const list = html.slice(html.indexOf('連載中の漫画一覧'));
  for (const m of list.matchAll(/<li><a href="\/([\w-]+)\/index\.html">([\s\S]*?)<\/a><\/li>/g)) {
    const title = decodeHtml(m[2]);
    if (!NOT_WORK.test(m[1]) && title) out.set(m[1], { title, url: `${BASE}/${m[1]}/index.html`, list_date: '' });
  }
  // 「新着漫画」の更新日で、変わった作品だけを読む
  for (const m of html.matchAll(/<a href="\/([\w-]+)\/?">\s*<dl>\s*<dt>(\d{4}\/\d+\/\d+)<\/dt>\s*<dd>『/g)) {
    const v = out.get(m[1]);
    if (v && !v.list_date) v.list_date = pad(m[2]);
  }
  return out;
}

export async function listOneshots(b) {
  const out = new Map();
  let html = '';
  try { html = await b.get(`${BASE}/shortstory/index.html`); } catch { html = await b.get(`${BASE}/`); }
  for (const m of html.matchAll(/<a href="\/([\w-]+)\/index\.html">\s*<div>\s*<img src="([^"]+)"[\s\S]*?<dt>\s*<strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/dt>/g)) {
    if (NOT_WORK.test(m[1])) continue;
    const title = decodeHtml(m[3]).replace(/^【(?:特別)?読み?切り?】\s*/, '');
    out.set(m[1], { title, url: `${BASE}/${m[1]}/index.html`, author: people(m[4]).join('、'), thumb: new URL(m[2], BASE).href });
  }
  return out;
}

// 完結した連載（/completion/）。一覧に出ている作品名と画像だけを使う
export async function listFinished(b) {
  const out = new Map();
  let html = '';
  try { html = await b.get(`${BASE}/completion/index.html`); } catch { return out; }
  for (const m of html.matchAll(/<a href="\/([\w-]+)\/index\.html">\s*<div[^>]*>\s*<img src="([^"]+)"[\s\S]*?<strong>([\s\S]*?)<\/strong>/g)) {
    const title = decodeHtml(m[3]);
    if (!NOT_WORK.test(m[1]) && title) out.set(m[1], { title, url: `${BASE}/${m[1]}/index.html`, thumb: new URL(m[2], BASE).href, listOnly: true });
  }
  return out;
}

const people = s => decodeHtml(s).split(/[／/]/).map(x => x.replace(/[（(［\[][^）)］\]]*[）)］\]]/g, '').replace(/^\s*(原作イラストレーター|キャラクター原案|キャラクターデザイン|原作|原案|作画|漫画|構成|脚本|著|作|画)[\s　:：]+/, '').trim()).filter(x => x && !/^(原作|原案|作画|漫画|構成|脚本|著者?|キャラクター原案)$/.test(x)).slice(0, 4);

export async function readTitle(b, url) {
  const html = await b.get(url);
  const og = k => decodeHtml((html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1] || '');
  const title = og('title').split(' | ')[0].trim();
  if (!title) throw new Error('作品名を読み取れませんでした');
  const chapters = [...html.matchAll(/<a href="\.\/comic\/([\w-]+)\.html">\s*<dl>\s*<dt>(\d{4}\/\d+\/\d+)<\/dt>\s*<dd>([\s\S]*?)\s*を更新しました/g)]
    .map(m => ({ cid: m[1], label: decodeHtml(m[3]), subtitle: '', date: pad(m[2]), badge: null })).reverse();
  const next = html.match(/次回更新日は\s*\d{4}\/(\d+)\/(\d+)/);
  const staff = (html.match(/<div class="page__header">[\s\S]*?<strong>([\s\S]*?)<\/strong>/) || [])[1] || '';
  return { title, authors: people(staff), chapters, volumes: [], total: null, schedule: '', next_update: next ? [+next[1], +next[2]] : null, thumb: og('image') || undefined };
}
