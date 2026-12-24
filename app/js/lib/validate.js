// マスターCSV（7枚）を検証し、アプリに同梱するJSONへ変換する。
// エラーが1件でもあれば master は null を返し、更新用データを作らない（要件9.3）。
import { parseCSV } from './csv.js';

export const MASTER_FORMAT = 'tsuzuki-master';
export const MASTER_SCHEMA_VERSION = 1;

const FORMAT_VALUES = ['単行本', 'Web連載'];
const SEASON_KINDS = ['TV', '劇場版', 'OVA', 'その他'];
const COVERAGE = ['確認済み', '一部確認', '未確認', 'アニメオリジナル'];
const MAPPING_KINDS = ['全体対応', '一部対応', 'カット'];

// 列の定義。type: id / text / num / int / bool / enum
export const SHEETS = {
  works: [
    ['work_id', 'id', true], ['title', 'text', true], ['title_kana', 'text', false],
    ['format', 'enum', true, FORMAT_VALUES], ['volumes_complete', 'bool', false],
    ['latest_chapter', 'int', false],
  ],
  volumes: [
    ['volume_id', 'id', true], ['work_id', 'id', true], ['number', 'num', true],
    ['label', 'text', false], ['isbn', 'text', false], ['chapters_complete', 'bool', false],
  ],
  chapters: [
    ['chapter_id', 'id', true], ['work_id', 'id', true], ['volume_id', 'id', false],
    ['sort_order', 'num', true], ['label', 'text', true],
  ],
  anime_seasons: [
    ['season_id', 'id', true], ['work_id', 'id', true], ['sort_order', 'num', true],
    ['name', 'text', true], ['kind', 'enum', true, SEASON_KINDS], ['episode_count', 'int', false],
  ],
  anime_episodes: [
    ['episode_id', 'id', true], ['season_id', 'id', true], ['sort_order', 'num', true],
    ['label', 'text', true], ['coverage_status', 'enum', true, COVERAGE],
    ['continuation_chapter_id', 'id', false], ['note', 'text', false],
  ],
  mappings: [
    ['mapping_id', 'id', true], ['season_id', 'id', true], ['episode_id', 'id', false],
    ['chapter_from_id', 'id', true], ['chapter_to_id', 'id', true],
    ['kind', 'enum', true, MAPPING_KINDS], ['note', 'text', false],
  ],
  reading_apps: [
    ['app_id', 'id', true], ['name', 'text', true], ['sort_order', 'num', false],
  ],
};
export const SHEET_NAMES = Object.keys(SHEETS);

export function isValidIsbn13(raw) {
  const s = raw.replace(/-/g, '');
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
}

function parseValue(type, raw, allowed) {
  const v = raw.trim();
  if (v === '') return { value: null };
  switch (type) {
    case 'id':
      if (/\s/.test(v)) return { error: `IDに空白は使えません（${v}）` };
      return { value: v };
    case 'text': return { value: v };
    case 'num': {
      const n = Number(v);
      return Number.isFinite(n) ? { value: n } : { error: `数値ではありません（${v}）` };
    }
    case 'int': {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 ? { value: n } : { error: `0以上の整数ではありません（${v}）` };
    }
    case 'bool': {
      const l = v.toLowerCase();
      if (['true', '1', 'yes'].includes(l)) return { value: true };
      if (['false', '0', 'no'].includes(l)) return { value: false };
      return { error: `true／false で入力してください（${v}）` };
    }
    case 'enum':
      return allowed.includes(v) ? { value: v } : { error: `「${v}」は使えません。使える値：${allowed.join('／')}` };
  }
  return { value: v };
}

