// S-04 作品詳細：状態、きっかけ、入手方法、アニメから原作を読む、巻一覧／話一覧
import { tagRow } from './tags.js';
import { similarSections } from './similar.js';
import { isClassicId, classicsReady, loadClassics, ensureVolumes } from '../classics.js';
import { app, LABEL } from '../state.js';
import { h, coverTile, sectionHead, toast, errorToast, confirmSheet, openSheet, bindLongPress, helpToggle, icon, isPointerFine } from '../ui.js';
import { user, setSeasonWatched, deleteWorkRecord, markWorkSeen } from '../store.js';
import {
  statusButtons, changeStatus, openRecommendationSheet, openAcquisitionSheet, acquisitionText, effectiveVolumeAcq, markVolumes, markChapters,
} from '../flows.js';
import {
  animeForChapter, animeForVolume, chaptersForEpisode, continuationFor, seasonFullyConfirmed,
  placeOriginals, unconfirmedMark, volumeLabel,
} from '../lib/mapping.js';
import { needsChapterFile, loadChapterFile, chaptersState } from '../lib/chapters.js';
import { hero, readStats, readStatusText, backButton, newSince, autoMark, authorLinks, coverOf, colorOf, favStar } from './common.js';

// 作品ごとに「どの話を選んでいるか」（調べるための操作。保存しない＝視聴記録にしない）
const picked = new Map();
// 開いている巻
const openVolumes = new Set();

function chapterRangeOfVolume(volumeId) {
  const chs = app.ix.chaptersByVolume.get(volumeId) || [];
  if (!chs.length) return '';
  return chs.length === 1 ? chs[0].label : `${chs[0].label}〜${chs.at(-1).label}`;
}

function animeRefText(r) {
  const mark = unconfirmedMark(r.episode);
  if (r.kind === 'カット') return `カット（${r.season.name}）${mark}`;
  const base = `${r.season.name} ${r.episode ? r.episode.label : ''}`.trim();
  return (r.kind === '一部対応' ? `${base}（一部対応${r.note ? '：' + r.note : ''}）` : `${base}${r.note ? '（' + r.note + '）' : ''}`) + mark;
}

// ---- 続きの目安の表示 ----
function continuationBox(c) {
  if (c.type === 'unknown') {
    return h('div', { class: 'box stack-s' },
      h('p', { class: 'label' }, '続きを読む目安'),
      h('p', { class: 'body' }, c.reason));
  }
  const where = `${c.chapter.label}${c.volume ? `（${volumeLabel(c.volume)}に収録）` : '（収録巻は未登録）'}`;
  let lead, sub;
  if (c.type === 'manual') { lead = `${where}から`; sub = '運営者が確認して指定した続きの目安です。'; }
  else if (c.type === 'partial') { lead = `${where}から`; sub = `この話はアニメで途中まで映像化されています${c.note ? `（${c.note}）` : ''}。この話の頭から読むのがおすすめです。`; }
  else { lead = `${where}から`; sub = '確認済みの対応から計算した目安です。'; }
  return h('div', { class: 'box box-point stack-s' },
    h('p', { class: 'label' }, '続きを読む目安'),
    h('p', { class: 'point' }, lead),
    h('p', { class: 'note' }, sub, c.original ? ' この回はアニメオリジナルのため、直前までの原作対応をもとにしています。' : ''));
}

function episodeResult(ep) {
  const statusLine = {
    確認済み: '原作との対応：確認済み', 一部確認: '原作との対応：一部だけ確認済み',
    未確認: '原作との対応：未確認', アニメオリジナル: 'アニメオリジナル回（原作に対応する話はありません）',
  }[ep.coverage_status];
  const ranges = chaptersForEpisode(app.ix, ep.episode_id);
  return h('div', { class: 'stack-s episode-result', 'aria-live': 'polite' },
    h('p', { class: 'body strong' }, statusLine),
    ranges.length ? h('ul', { class: 'plain-list stack-s' }, ranges.map(r => h('li', { class: 'range-row' },
      h('span', { class: 'body' }, r.label),
      h('span', { class: 'note' }, [
        r.volumes.length ? r.volumes.map(volumeLabel).join('・') + 'に収録' : '',
        r.hasUnknownVolume ? '収録巻が未登録の話を含みます' : '',
      ].filter(Boolean).join('／')),
      r.kind === '一部対応' ? h('span', { class: 'tag-note' }, `一部対応${r.note ? '：' + r.note : ''}`) : (r.note ? h('span', { class: 'tag-note' }, r.note) : null)))) : null,
    ep.note ? h('p', { class: 'note' }, `補足：${ep.note}`) : null,
    continuationBox(continuationFor(app.ix, ep.episode_id)));
}

