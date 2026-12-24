/**
 * ツヅキ 作品データ管理：NDL（国立国会図書館サーチ）から巻を取り込む Google Apps Script
 *
 * 使い方
 *   1. Apps Script の画面で、左の「ファイル」の「＋」→「スクリプト」を押し、名前を ndl_import にする
 *   2. このファイルの中身を貼り付けて保存する（tsuzuki_check.gs と同じプロジェクトに置く）
 *   3. 管理表を開き直し、「ツヅキ」→「NDLから巻を探す（全作品）」
 *      → 「取り込み候補」タブに、見つかった本が並ぶ
 *   4. 取り込みたい行の「取り込む」にチェック（巻番号が空の行は、自分で巻番号を入れる）
 *   5. 「ツヅキ」→「チェックした候補を巻タブへ」
 *
 * 決まり
 *   ・巻タブの入力済みの値は書き換えない。空欄だけ埋める。違いは「状態」「違いの内容」で知らせる
 *   ・新しく足す巻は、確認状況を「仮」にする
 *   ・NDLにはあまり続けてアクセスしない（1回ごとに2秒あける。混んでいるときは待ってやり直す）
 *   ・GAS は1回6分までしか動けない。5分を過ぎたら止めて、「続きから探す」で再開できるようにする
 *
 * 出典：国立国会図書館サーチ API（https://ndlsearch.ndl.go.jp/help/api）
 */

const NDL_SRU = 'https://ndlsearch.ndl.go.jp/api/sru';
const NDL_WAIT_MS = 2000;            // リクエストの間隔
const NDL_RETRY_WAIT_MS = 15000;     // 「混んでいます（429）」のときに待つ時間
const NDL_TIME_LIMIT_MS = 5 * 60 * 1000;
const NDL_PAGE = 200;                // 1回に受け取る件数（上限は500）
const CAND_TAB = '取り込み候補';
const CAND_COLS = [
  ['import', '取り込む'], ['work_id', '作品ID'], ['number', '巻番号'], ['title', 'NDLの書名'],
  ['isbn', 'ISBN'], ['release_month', '発売年月'], ['series', 'レーベル'], ['publisher', '出版社'],
  ['status', '状態'], ['diff', '違いの内容'], ['ndl_url', 'NDLのページ'],
];
// 状態の言い方（用語集）
const ST = {
  NEW: '新しい巻',        // 巻タブにまだない
  FILL: '空欄を埋める',   // 巻タブにあり、空欄をNDLの値で埋められる
  SAME: '一致',           // 巻タブと同じ。何もしない
  DIFF: '違いあり',       // 巻タブと値が違う。書き換えない
  OTHER: '別の版かも',    // 同じ巻番号にちがうISBNが入っている（新装版・文庫版など）
  NONUM: '巻番号なし',    // 巻番号が読み取れない（外伝・画集など）。取り込むなら巻番号を入れる
  DONE: '取り込み済み',
};

// ---------- メニューから呼ぶもの ----------

function ndlSearchAll() {
  PropertiesService.getDocumentProperties().deleteProperty('ndl_next');
  const sh = ensureCandSheet_();
  if (sh.getMaxRows() > HEADER_ROWS) sh.getRange(HEADER_ROWS + 1, 1, sh.getMaxRows() - HEADER_ROWS, CAND_COLS.length).clearContent();
  ndlRun_(0);
}

function ndlSearchContinue() {
  const next = Number(PropertiesService.getDocumentProperties().getProperty('ndl_next') || 0);
  if (!next) { SpreadsheetApp.getUi().alert('続きはありません。「NDLから巻を探す（全作品）」から始めてください。'); return; }
  ndlRun_(next);
}

