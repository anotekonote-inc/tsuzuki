// 「探す」に最初に並べる作品：① 運営者のお気に入り ② みんなの「気になる」が多い順 ③ 月替わりのランダム。
// ・② は月に1回だけ数え直す（運営者がその月に初めてアプリを開いたとき）
// ・運営者の端末が、自分のお気に入りを「ほかの利用者のお気に入り数」の多い順に並べて、クラウドの public/picks に置く（sync.js）
// ・ここでは、その並びを読むだけ。ログインしていない人も読める。人数や利用者のことは入っていない
const URL_PICKS = 'https://firestore.googleapis.com/v1/projects/tsuzuki-manga/databases/(default)/documents/public/picks?key=AIzaSyACdMd_ulGyvqWyCycPu9Q6GZY-K3t7Eq8';
import { setSharedTags } from './tags.js';
import { app } from './state.js';
const KEY = 'tsuzuki-picks';
let picks = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })();
const KEY_WANTS = 'tsuzuki-wants';
let wants = (() => { try { return JSON.parse(localStorage.getItem(KEY_WANTS)) || []; } catch { return []; } })();
let asked = false;
// クラウドの並びに前の作品IDが残っていても見つかるように、引っ越し先のIDに直して渡す
const nowIds = (list) => [...new Set(list.map(id => app.master?.moved?.[id] || id))];
export const getPicks = () => nowIds(picks);
export const getWants = () => nowIds(wants);
export function setPicks(list, wanted = wants) {
  const changed = JSON.stringify([list, wanted]) !== JSON.stringify([picks, wants]);
  picks = list; wants = wanted;
  try { localStorage.setItem(KEY, JSON.stringify(list)); localStorage.setItem(KEY_WANTS, JSON.stringify(wanted)); } catch { /* 保存できなくても動かす */ }
  return changed;
}
// 起動してから1回だけ取りに行く。並びが変わったときだけ onChange を呼ぶ
export async function refreshPicks(onChange) {
  if (asked) return;
  asked = true;
  try {
    const res = await fetch(URL_PICKS, { cache: 'no-cache' });
    if (!res.ok) return; // まだ置かれていない
    const d = await res.json();
    const ids = (f) => (f?.arrayValue?.values || []).map(v => v.stringValue).filter(Boolean);
    let tags = {};
    try { tags = JSON.parse(d.fields?.tags?.stringValue || '{}'); } catch { /* 壊れていたら、成分なしとして動かす */ }
    let tags2 = {};
    try { tags2 = JSON.parse(d.fields?.tags2?.stringValue || '{}'); } catch { /* 同じ */ }
    const a = setPicks(ids(d.fields?.works), ids(d.fields?.wants)), b = setSharedTags(tags, tags2);
    if (a || b) onChange();
  } catch { asked = false; /* 通信できないときは、前回の並びを使う */ }
}

// 並べ方：ほかの利用者のお気に入りが多い順。同じ数なら、お気に入りにしたのが早い順。
// ほかの人がまだお気に入りにしていない作品も、早い順に後ろへ続ける（全部出し終えてから「気になる」の順に移る）
export function orderPicks(oldestFirst, counts) {
  const at = new Map(oldestFirst.map((id, i) => [id, i]));
  const shared = oldestFirst.filter(id => counts.get(id) > 0).sort((a, b) => counts.get(b) - counts.get(a) || at.get(a) - at.get(b));
  return [...shared, ...oldestFirst.filter(id => !(counts.get(id) > 0))];
}

// 日本時間の「2026-12」。月替わりの区切りに使う
export const monthOf = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 7);
// 月と作品IDから決まる数。同じ月のあいだは並びが変わらず、月が替わると混ざり直す。
// 「気になる」が同じ数の作品と、まだ0人の作品は、この順に並べる
export function monthlyOrder(id, month) {
  let x = 2166136261;
  for (const c of `${month}/${id}`) x = Math.imul(x ^ c.codePointAt(0), 16777619);
  x = Math.imul(x ^ (x >>> 15), 2246822519); x = Math.imul(x ^ (x >>> 13), 3266489917);
  return (x ^ (x >>> 16)) >>> 0;
}
export const orderWants = (counts, month, max = 500) => [...counts].sort((a, b) => b[1] - a[1] || monthlyOrder(a[0], month) - monthlyOrder(b[0], month)).slice(0, max).map(x => x[0]);
