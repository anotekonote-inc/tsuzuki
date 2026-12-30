// 作品の「成分」（タグ）。ファンタジー・スポーツ・恋愛…など、作品の要素を表す言葉。
// 成分は、次の順に重ねて決まる（あとのものが優先）
//   1. 自動の成分：作品名に入っている言葉から（例：「異世界」→ 異世界・ファンタジー）。当てずっぽうなので、外れることがある
//   2. サイトの成分：掲載サイトの一覧に出ているジャンル（巡回で読めるサイトだけ）。昔の作品は、Wikidata のジャンルと、専門のレーベル・雑誌から（scripts/label-tags.mjs）
//   3. 漫画博士（500作品以上読んだ利用者）の成分：運営者の端末がまとめて、クラウドの public/picks の tags2 に置く
//   4. 自分の成分（漫画博士だけ）：送ったものが 3 に入るまでのあいだ、自分の画面にだけ先に出す
//   5. 運営者の成分：public/picks の tags。運営者が付けた成分は、漫画博士には外せない
// 一覧の中の「-ファンタジー」は「ファンタジーを外す」の印
// 用語：画面では「成分」、プログラムでは tag
import { app } from './state.js';

export const DEFAULT_TAGS = ['ファンタジー', '異世界', 'バトル', '恋愛', 'ラブコメ', 'ギャグ', 'コメディ', '日常', 'スポーツ', '学園', 'お仕事', 'グルメ', 'ミステリー', 'サスペンス', 'ホラー', 'SF', '歴史', 'ヒューマンドラマ', '動物', '音楽', '百合', 'BL', 'エッセイ', '悪役令嬢', '冒険', 'ロボット', '魔法少女', '医療', 'サバイバル', 'オカルト', 'ダークファンタジー', '終末', '野球', '4コマ', 'ギャンブル',
  '家族', '子育て', '友情', '復讐', '妖怪', '神話', '戦争', '裏社会', '警察', '芸能界', 'アイドル', 'ゲーム', '格闘技', 'バスケ', '田舎暮らし', '年の差'];

// 名前を変えた成分（前の名前 → 今の名前）。保存ずみの一覧は、読むときに今の名前へ直す
const RENAMED = new Map([['うっすら恋愛要素', 'ほんのり恋愛要素']]);
const nowName = (t) => { if (typeof t !== 'string') return t; const off = t.startsWith('-') ? '-' : '', name = t.slice(off.length); return off + (RENAMED.get(name) || name); };
const renamed = (map) => Object.fromEntries(Object.entries(map || {}).map(([id, list]) => [id, Array.isArray(list) ? [...new Set(list.map(nowName))] : list]));

