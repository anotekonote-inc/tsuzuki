/**
 * ツヅキ 作品データ管理：点検用の Google Apps Script（GAS）
 *
 * 使い方
 *   1. 管理表を開き、メニュー「拡張機能」→「Apps Script」を開く
 *   2. 最初からある「コード.gs」の中身をすべて消して、このファイルの中身を貼り付けて保存する
 *   3. 管理表を開き直すと、メニューに「ツヅキ」が出る。「ツヅキ」→「点検する」で実行
 *      （初回だけ Google から「承認が必要です」と出る。自分のアカウントを選んで許可する）
 *
 * 点検すること（アプリの変換ページ js/lib/validate.js と同じ決まり）
 *   ・必須の空欄、数字・日付・チェックの形、選択肢にない値
 *   ・IDの重なり、存在しないIDへの参照、別の作品の巻や話を指していないか
 *   ・ISBN（13桁とチェック用の数字）
 *   ・巻番号・表示順の重なり、アニメ話と対応表のつじつま
 * NDLから巻を取り込む機能は、同じプロジェクトの ndl_import.gs にある。
 * 結果は「点検結果」タブに出し、間違いのあるセルをオレンジにする。
 * 表の中身は書き換えない（色だけ変える）。
 */

const BEIGE = '#EEE9D2';   // 入力欄
const ORANGE = '#EA5415';  // 間違い
const YELLOW = '#FFDF00';  // 注意（そのままでも動くが、確かめたほうがよいもの）
const HEADER_ROWS = 2;     // 1行目：日本語、2行目：英字の列名

// 列の決まり。type：id / text / num / int / bool / enum / date / month / isbn / url / cour
const CHECK = ['確認済み', '仮'];
const SPEC = {
  works: {
    id: 'work_id',
    cols: {
      work_id: ['id', true], title: ['text', true], title_kana: ['text', false],
      format: ['enum', true, ['単行本', 'Web連載']], volumes_complete: ['bool', false],
      latest_chapter: ['int', false], authors: ['text', false], publisher: ['text', false],
      magazine: ['text', false], check_status: ['enum', true, CHECK], source_url: ['url', false],
      cover_color: ['color', false], cover_color_bottom: ['color', false],
    },
  },
  volumes: {
    id: 'volume_id',
    cols: {
      volume_id: ['id', true], work_id: ['id', true], number: ['num', true], label: ['text', false],
      isbn: ['isbn', false], release_date: ['date', false], chapters_complete: ['bool', false],
      check_status: ['enum', true, CHECK], source_url: ['url', false], release_month: ['month', false],
    },
  },
  chapters: {
    id: 'chapter_id',
    cols: {
      chapter_id: ['id', true], work_id: ['id', true], volume_id: ['id', false], sort_order: ['num', true],
      label: ['text', true], check_status: ['enum', true, CHECK], source_url: ['url', false],
    },
  },
  anime_seasons: {
    id: 'season_id',
    cols: {
      season_id: ['id', true], work_id: ['id', true], sort_order: ['num', true], name: ['text', true],
      kind: ['enum', true, ['TV', '劇場版', 'OVA', 'その他']], episode_count: ['int', false],
      cour: ['cour', false], start_date: ['date', false], check_status: ['enum', true, CHECK], source_url: ['url', false],
      continue_volume_id: ['id', false], continue_chapter_no: ['int', false], continue_note: ['text', false],
    },
  },
  anime_episodes: {
    id: 'episode_id',
    cols: {
      episode_id: ['id', true], season_id: ['id', true], sort_order: ['num', true], label: ['text', true],
      coverage_status: ['enum', true, ['確認済み', '一部確認', '未確認', 'アニメオリジナル']],
      continuation_chapter_id: ['id', false], air_date: ['date', false], note: ['text', false],
    },
  },
  mappings: {
    id: 'mapping_id',
    cols: {
      mapping_id: ['id', true], season_id: ['id', true], episode_id: ['id', false],
      chapter_from_id: ['id', true], chapter_to_id: ['id', true],
      kind: ['enum', true, ['全体対応', '一部対応', 'カット']], note: ['text', false], source_url: ['url', false],
    },
  },
  read_places: {
    id: null,
    cols: { work_id: ['id', true], app_id: ['id', true], url: ['url', false], check_status: ['enum', true, CHECK] },
  },
  reading_apps: {
    id: 'app_id',
    cols: { app_id: ['id', true], name: ['text', true], sort_order: ['num', false] },
  },
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ツヅキ')
    .addItem('点検する', 'checkAll')
    .addItem('点検の色を消す', 'clearMarks')
    .addSeparator()
    .addItem('NDLから巻を探す（全作品）', 'ndlSearchAll')
    .addItem('NDLから巻を探す（続きから）', 'ndlSearchContinue')
    .addItem('チェックした候補を巻タブへ', 'ndlImportChecked')
    .addToUi();
}

