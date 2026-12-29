// 利用者の記録（ユーザーデータ）の読み書き。マスターとは分けて保存する。
// 保存に成功してから画面上の状態を変える（失敗時に成功したように見せない）。
import { isClassicId, loadClassics, ensureVolumes } from './classics.js';
import { getAll, write } from './db.js';

export const USER_DATA_VERSION = 1;
const DEFAULT_SETTINGS = () => ({ key: 'main', hidden_app_ids: [], sort: 'updated', data_version: USER_DATA_VERSION,
  default_acq: null, last_app_id: null, avatar: null,
  // コレクション：「お気に入り」は最初からあり、消せない。items は「work:作品ID」の並び（並べた順）
  collections: [{ id: 'fav', name: 'お気に入り', items: [] }] });

export const user = {
  works: new Map(), volumes: new Map(), seasons: new Map(), notes: new Map(),
  oneshots: new Map(), candidates: new Map(), favorites: new Map(), authors: new Map(),
  chapters: new Map(), log: [],
  settings: DEFAULT_SETTINGS(),
};

// 作品のIDが変わったとき（書き写したリストの作品が、サイトの巡回で見つかった作品に置きかわったとき）の対応表。{ 前のID: 今のID }
let moved = {};
export const setMoved = (m) => { moved = m || {}; };
async function moveRecords() {
  const ops = [];
  for (const [id, w] of [...user.works]) {
    const to = moved[id];
    if (!to) continue;
    const next = user.works.get(to) || { ...w, work_id: to };
    ops.push({ store: 'user_works', put: next }, { store: 'user_works', del: id });
    user.works.delete(id); user.works.set(to, next);
  }
  // 巻と話の既読も引っ越す。話のIDは変わらない。巻のIDは「前の作品ID-v3」→「今の作品ID-v03」（管理表の付け方）
  for (const [id, v] of [...user.volumes]) {
    const to = moved[v.work_id], n = (id.match(/-v(\d+)$/) || [])[1];
    if (!to || !n) continue;
    const vid = `${to}-v${isClassicId(to) ? n : n.padStart(2, '0')}`; // 昔の作品の巻のIDは「-v3」（classics.js の ensureVolumes）
    const next = user.volumes.get(vid) || { ...v, work_id: to, volume_id: vid };
    ops.push({ store: 'user_volumes', put: next }, { store: 'user_volumes', del: id });
    user.volumes.delete(id); user.volumes.set(vid, next);
  }
  for (const [id, c] of [...user.chapters]) {
    if (!moved[c.work_id]) continue;
    const next = { ...c, work_id: moved[c.work_id] };
    ops.push({ store: 'user_chapters', put: next });
    user.chapters.set(id, next);
  }
  for (const l of user.log) if (moved[l.work_id]) { l.work_id = moved[l.work_id]; ops.push({ store: 'user_log', put: l }); }
  const swap = (k) => { const to = moved[k.replace(/^work:/, '')]; return to ? k.replace(/^work:.*/, `work:${to}`) : k; };
  if (user.settings.collections.some(c => c.items.some(k => swap(k) !== k))) {
    user.settings = { ...user.settings, collections: user.settings.collections.map(c => ({ ...c, items: [...new Set(c.items.map(swap))] })) };
    ops.push({ store: 'settings', put: user.settings });
  }
  if (ops.length) await write(ops);
}

export async function loadUserData() {
  const [works, volumes, seasons, notes, settings, oneshots, candidates, favorites, authors, chapters, log] = await Promise.all([
    getAll('user_works'), getAll('user_volumes'), getAll('user_seasons'), getAll('wishlist_notes'), getAll('settings'),
    getAll('user_oneshots'), getAll('user_candidates'), getAll('user_favorites'), getAll('user_authors'),
    getAll('user_chapters'), getAll('user_log'),
  ]);
  user.chapters = new Map(chapters.map(o => [o.chapter_id, o]));
  user.log = log.sort((a, b) => a.at.localeCompare(b.at));
  user.favorites = new Map(favorites.map(o => [o.id, o]));
  user.authors = new Map(authors.map(o => [o.name, o]));
  user.oneshots = new Map(oneshots.map(o => [o.oneshot_id, o]));
  user.candidates = new Map(candidates.map(o => [o.candidate_id, o]));
  user.works = new Map(works.map(o => [o.work_id, o]));
  user.volumes = new Map(volumes.map(o => [o.volume_id, o]));
  user.seasons = new Map(seasons.map(o => [o.season_id, o]));
  user.notes = new Map(notes.map(o => [o.note_id, o]));
  const s = settings.find(o => o.key === 'main');
  user.settings = s ? { ...DEFAULT_SETTINGS(), ...s } : DEFAULT_SETTINGS();
  await moveRecords();
  // 昔の作品を記録・お気に入りにしている人だけ、そのデータも読む
  const ids = [...user.works.keys(), ...user.settings.collections.flatMap(c => c.items.map(k => k.replace(/^work:/, '')))].filter(isClassicId);
  if (ids.length) { try { await loadClassics(ids.find(id => id.startsWith('m2-')) || ids[0]); if (ids.some(id => id.startsWith('m3-'))) await loadClassics(ids.find(id => id.startsWith('m3-'))); ids.forEach(ensureVolumes); } catch (e) { console.warn(e.message); } }
  // はじめての設定は「いちばん古い」扱いにする（ログインしたとき、クラウドの設定を上書きしないため）
  if (!s) await write([{ store: 'settings', put: user.settings }], { local: true });
}