// 作品名から付ける成分（上から順に、当てはまるものを全部）
const RULES = [
  [/悪役令嬢/, ['悪役令嬢', 'ファンタジー', '恋愛']],
  [/異世界|転生|転移|召喚/, ['異世界', 'ファンタジー']],
  [/勇者|魔王|魔法|魔女|魔術|魔導|聖女|ドラゴン|冒険者|ダンジョン|エルフ|錬金術|賢者|精霊|スライム|騎士団|王太子|公爵|令嬢/, ['ファンタジー']],
  [/恋|溺愛|婚約|結婚|花嫁|キス|片想い|片思い|ラブ|プロポーズ/, ['恋愛']],
  [/ラブコメ/, ['ラブコメ']],
  [/ごはん|ご飯|グルメ|食堂|レストラン|料理|酒場|居酒屋|ラーメン|カフェ|スイーツ|弁当|めし|おやつ|レシピ/, ['グルメ']],
  [/野球|サッカー|(?<!フルーツ)バスケ|テニス|バレーボール|ボクシング|柔道|剣道|卓球|陸上部|ラグビー|水泳|ゴルフ|甲子園|ロードレース|相撲|フットサル|駅伝|バドミントン|スケート|競馬/, ['スポーツ']],
  [/探偵|事件簿|推理|ミステリ/, ['ミステリー']],
  [/ホラー|怪談|心霊|恐怖|ゾンビ|呪い|怨/, ['ホラー']],
  [/学園|高校|学校|教室|生徒会|部活|女子高生|男子高校生|先生/, ['学園']],
  [/猫|ねこ|ネコ|犬|いぬ|柴|うさぎ|ハムスター|ペンギン|動物|にゃん|わんこ/, ['動物']],
  [/戦国|幕末|三国志|信長|新選組|新撰組|江戸|平安|大奥|武士|侍/, ['歴史']],
  [/宇宙|ロボット|サイボーグ|アンドロイド|SF/, ['SF']],
  [/百合/, ['百合']],
  [/社畜|OL|会社員|新入社員|上司|部長|課長|お仕事/, ['お仕事']],
  [/エッセイ|日記|やってみた|行ってみた|体験記/, ['エッセイ']],
  // ここから下は、たとえ話や別の意味の作品名を拾いにくいように、言葉をしぼっている（例：「ママ」は「4コママンガ」に、「ゲーム」は「王様ゲーム」に当たるので使わない）
  [/家族(?!計画)|一家/, ['家族']],
  [/子育て|育児|子連れ|シングルマザー|シングルファザー/, ['子育て']],
  [/友情|親友/, ['友情']],
  [/復讐|復讎|仇討/, ['復讐']],
  [/妖怪|あやかし|妖狐|鬼太郎|河童|九尾|座敷わらし|座敷童|天狗/, ['妖怪']],
  [/神話|古事記/, ['神話']],
  [/(?:太平洋|大東亜|日露|日清|西南|独立|百年|ベトナム|朝鮮)大?戦争|沖縄戦|世界大戦|空襲|原爆|従軍|特攻隊(?!長)|特攻機/, ['戦争']],
  [/ヤクザ|極道|任侠|マフィア|裏社会|闇金|殺し屋/, ['裏社会']],
  [/警察|刑事|警部|警視|警官|おまわりさん|婦警|巡査/, ['警察']],
  [/芸能界|芸能人|芸能事務所|(?<!AV)女優|俳優|声優/, ['芸能界']],
  [/アイドル/, ['アイドル']],
  [/ゲーマー|MMO|eスポーツ|ゲームセンター|ゲーセン|レトロゲー|(?<!乙女|デス)ゲーム(?:世界|実況|部|開発|内|の世界|を攻略)/, ['ゲーム']],
  [/格闘|ボクシング|ボクサー|空手|柔道|柔術|プロレス|相撲|力士|拳闘/, ['格闘技']],
  [/(?<!フルーツ|ラブ|イン|インペリアル)バスケ(?!ットを)/, ['バスケ']],
  [/田舎暮らし|田舎[でに]|移住|古民家|限界集落/, ['田舎暮らし']],
  [/[年歳]の差|年下|年上/, ['年の差']],
  [/短[編篇]集/, ['1話完結']],
  [/(?:まんが|マンガ|漫画|コミック)で.{0,8}(?:わかる|分かる|学ぶ|学べる)|学習(?:まんが|マンガ|漫画)/, ['知識が増える']],
];
const ANY_RULE = new RegExp(RULES.map(([re]) => re.source).join('|')); // 先にまとめて1回で調べる（どれにも当たらない作品名がほとんどなので、速くなる）
const autoCache = new WeakMap();
function baseTags(w) {
  let t = autoCache.get(w);
  if (!t) {
    const title = (w.title || '').normalize('NFKC');
    t = [...new Set([...(ANY_RULE.test(title) ? RULES.flatMap(([re, tags]) => (re.test(title) ? tags : [])) : []), ...(w.tags || [])])];
    autoCache.set(w, t);
  }
  return t;
}
// 一覧に、足す・外す（-）を順に当てはめる
const apply = (list, edits) => { let out = list; for (const e of edits || []) out = e.startsWith('-') ? out.filter(x => x !== e.slice(1)) : (out.includes(e) ? out : [...out, e]); return out; };

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
const keep = (key, map) => { try { localStorage.setItem(key, JSON.stringify(map)); } catch { /* 保存できなくても動かす */ } };
let owner = renamed(read('tsuzuki-tags')), experts = renamed(read('tsuzuki-tags2')), mine = {};
let version = 0;                 // 成分が変わるたびに増える（まとめた結果の控えを作り直す目印）
const merged = new Map();
let mergedAt = 0;
export function setSharedTags(ownerMap, expertMap = experts) {
  ownerMap = renamed(ownerMap); expertMap = renamed(expertMap);
  if (JSON.stringify([ownerMap, expertMap]) === JSON.stringify([owner, experts])) return false;
  owner = ownerMap; experts = expertMap; version++;
  keep('tsuzuki-tags', owner); keep('tsuzuki-tags2', experts);
  return true;
}
export const sharedTags = () => owner;
// 漫画博士の、自分の成分（利用者ごとにこの端末へ控える）
export function loadMyTags(uid) { mine = uid ? renamed(read(`tsuzuki-mytags-${uid}`)) : {}; version++; }
export function setMyTags(uid, map) { mine = map; version++; keep(`tsuzuki-mytags-${uid}`, map); }
export const myTags = () => mine;
export const tagsVersion = () => version; // 成分の中身が変わるたびに増える（索引を作り直す目印）

// 作品のIDが変わったとき（管理表に足した作品など）：前のIDに付いている成分も使う。今のIDの分があれば、そちらが優先
let formerOf = null, formerSrc = null;
function editsOf(map, workId) {
  if (map[workId]) return map[workId];
  const moved = app.master?.moved;
  if (!moved) return undefined;
  if (formerSrc !== moved) { formerSrc = moved; formerOf = new Map(); for (const [from, to] of Object.entries(moved)) formerOf.set(to, [...(formerOf.get(to) || []), from]); }
  const from = (formerOf.get(workId) || []).find(id => map[id]);
  return from ? map[from] : undefined;
}

