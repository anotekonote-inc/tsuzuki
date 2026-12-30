// 登録・状態変更の流れ（要件6）と、きっかけ入力（M-01）・入手方法入力（M-02）。
import { app, LABEL } from './state.js';
import { h, icon, openSheet, confirmSheet, toast, errorToast, toastOnce, fxMark, fxRecent } from './ui.js';
import {
  user, setStatus, setRecommendation, setWorkAcquisition, setVolumeAcquisition, setVolumesRead, setChaptersRead, saveSettings, deleteWorkRecord,
} from './store.js';

export const ACQ_LABELS = {
  paper_buy: '紙の本を購入',
  paper_borrow: '紙の本を借りた',
  manga_cafe: '漫画喫茶',
  digital: '電子書籍・漫画アプリ',
  other: 'その他',
};

export function appName(appId) {
  const a = appId && app.ix.apps.get(appId);
  return a ? a.name : (appId ? '（登録されていないサービス）' : '');
}

export function acquisitionText(acq, appId) {
  if (!acq) return '未設定';
  if (acq === 'digital') return appId ? `電子：${appName(appId)}` : '電子（サービス未選択）';
  return ACQ_LABELS[acq] || '未設定';
}

// 巻の入手方法（個別設定がなければ作品の設定を引き継ぐ）
export function effectiveVolumeAcq(workId, volumeId) {
  const v = user.volumes.get(volumeId);
  if (v && v.acquisition) return { acq: v.acquisition, appId: v.app_id, own: true };
  const w = user.works.get(workId);
  return { acq: w ? w.acquisition : null, appId: w ? w.app_id : null, own: false };
}

// ---- M-01 きっかけ入力 ----
// 3つのボタン（人のおすすめ／SNSで見た／きっかけなし）。人を選んだときだけ名前の欄と、最近の名前が出る
export function openRecommendationSheet(workId) {
  const w = user.works.get(workId);
  // 最近使った名前（記録を新しい順に見て、重ならないように3人まで）
  const recent = [...user.works.values()].filter(x => x.rec_source === '人' && x.rec_person_name && x.work_id !== workId)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(x => x.rec_person_name)
    .filter((n, i, arr) => arr.indexOf(n) === i).slice(0, 3);
  let mode = w?.rec_source === '人' ? '人' : null;
  const input = h('input', { type: 'text', class: 'input', placeholder: '例：さとうさん', value: w?.rec_source === '人' ? (w.rec_person_name || '') : '', 'aria-label': 'おすすめしてくれた人の名前', autocomplete: 'off' });
  const err = h('p', { class: 'field-error', hidden: true });
  input.addEventListener('input', () => { err.hidden = true; });
  const save = async (source, name) => {
    if (source === '人' && !(name ?? input.value).trim()) { err.textContent = '名前を入れるか、下の名前から選んでください'; err.hidden = false; input.focus(); return; }
    try { await setRecommendation(workId, source, name ?? input.value); close(); toastOnce('rec', 'きっかけを記録しました'); app.render(); }
    catch (e) { errorToast(e); }
  };
  const personBox = h('div', { class: 'box stack-s' });
  const renderPerson = () => {
    personBox.hidden = mode !== '人';
    personBox.replaceChildren(
      h('label', { class: 'label' }, 'おすすめしてくれた人'),
      h('div', { class: 'inline-form' }, input, h('button', { class: 'btn btn-final', onclick: () => save('人') }, '記録')),
      err,
      recent.length ? h('div', { class: 'stack-xs' }, h('p', { class: 'note' }, '最近の名前（押すとそのまま記録）'),
        h('div', { class: 'chips' }, recent.map(n => h('button', { class: 'chip', onclick: () => save('人', n) }, n)))) : null);
    if (mode === '人') setTimeout(() => input.focus(), 30);
  };
  const choice = (label, on, fn) => h('button', { class: 'seg-btn' + (on ? ' is-on' : ''), 'aria-pressed': String(on), onclick: fn }, label);
  const segs = h('div', { class: 'seg', role: 'group', 'aria-label': 'きっかけ' });
  const renderSegs = () => segs.replaceChildren(
    choice('人のおすすめ', mode === '人', () => { mode = '人'; renderSegs(); renderPerson(); }),
    choice('SNSで見た', w?.rec_source === 'SNS', () => save('SNS')),
    choice('きっかけなし', w?.rec_source === 'なし', () => save('なし')));
  renderSegs(); renderPerson();
  const content = h('div', { class: 'stack' },
    h('p', { class: 'body' }, 'この作品を知ったきっかけは？'),
    segs, personBox,
    h('div', { class: 'row-end' }, h('button', { class: 'btn btn-ghost', onclick: () => close() }, 'あとで')));
  const close = openSheet('きっかけ', content, { onClose: () => app.render() });
}

