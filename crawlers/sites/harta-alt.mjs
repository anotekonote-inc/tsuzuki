// ハルタオルタ（KADOKAWA） https://www.harta.jp/hartaalt/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
// 作品に自分のページがなく（一覧の上に小窓で開く）、URLは一覧のページになる。更新は月曜日（サイトの説明どおり）
import { decodeHtml } from '../lib.mjs';
const BASE = 'https://www.harta.jp/hartaalt/';
export const site = { site_id: 'harta-alt', name: 'ハルタオルタ', url: BASE, host: 'www.harta.jp', publisher: 'KADOKAWA', browser: true, minList: 1 };
export const idFromUrl = () => null;
export async function listSerials(b) {
  const page = await b.visit(BASE);
  await page.waitForSelector('a.card[data-slug]', { timeout: 15000 });
  const rows = await page.$$eval('a.card[data-slug]', els => els.map(a => [a.dataset.slug, a.querySelector('.title')?.textContent, a.querySelector('.author')?.textContent, a.querySelector('img')?.src]));
  return new Map(rows.filter(r => r[1]).map(([id, t, a, thumb]) => [id, { title: decodeHtml(t), author: (a || '').trim(), url: `${BASE}#${id}`, schedule: '毎週月曜', thumb, listOnly: true }]));
}
export async function readTitle() { throw new Error('一覧だけを読むサイトです'); }