// シーズンの「続き」（管理表で運営者が入れた目安）。話ごとの対応がまだなくても出せる
function seasonContinue(s) {
  const cour = app.master.current_cour;
  const airing = !!(cour && s.cour === cour.id);
  const vol = s.continue_volume_id ? app.ix.volumes.get(s.continue_volume_id) : null;
  const ch = s.continue_chapter_no != null ? `第${s.continue_chapter_no}話` : '';
  if (!vol && !ch) {
    return airing ? h('p', { class: 'note' }, '放送中です。続きの目安は、確認でき次第ここに出します。') : null;
  }
  const where = [vol ? volumeLabel(vol) : '', ch].filter(Boolean).join('・');
  const notes = [airing ? '放送中のため、最新の放送回までの目安です。' : 'このシーズンを最後まで観たら、ここから読めます。'];
  if (s.continue_provisional ?? s.provisional) notes.push('確認中の情報です。');
  return h('div', { class: 'box box-point stack-s' },
    h('p', { class: 'label' }, airing ? 'いま放送中の話の続き' : 'このシーズンの続き'),
    h('p', { class: 'point' }, `${where}から`),
    h('p', { class: 'note' }, notes.join(' ')));
}

function seasonCard(work, s) {
  const eps = app.ix.episodesBySeason.get(s.season_id) || [];
  const registered = user.works.has(work.work_id);
  const watched = !!user.seasons.get(s.season_id)?.is_watched;
  const watchBtn = h('button', {
    class: 'toggle watch' + (watched ? ' is-on' : ''), 'aria-pressed': String(watched), 'aria-label': watched ? `${s.name}を観た（押すと取り消し）` : `${s.name}を観たら押す`,
    onclick: async () => {
      if (!registered) { toast('視聴を記録するには、先に「気になる」か「読んだ」にしてください'); return; }
      try { await setSeasonWatched(work.work_id, s.season_id, !watched); app.render(); } catch (e) { errorToast(e); }
    },
  }, watched ? '✓ 観た' : '観た？');
  const pickKey = s.season_id;
  const cur = picked.get(pickKey) || '';
  const select = h('select', { class: 'input', 'aria-label': `${s.name}の話数を選ぶ`, onchange: (e) => { picked.set(pickKey, e.target.value); app.render(); } },
    h('option', { value: '' }, eps.length ? `${s.name}の何話まで観た？` : '話が登録されていません'),
    eps.map(e => h('option', { value: e.episode_id, selected: e.episode_id === cur }, `${s.name} ${e.label}${e.coverage_status === 'アニメオリジナル' ? '（オリジナル）' : e.coverage_status === '未確認' ? '（未確認）' : ''}`)));
  const ep = cur && app.ix.episodes.get(cur);
  const originals = eps.filter(e => e.coverage_status === 'アニメオリジナル');
  const finale = seasonFullyConfirmed(app.ix, s.season_id) && eps.length ? continuationFor(app.ix, eps.at(-1).episode_id) : null;
  // このシーズンで映像化された原作の範囲（話ごと）
  const coverRows = eps.map(e => {
    const rs = chaptersForEpisode(app.ix, e.episode_id).filter(r => r.kind !== 'カット');
    const text = e.coverage_status === 'アニメオリジナル' ? 'アニメオリジナル'
      : rs.length ? rs.map(r => `${r.volumes.length ? r.volumes.map(volumeLabel).join('・') + ' ' : ''}${r.label}${r.kind === '一部対応' ? '（一部）' : ''}`).join('、')
      : e.coverage_status === '未確認' ? '未確認' : '—';
    // 範囲が入っていても、確認が終わっていない話には印を付ける（確定した情報に見せないため）
    const mark = rs.length ? unconfirmedMark(e) : '';
    return h('tr', {}, h('td', { class: 'num' }, e.label), h('td', {}, text, mark ? h('span', { class: 'muted' }, mark) : null));
  });
  const coverage = eps.length ? h('details', { class: 'coverage' },
    h('summary', { class: 'label' }, `${s.name}の話ごとの原作の範囲`),
    h('table', { class: 'coverage-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'アニメ'), h('th', {}, '原作'))), h('tbody', {}, coverRows))) : null;
  return h('div', { class: 'box stack' },
    h('div', { class: 'season-head' },
      h('div', { class: 'stack-xs' },
        h('h3', { class: 'heading' }, s.name),
        h('span', { class: 'note' }, [s.kind, s.episode_count != null ? `全${s.episode_count}話` : '全話数は未確認'].join('・'))),
      watchBtn),
    finale ? h('div', { class: 'stack-s' }, h('p', { class: 'note' }, '最終話まで観た場合'), continuationBox(finale)) : seasonContinue(s),
    eps.length ? h('div', { class: 'stack-s' }, h('label', { class: 'label' }, '観た話から原作を調べる'), select)
      : h('p', { class: 'note' }, (s.continue_volume_id || s.continue_chapter_no != null) ? '話ごとの原作の範囲は、まだ登録されていません。' : 'このシーズンの話はまだ登録されていません。'),
    ep ? episodeResult(ep) : null,
    coverage,
    originals.length ? h('p', { class: 'note' }, `アニメオリジナル回：${originals.map(e => e.label).join('・')}`) : null);
}

function volumeRow(work, v) {
  const uv = user.volumes.get(v.volume_id);
  const isRead = !!uv?.is_read;
  const acq = effectiveVolumeAcq(work.work_id, v.volume_id);
  const anime = animeForVolume(app.ix, v.volume_id);
  const open = openVolumes.has(v.volume_id);
  const volList = app.ix.volumesByWork.get(work.work_id) || [];

  const openBulkMenu = () => {
    const idx = volList.findIndex(x => x.volume_id === v.volume_id);
    const close = openSheet(`${volumeLabel(v)}の既読`, h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: async () => {
        close();
        const ok = await confirmSheet({ title: 'この巻まで既読', message: `1巻目から${volumeLabel(v)}まで（${idx + 1}冊）を既読にします。後ろの巻はそのままです。`, okLabel: '既読にする' });
        if (ok) await markVolumes(work.work_id, volList.slice(0, idx + 1).map(x => x.volume_id), true);
      } }, 'この巻まで既読にする'),
      h('button', { class: 'btn', onclick: async () => { close(); await markVolumes(work.work_id, [v.volume_id], !isRead); } }, isRead ? 'この巻だけ未読に戻す' : 'この巻だけ既読にする')));
  };
  const check = h('button', { class: 'read-check' + (isRead ? ' is-on' : ''), 'aria-pressed': String(isRead), 'aria-label': `${volumeLabel(v)}を${isRead ? '未読に戻す' : '既読にする'}（長押しで一括操作）` },
    h('span', { class: 'read-text' }, isRead ? '✓ 既読' : '読んだ？'));
  bindLongPress(check, openBulkMenu, () => markVolumes(work.work_id, [v.volume_id], !isRead));

  const chapters = app.ix.chaptersByVolume.get(v.volume_id) || [];
  return h('li', { class: 'vol' },
    h('div', { class: 'vol-main' },
      coverTile(volumeLabel(v), { small: true, src: v.cover, color: colorOf(v.work_id) }),
      h('div', { class: 'vol-info stack-xs' },
        h('button', { class: 'vol-title', 'aria-expanded': String(open), onclick: () => { open ? openVolumes.delete(v.volume_id) : openVolumes.add(v.volume_id); app.render(); } },
          h('span', { class: 'heading' }, volumeLabel(v)), icon('chevron', 16)),
        v.origin === '自動取得' ? h('span', { class: 'note' }, autoMark(), ` ${(v.fetched_at || '').slice(0, 10).replaceAll('-', '/')}に自動で追加`) : null,
        chapters.length ? h('span', { class: 'note' }, `収録：${chapterRangeOfVolume(v.volume_id)}${v.chapters_complete ? '' : '（登録分）'}`) : h('span', { class: 'note' }, '収録話は未登録'),
        anime.length ? h('span', { class: 'note' }, 'アニメ：', anime.map(a => [a.season.name, a.text, a.partial ? '（一部対応あり）' : '', a.unconfirmed ? '（未確認を含む）' : '', a.cut ? `（カット：${a.season.name}）` : ''].join(' ').trim()).join('／')) : null,
        user.works.has(work.work_id) ? h('span', { class: 'note' }, `入手：${acquisitionText(acq.acq, acq.appId)}${acq.own ? '（この巻だけ）' : ''}`) : null),
      check),
    h('div', { class: 'vol-actions' },
      h('button', { class: 'btn btn-s', onclick: openBulkMenu }, '一括既読'),
      user.works.has(work.work_id) ? h('button', { class: 'btn btn-s', onclick: () => openAcquisitionSheet({ workId: work.work_id, volumeId: v.volume_id, title: `${volumeLabel(v)}の入手方法` }) }, '入手方法') : null),
    open ? chapterList(chapters, '収録話はまだ登録されていません。') : null);
}