// ---- 入手方法をボタンのすぐ上で選ぶ（指を上下に動かさない） ----
const ACQ_ICONS = { paper_buy: 'book', paper_borrow: 'borrow', manga_cafe: 'cup', digital: 'phone', other: 'dots' };
const ACQ_SHORT = { paper_buy: '紙で購入', paper_borrow: '借りた', manga_cafe: '漫画喫茶', digital: '電子', other: 'その他' };
export function openQuickAcquisition(workId, anchor) {
  if (!anchor || !anchor.getBoundingClientRect) { openAcquisitionSheet({ workId }); return; }
  document.querySelectorAll('.pop-wrap').forEach(x => x.remove());
  const wrap = h('div', { class: 'pop-wrap', onclick: (e) => { if (e.target === wrap) done(); } });
  const pop = h('div', { class: 'pop', role: 'dialog', 'aria-label': '入手方法' });
  let remember = false;
  const done = () => { wrap.remove(); app.render(); };
  const saveAcq = async (acq, appId) => {
    try {
      await setWorkAcquisition(workId, acq, appId);
      const st = {}; if (appId) st.last_app_id = appId; if (remember) st.default_acq = { acq, app_id: appId || null };
      if (Object.keys(st).length) await saveSettings(st);
      (remember ? toast(`入手方法：${acquisitionText(acq, appId)}（次からも自動で入れます）`) : toastOnce('acq', `入手方法：${acquisitionText(acq, appId)}`));
      done();
    } catch (e) { errorToast(e); }
  };
  const rememberBox = () => h('label', { class: 'pop-remember' },
    h('input', { type: 'checkbox', onchange: (e) => { remember = e.target.checked; } }), h('span', {}, '次からもこれにする'));
  const showMain = () => pop.replaceChildren(
    h('p', { class: 'label' }, 'どうやって読む？'),
    h('div', { class: 'pop-icons' }, Object.keys(ACQ_SHORT).map(k => h('button', { class: 'pop-icon', onclick: () => (k === 'digital' ? showApps() : saveAcq(k, null)) }, icon(ACQ_ICONS[k], 24), h('span', {}, ACQ_SHORT[k])))),
    h('div', { class: 'pop-foot' }, rememberBox(), h('button', { class: 'btn btn-s btn-ghost', onclick: done }, 'あとで')));
  const showApps = () => {
    const hidden = new Set(user.settings.hidden_app_ids || []);
    const last = user.settings.last_app_id;
    const apps = app.ix.appsSorted.filter(a => !hidden.has(a.app_id)).sort((a, b) => (b.app_id === last) - (a.app_id === last));
    pop.replaceChildren(
      h('p', { class: 'label' }, 'どのサービス？'),
      h('div', { class: 'chips pop-apps' }, apps.map(a => h('button', { class: 'chip' + (a.app_id === last ? ' is-on' : ''), onclick: () => saveAcq('digital', a.app_id) }, a.name, a.app_id === last ? '（前回）' : ''))),
      h('div', { class: 'pop-foot' }, rememberBox(), h('button', { class: 'btn btn-s btn-ghost', onclick: showMain }, '← もどる')));
  };
  showMain();
  wrap.append(pop); document.body.append(wrap);
  // ボタンの上に置く（はみ出すときは下に）
  const r = anchor.getBoundingClientRect(), pw = Math.min(340, window.innerWidth - 24);
  pop.style.width = pw + 'px';
  pop.style.left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left + r.width / 2 - pw / 2)) + 'px';
  const ph = pop.offsetHeight;
  pop.style.top = (r.top - ph - 8 > 8 ? r.top - ph - 8 : Math.min(window.innerHeight - ph - 8, r.bottom + 8)) + 'px';
}