function ndlImportChecked() {
  const ss = SpreadsheetApp.getActive();
  const cand = ensureCandSheet_();
  const volSh = findSheet_(ss, 'volumes');
  const vt = readTable_(volSh);
  const vcol = {}; vt.keys.forEach((k, i) => { if (k) vcol[k] = i + 1; });
  for (const k of ['volume_id', 'work_id', 'number', 'isbn', 'release_month', 'check_status', 'source_url']) {
    if (!vcol[k]) { SpreadsheetApp.getUi().alert(`巻タブの2行目に「${k}」がありません。`); return; }
  }
  const vols = vt.rows.map(o => ({
    _row: o._row, volume_id: o._disp.volume_id, work_id: o._disp.work_id, number: o._disp.number,
    isbn: (o._disp.isbn || '').replace(/-/g, ''), release_month: monthText_(o._raw.release_month, o._disp.release_month),
    source_url: o._disp.source_url,
  }));
  const ct = readTable_(cand);
  const ccol = {}; ct.keys.forEach((k, i) => { if (k) ccol[k] = i + 1; });

  let added = 0, filled = 0; const skipped = [];
  const newRows = [];
  for (const c of ct.rows) {
    if (!(c._raw.import === true || String(c._raw.import).toLowerCase() === 'true')) continue;
    const workId = c._disp.work_id, num = c._disp.number, isbn = (c._disp.isbn || '').replace(/-/g, '');
    const month = monthText_(c._raw.release_month, c._disp.release_month), url = c._disp.ndl_url;
    const st = c._disp.status;
    const where = `${c._row}行目（${c._disp.title}）`;
    if (st === ST.DIFF || st === ST.OTHER) { skipped.push(`${where}：${st}の行は取り込みません（表の値は書き換えない決まり）`); continue; }
    if (st === ST.DONE || st === ST.SAME) continue;
    if (!num || !Number.isFinite(Number(num))) { skipped.push(`${where}：巻番号を入れてください`); continue; }
    const mine = vols.filter(v => v.work_id === workId);
    const hit = (isbn && mine.find(v => v.isbn === isbn)) || mine.find(v => Number(v.number) === Number(num));
    if (hit) {
      // 空欄だけ埋める
      const sets = [];
      if (!hit.isbn && isbn) sets.push(['isbn', isbn]);
      if (!hit.release_month && month) sets.push(['release_month', month]);
      if (!hit.source_url && url) sets.push(['source_url', url]);
      if (hit.isbn && isbn && hit.isbn !== isbn) { skipped.push(`${where}：${hit.volume_id} には別のISBNが入っています`); continue; }
      for (const [k, val] of sets) volSh.getRange(hit._row, vcol[k]).setNumberFormat('@').setValue(val);
      if (sets.length) filled++;
      if (!hit.isbn && isbn) hit.isbn = isbn;
    } else {
      const id = `${workId}-v${String(num).padStart(2, '0')}`;
      if (vols.some(v => v.volume_id === id)) { skipped.push(`${where}：巻ID「${id}」がすでにあります`); continue; }
      const row = new Array(vt.keys.length).fill('');
      const put = (k, val) => { if (vcol[k]) row[vcol[k] - 1] = val; };
      put('volume_id', id); put('work_id', workId); put('number', Number(num));
      put('isbn', isbn); put('release_month', month); put('chapters_complete', false);
      put('check_status', '仮'); put('source_url', url);
      newRows.push(row);
      vols.push({ volume_id: id, work_id: workId, number: num, isbn, release_month: month, source_url: url });
      added++;
    }
    cand.getRange(c._row, ccol.status).setValue(ST.DONE);
    cand.getRange(c._row, ccol.import).uncheck();
  }
  if (newRows.length) {
    const start = lastRowIn_(volSh, vcol.volume_id) + 1;
    if (start + newRows.length - 1 > volSh.getMaxRows()) volSh.insertRowsAfter(volSh.getMaxRows(), newRows.length);
    const rng = volSh.getRange(start, 1, newRows.length, vt.keys.length);
    rng.setNumberFormat('@');
    if (vcol.number) volSh.getRange(start, vcol.number, newRows.length, 1).setNumberFormat('0');
    rng.setValues(newRows);
    // チェックボックスの列は文字にしない（文字にすると false が文字になり、点検でエラーになる）
    if (vcol.chapters_complete) volSh.getRange(start, vcol.chapters_complete, newRows.length, 1).setNumberFormat('General').insertCheckboxes().setValue(false);
    // 作品ID・巻番号の順に並べ直す（見出しの2行は動かさない）
    volSh.getRange(HEADER_ROWS + 1, 1, volSh.getLastRow() - HEADER_ROWS, volSh.getLastColumn())
      .sort([{ column: vcol.work_id, ascending: true }, { column: vcol.number, ascending: true }]);
  }
  const msg = [`巻タブに ${added} 巻を足し、${filled} 巻の空欄を埋めました（足した巻は「仮」です）。`]
    .concat(skipped.length ? ['取り込まなかった行：', ...skipped.slice(0, 20)] : [])
    .concat(skipped.length > 20 ? [`ほか ${skipped.length - 20} 件`] : [])
    .concat(['', '最後に「ツヅキ」→「点検する」で確かめてください。']);
  SpreadsheetApp.getUi().alert(msg.join('\n'));
}

// ---------- 中身 ----------

