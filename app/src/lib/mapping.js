// マスターの索引と、アニメ⇔原作の対応の計算（要件7）。
// 方針：確認できた情報だけを示す。推測で「ここから読めばよい」と断定しない。

const byNum = (k) => (a, b) => (a[k] ?? 0) - (b[k] ?? 0);
const push = (map, key, v) => { if (!map.has(key)) map.set(key, []); map.get(key).push(v); };

export function buildIndex(master) {
  const ix = {
    works: new Map(), volumes: new Map(), chapters: new Map(), seasons: new Map(),
    episodes: new Map(), apps: new Map(),
    volumesByWork: new Map(), chaptersByWork: new Map(), chaptersByVolume: new Map(),
    seasonsByWork: new Map(), episodesBySeason: new Map(),
    mappingsBySeason: new Map(), mappingsByEpisode: new Map(),
    chapterPos: new Map(), episodePos: new Map(), appsSorted: [], worksSorted: [],
  };
  for (const w of master.works || []) ix.works.set(w.work_id, w);
  for (const v of master.volumes || []) { ix.volumes.set(v.volume_id, v); push(ix.volumesByWork, v.work_id, v); }
  for (const c of master.chapters || []) {
    ix.chapters.set(c.chapter_id, c); push(ix.chaptersByWork, c.work_id, c);
    if (c.volume_id) push(ix.chaptersByVolume, c.volume_id, c);
  }
  for (const s of master.anime_seasons || []) { ix.seasons.set(s.season_id, s); push(ix.seasonsByWork, s.work_id, s); }
  for (const e of master.anime_episodes || []) { ix.episodes.set(e.episode_id, e); push(ix.episodesBySeason, e.season_id, e); }
  for (const m of master.mappings || []) {
    push(ix.mappingsBySeason, m.season_id, m);
    if (m.episode_id) push(ix.mappingsByEpisode, m.episode_id, m);
  }
  for (const a of master.reading_apps || []) ix.apps.set(a.app_id, a);
  // 第1.1版（試作）：取得元サイト・新着候補・読切
  ix.sites = new Map((master.sites || []).map(x => [x.site_id, x]));
  ix.candidates = new Map((master.candidates || []).map(x => [x.candidate_id, x]));
  ix.oneshots = [...(master.oneshots || [])].sort((a, b) => (b.published_at || '').localeCompare(a.published_at || ''));
  // 新着候補は、作品と同じIDの仕組みでKEEP／CHECKできるようにする（検索には出さない）
  for (const c of ix.candidates.values()) {
    if (!ix.works.has(c.candidate_id)) ix.works.set(c.candidate_id, { work_id: c.candidate_id, title: c.title, format: 'Web連載', is_candidate: true, site_id: c.site_id, url: c.url, author: c.author, cover: c.cover });
  }
  ix.appsSorted = [...ix.apps.values()].sort((a, b) => (a.app_id === 'other') - (b.app_id === 'other') || (a.sort_order ?? 9999) - (b.sort_order ?? 9999));
  for (const l of ix.volumesByWork.values()) l.sort(byNum('number'));
  for (const l of ix.chaptersByWork.values()) { l.sort(byNum('sort_order')); l.forEach((c, i) => ix.chapterPos.set(c.chapter_id, i)); }
  for (const l of ix.chaptersByVolume.values()) l.sort(byNum('sort_order'));
  for (const l of ix.seasonsByWork.values()) l.sort(byNum('sort_order'));
  for (const l of ix.episodesBySeason.values()) { l.sort(byNum('sort_order')); l.forEach((e, i) => ix.episodePos.set(e.episode_id, i)); }
  // 読切も作品と同じようにKEEP／CHECKできるようにする（検索の一覧には出さない）
  for (const o of ix.oneshots) {
    if (!ix.works.has(o.oneshot_id)) ix.works.set(o.oneshot_id, { work_id: o.oneshot_id, title: o.title, format: '読切', is_oneshot: true, site_id: o.site_id, url: o.url, author: o.author, authors: (o.author || '').split('、').filter(Boolean).map(name => ({ name, role: '' })), cover_color: o.cover_color, cover_color_bottom: o.cover_color_bottom, published_at: o.published_at, award_name: o.award_name, award_rank: o.award_rank, cover: o.cover });
  }
  ix.worksSorted = [...ix.works.values()].filter(w => !w.is_candidate && !w.is_oneshot);
  return ix;
}