// texts: { works: "csv文字列", ... } / prevMaster: 前回のマスター（任意）
export function buildMaster(texts, prevMaster = null) {
  const errors = [];
  const warnings = [];
  const err = (sheet, row, message) => errors.push({ sheet, row, message });
  const warn = (sheet, row, message) => warnings.push({ sheet, row, message });
  const t = {};

  // 1. 読み取り・列名・必須値・型・許容値
  for (const name of SHEET_NAMES) {
    t[name] = [];
    const text = texts[name];
    if (text == null) { err(name, '-', 'シートのCSVがありません'); continue; }
    const rows = parseCSV(text);
    const headerIdx = rows.findIndex(r => r);
    if (headerIdx < 0) { err(name, '-', '1行目（列名）がありません'); continue; }
    const header = rows[headerIdx].map(h => h.trim());
    const defs = SHEETS[name];
    const colIndex = {};
    for (const [col, , required] of defs) {
      const i = header.indexOf(col);
      if (i < 0) { if (required) err(name, headerIdx + 1, `必須の列「${col}」がありません`); else warn(name, headerIdx + 1, `任意の列「${col}」がないため、空欄として扱います`); }
      colIndex[col] = i;
    }
    header.forEach((h, i) => {
      if (h && !defs.some(d => d[0] === h)) warn(name, headerIdx + 1, `知らない列「${h}」は無視します`);
      if (header.indexOf(h) !== i && h) err(name, headerIdx + 1, `列名「${h}」が重複しています`);
    });
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const cells = rows[r];
      if (!cells) continue;
      const rowNo = r + 1;
      if (cells.every(c => c.trim() === '')) continue;
      const obj = { _row: rowNo };
      let ok = true;
      for (const [col, type, required, allowed] of defs) {
        const i = colIndex[col];
        const raw = i >= 0 && i < cells.length ? cells[i] : '';
        const res = parseValue(type, raw, allowed);
        if (res.error) { err(name, rowNo, `${col}：${res.error}`); ok = false; continue; }
        if (required && res.value === null) { err(name, rowNo, `${col} は必須です`); ok = false; continue; }
        obj[col] = res.value;
      }
      if (ok) t[name].push(obj);
    }
  }

  // 2. IDの重複
  const byId = {};
  const idCol = { works: 'work_id', volumes: 'volume_id', chapters: 'chapter_id', anime_seasons: 'season_id', anime_episodes: 'episode_id', mappings: 'mapping_id', reading_apps: 'app_id' };
  for (const name of SHEET_NAMES) {
    byId[name] = new Map();
    for (const o of t[name]) {
      const id = o[idCol[name]];
      if (byId[name].has(id)) err(name, o._row, `ID「${id}」が重複しています（${byId[name].get(id)._row}行目と同じ）`);
      else byId[name].set(id, o);
    }
  }
  const W = byId.works, V = byId.volumes, C = byId.chapters, S = byId.anime_seasons, E = byId.anime_episodes;

  // 3. 参照と所属の一致
  for (const v of t.volumes) {
    const w = W.get(v.work_id);
    if (!w) err('volumes', v._row, `作品ID「${v.work_id}」が works にありません`);
    else if (w.format === 'Web連載') warn('volumes', v._row, `作品「${w.title}」はWeb連載（巻なし）ですが、巻が登録されています`);
    if (v.isbn && !isValidIsbn13(v.isbn)) err('volumes', v._row, `ISBN「${v.isbn}」が13桁でないか、チェックディジットが合いません`);
  }
  for (const c of t.chapters) {
    if (!W.get(c.work_id)) err('chapters', c._row, `作品ID「${c.work_id}」が works にありません`);
    if (c.volume_id) {
      const v = V.get(c.volume_id);
      if (!v) err('chapters', c._row, `巻ID「${c.volume_id}」が volumes にありません`);
      else if (v.work_id !== c.work_id) err('chapters', c._row, `巻「${c.volume_id}」は別の作品（${v.work_id}）の巻です`);
    }
  }
  for (const s of t.anime_seasons) {
    if (!W.get(s.work_id)) err('anime_seasons', s._row, `作品ID「${s.work_id}」が works にありません`);
  }
  for (const e of t.anime_episodes) {
    const s = S.get(e.season_id);
    if (!s) { err('anime_episodes', e._row, `シーズンID「${e.season_id}」が anime_seasons にありません`); continue; }
    if (e.continuation_chapter_id) {
      const c = C.get(e.continuation_chapter_id);
      if (!c) err('anime_episodes', e._row, `続きの話ID「${e.continuation_chapter_id}」が chapters にありません`);
      else if (c.work_id !== s.work_id) err('anime_episodes', e._row, `続きの話「${c.chapter_id}」は別の作品の話です`);
    }
  }
  const chapterOrder = (c) => c.sort_order;
  for (const m of t.mappings) {
    const s = S.get(m.season_id);
    if (!s) err('mappings', m._row, `シーズンID「${m.season_id}」が anime_seasons にありません`);
    if (m.kind === 'カット') {
      if (m.episode_id) err('mappings', m._row, 'カットの行は episode_id を空欄にしてください');
    } else if (!m.episode_id) {
      err('mappings', m._row, `${m.kind}の行には episode_id が必要です`);
    }
    if (m.episode_id) {
      const e = E.get(m.episode_id);
      if (!e) err('mappings', m._row, `アニメ話ID「${m.episode_id}」が anime_episodes にありません`);
      else if (e.season_id !== m.season_id) err('mappings', m._row, `アニメ話「${m.episode_id}」はシーズン「${e.season_id}」の話です（この行は「${m.season_id}」）`);
    }
    const a = C.get(m.chapter_from_id), b = C.get(m.chapter_to_id);
    if (!a) err('mappings', m._row, `開始話ID「${m.chapter_from_id}」が chapters にありません`);
    if (!b) err('mappings', m._row, `終了話ID「${m.chapter_to_id}」が chapters にありません`);
    if (a && b) {
      if (a.work_id !== b.work_id) err('mappings', m._row, '開始話と終了話が別の作品です');
      else if (chapterOrder(a) > chapterOrder(b)) err('mappings', m._row, '開始話が終了話より後ろにあります');
      if (s && a.work_id !== s.work_id) err('mappings', m._row, `原作の話がシーズンの作品（${s.work_id}）と違う作品です`);
    }
  }

  // 4. 表示順・巻番号の重複
  const dupCheck = (sheet, list, groupKey, key, label) => {
    const seen = new Map();
    for (const o of list) {
      const k = o[groupKey] + '\u0000' + o[key];
      if (seen.has(k)) err(sheet, o._row, `同じ${groupKey === 'season_id' ? 'シーズン' : '作品'}の中で${label}「${o[key]}」が重複しています（${seen.get(k)}行目）`);
      else seen.set(k, o._row);
    }
  };
  dupCheck('volumes', t.volumes, 'work_id', 'number', '巻番号');
  dupCheck('chapters', t.chapters, 'work_id', 'sort_order', '表示順');
  dupCheck('anime_seasons', t.anime_seasons, 'work_id', 'sort_order', '表示順');
  dupCheck('anime_episodes', t.anime_episodes, 'season_id', 'sort_order', '表示順');

  // 5. アニメ話と対応の整合
  const mapsByEp = new Map();
  for (const m of t.mappings) if (m.episode_id) {
    if (!mapsByEp.has(m.episode_id)) mapsByEp.set(m.episode_id, []);
    mapsByEp.get(m.episode_id).push(m);
  }
  for (const e of t.anime_episodes) {
    const ms = mapsByEp.get(e.episode_id) || [];
    if (e.coverage_status === 'アニメオリジナル' && ms.length) err('anime_episodes', e._row, 'アニメオリジナルの回に原作の対応（mappings）が登録されています');
    if (e.coverage_status === '確認済み' && !ms.length) err('anime_episodes', e._row, '確認済みの回に原作の対応（mappings）がありません');
  }
  // 同一シーズンで、同じ原作話に「カット」と「全体対応」が両方ある
  const chaptersOfWork = new Map();
  for (const c of t.chapters) {
    if (!chaptersOfWork.has(c.work_id)) chaptersOfWork.set(c.work_id, []);
    chaptersOfWork.get(c.work_id).push(c);
  }
  for (const list of chaptersOfWork.values()) list.sort((a, b) => a.sort_order - b.sort_order);
  const expand = (m) => {
    const a = C.get(m.chapter_from_id), b = C.get(m.chapter_to_id);
    if (!a || !b || a.work_id !== b.work_id) return [];
    return (chaptersOfWork.get(a.work_id) || []).filter(c => c.sort_order >= a.sort_order && c.sort_order <= b.sort_order).map(c => c.chapter_id);
  };
  const bySeason = new Map();
  for (const m of t.mappings) {
    if (!bySeason.has(m.season_id)) bySeason.set(m.season_id, { cut: new Map(), full: new Map() });
    const g = bySeason.get(m.season_id);
    if (m.kind === 'カット') expand(m).forEach(id => g.cut.set(id, m));
    if (m.kind === '全体対応') expand(m).forEach(id => g.full.set(id, m));
  }
  for (const [, g] of bySeason) {
    for (const [cid, cm] of g.cut) if (g.full.has(cid)) {
      err('mappings', cm._row, `原作「${cid}」に、同じシーズン内でカット（${cm._row}行目）と全体対応（${g.full.get(cid)._row}行目）が両方登録されています`);
    }
  }

  // 6. シーズンの全話数と登録話数
  const epCount = new Map();
  for (const e of t.anime_episodes) epCount.set(e.season_id, (epCount.get(e.season_id) || 0) + 1);
  for (const s of t.anime_seasons) {
    const n = epCount.get(s.season_id) || 0;
    if (s.episode_count != null && n > 0 && n !== s.episode_count) warn('anime_seasons', s._row, `全話数は${s.episode_count}話ですが、登録された話は${n}話です（特番などは補足で扱ってください）`);
    if (s.kind === '劇場版' && s.episode_count != null && s.episode_count !== 1) warn('anime_seasons', s._row, '劇場版の全話数は原則1です');
  }

  // 7. 「登録完了」フラグとデータ不足
  const volCount = new Map();
  for (const v of t.volumes) volCount.set(v.work_id, (volCount.get(v.work_id) || 0) + 1);
  for (const w of t.works) {
    if (w.volumes_complete && !volCount.get(w.work_id)) warn('works', w._row, '全巻登録済み（volumes_complete）ですが、巻が1冊も登録されていません');
    if (w.format === 'Web連載' && w.volumes_complete) warn('works', w._row, 'Web連載に volumes_complete が指定されています');
    if (w.format === '単行本' && w.latest_chapter != null) warn('works', w._row, 'latest_chapter はWeb連載の作品だけで使います');
  }
  const chCount = new Map();
  for (const c of t.chapters) if (c.volume_id) chCount.set(c.volume_id, (chCount.get(c.volume_id) || 0) + 1);
  for (const v of t.volumes) {
    if (v.chapters_complete && !chCount.get(v.volume_id)) warn('volumes', v._row, '収録話すべて登録済み（chapters_complete）ですが、収録話がありません');
  }
  if (!t.reading_apps.some(a => a.app_id === 'other' || a.name === 'その他')) err('reading_apps', '-', '「その他」（app_id: other）は必須です');

  // 8. 前回のマスターから消えたID
  if (prevMaster) {
    const prevSets = {
      works: ['work_id', prevMaster.works], volumes: ['volume_id', prevMaster.volumes],
      chapters: ['chapter_id', prevMaster.chapters], anime_seasons: ['season_id', prevMaster.anime_seasons],
      anime_episodes: ['episode_id', prevMaster.anime_episodes], reading_apps: ['app_id', prevMaster.reading_apps],
    };
    for (const [sheet, [col, list]] of Object.entries(prevSets)) {
      for (const o of list || []) {
        if (!byId[sheet].has(o[col])) warn(sheet, '-', `前回あったID「${o[col]}」が消えています。意図した削除・移行か確認してください（ユーザーの記録はこのIDを参照しています）`);
      }
    }
  }

  if (errors.length) return { master: null, errors, warnings };
  const strip = (list) => list.map(({ _row, ...rest }) => rest);
  const master = {
    format: MASTER_FORMAT,
    schema_version: MASTER_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
  };
  for (const name of SHEET_NAMES) master[name] = strip(t[name]);
  return { master, errors, warnings };
}
