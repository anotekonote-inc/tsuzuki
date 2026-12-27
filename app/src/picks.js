// 「探す」に最初に並べる作品（運営者のお気に入り）。
// ・運営者の端末が、自分のお気に入りを「ほかの利用者のお気に入り数」の多い順に並べて、クラウドの public/picks に置く（sync.js）
// ・ここでは、その並びを読むだけ。ログインしていない人も読める。人数や利用者のことは入っていない
const URL_PICKS = 'https://firestore.googleapis.com/v1/projects/tsuzuki-manga/databases/(default)/documents/public/picks?key=AIzaSyACdMd_ulGyvqWyCycPu9Q6GZY-K3t7Eq8';
const KEY = 'tsuzuki-picks';
let picks = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })();
let asked = false;
export const getPicks = () => picks;
export function setPicks(list) {
  const changed = JSON.stringify(list) !== JSON.stringify(picks);
  picks = list;
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 保存できなくても動かす */ }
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
    if (setPicks((d.fields?.works?.arrayValue?.values || []).map(v => v.stringValue).filter(Boolean))) onChange();
  } catch { asked = false; /* 通信できないときは、前回の並びを使う */ }
}

// 並べ方：ほかの利用者のお気に入りが多い順。同じ数なら、お気に入りにしたのが早い順。
// ほかの利用者もお気に入りにしている作品が enough 件に足りないときだけ、残りのお気に入りを、早い順に後ろへ足す
export function orderPicks(oldestFirst, counts, enough = 40) {
  const at = new Map(oldestFirst.map((id, i) => [id, i]));
  const shared = oldestFirst.filter(id => counts.get(id) > 0).sort((a, b) => counts.get(b) - counts.get(a) || at.get(a) - at.get(b));
  return shared.length >= enough ? shared : [...shared, ...oldestFirst.filter(id => !(counts.get(id) > 0))];
}