// 対応行が含む原作話（作品内の表示順で from〜to）
export function mappingChapters(ix, m) {
  const a = ix.chapters.get(m.chapter_from_id), b = ix.chapters.get(m.chapter_to_id);
  if (!a || !b || a.work_id !== b.work_id) return [];
  const list = ix.chaptersByWork.get(a.work_id) || [];
  return list.slice(ix.chapterPos.get(a.chapter_id), ix.chapterPos.get(b.chapter_id) + 1);
}

export function chapterRangeLabel(ix, m) {
  const a = ix.chapters.get(m.chapter_from_id), b = ix.chapters.get(m.chapter_to_id);
  if (!a || !b) return '（未登録の話）';
  return a.chapter_id === b.chapter_id ? a.label : `${a.label}〜${b.label}`;
}

export function volumeLabel(v) {
  if (!v) return '';
  return v.label || `${v.number}巻`;
}

// 原作との対応の確認が終わっていないアニメ話に付ける印（終わっていれば空）
export function unconfirmedMark(episode) {
  const st = episode?.coverage_status;
  return st === '未確認' || st === '一部確認' ? `（${st}）` : '';
}

// 原作話 → アニメ（すべて表示）
export function animeForChapter(ix, chapterId) {
  const ch = ix.chapters.get(chapterId);
  if (!ch) return [];
  const out = [];
  for (const s of ix.seasonsByWork.get(ch.work_id) || []) {
    for (const m of ix.mappingsBySeason.get(s.season_id) || []) {
      if (!mappingChapters(ix, m).some(c => c.chapter_id === chapterId)) continue;
      out.push({ season: s, episode: m.episode_id ? ix.episodes.get(m.episode_id) : null, kind: m.kind, note: m.note });
    }
  }
  out.sort((x, y) => (x.season.sort_order - y.season.sort_order) || ((x.episode?.sort_order ?? -1) - (y.episode?.sort_order ?? -1)));
  return out;
}

// 連続していない話数は範囲にまとめない（例：第3話〜第5話・第8話）
export function formatEpisodeRuns(ix, episodes) {
  const sorted = [...new Map(episodes.map(e => [e.episode_id, e])).values()]
    .sort((a, b) => ix.episodePos.get(a.episode_id) - ix.episodePos.get(b.episode_id));
  const runs = [];
  for (const e of sorted) {
    const last = runs[runs.length - 1];
    if (last && ix.episodePos.get(e.episode_id) === ix.episodePos.get(last[last.length - 1].episode_id) + 1) last.push(e);
    else runs.push([e]);
  }
  return runs.map(r => r.length === 1 ? r[0].label : `${r[0].label}〜${r[r.length - 1].label}`).join('・');
}

// 巻 → アニメ（シーズンごと）
export function animeForVolume(ix, volumeId) {
  const chapters = ix.chaptersByVolume.get(volumeId) || [];
  const seasons = new Map();
  for (const c of chapters) {
    for (const r of animeForChapter(ix, c.chapter_id)) {
      if (!seasons.has(r.season.season_id)) seasons.set(r.season.season_id, { season: r.season, episodes: [], partial: false, cut: false, unconfirmed: false });
      const g = seasons.get(r.season.season_id);
      if (unconfirmedMark(r.episode)) g.unconfirmed = true;
      if (r.kind === 'カット') g.cut = true;
      else { g.episodes.push(r.episode); if (r.kind === '一部対応') g.partial = true; }
    }
  }
  return [...seasons.values()].sort((a, b) => a.season.sort_order - b.season.sort_order)
    .map(g => ({ ...g, text: g.episodes.length ? formatEpisodeRuns(ix, g.episodes) : '' }));
}