// ---- KEEP／CHECKをもう一度押したとき：今の記録を見て、直す・やめる ----
export function openRecordSheet(workId) {
  const w = user.works.get(workId);
  const title = app.ix.works.get(workId)?.title || '';
  const rec = w.rec_source === '人' ? `${w.rec_person_name}さんのおすすめ` : w.rec_source === 'SNS' ? 'SNSで見た' : w.rec_source === 'なし' ? 'きっかけなし' : '未記録';
  const content = h('div', { class: 'stack' },
    h('p', { class: 'body strong' }, title),
    h('div', { class: 'box stack-s' },
      h('div', { class: 'kv' }, h('span', { class: 'label' }, '置き場所'), h('span', { class: 'body' }, w.status === 'KEEP' ? '気になる（これから読みたい）' : '読んだ（読んでいる・読み終えた）')),
      h('div', { class: 'kv' }, h('span', { class: 'label' }, 'きっかけ'), h('span', { class: 'body' }, rec), h('button', { class: 'btn btn-s', onclick: () => { close(); openRecommendationSheet(workId); } }, '直す')),
      h('div', { class: 'kv' }, h('span', { class: 'label' }, '入手方法'), h('span', { class: 'body' }, acquisitionText(w.acquisition, w.app_id)), h('button', { class: 'btn btn-s', onclick: () => { close(); openAcquisitionSheet({ workId }); } }, '直す'))),
    h('div', { class: 'row-end' },
      h('button', { class: 'btn btn-danger-outline', onclick: async () => {
        close();
        const ok = await confirmSheet({ title: `「${LABEL[w.status]}」をやめる`, message: `「${title}」を「${LABEL[w.status]}」から外します。この作品の記録（きっかけ・入手方法・既読・視聴）も消えます。`, okLabel: `「${LABEL[w.status]}」をやめる`, danger: true });
        if (!ok) return;
        try { await deleteWorkRecord(workId); toast(`「${LABEL[w.status]}」から外しました`); app.render(); } catch (e) { errorToast(e); }
      } }, `「${LABEL[w.status]}」をやめる`),
      h('button', { class: 'btn btn-final', onclick: () => close() }, 'とじる')));
  const close = openSheet('この作品の記録', content, { onClose: () => app.render() });
}

// ---- M-02 入手方法入力 ----
// target: { workId } で作品の既定値、{ workId, volumeId } で巻の上書き
export function openAcquisitionSheet({ workId, volumeId = null, title }) {
  const isVol = !!volumeId;
  const cur = isVol ? (user.volumes.get(volumeId) || {}) : (user.works.get(workId) || {});
  let selected = cur.acquisition || null;
  let selectedApp = cur.app_id || null;
  const hidden = new Set(user.settings.hidden_app_ids || []);
  const appArea = h('div', { class: 'stack-s' });
  const err = h('p', { class: 'field-error', hidden: true });

  const renderApps = () => {
    appArea.replaceChildren();
    if (selected !== 'digital') return;
    const apps = app.ix.appsSorted.filter(a => !hidden.has(a.app_id) || a.app_id === selectedApp);
    appArea.append(h('p', { class: 'label' }, 'どのサービス？'),
      h('div', { class: 'chips' }, apps.map(a => h('button', {
        class: 'chip chip-toggle' + (a.app_id === selectedApp ? ' is-on' : ''), 'aria-pressed': String(a.app_id === selectedApp),
        onclick: () => { selectedApp = a.app_id; err.hidden = true; renderApps(); },
      }, a.name))));
  };
  const options = h('div', { class: 'select-cards' });
  const renderOptions = () => {
    options.replaceChildren(...Object.entries(ACQ_LABELS).map(([k, label]) => h('button', {
      class: 'select-card' + (selected === k ? ' is-on' : ''), 'aria-pressed': String(selected === k),
      onclick: () => { selected = k; if (k !== 'digital') selectedApp = null; err.hidden = true; renderOptions(); renderApps(); },
    }, label)));
  };
  renderOptions(); renderApps();

  const save = async () => {
    if (!selected) { err.textContent = '入手方法を選んでください'; err.hidden = false; return; }
    if (selected === 'digital' && !selectedApp) { err.textContent = 'サービスを選んでください（なければ「その他」）'; err.hidden = false; return; }
    try {
      if (isVol) await setVolumeAcquisition(workId, volumeId, selected, selectedApp);
      else await setWorkAcquisition(workId, selected, selectedApp);
      close(); toastOnce('acq', '入手方法を記録しました'); app.render();
    } catch (e) { errorToast(e); }
  };
  const resetToWork = async () => {
    try { await setVolumeAcquisition(workId, volumeId, undefined); close(); toast('作品の設定に戻しました'); app.render(); }
    catch (e) { errorToast(e); }
  };
  const content = h('div', { class: 'stack' },
    h('p', { class: 'body' }, isVol ? 'この巻だけ、作品とは別の入手方法にします。' : 'この作品をどこで・どうやって読むかを記録します。巻ごとに変えることもできます。'),
    options, appArea, err,
    h('div', { class: 'row-end' },
      isVol && cur.acquisition ? h('button', { class: 'btn', onclick: resetToWork }, '作品の設定に戻す') : null,
      h('button', { class: 'btn', onclick: () => close() }, 'あとで'),
      h('button', { class: 'btn btn-final', onclick: save }, '記録する')));
  const close = openSheet(title || (isVol ? '巻の入手方法' : '入手方法'), content, { onClose: () => app.render() });
}