const now = () => new Date().toISOString();
const logEntry = (o) => ({ id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: now(), ...o });

function newWork(workId, status) {
  const t = now();
  return { work_id: workId, status, rec_source: null, rec_person_name: null, acquisition: null, app_id: null, created_at: t, updated_at: t };
}

// 作品の記録を書き換える共通処理。updated_at を更新する。
async function saveWork(workId, changes, extraOps = []) {
  const prev = user.works.get(workId);
  if (!prev && !changes.status) throw new Error('作品が登録されていません');
  const t = now();
  const next = { ...(prev || newWork(workId, changes.status)), ...changes, updated_at: t };
  const ops = [{ store: 'user_works', put: next }, ...extraOps];
  // 状態が変わったら、その日時を作品に残し、履歴にも1行足す（今月何作読んだか・年間の振り返りに使う）
  let entry = null;
  if (changes.status && (!prev || prev.status !== changes.status)) {
    if (changes.status === 'KEEP') next.keep_at = t;
    if (changes.status === 'CHECK' && !next.check_at) next.check_at = t;
    entry = logEntry({ type: 'status', work_id: workId, to: changes.status, from: prev ? prev.status : null });
    ops.push({ store: 'user_log', put: entry });
  }
  await write(ops);
  user.works.set(workId, next);
  if (entry) user.log.push(entry);
  return next;
}

export const setStatus = (workId, status) => saveWork(workId, { status });

export const setRecommendation = (workId, source, personName) =>
  saveWork(workId, { rec_source: source, rec_person_name: source === '人' ? (personName || '').trim() || null : null });

export const setWorkAcquisition = (workId, acquisition, appId) =>
  saveWork(workId, { acquisition, app_id: acquisition === 'digital' ? (appId || null) : null });

// 巻の既読。KEEPの作品で既読にしたら CHECK へ移す（呼び出し側で判断して status を渡す）
export async function setVolumesRead(workId, volumeIds, isRead, statusIfNew = 'CHECK') {
  const ops = [];
  const nextVols = [];
  for (const id of volumeIds) {
    const prev = user.volumes.get(id) || { volume_id: id, work_id: workId, is_read: false, acquisition: null, app_id: null };
    const v = { ...prev, work_id: workId, is_read: isRead, read_at: isRead ? (prev.is_read ? prev.read_at : now()) : null };
    ops.push({ store: 'user_volumes', put: v });
    if (isRead && !prev.is_read) ops.push({ store: 'user_log', put: logEntry({ type: 'volume', work_id: workId, volume_id: id }) });
    nextVols.push(v);
  }
  const w = user.works.get(workId);
  const status = isRead && (!w || w.status === 'KEEP') ? 'CHECK' : (w ? w.status : statusIfNew);
  const saved = await saveWork(workId, { status }, ops);
  nextVols.forEach(v => user.volumes.set(v.volume_id, v));
  ops.filter(o => o.store === 'user_log').forEach(o => user.log.push(o.put));
  return saved;
}

// 話の既読（Web連載）。読んでいない作品・「気になる」の作品で既読にしたら「読んだ」へ移す
export async function setChaptersRead(workId, chapterIds, isRead) {
  const ops = [], next = [];
  for (const id of chapterIds) {
    const prev = user.chapters.get(id) || { chapter_id: id, work_id: workId, is_read: false };
    const v = { ...prev, work_id: workId, is_read: isRead, read_at: isRead ? (prev.is_read ? prev.read_at : now()) : null };
    ops.push({ store: 'user_chapters', put: v });
    if (isRead && !prev.is_read) ops.push({ store: 'user_log', put: logEntry({ type: 'chapter', work_id: workId, chapter_id: id }) });
    next.push(v);
  }
  const w = user.works.get(workId);
  const status = isRead && (!w || w.status === 'KEEP') ? 'CHECK' : (w ? w.status : 'CHECK');
  const saved = await saveWork(workId, { status }, ops);
  next.forEach(v => user.chapters.set(v.chapter_id, v));
  ops.filter(o => o.store === 'user_log').forEach(o => user.log.push(o.put));
  return saved;
}