// readWorkId を渡すと、話ごとの「読んだ？」を付ける（Web連載。長押しで「この話まで既読」）
function chapterList(chapters, emptyText, readWorkId = null) {
  if (!chapters.length) return h('p', { class: 'note' }, emptyText);
  const pc = !!readWorkId && isPointerFine();
  return h('ul', { class: 'chapter-list' + (readWorkId ? ' with-read' : '') + (pc ? ' with-upto' : '') }, chapters.map((c, idx) => {
    const refs = animeForChapter(app.ix, c.chapter_id);
    let check = null, upto = null;
    if (readWorkId) {
      const isRead = !!user.chapters.get(c.chapter_id)?.is_read;
      check = h('button', { class: 'read-check read-check-s' + (isRead ? ' is-on' : ''), 'aria-pressed': String(isRead), 'aria-label': `${c.label}を${isRead ? '未読に戻す' : '既読にする'}（長押しで「この話まで既読」）` },
        h('span', { class: 'read-text' }, isRead ? '✓ 既読' : '読んだ？'));
      const uptoHere = async () => {
        const ok = await confirmSheet({ title: 'この話まで既読', message: `最初の話から${c.label}まで（${idx + 1}話）を既読にします。`, okLabel: '既読にする' });
        if (ok) await markChapters(readWorkId, chapters.slice(0, idx + 1).map(x => x.chapter_id), true);
      };
      bindLongPress(check, uptoHere, () => markChapters(readWorkId, [c.chapter_id], !isRead));
      // パソコンでは、行にマウスを乗せると「ここまで既読」のボタンが出る
      if (pc) upto = h('button', { class: 'btn btn-s btn-upto', onclick: uptoHere }, 'ここまで既読');
    }
    return h('li', { class: 'chapter-row' },
      check,
      h('span', { class: 'body' }, c.label, c.origin === '自動取得' ? autoMark() : null),
      h('span', { class: refs.length ? 'note' : 'note muted' }, refs.length ? refs.map(animeRefText).join('／') : '—'), upto);
  }));
}