// ---- 状態変更（要件6の表）。anchor は押したボタン（入手方法をその上に出すため） ----
async function afterCheck(workId, anchor) {
  // 読切はサイトで読むものなので、入手方法は聞かない
  if (app.ix.works.get(workId)?.is_oneshot) { toastOnce('st-oneshot', '「読んだ」にしました'); app.render(); return; }
  const d = user.settings.default_acq;
  if (d && d.acq) { await setWorkAcquisition(workId, d.acq, d.app_id); toastOnce('st-check-auto', `「読んだ」にしました（入手方法：${acquisitionText(d.acq, d.app_id)}）`); app.render(); return; }
  app.render();
  // 再描画でボタンが作り直されるので、同じ作品のCHECKボタンを探し直す
  const again = document.querySelector(`[data-status-btn="${CSS.escape(workId)}:CHECK"]`) || anchor;
  openQuickAcquisition(workId, again && again.isConnected ? again : null);
}
export async function changeStatus(workId, next, anchor) {
  const w = user.works.get(workId);
  if (!w || w.status !== next) fxMark(`st:${workId}:${next}`);
  try {
    if (!w) {
      await setStatus(workId, next);
      if (next === 'KEEP') { toastOnce('st-keep', '「気になる」に入れました'); app.render(); openRecommendationSheet(workId); }
      else await afterCheck(workId, anchor);
      return;
    }
    if (w.status === next) { openRecordSheet(workId); return; }
    if (w.status === 'CHECK' && next === 'KEEP') {
      const ok = await confirmSheet({ title: '「気になる」へ戻す', message: 'この作品を「気になる」に戻します。既読・入手方法・きっかけ・アニメの視聴記録はそのまま残ります。', okLabel: '「気になる」へ戻す' });
      if (!ok) return;
      await setStatus(workId, 'KEEP'); toastOnce('st-keep-back', '「気になる」に戻しました'); app.render(); return;
    }
    await setStatus(workId, next);
    if (!w.acquisition) await afterCheck(workId, anchor);
    else { toastOnce('st-check', '「読んだ」に移しました'); app.render(); }
  } catch (e) { errorToast(e); }
}

// KEEP／CHECKボタン（どの画面でも同じ見た目・同じ動き）
export function statusButtons(workId, { small = true } = {}) {
  const st = user.works.get(workId)?.status || null;
  const b = (s) => h('button', {
    class: `btn ${small ? 'btn-s ' : ''}btn-status` + (st === s ? ' is-on' : '') + (st === s && fxRecent(`st:${workId}:${s}`) ? ' fx-pop' : ''), 'aria-pressed': String(st === s), 'data-status-btn': `${workId}:${s}`,
    title: st === s ? 'もう一度押すと、記録の確認・やめる' : '',
    onclick: (e) => { e.preventDefault(); changeStatus(workId, s, e.currentTarget); },
  }, st === s ? `✓ ${LABEL[s]}` : LABEL[s]);
  return [b('KEEP'), b('CHECK')];
}

// 巻を既読／未読にする。KEEP・未登録の作品で既読にすると CHECK へ（要件6）
export async function markVolumes(workId, volumeIds, isRead) {
  const before = user.works.get(workId);
  try {
    const saved = await setVolumesRead(workId, volumeIds, isRead);
    app.render();
    if (isRead && (!before || before.status === 'KEEP')) {
      toastOnce('st-check-read', '既読にしたので、「読んだ」に移しました');
      if (!saved.acquisition) await afterCheck(workId, null);
    }
  } catch (e) { errorToast(e); }
}

// 話を既読／未読にする（Web連載。2026-12-24 追加）。気になる・未登録の作品で既読にすると「読んだ」へ
export async function markChapters(workId, chapterIds, isRead) {
  const before = user.works.get(workId);
  try {
    await setChaptersRead(workId, chapterIds, isRead);
    app.render();
    if (isRead && (!before || before.status === 'KEEP')) toastOnce('st-check-read', '既読にしたので、「読んだ」に移しました');
  } catch (e) { errorToast(e); }
}