function ndlRun_(startIdx) {
  const t0 = Date.now();
  const ss = SpreadsheetApp.getActive();
  const works = readTable_(findSheet_(ss, 'works')).rows
    .map(o => ({ work_id: o._disp.work_id, title: o._disp.title, format: o._disp.format }))
    .filter(w => w.work_id && w.title && w.format === '単行本');
  const vt = readTable_(findSheet_(ss, 'volumes'));
  const vols = vt.rows.map(o => ({
    volume_id: o._disp.volume_id, work_id: o._disp.work_id, number: o._disp.number,
    isbn: (o._disp.isbn || '').replace(/-/g, ''), release_month: monthText_(o._raw.release_month, o._disp.release_month),
  }));
  const cand = ensureCandSheet_();
  let found = 0;
  for (let i = startIdx; i < works.length; i++) {
    if (Date.now() - t0 > NDL_TIME_LIMIT_MS) {
      PropertiesService.getDocumentProperties().setProperty('ndl_next', String(i));
      SpreadsheetApp.getUi().alert(`時間がかかっているので、${i} / ${works.length} 作品で止めました。\n「ツヅキ」→「NDLから巻を探す（続きから）」で再開してください。`);
      return;
    }
    const w = works[i];
    ss.toast(`${w.title} を探しています（${i + 1} / ${works.length}）`, 'NDL', 5);
    let recs;
    try { recs = ndlFetchAll_(w.title); }
    catch (e) {
      PropertiesService.getDocumentProperties().setProperty('ndl_next', String(i));
      SpreadsheetApp.getUi().alert(`「${w.title}」でNDLにつながりませんでした（${e.message}）。\n少し時間をおいて「NDLから巻を探す（続きから）」で再開してください。`);
      return;
    }
    const rows = ndlClassify_(w, recs, vols.filter(v => v.work_id === w.work_id));
    if (rows.length) {
      const start = lastRowIn_(cand, 2) + 1;
      if (start + rows.length - 1 > cand.getMaxRows()) cand.insertRowsAfter(cand.getMaxRows(), rows.length);
      // 取り込む（チェックボックス）の列は文字にしない。文字にすると true/false が文字になり、チェックが効かなくなる
      cand.getRange(start, 2, rows.length, CAND_COLS.length - 1).setNumberFormat('@');
      cand.getRange(start, 3, rows.length, 1).setNumberFormat('0');
      const box = cand.getRange(start, 1, rows.length, 1);
      box.setNumberFormat('General').insertCheckboxes();
      cand.getRange(start, 1, rows.length, CAND_COLS.length)
        .setValues(rows.map(r => CAND_COLS.map(([k]) => k === 'import' ? r.import === true : (r[k] == null ? '' : r[k]))));
      found += rows.length;
    }
  }
  PropertiesService.getDocumentProperties().deleteProperty('ndl_next');
  SpreadsheetApp.getUi().alert(`${works.length} 作品を探し、${found} 件の本を「取り込み候補」タブに出しました。\n` +
    'レーベル名を見て、取り込む本にチェックを入れてください（すでに表にある本と同じレーベルの本には、最初からチェックを入れています）。');
}

// NDLから、書名で探した本をすべて受け取る（国立国会図書館の蔵書＝全国書誌に絞る）
function ndlFetchAll_(title) {
  const recs = [];
  let start = 1;
  for (let page = 0; page < 10; page++) {
    const q = `title="${title.replace(/"/g, '')}" AND dpid=iss-ndl-opac`;
    const url = `${NDL_SRU}?operation=searchRetrieve&recordSchema=dcndl&maximumRecords=${NDL_PAGE}&startRecord=${start}&query=${encodeURIComponent(q)}`;
    const text = ndlGet_(url);
    recs.push(...ndlParse_(text));
    const next = (text.match(/<nextRecordPosition>(\d+)<\/nextRecordPosition>/) || [])[1];
    if (!next) break;
    start = Number(next);
  }
  return recs;
}

function ndlGet_(url) {
  for (let tryNo = 0; tryNo < 4; tryNo++) {
    Utilities.sleep(tryNo ? NDL_RETRY_WAIT_MS : NDL_WAIT_MS);
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const code = res.getResponseCode();
    if (code === 200) return res.getContentText('UTF-8');
    if (code !== 429 && code < 500) throw new Error(`HTTP ${code}`);
  }
  throw new Error('NDLが混んでいます');
}