function originalRow(items, position) {
  return h('li', { class: 'original-row' },
    h('span', { class: 'tag-note' }, 'アニメオリジナル'),
    h('span', { class: 'note' }, items.map(i => `${i.season.name} ${i.episode.label}`).join('・')),
    h('span', { class: 'note muted' }, position));
}

export function renderDetail(root, workId) {
  // データの更新で作品のIDが変わった作品は、引っ越し先を開く
  workId = app.master.moved?.[workId] || workId;
  // 昔の作品は、データを読んでから描き直す
  if (isClassicId(workId) && !classicsReady(workId)) {
    root.append(backButton(), h('p', { class: 'note' }, '作品のデータを読み込んでいます…'));
    loadClassics(workId).then(() => app.render()).catch(errorToast);
    return;
  }
  ensureVolumes(workId);
  const work = app.ix.works.get(workId);
  if (!work) {
    root.append(backButton(), hero('作品が見つかりません', 'データの更新で作品のIDが変わったか、削除された可能性があります。あなたの記録は消さずに残しています。'));
    return;
  }
  // 話の一覧が別ファイルの作品は、読み込んでから描き直す
  if (needsChapterFile(work)) {
    root.append(backButton(), h('p', { class: 'note' }, '話の一覧を読み込んでいます…'));
    loadChapterFile(workId).then(() => { if (decodeURIComponent(location.hash) === `#work-${workId}`) app.render(); });
    return;
  }
  const uw = user.works.get(workId);
  const status = uw ? uw.status : null;
  if (work.is_oneshot) { renderOneshotDetail(root, work, uw); return; }
  const seasons = app.ix.seasonsByWork.get(workId) || [];
  const volumes = app.ix.volumesByWork.get(workId) || [];

  const statusBtn = (s, label) => h('button', {
    class: 'seg-btn' + (status === s ? ' is-on' : ''), 'aria-pressed': String(status === s), 'data-status-btn': `${workId}:${s}`,
    onclick: (e) => changeStatus(workId, s, e.currentTarget),
  }, status === s ? `✓ ${label}` : label);

  const sections = [];
  // 1. 状態
  sections.push(h('section', { class: 'section stack' },
    sectionHead('STATUS', '置き場所'),
    h('div', { class: 'seg', role: 'group', 'aria-label': '置き場所' }, statusBtn('KEEP', '気になる'), statusBtn('CHECK', '読んだ')),
    h('p', { class: 'note' }, status ? `いまは「${LABEL[status]}」にあります。${readStatusText(workId)}（同じボタンをもう一度押すと、記録の確認・やめる）` : 'まだ登録していません。登録すると既読や入手方法を記録できます。')));

  if (uw) {
    // 2. きっかけ 3. 入手方法
    const rec = uw.rec_source === '人' ? `${uw.rec_person_name}さんのおすすめ` : uw.rec_source === 'SNS' ? 'SNSで見た' : uw.rec_source === 'なし' ? 'きっかけなし' : '未記録';
    sections.push(h('section', { class: 'section stack' },
      sectionHead('RECORD', 'きっかけ・入手方法'),
      h('div', { class: 'kv' }, h('span', { class: 'label' }, 'きっかけ'), h('span', { class: 'body' }, rec),
        h('button', { class: 'btn btn-s', onclick: () => openRecommendationSheet(workId) }, '編集')),
      h('div', { class: 'kv' }, h('span', { class: 'label' }, '入手方法'), h('span', { class: 'body' }, acquisitionText(uw.acquisition, uw.app_id)),
        h('button', { class: 'btn btn-s', onclick: () => openAcquisitionSheet({ workId }) }, '変更'))));
  }

  // 4. アニメから原作を読む
  if (seasons.length) {
    const help = helpToggle('観た話を選ぶと、その話が原作のどこに当たるかと、続きを読む目安を表示します。対応が確認できていない場合や、カット・順序の入れ替えがある場合は、無理に「ここから」と断定せず、分かっている範囲と補足だけを表示します。選んだ話は視聴記録としては保存しません。');
    sections.push(h('section', { class: 'section stack' },
      h('div', { class: 'section-head-row' }, sectionHead('ANIME', 'アニメから原作を読む'), help.btn), help.box,
      seasons.map(s => seasonCard(work, s))));
  }

  // 5. 巻一覧 / 6. 話一覧
  // 単行本の巻が分かっていて、話が1つも登録されていない作品は、巻一覧だけを出す
  if (work.format === 'Web連載' && (!volumes.length || work.ch || (app.ix.chaptersByWork.get(workId) || []).length)) {
    const chapters = app.ix.chaptersByWork.get(workId) || [];
    sections.push(h('section', { class: 'section stack' },
      sectionHead('CHAPTERS', '話一覧（Web連載）'),
      h('p', { class: 'note' }, `登録済み：${work.ch ? work.ch.n : chapters.length}話${work.latest_chapter != null ? `（最新は第${work.latest_chapter}話）` : ''}。既読 ${chapters.filter(c => user.chapters.get(c.chapter_id)?.is_read).length}話。${isPointerFine() ? '行にマウスを乗せて出る「ここまで既読」' : '「読んだ？」の長押し'}で、その話まで まとめて既読にできます。`),
      work.ch && work.ch.total ? h('p', { class: 'note' }, `サイトの表示の都合で、途中の話が抜けています（サイト上は全${work.ch.total}話）。最新の話と最初の話は取れています。`) : null,
      chaptersState(workId) === 'error'
        ? h('p', { class: 'note' }, '話の一覧を読み込めませんでした。通信状態を確認して、開き直してください。')
        : chapterList(chapters, '話はまだ登録されていません。', workId),
      h('p', { class: 'note' }, '「—」は対応するアニメが登録されていない話です。アニメ化されていないとは限りません（未確認の場合があります）。')));
  }
  if (work.format !== 'Web連載' || volumes.length) {
    const st = readStats(workId);
    const place = placeOriginals(app.ix, workId);
    const items = [];
    for (const v of volumes) {
      if (place.before.has(v.volume_id)) items.push(originalRow(place.before.get(v.volume_id), `${volumeLabel(v)}より前の時期`));
      items.push(volumeRow(work, v));
      if (place.after.has(v.volume_id)) items.push(originalRow(place.after.get(v.volume_id), `${volumeLabel(v)}のあとの時期（目安）`));
    }
    sections.push(h('section', { class: 'section stack' },
      sectionHead('VOLUMES', '巻一覧'),
      volumes.length ? h('p', { class: 'note' }, `既読 ${st.read}/${st.total}巻${st.complete ? '' : '（登録済みの巻のみ。刊行済みの巻がすべて登録されているとは限りません）'}`) : h('p', { class: 'note' }, '巻はまだ登録されていません。'),
      volumes.length ? h('ul', { class: 'vol-list' }, items) : null,
      volumes.length ? h('p', { class: 'note' }, `巻名を押すと収録話が開きます。${isPointerFine() ? '' : '既読ボタンの長押し、または'}「一括既読」で「この巻まで既読」にできます。アニメの対応欄が空の話は、未確認の場合があります。`) : null));
  }

  // 削除
  if (uw) {
    sections.push(h('section', { class: 'section' },
      h('button', { class: 'btn btn-danger-outline', onclick: async () => {
        const ok = await confirmSheet({ title: '作品の記録を削除', message: `「${work.title}」の記録（状態・きっかけ・入手方法・既読・視聴）を削除します。作品のデータは残ります。`, okLabel: '削除する', danger: true });
        if (!ok) return;
        try { await deleteWorkRecord(workId); toast('記録を削除しました'); app.render(); } catch (e) { errorToast(e); }
      } }, 'この作品の記録を削除')));
  }

  // 第1.1版（試作）：取得元サイト・新着候補・前回見たあとの更新
  const site = work.site_id ? app.ix.sites.get(work.site_id) : null;
  const cand = work.is_candidate ? app.ix.candidates.get(workId) : null;
  const fresh = uw ? newSince(workId) : { vols: 0, chs: 0 };
  const info = h('div', { class: 'section stack-s' },
    cand ? h('p', { class: 'note' }, `新着候補：${(cand.first_seen_at || '').slice(0, 10).replaceAll('-', '/')}に見つけた新連載（作者：${cand.author}）。まだ巻・話・アニメの情報はありません。`) : null,
    fresh.vols || fresh.chs ? h('div', { class: 'box box-point' }, h('p', { class: 'body strong' }, `${[fresh.vols ? `まだ読んでいない新刊が${fresh.vols}冊` : '', fresh.chs ? `前回見たあとに最新話が${fresh.chs}話` : ''].filter(Boolean).join('・')}あります`)) : null,
    readPlaces(work), tagRow(workId));
  root.append(backButton(),
    h('div', { class: 'detail-hero' }, coverTile(work.title, { src: coverOf(workId), color: colorOf(workId) }), hero(work.title, work.format === 'Web連載' ? (volumes.length ? `Web連載・単行本${volumes.length}巻まで` : 'Web連載（巻なし）') : work.is_classic ? [work.volume_count ? '単行本' : work.from_wiki ? '漫画' : '雑誌掲載', work.publisher, work.year ? `${work.year}年〜` : ''].filter(Boolean).join('・') : '単行本'), favStar(`work:${workId}`, work.title)),
    ...(authorLinks(work.authors || work.author) ? [h('p', { class: 'section-s body' }, authorLinks(work.authors || work.author))] : []),
    ...(work.is_classic && work.magazine ? [h('p', { class: 'note section-s' }, '掲載誌：', h('a', { class: 'btn-link', href: `#search-mag-${encodeURIComponent(work.magazine)}` }, work.magazine), '（出典：Wikidata）')] : []),
    ...(work.is_classic ? [h('p', { class: 'note section-s' }, !work.volume_count ? (work.from_wiki ? '作品名だけが分かっている作品です（出典：Wikidata）。巻の情報はありません。' : '雑誌に載った作品です。単行本の情報はありません。') : work.from_library ? '巻数は、立川まんがぱーくの蔵書検索（2026年12月）にあった数です。' : work.from_ndl ? '巻数は、国立国会図書館のデータ（毎月更新）にあった数です。' : work.from_wiki ? '巻数は Wikidata の情報です。' : '巻数は2022年ごろまでの情報です。その後に出た巻は入っていません。')] : []),
    ...(info.childElementCount ? [info] : []),
    ...sections,
    similarSections(work));
  // 開いたので「新刊あり」「更新あり」の印を消す（この画面の表示はそのまま）
  // 新着の「気になる作品の更新」も、開いたら消えるように、最新話の日付が前回より新しいときも記録する
  if (uw && (fresh.chs || (work.ch?.last || '').slice(0, 10) > (uw.seen_at || '').slice(0, 10))) markWorkSeen(workId).catch(() => {});
}