// タブ名は「works（作品）」の形。先頭の英字で見つける
function findSheet_(ss, key) {
  return ss.getSheets().find(s => s.getName() === key || s.getName().indexOf(key + '（') === 0) || null;
}

function readTable_(sheet) {
  const lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < HEADER_ROWS || lastCol < 1) return { keys: [], rows: [] };
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const display = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  const keys = values[HEADER_ROWS - 1].map(k => String(k).trim());
  const rows = [];
  for (let r = HEADER_ROWS; r < values.length; r++) {
    // 空の行は飛ばす（チェックボックスだけの行は、チェックが外れていれば空とみなす）
    if (display[r].every(v => { const t = String(v).trim(); return t === '' || t === 'FALSE'; })) continue;
    const o = { _row: r + 1, _raw: {}, _disp: {} };
    keys.forEach((k, c) => { if (k) { o._raw[k] = values[r][c]; o._disp[k] = String(display[r][c]).trim(); } });
    rows.push(o);
  }
  return { keys, rows };
}

function checkAll() {
  const ss = SpreadsheetApp.getActive();
  const issues = []; // [種類, タブ, 行, 列, 内容]
  const marks = [];  // [sheet, row, col, color]
  const T = {}, sheets = {}, colIndex = {};

  const err = (tab, row, key, msg) => { issues.push(['エラー', tab, row, key || '', msg]); if (row && key && colIndex[tab] && colIndex[tab][key]) marks.push([sheets[tab], row, colIndex[tab][key], ORANGE]); };
  const warn = (tab, row, key, msg) => { issues.push(['注意', tab, row, key || '', msg]); if (row && key && colIndex[tab] && colIndex[tab][key]) marks.push([sheets[tab], row, colIndex[tab][key], YELLOW]); };

  // 1. 読み込みと、1つずつの値の点検
  for (const tab of Object.keys(SPEC)) {
    const sh = findSheet_(ss, tab);
    if (!sh) { err(tab, '', '', `タブ「${tab}」が見つかりません`); T[tab] = []; continue; }
    sheets[tab] = sh;
    const { keys, rows } = readTable_(sh);
    colIndex[tab] = {};
    keys.forEach((k, i) => { if (k) colIndex[tab][k] = i + 1; });
    for (const k of Object.keys(SPEC[tab].cols)) {
      if (!colIndex[tab][k]) err(tab, HEADER_ROWS, '', `2行目に列名「${k}」がありません（2行目は書き換えないでください）`);
    }
    T[tab] = [];
    for (const o of rows) {
      const obj = { _row: o._row };
      for (const [k, def] of Object.entries(SPEC[tab].cols)) {
        const [type, required, allowed] = def;
        const raw = o._raw[k], disp = o._disp[k] || '';
        if (disp === '') { if (required) err(tab, o._row, k, `${k} は必須です`); obj[k] = null; continue; }
        const r = parse_(type, raw, disp, allowed);
        if (r.error) { err(tab, o._row, k, r.error); obj[k] = null; }
        else { obj[k] = r.value; if (r.warn) warn(tab, o._row, k, r.warn); }
      }
      T[tab].push(obj);
    }
  }

  // 2. IDの重なり
  const by = {};
  for (const tab of Object.keys(SPEC)) {
    const idKey = SPEC[tab].id;
    by[tab] = new Map();
    if (!idKey) continue;
    for (const o of T[tab]) {
      const id = o[idKey];
      if (id == null) continue;
      if (by[tab].has(id)) err(tab, o._row, idKey, `ID「${id}」が重なっています（${by[tab].get(id)._row}行目と同じ）`);
      else by[tab].set(id, o);
    }
  }
  const W = by.works, V = by.volumes, C = by.chapters, S = by.anime_seasons, E = by.anime_episodes, A = by.reading_apps;

  // 3. 参照と所属
  for (const v of T.volumes) {
    const w = v.work_id && W.get(v.work_id);
    if (v.work_id && !w) err('volumes', v._row, 'work_id', `作品ID「${v.work_id}」が works にありません`);
    else if (w && w.format === 'Web連載') warn('volumes', v._row, 'work_id', `作品「${w.title}」はWeb連載（巻なし）ですが、巻が登録されています`);
    // 発売年月（NDL）は奥付の月なので、月末に出る本は翌月になる。同じ月か翌月なら正しいとみなす
    if (v.release_date && v.release_month && !monthOk_(v.release_date, v.release_month)) warn('volumes', v._row, 'release_month', `発売日（${v.release_date}）と発売年月（${v.release_month}）が2か月以上ずれています`);
    if (v.volume_id && v.work_id && v.volume_id.indexOf(v.work_id + '-') !== 0) warn('volumes', v._row, 'volume_id', `巻IDが作品ID「${v.work_id}」で始まっていません`);
  }
  for (const c of T.chapters) {
    if (c.work_id && !W.get(c.work_id)) err('chapters', c._row, 'work_id', `作品ID「${c.work_id}」が works にありません`);
    if (c.volume_id) {
      const v = V.get(c.volume_id);
      if (!v) err('chapters', c._row, 'volume_id', `巻ID「${c.volume_id}」が volumes にありません`);
      else if (v.work_id !== c.work_id) err('chapters', c._row, 'volume_id', `巻「${c.volume_id}」は別の作品（${v.work_id}）の巻です`);
    }
  }
  for (const s of T.anime_seasons) {
    if (s.work_id && !W.get(s.work_id)) err('anime_seasons', s._row, 'work_id', `作品ID「${s.work_id}」が works にありません`);
    if (s.continue_volume_id) {
      const v = V.get(s.continue_volume_id);
      if (!v) err('anime_seasons', s._row, 'continue_volume_id', `巻ID「${s.continue_volume_id}」が volumes にありません`);
      else if (v.work_id !== s.work_id) err('anime_seasons', s._row, 'continue_volume_id', `巻「${s.continue_volume_id}」は別の作品（${v.work_id}）の巻です`);
    }
    if (s.continue_chapter_no !== '' && s.continue_chapter_no != null && Number(s.continue_chapter_no) < 1) err('anime_seasons', s._row, 'continue_chapter_no', '続きの話数は1以上にしてください');
    if ((s.continue_volume_id || s.continue_chapter_no) && !s.continue_note) warn('anime_seasons', s._row, 'continue_note', '続きを入れたときは、メモに出典と確認状況（仮など）を書いてください');
  }
  for (const e of T.anime_episodes) {
    const s = e.season_id && S.get(e.season_id);
    if (e.season_id && !s) { err('anime_episodes', e._row, 'season_id', `シーズンID「${e.season_id}」が anime_seasons にありません`); continue; }
    if (s && e.continuation_chapter_id) {
      const c = C.get(e.continuation_chapter_id);
      if (!c) err('anime_episodes', e._row, 'continuation_chapter_id', `話ID「${e.continuation_chapter_id}」が chapters にありません`);
      else if (c.work_id !== s.work_id) err('anime_episodes', e._row, 'continuation_chapter_id', `話「${c.chapter_id}」は別の作品の話です`);
    }
  }
  for (const m of T.mappings) {
    const s = m.season_id && S.get(m.season_id);
    if (m.season_id && !s) err('mappings', m._row, 'season_id', `シーズンID「${m.season_id}」が anime_seasons にありません`);
    if (m.kind === 'カット') { if (m.episode_id) err('mappings', m._row, 'episode_id', 'カットの行はアニメ話IDを空欄にしてください'); }
    else if (m.kind && !m.episode_id) err('mappings', m._row, 'episode_id', `${m.kind}の行にはアニメ話IDが必要です`);
    if (m.episode_id) {
      const e = E.get(m.episode_id);
      if (!e) err('mappings', m._row, 'episode_id', `アニメ話ID「${m.episode_id}」が anime_episodes にありません`);
      else if (m.season_id && e.season_id !== m.season_id) err('mappings', m._row, 'episode_id', `アニメ話「${m.episode_id}」はシーズン「${e.season_id}」の話です`);
    }
    const a = m.chapter_from_id && C.get(m.chapter_from_id), b = m.chapter_to_id && C.get(m.chapter_to_id);
    if (m.chapter_from_id && !a) err('mappings', m._row, 'chapter_from_id', `話ID「${m.chapter_from_id}」が chapters にありません`);
    if (m.chapter_to_id && !b) err('mappings', m._row, 'chapter_to_id', `話ID「${m.chapter_to_id}」が chapters にありません`);
    if (a && b) {
      if (a.work_id !== b.work_id) err('mappings', m._row, 'chapter_to_id', '最初の話と最後の話が別の作品です');
      else if (a.sort_order > b.sort_order) err('mappings', m._row, 'chapter_to_id', '最初の話が最後の話より後ろにあります');
      if (s && a.work_id !== s.work_id) err('mappings', m._row, 'chapter_from_id', `原作の話が、シーズンの作品（${s.work_id}）と違う作品です`);
    }
  }
  const seenPlace = new Map();
  for (const p of T.read_places) {
    if (p.work_id && !W.get(p.work_id)) err('read_places', p._row, 'work_id', `作品ID「${p.work_id}」が works にありません`);
    if (p.app_id && !A.get(p.app_id)) err('read_places', p._row, 'app_id', `アプリID「${p.app_id}」が reading_apps にありません`);
    const k = p.work_id + '|' + p.app_id;
    if (seenPlace.has(k)) err('read_places', p._row, 'app_id', `同じ作品とアプリの組み合わせが重なっています（${seenPlace.get(k)}行目）`);
    else seenPlace.set(k, p._row);
  }

  // 4. 同じ作品・シーズンの中での番号の重なり
  const dup = (tab, group, key, label) => {
    const seen = new Map();
    for (const o of T[tab]) {
      if (o[group] == null || o[key] == null) continue;
      const k = o[group] + '|' + o[key];
      if (seen.has(k)) err(tab, o._row, key, `同じ${group === 'season_id' ? 'シーズン' : '作品'}の中で${label}「${o[key]}」が重なっています（${seen.get(k)}行目）`);
      else seen.set(k, o._row);
    }
  };
  dup('volumes', 'work_id', 'number', '巻番号');
  dup('chapters', 'work_id', 'sort_order', '表示順');
  dup('anime_seasons', 'work_id', 'sort_order', '表示順');
  dup('anime_episodes', 'season_id', 'sort_order', '表示順');

  // 5. アニメ話と対応表のつじつま
  const mapsByEp = new Map();
  for (const m of T.mappings) if (m.episode_id) mapsByEp.set(m.episode_id, (mapsByEp.get(m.episode_id) || 0) + 1);
  for (const e of T.anime_episodes) {
    const n = mapsByEp.get(e.episode_id) || 0;
    if (e.coverage_status === 'アニメオリジナル' && n) err('anime_episodes', e._row, 'coverage_status', 'アニメオリジナルの回に、原作との対応（mappings）が登録されています');
    if (e.coverage_status === '確認済み' && !n) err('anime_episodes', e._row, 'coverage_status', '確認済みの回に、原作との対応（mappings）がありません');
  }
  // 話数の数え合わせ（注意）
  for (const s of T.anime_seasons) {
    if (s.episode_count == null) continue;
    const n = T.anime_episodes.filter(e => e.season_id === s.season_id).length;
    if (n && n !== s.episode_count) warn('anime_seasons', s._row, 'episode_count', `話数は${s.episode_count}話ですが、アニメの話タブには${n}話あります`);
  }
  // 「仮」の数（注意）
  const kari = Object.keys(SPEC).reduce((sum, tab) => sum + T[tab].filter(o => o.check_status === '仮').length, 0);

  // 6. 色を付けて、結果を書く
  clearMarks();
  for (const [sh, row, col, color] of marks) sh.getRange(row, col).setBackground(color);
  const out = findSheet_(ss, '点検結果') || ss.insertSheet('点検結果');
  out.getRange(2, 1, Math.max(out.getMaxRows() - 1, 1), 5).clearContent();
  const errors = issues.filter(i => i[0] === 'エラー').length, warns = issues.length - errors;
  const when = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
  const summary = errors ? `${when} 点検：エラー ${errors}件、注意 ${warns}件。エラーがあるあいだは、アプリに反映されません。`
    : `${when} 点検：エラーなし（注意 ${warns}件、「仮」の行 ${kari}件）。アプリに反映できます。`;
  const rows = [['結果', '', '', '', summary], ...issues.map(i => [i[0], i[1], i[2], i[3], i[4]])];
  if (rows.length > out.getMaxRows() - 1) out.insertRowsAfter(out.getMaxRows(), rows.length);
  out.getRange(2, 1, rows.length, 5).setValues(rows);
  SpreadsheetApp.getUi().alert(summary);
}