// 巻ごとの入手方法。acquisition が undefined なら「作品の設定を引き継ぐ」に戻す
export async function setVolumeAcquisition(workId, volumeId, acquisition, appId) {
  const prev = user.volumes.get(volumeId) || { volume_id: volumeId, work_id: workId, is_read: false };
  const v = acquisition === undefined
    ? { ...prev, work_id: workId, acquisition: null, app_id: null }
    : { ...prev, work_id: workId, acquisition, app_id: acquisition === 'digital' ? (appId || null) : null };
  await saveWork(workId, {}, [{ store: 'user_volumes', put: v }]);
  user.volumes.set(volumeId, v);
}

export async function setSeasonWatched(workId, seasonId, watched) {
  const v = { season_id: seasonId, work_id: workId, is_watched: watched };
  await saveWork(workId, {}, [{ store: 'user_seasons', put: v }]);
  user.seasons.set(seasonId, v);
}

// 作品の削除：作品・巻・シーズンに属するユーザーデータを削除する
export async function deleteWorkRecord(workId) {
  const vols = [...user.volumes.values()].filter(v => v.work_id === workId);
  const seas = [...user.seasons.values()].filter(s => s.work_id === workId);
  const chs = [...user.chapters.values()].filter(c => c.work_id === workId);
  chs.forEach(c => user.chapters.delete(c.chapter_id));
  await write([
    ...chs.map(c => ({ store: 'user_chapters', del: c.chapter_id })),
    { store: 'user_works', del: workId },
    ...vols.map(v => ({ store: 'user_volumes', del: v.volume_id })),
    ...seas.map(s => ({ store: 'user_seasons', del: s.season_id })),
  ]);
  user.works.delete(workId);
  vols.forEach(v => user.volumes.delete(v.volume_id));
  seas.forEach(s => user.seasons.delete(s.season_id));
}

export async function clearAllUserData() {
  const fresh = DEFAULT_SETTINGS();
  await write([
    { store: 'user_works', clear: true }, { store: 'user_volumes', clear: true },
    { store: 'user_seasons', clear: true }, { store: 'wishlist_notes', clear: true },
    { store: 'settings', clear: true }, { store: 'settings', put: fresh },
    { store: 'user_oneshots', clear: true }, { store: 'user_candidates', clear: true },
    { store: 'user_favorites', clear: true }, { store: 'user_authors', clear: true },
    { store: 'user_chapters', clear: true }, { store: 'user_log', clear: true },
  ]);
  user.favorites.clear(); user.authors.clear(); user.chapters.clear(); user.log = [];
  user.works.clear(); user.volumes.clear(); user.seasons.clear(); user.notes.clear();
  user.oneshots.clear(); user.candidates.clear();
  user.settings = fresh;
}

export async function addNote(text) {
  const t = (text || '').trim();
  if (!t) throw new Error('空欄は登録待ちに追加できません');
  const note = { note_id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: t, created_at: now() };
  await write([{ store: 'wishlist_notes', put: note }]);
  user.notes.set(note.note_id, note);
  return note;
}

export async function deleteNote(id) {
  await write([{ store: 'wishlist_notes', del: id }]);
  user.notes.delete(id);
}

// 同期で合わせた設定を、この端末に入れる（送り待ちには入れない）
export async function applySettings(next) {
  await write([{ store: 'settings', put: next }], { local: true });
  user.settings = { ...DEFAULT_SETTINGS(), ...next };
}

export async function saveSettings(changes) {
  const next = { ...user.settings, ...changes };
  await write([{ store: 'settings', put: next }]);
  user.settings = next;
}

// ---- 第1.1版（試作）----
// 読切を「読んだ」にする／戻す
export async function setOneshotRead(id, isRead) {
  const v = { oneshot_id: id, is_read: isRead, created_at: user.oneshots.get(id)?.created_at || now() };
  await write([{ store: 'user_oneshots', put: v }]);
  user.oneshots.set(id, v);
}
// 新着候補を「興味なし」で隠す／戻す
export async function setCandidateHidden(id, hidden) {
  const v = { candidate_id: id, hidden };
  await write([{ store: 'user_candidates', put: v }]);
  user.candidates.set(id, v);
}
// 作品詳細を開いた日時（「新刊あり」「更新あり」の印を消すため）
export async function markWorkSeen(workId) {
  const w = user.works.get(workId);
  if (!w) return;
  const next = { ...w, seen_at: now() };
  await write([{ store: 'user_works', put: next }]);
  user.works.set(workId, next);
}