// 読切の詳細（巻・アニメはない。気になる＝あとで読む、読んだ＝読んだ）
function renderOneshotDetail(root, work, uw) {
  const site = work.site_id ? app.ix.sites.get(work.site_id) : null;
  root.append(backButton(),
    h('div', { class: 'detail-hero' }, coverTile(work.title, { src: work.cover, color: colorOf(work.oneshot_id || work.work_id) }), hero(work.title, '読切'), favStar(`work:${work.work_id}`, work.title)),
    h('div', { class: 'section stack-s' },
      authorLinks(work.authors) ? h('p', { class: 'body' }, authorLinks(work.authors)) : null,
      h('p', { class: 'note' }, [work.published_at ? `${work.published_at.replaceAll('-', '/')} 公開` : '', site ? site.name : ''].filter(Boolean).join('・')),
      work.award_name ? h('p', { class: 'tag-award' }, `受賞：${work.award_name} ${work.award_rank}`) : null,
      h('div', { class: 'choice-row' }, statusButtons(work.work_id, { small: false })),
      h('p', { class: 'note' }, uw ? (uw.status === 'CHECK' ? '読んだ読切です。' : 'あとで読む読切です。') + '同じボタンをもう一度押すと、記録の確認・やめる。' : '「気になる」であとで読む、「読んだ」で読んだ記録になります。'),
      readPlaces(work)));
}