// アニメ話 → 原作
export function chaptersForEpisode(ix, episodeId) {
  return (ix.mappingsByEpisode.get(episodeId) || []).map(m => {
    const chs = mappingChapters(ix, m);
    const vols = [...new Set(chs.map(c => c.volume_id).filter(Boolean))].map(id => ix.volumes.get(id)).filter(Boolean)
      .sort((a, b) => a.number - b.number);
    const hasUnknownVolume = chs.some(c => !c.volume_id);
    return { mapping: m, label: chapterRangeLabel(ix, m), volumes: vols, hasUnknownVolume, kind: m.kind, note: m.note };
  });
}

function chapterInfo(ix, chapter) {
  return { chapter, volume: chapter.volume_id ? ix.volumes.get(chapter.volume_id) : null };
}

// 続きを読む目安（要件7.3）
// 戻り値 type: manual（運営者指定）/ auto（自動計算で確認できた）/ partial（原作の途中まで）/
//              unknown（断定しない。reason に理由）
export function continuationFor(ix, episodeId) {
  const ep = ix.episodes.get(episodeId);
  if (!ep) return { type: 'unknown', reason: 'このアニメ話は登録されていません' };
  if (ep.continuation_chapter_id) {
    const c = ix.chapters.get(ep.continuation_chapter_id);
    if (c) return { type: 'manual', ...chapterInfo(ix, c) };
  }
  const season = ix.seasons.get(ep.season_id);
  const list = ix.episodesBySeason.get(ep.season_id) || [];
  const upto = list.slice(0, ix.episodePos.get(episodeId) + 1);
  const isOriginal = ep.coverage_status === 'アニメオリジナル';
  if (ep.coverage_status === '未確認' || ep.coverage_status === '一部確認') {
    return { type: 'unknown', reason: 'この話の原作との対応がまだ確認できていないため、続きの位置は断定できません' };
  }
  let maxPos = -1, minPos = Infinity, lastMapped = null;
  const covered = new Set();
  for (const e of upto) {
    if (e.coverage_status === 'アニメオリジナル') continue;
    if (e.coverage_status !== '確認済み') return { type: 'unknown', reason: `${e.label}の対応が未確認のため、続きの位置は断定できません` };
    const ms = ix.mappingsByEpisode.get(e.episode_id) || [];
    if (!ms.length) return { type: 'unknown', reason: `${e.label}の原作の対応が登録されていません` };
    const isLast = e.episode_id === upto.filter(x => x.coverage_status !== 'アニメオリジナル').at(-1)?.episode_id;
    let epMin = Infinity, epMax = -1;
    for (const m of ms) {
      const chs = mappingChapters(ix, m);
      if (!chs.length) return { type: 'unknown', reason: '原作の話が未登録の対応があります' };
      const a = ix.chapterPos.get(chs[0].chapter_id), b = ix.chapterPos.get(chs.at(-1).chapter_id);
      epMin = Math.min(epMin, a); epMax = Math.max(epMax, b);
      chs.forEach(c => covered.add(ix.chapterPos.get(c.chapter_id)));
      if (m.kind === '一部対応' && !isLast) return { type: 'unknown', reason: `${e.label}までに「一部対応」の回があるため、自動では断定しません。下の対応範囲と補足を確認してください` };
      if (m.note && !isLast) return { type: 'unknown', reason: `${e.label}に補足があるため、自動では断定しません` };
    }
    if (e.note) return { type: 'unknown', reason: `${e.label}に補足（${e.note}）があるため、自動では断定しません` };
    if (epMin <= maxPos) return { type: 'unknown', reason: `${e.label}で原作の順序が前後しているため、自動では断定しません` };
    maxPos = Math.max(maxPos, epMax); minPos = Math.min(minPos, epMin);
    lastMapped = { episode: e, mappings: ms };
  }
  if (!lastMapped) return { type: 'unknown', reason: 'この話までに原作と対応する回が登録されていません' };
  for (let p = minPos; p <= maxPos; p++) {
    if (!covered.has(p)) return { type: 'unknown', reason: '途中で映像化されていない原作話（欠落）があるため、自動では断定しません' };
  }
  const workChapters = ix.chaptersByWork.get(season.work_id) || [];
  for (const m of ix.mappingsBySeason.get(ep.season_id) || []) {
    if (m.kind !== 'カット') continue;
    const chs = mappingChapters(ix, m);
    if (chs.some(c => { const p = ix.chapterPos.get(c.chapter_id); return p >= minPos && p <= maxPos; })) {
      return { type: 'unknown', reason: 'この範囲にカットされた原作話があるため、自動では断定しません' };
    }
  }
  const lastMapping = lastMapped.mappings.reduce((a, b) =>
    ix.chapterPos.get(b.chapter_to_id) > ix.chapterPos.get(a.chapter_to_id) ? b : a);
  if (lastMapping.kind === '一部対応') {
    const c = ix.chapters.get(lastMapping.chapter_to_id);
    return { type: 'partial', ...chapterInfo(ix, c), note: lastMapping.note, original: isOriginal };
  }
  const next = workChapters[maxPos + 1];
  if (!next) return { type: 'unknown', reason: 'この先の原作話がまだ登録されていないため、続きの位置は表示できません' };
  return { type: 'auto', ...chapterInfo(ix, next), original: isOriginal };
}