// その作品の成分
export function tagsOf(workId) {
  if (mergedAt !== version) { merged.clear(); mergedAt = version; }
  let t = merged.get(workId);
  if (t) return t;
  const w = app.ix.works.get(workId);
  t = apply(apply(apply(w ? baseTags(w) : [], editsOf(experts, workId)), editsOf(mine, workId)), editsOf(owner, workId));
  merged.set(workId, t);
  return t;
}
// 運営者が付けた成分（漫画博士には外せない）
export const ownerTagsOf = (workId) => (editsOf(owner, workId) || []).filter(x => !x.startsWith('-'));
// 保存する形に直す。運営者：選んだ成分を全部と、外した成分。漫画博士：いまの成分との違いだけ
export function toShared(workId, tags, who = 'owner') {
  const w = app.ix.works.get(workId);
  if (who === 'owner') {
    const before = apply(w ? baseTags(w) : [], editsOf(experts, workId));
    return [...tags, ...before.filter(t => !tags.includes(t)).map(t => `-${t}`)];
  }
  const before = apply(apply(w ? baseTags(w) : [], editsOf(experts, workId)), editsOf(owner, workId));
  const locked = ownerTagsOf(workId);
  return [...tags.filter(t => !before.includes(t)), ...before.filter(t => !tags.includes(t) && !locked.includes(t)).map(t => `-${t}`)];
}
// 何人かの漫画博士の成分を、送られた順に重ねて1つにする（運営者の端末で使う）
export function mergeExperts(maps) {
  const out = {};
  for (const map of maps) for (const [id, edits] of Object.entries(renamed(map))) {
    if (!Array.isArray(edits)) continue;
    let adds = (out[id] || []).filter(x => !x.startsWith('-')), offs = (out[id] || []).filter(x => x.startsWith('-'));
    for (const e of edits.filter(x => typeof x === 'string' && x.length <= 17).slice(0, 30)) {
      if (e.startsWith('-')) { adds = adds.filter(x => x !== e.slice(1)); if (!offs.includes(e)) offs.push(e); }
      else { offs = offs.filter(x => x !== `-${e}`); if (!adds.includes(e)) adds.push(e); }
    }
    if (adds.length || offs.length) out[id] = [...offs, ...adds];
  }
  return out;
}
// 選べる成分の一覧：はじめからあるもの＋だれかが足したもの
export function allTags() {
  const extra = new Set();
  for (const map of [owner, experts, mine]) for (const list of Object.values(map)) for (const t of list) if (!t.startsWith('-')) extra.add(t);
  return [...new Set([...DEFAULT_TAGS, ...GROUP_OF.好み, ...GROUP_OF.おすすめ, ...extra])];
}

// 成分の分け方（探すの絞り込みで、4つに分けて出す）。ここにない成分（あとから足したもの）は「要素」に入れる
const GROUP_OF = {
  ジャンル: ['ファンタジー', '恋愛', 'ラブコメ', 'ギャグ', 'コメディ', 'バトル', '冒険', '日常', 'スポーツ', 'ミステリー', 'サスペンス', 'ホラー', 'SF', '歴史', 'ヒューマンドラマ', 'エッセイ', '青春'],
  好み: ['台詞がいい', '漫画表現が面白い', 'かわいい', '強い', 'がんばる', 'ほんのり恋愛要素', '絵がきれい', '伏線がすごい', 'どんでん返し', 'テンポがいい', 'キャラが濃い', '世界観が深い', '余韻が残る', '1話完結'],
  おすすめ: ['子どもにもおすすめ', '何も考えたくないときに', '爆笑したいとき', '頭を使いたい', '泣ける漫画', '愛について', '元気が出る', 'わくわくしたい', 'きゅんとしたい', '癒やされたい', 'ぞくぞくしたい', '一気読みしたい', 'すき間時間に', '大人になって読みたい', '知識が増える'], // 読む人が、したいこと
};
export const TAG_GROUPS = ['ジャンル', '要素', '好み', 'おすすめ'];
export const groupOfTag = (t) => Object.keys(GROUP_OF).find(g => GROUP_OF[g].includes(t)) || '要素';
// 分けた成分の一覧。付いている作品の多い順。used なら、どの作品にも付いていない成分は出さない（選んでも0件になるため）
export function groupedTags(used = false) {
  const n = new Map();
  for (const w of app.ix.works.values()) if (!w.is_adult) for (const t of tagsOf(w.work_id)) n.set(t, (n.get(t) || 0) + 1);
  const out = Object.fromEntries(TAG_GROUPS.map(g => [g, []]));
  for (const t of allTags()) if (!used || n.get(t)) out[groupOfTag(t)].push(t);
  for (const g of TAG_GROUPS) out[g].sort((a, b) => (n.get(b) || 0) - (n.get(a) || 0));
  return out;
}