// お気に入り（作品・読切共通）。key は「work:ID」「oneshot:ID」
// 2026-12-24：お気に入りは「コレクション」の1つ（最初からある・消せない）。並び順も持つ
export const collections = () => user.settings.collections || [];
export const collectionOf = (id) => collections().find(c => c.id === id) || null;
const saveCollections = (list) => saveSettings({ collections: list });
// お気に入りにしたことのある作品（いまのお気に入り＋外したもの）
export const favEver = () => [...new Set([...(collectionOf('fav')?.items || []), ...(user.settings.fav_ever || [])])];
export const isFavorite = (key) => !!collectionOf('fav')?.items.includes(key);
// 2026-12-24 その3：自分で作るコレクションは「お気に入りの仕分け」。
// ・☆を外すと、すべてのコレクションから外れる
// ・お気に入りでない作品をコレクションに入れると、お気に入りにも入る
export async function toggleFavorite(key) {
  if (isFavorite(key)) {
    // 外した作品も「お気に入りにしたことのある作品」として覚えておく（新着のお知らせで、その作者の新作を出すため）
    await saveSettings({ collections: collections().map(x => ({ ...x, items: x.items.filter(k => k !== key) })), fav_ever: [...new Set([key, ...(user.settings.fav_ever || [])])].slice(0, 3000) });
    return false;
  }
  await saveCollections(collections().map(x => x.id === 'fav' ? { ...x, items: [key, ...x.items] } : x));
  return true;
}
export const setCollections = (list) => saveCollections(list);
export async function toggleInCollection(id, key) {
  if (id === 'fav') return toggleFavorite(key);
  const c = collectionOf(id); if (!c) throw new Error('コレクションが見つかりません');
  const on = c.items.includes(key);
  const fav = isFavorite(key);
  // 新しく入れたものは先頭に置く
  await saveCollections(collections().map(x => {
    if (x.id === id) return { ...x, items: on ? x.items.filter(k => k !== key) : [key, ...x.items] };
    if (x.id === 'fav' && !on && !fav) return { ...x, items: [key, ...x.items] };
    return x;
  }));
  return !on;
}
export const setCollectionItems = (id, items) => saveCollections(collections().map(x => x.id === id ? { ...x, items } : x));
export async function addCollection(name) {
  const n = (name || '').trim();
  if (!n) throw new Error('名前を入れてください');
  if (collections().some(c => c.name === n)) throw new Error('同じ名前のコレクションがあります');
  const c = { id: 'c' + Date.now().toString(36), name: n, items: [] };
  await saveCollections([...collections(), c]);
  return c;
}
export async function renameCollection(id, name) {
  const n = (name || '').trim();
  if (!n) throw new Error('名前を入れてください');
  await saveCollections(collections().map(x => x.id === id ? { ...x, name: n } : x));
}
export const deleteCollection = (id) => saveCollections(collections().filter(x => x.id !== id || id === 'fav'));
// 追いかけ中の作家
export async function toggleAuthor(name) {
  if (user.authors.has(name)) { await write([{ store: 'user_authors', del: name }]); user.authors.delete(name); return false; }
  const v = { name, created_at: now() };
  await write([{ store: 'user_authors', put: v }]); user.authors.set(name, v); return true;
}
// 記録を元に戻す（スワイプの取り消し用）：作品の記録をまるごと前の状態にする
export async function restoreWork(workId, prev) {
  // 取り消した操作の履歴（直前1分以内）も消す
  const since = new Date(Date.now() - 60000).toISOString();
  const drop = user.log.filter(l => l.work_id === workId && l.type === 'status' && l.at >= since);
  const dels = drop.map(l => ({ store: 'user_log', del: l.id }));
  if (prev) { await write([{ store: 'user_works', put: prev }, ...dels]); user.works.set(workId, prev); }
  else { await write([{ store: 'user_works', del: workId }, ...dels]); user.works.delete(workId); }
  user.log = user.log.filter(l => !drop.includes(l));
}

// 「興味なし」で隠す（新着候補・読切・探すの作品で共通。保存場所は user_candidates をそのまま使う）
export const isHidden = (id) => !!user.candidates.get(id)?.hidden;
export const setHidden = (id, v) => setCandidateHidden(id, v);