// シーズン全話の対応が確認済みか（要件5.3-4）
export function seasonFullyConfirmed(ix, seasonId) {
  const s = ix.seasons.get(seasonId);
  const list = ix.episodesBySeason.get(seasonId) || [];
  if (!s || s.episode_count == null || !list.length) return false;
  if (list.length < s.episode_count) return false;
  return list.every(e => e.coverage_status === '確認済み' || e.coverage_status === 'アニメオリジナル');
}

// アニメオリジナル回を巻一覧に差し込む位置（要件7.4）
// 戻り値：{ after: Map<volume_id, [{season, episode}]>, before: Map<volume_id, [...]>, unplaced: [...] }
export function placeOriginals(ix, workId) {
  const after = new Map(), before = new Map(), unplaced = [];
  const volsOf = (e) => {
    const vs = [];
    for (const m of ix.mappingsByEpisode.get(e.episode_id) || []) {
      for (const c of mappingChapters(ix, m)) if (c.volume_id) vs.push(ix.volumes.get(c.volume_id));
    }
    return vs.filter(Boolean);
  };
  for (const s of ix.seasonsByWork.get(workId) || []) {
    const list = ix.episodesBySeason.get(s.season_id) || [];
    list.forEach((e, i) => {
      if (e.coverage_status !== 'アニメオリジナル') return;
      const item = { season: s, episode: e };
      for (let j = i - 1; j >= 0; j--) {
        const vs = volsOf(list[j]);
        if (vs.length) { const v = vs.reduce((a, b) => (b.number > a.number ? b : a)); push(after, v.volume_id, item); return; }
        if (list[j].coverage_status !== 'アニメオリジナル') break;
      }
      // 直前に原作対応回がない＝先頭（または直前の位置が不明）
      const hasEarlierMapped = list.slice(0, i).some(x => x.coverage_status !== 'アニメオリジナル');
      if (!hasEarlierMapped) {
        for (let j = i + 1; j < list.length; j++) {
          const vs = volsOf(list[j]);
          if (vs.length) { const v = vs.reduce((a, b) => (b.number < a.number ? b : a)); push(before, v.volume_id, item); return; }
          if (list[j].coverage_status !== 'アニメオリジナル') break;
        }
      }
      unplaced.push(item);
    });
  }
  return { after, before, unplaced };
}