// ---- 読める場所（2026-12-24）：サービスのアイコンを並べる。複数あればすべて ----
// 公式ロゴは使用条件を確認中のため、いまは仮のアイコン（頭文字＋色）
const APP_COLORS = ['#EA5415', '#009968', '#065192', '#8A5A00', '#6B3FA0', '#B0306A', '#2F6F73', '#444444'];
function appIcon(name, key) {
  let n = 0; for (const ch of key) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const label = name.replace(/^【テスト】/, '');
  return h('span', { class: 'app-icon', style: `background:${APP_COLORS[n % APP_COLORS.length]}`, 'aria-hidden': 'true' }, label.slice(0, 2));
}
export function readPlaces(work) {
  const places = [];
  if (work.site_id && work.url) { const s = app.ix.sites.get(work.site_id); if (s) places.push({ name: s.name, key: s.site_id, url: work.url }); }
  for (const r of work.read_at || []) {
    const a = (app.master.reading_apps || []).find(x => x.app_id === r.app_id);
    if (a && !places.some(p => p.key === a.app_id)) places.push({ name: a.name, key: a.app_id, url: r.url || null });
    // 「URLメモ」から足した作品：アプリの登録がないサイトは、サイト名とURLで出す
    else if (!a && r.label && r.url && !places.some(p => p.url === r.url)) places.push({ name: r.label, key: r.url, url: r.url });
  }
  if (!places.length) return null;
  return h('div', { class: 'stack-s read-places' },
    h('p', { class: 'label' }, '読める場所'),
    h('ul', { class: 'app-icons' }, places.map(p => h('li', {},
      p.url ? h('a', { class: 'app-icon-link', href: p.url, target: '_blank', rel: 'noopener', 'aria-label': `${p.name}で読む（新しいタブ）` }, appIcon(p.name, p.key), h('span', { class: 'app-icon-name' }, p.name.replace(/^【テスト】/, '')))
        : h('span', { class: 'app-icon-link' }, appIcon(p.name, p.key), h('span', { class: 'app-icon-name' }, p.name.replace(/^【テスト】/, '')))))),
    h('p', { class: 'note' }, 'アイコンは仮のものです（公式ロゴは使い方のルールを確認してから使います）。'));
}
