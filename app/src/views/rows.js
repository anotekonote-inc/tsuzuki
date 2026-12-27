// 作品・新連載の候補・読切の「1行」。どの画面でも星の位置・表紙の大きさ・ボタン・スワイプをそろえる。
import { app, LABEL } from '../state.js';
import { h, coverTile, swipeRow, toast, errorToast, isPointerFine } from '../ui.js';
import { user, isHidden, setHidden, setStatus, restoreWork, saveSettings } from '../store.js';
import { statusButtons } from '../flows.js';
import { workLink, coverOf, colorOf, favStar } from './common.js';

// スワイプで「気になる」（きっかけの入力は出さず、「元に戻す」を出す）
async function swipeKeep(id) {
  const prev = user.works.get(id) ? { ...user.works.get(id) } : null;
  if (prev) { toast(`すでに「${LABEL[prev.status]}」に入っています`); app.render(); return; }
  try {
    await setStatus(id, 'KEEP'); app.render();
    toast('「気になる」に入れました', 'info', { label: '元に戻す', onclick: async () => { await restoreWork(id, prev); app.render(); } });
  } catch (e) { errorToast(e); }
}
async function swipeHide(id, v) {
  try {
    await setHidden(id, v); app.render();
    if (v) toast('興味なしにしました', 'info', { label: '元に戻す', onclick: async () => { await setHidden(id, false); app.render(); } });
    else toast('元に戻しました');
  } catch (e) { errorToast(e); }
}

// w：ix.works の作品（候補・読切を含む）／meta：説明の行の配列／extra：ボタンの後ろに足すもの
// swipe：'both'（左＝興味なし・右＝気になる）、'keep'（右＝気になるだけ）、'none'
export function itemRow(w, { meta = [], extra = [], swipe = 'both' } = {}) {
  const hidden = isHidden(w.work_id);
  // 「気になる」「読んだ」に入れた作品は、興味なしにできない（隠す意味がないため）
  const recorded = user.works.has(w.work_id);
  const canHide = swipe === 'both' && !recorded;
  // パソコンでは、スワイプの代わりに「興味なし」「元に戻す」のボタンを並びの右端に出す
  const pc = isPointerFine() && swipe !== 'none';
  const hideBtn = !pc ? null
    : hidden ? h('button', { class: 'btn btn-s btn-hide', onclick: () => swipeHide(w.work_id, false) }, '元に戻す')
    : canHide ? h('button', { class: 'btn btn-s btn-hide', onclick: () => swipeHide(w.work_id, true) }, '興味なし') : null;
  const content = h('div', { class: 'item' + (hidden ? ' is-hidden' : '') },
    workLink(w.work_id, coverTile(w.title, { small: true, src: coverOf(w.work_id), color: colorOf(w.work_id) }), 'item-cover'),
    h('div', { class: 'item-main' },
      h('div', { class: 'item-head' },
        workLink(w.work_id, h('span', { class: 'result-title' }, w.title), 'result-title-link'), favStar(`work:${w.work_id}`, w.title)),
      meta.filter(Boolean).map(m => h('p', { class: 'note' }, m)),
      hidden ? h('p', { class: 'note strong' }, pc ? '興味なしにしています' : '興味なしにしています（右にスワイプで戻せます）') : null,
      h('div', { class: 'item-actions' },
        statusButtons(w.work_id), extra, hideBtn)));
  if (swipe === 'none') return swipeRow(content);
  if (hidden) return swipeRow(content, { right: { label: '元に戻す', onDone: () => swipeHide(w.work_id, false) } });
  return swipeRow(content, {
    left: canHide ? { label: '興味なし', onDone: () => swipeHide(w.work_id, true) } : null,
    right: { label: '気になる', onDone: () => swipeKeep(w.work_id) },
  });
}

// 隠したものを見る切り替え（一覧の上に出す）
export function hiddenToggle(count, showing, onToggle) {
  if (!count) return null;
  return h('button', { class: 'chip' + (showing ? ' is-on' : ''), 'aria-pressed': String(showing), onclick: onToggle },
    showing ? `興味なしにした${count}件を表示中` : `興味なしにした${count}件を見る`);
}

export function readLink(url) {
  return url ? h('a', { class: 'btn btn-s btn-link', href: url, target: '_blank', rel: 'noopener' }, 'サイトで読む ↗') : null;
}

// スワイプの案内（その場所で初めて見たときだけ。「わかった」で次から出ない）
// kind：'both'（← 興味なし ／ 気になる →）、'keep'（気になる →）、'restore'（元に戻す →）
export function swipeHint(kind) {
  const seen = user.settings.hints_seen || [];
  if (seen.includes(kind) || isPointerFine()) return null; // パソコンではスワイプしないので出さない
  const text = { both: ['← 左にスワイプで 興味なし', '右にスワイプで 気になる →'], keep: ['', '右にスワイプで 気になる →'], restore: ['', '隠した行は、右にスワイプで 元に戻す →'] }[kind];
  // 説明そのものを練習台にする：左右どちらにスワイプしても消え、次から出ない
  const done = async () => { try { await saveSettings({ hints_seen: [...seen, kind] }); app.render(); } catch (e) { errorToast(e); } };
  const inner = h('div', { class: 'swipe-hint', role: 'note' },
    h('span', { class: 'hint-l' }, text[0]), h('span', { class: 'hint-r' }, text[1]),
    h('span', { class: 'hint-try' }, 'この説明をスワイプすると消えます'));
  const ul = h('ul', { class: 'plain-list swipe-hint-wrap' },
    swipeRow(inner, { left: { label: 'わかった', onDone: done }, right: { label: 'わかった', onDone: done } }));
  return ul;
}