// 点検で付けた色を、入力欄の色（薄ベージュ）に戻す
function clearMarks() {
  const ss = SpreadsheetApp.getActive();
  for (const tab of Object.keys(SPEC)) {
    const sh = findSheet_(ss, tab);
    if (!sh || sh.getMaxRows() <= HEADER_ROWS) continue;
    sh.getRange(HEADER_ROWS + 1, 1, sh.getMaxRows() - HEADER_ROWS, sh.getMaxColumns()).setBackground(BEIGE);
  }
}

function parse_(type, raw, disp, allowed) {
  switch (type) {
    case 'id':
      if (/\s/.test(disp)) return { error: `IDに空白は使えません（${disp}）` };
      if (!/^[a-z0-9][a-z0-9-]*$/.test(disp)) return { value: disp, warn: `IDは英小文字・数字・ハイフンだけにしてください（${disp}）` };
      return { value: disp };
    case 'text':
      return { value: disp };
    case 'num': {
      const n = Number(disp);
      return Number.isFinite(n) ? { value: n } : { error: `数字ではありません（${disp}）` };
    }
    case 'int': {
      const n = Number(disp);
      return Number.isInteger(n) && n >= 0 ? { value: n } : { error: `0以上の整数ではありません（${disp}）` };
    }
    case 'bool':
      if (raw === true || raw === false) return { value: raw };
      return { error: `チェックボックスにしてください（${disp}）` };
    case 'enum':
      return allowed.indexOf(disp) >= 0 ? { value: disp } : { error: `「${disp}」は選べません。選べる値：${allowed.join('／')}` };
    case 'date':
      if (raw instanceof Date) return { value: Utilities.formatDate(raw, 'Asia/Tokyo', 'yyyy-MM-dd') };
      return /^\d{4}-\d{2}-\d{2}$/.test(disp) ? { value: disp } : { error: `日付は 2026-12-24 の形で入れてください（${disp}）` };
    case 'isbn': {
      const s = disp.replace(/-/g, '');
      if (!/^\d{13}$/.test(s)) return { error: `ISBNは13桁の数字です（${disp}）` };
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
      return (10 - (sum % 10)) % 10 === Number(s[12]) ? { value: s } : { error: `ISBNの最後の数字が合いません（${disp}）` };
    }
    case 'url':
      return /^https?:\/\/\S+$/.test(disp) ? { value: disp } : { error: `URLは https:// から書いてください（${disp}）` };
    case 'color': {
      const c = disp.replace(/^#/, '');
      return /^[0-9a-fA-F]{6}$/.test(c) ? { value: '#' + c.toUpperCase() } : { error: `書影の色は #1A2B3C のように、#と6けたの英数字で入れてください（${disp}）` };
    }
    case 'month':
      if (raw instanceof Date) return { value: Utilities.formatDate(raw, 'Asia/Tokyo', 'yyyy-MM'), warn: `発売年月が日付に変わっています。2026-02 の形の文字にしてください` };
      return /^\d{4}-(0[1-9]|1[0-2])$/.test(disp) ? { value: disp } : { error: `発売年月は 2026-02 の形で入れてください（${disp}）` };
    case 'cour':
      return /^\d{4}-(winter|spring|summer|autumn)$/.test(disp) ? { value: disp } : { error: `放送クールは 2026-autumn の形で入れてください（${disp}）` };
  }
  return { value: disp };
}

// 発売日（YYYY-MM-DD）と発売年月（YYYY-MM）が、同じ月か翌月か
function monthOk_(date, month) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return month === date.slice(0, 7) || month === next;
}