// SRU の返事（DC-NDL）から、本ごとの値を取り出す
function ndlParse_(text) {
  const s = text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const out = [];
  const re = /<dcndl:BibResource rdf:about="([^"]+)#material">([\s\S]*?)<\/dcndl:BibResource>/g;
  let m;
  while ((m = re.exec(s))) {
    const b = m[2];
    if (b.indexOf('<dcterms:title>') < 0) continue;
    if (b.indexOf('ndltype/Book') < 0) continue; // 図書だけ
    const pick = r => { const x = b.match(r); return x ? x[1].trim().replace(/&amp;/g, '&') : ''; };
    // 日本語で日本で出た本だけ（海外の翻訳版を除く）
    const lang = pick(/ISO639-2">([^<]*)</), place = pick(/ISO3166">([^<]*)</);
    if ((lang && lang !== 'jpn') || (place && place !== 'JP')) continue;
    const vol = pick(/<dcndl:volume>[\s\S]*?<rdf:value>([^<]*)</);
    const numMatch = vol.match(/\d+(?:\.\d+)?/);
    const dateRaw = pick(/<dcterms:date>([^<]*)</);
    const dm = dateRaw.match(/(\d{4})\D+(\d{1,2})/);
    out.push({
      title: pick(/<dcterms:title>([^<]*)</),
      volume: vol,
      number: numMatch ? Number(numMatch[0]) : null,
      isbn: isbn13_(pick(/datatype="http:\/\/ndl\.go\.jp\/dcndl\/terms\/ISBN">([^<]*)</)),
      release_month: dm ? `${dm[1]}-${('0' + dm[2]).slice(-2)}` : '',
      series: pick(/<dcndl:seriesTitle>[\s\S]*?<rdf:value>([^<]*)</),
      publisher: pick(/<dcterms:publisher>[\s\S]*?<foaf:name>([^<]*)</),
      ndl_url: m[1],
    });
  }
  return out;
}

// 1作品分：NDLの本を、巻タブと見比べて「状態」を付ける
function ndlClassify_(work, recs, mine) {
  // 重なり（同じISBN）を除く
  const seen = new Set();
  recs = recs.filter(r => { const k = r.isbn || r.ndl_url; if (seen.has(k)) return false; seen.add(k); return true; });
  // すでに表にある本と同じレーベル（＝その作品で使っている版）を覚える
  const known = new Set(recs.filter(r => r.isbn && mine.some(v => v.isbn === r.isbn)).map(r => r.series).filter(Boolean));
  const rows = recs.map(r => {
    const o = Object.assign({ work_id: work.work_id, import: false, diff: '' }, r);
    const byIsbn = r.isbn && mine.find(v => v.isbn === r.isbn);
    const byNum = r.number != null && mine.find(v => Number(v.number) === r.number);
    if (byIsbn) {
      const d = [];
      if (r.number != null && Number(byIsbn.number) !== r.number) d.push(`巻番号：表は${byIsbn.number}、NDLは${r.number}`);
      if (byIsbn.release_month && r.release_month && byIsbn.release_month !== r.release_month) d.push(`発売年月：表は${byIsbn.release_month}、NDLは${r.release_month}`);
      if (d.length) { o.status = ST.DIFF; o.diff = d.join('／'); }
      else if (!byIsbn.release_month && r.release_month) o.status = ST.FILL;
      else o.status = ST.SAME;
      if (r.number == null) o.number = Number(byIsbn.number);
    } else if (byNum) {
      if (byNum.isbn) { o.status = ST.OTHER; o.diff = `${byNum.volume_id} のISBNは ${byNum.isbn}`; }
      else o.status = ST.FILL;
    } else if (r.number != null) o.status = ST.NEW;
    else o.status = ST.NONUM;
    if ((o.status === ST.NEW || o.status === ST.FILL) && known.has(r.series)) o.import = true;
    if (o.number == null) o.number = '';
    return o;
  });
  rows.sort((a, b) => (a.series || '').localeCompare(b.series || '') || (Number(a.number) || 9999) - (Number(b.number) || 9999));
  return rows;
}

// その列で、最後に文字が入っている行（空のチェックボックスだけの行は数えない）
function lastRowIn_(sh, col) {
  const n = sh.getLastRow();
  if (n <= HEADER_ROWS) return HEADER_ROWS;
  const v = sh.getRange(1, col, n, 1).getDisplayValues();
  for (let r = n - 1; r >= HEADER_ROWS; r--) if (String(v[r][0]).trim() !== '') return r + 1;
  return HEADER_ROWS;
}

// ISBNを13桁にそろえる（古い本の10桁ISBNは、978を付けて最後の数字を計算し直す）
function isbn13_(raw) {
  const s = String(raw || '').replace(/[^0-9Xx]/g, '');
  if (s.length !== 10) return s;
  const body = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  return body + ((10 - (sum % 10)) % 10);
}

// 発売年月を 2026-02 の形の文字にする（シートが日付に変えてしまった場合も戻す）
function monthText_(raw, disp) {
  if (raw instanceof Date) return Utilities.formatDate(raw, 'Asia/Tokyo', 'yyyy-MM');
  return String(disp || '').trim();
}

function ensureCandSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = findSheet_(ss, CAND_TAB);
  if (!sh) {
    sh = ss.insertSheet(CAND_TAB);
    sh.getRange(1, 1, 2, CAND_COLS.length).setValues([CAND_COLS.map(c => c[1]), CAND_COLS.map(c => c[0])]);
    sh.setFrozenRows(HEADER_ROWS);
  }
  return sh;
}
