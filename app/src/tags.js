// 作品の「成分」（タグ）。ファンタジー・スポーツ・恋愛…など、作品の要素を表す言葉。
// ・自動の成分：作品名に入っている言葉から付ける（例：「異世界」→ 異世界・ファンタジー）。当てずっぽうなので、外れることがある
// ・運営者が付けた成分：クラウドの public/picks の tags に、作品IDごとの一覧で置く（だれでも読める。書けるのは運営者だけ）
//   一覧の中の「-ファンタジー」は「自動の成分『ファンタジー』を外す」の印
// 用語：画面では「成分」、プログラムでは tag
import { app } from './state.js';

export const DEFAULT_TAGS = ['ファンタジー', '異世界', 'バトル', '恋愛', 'ラブコメ', 'ギャグ', '日常', 'スポーツ', '学園', 'お仕事', 'グルメ', 'ミステリー', 'サスペンス', 'ホラー', 'SF', '歴史', 'ヒューマンドラマ', '動物', '音楽', '百合', 'BL', 'エッセイ', '悪役令嬢'];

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
];
const autoCache = new WeakMap();
function autoTags(w) {
  let t = autoCache.get(w);
  if (!t) {
    const title = (w.title || '').normalize('NFKC');
    t = [...new Set(RULES.flatMap(([re, tags]) => (re.test(title) ? tags : [])))];
    autoCache.set(w, t);
  }
  return t;
}

const KEY = 'tsuzuki-tags';
let shared = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
let version = 0;                 // 運営者の成分が変わるたびに増える（絞り込みの控えを作り直す目印）
const merged = new Map();        // 作品ID → 成分（自動＋運営者）。version が変わったら捨てる
let mergedAt = 0;
export function setSharedTags(map) {
  const text = JSON.stringify(map || {});
  if (text === JSON.stringify(shared)) return false;
  shared = map || {}; version++;
  try { localStorage.setItem(KEY, text); } catch { /* 保存できなくても動かす */ }
  return true;
}
export const sharedTags = () => shared;

// その作品の成分（自動のもの＋運営者が付けたもの。運営者が外した自動の成分は出さない）
export function tagsOf(workId) {
  if (mergedAt !== version) { merged.clear(); mergedAt = version; }
  let t = merged.get(workId);
  if (t) return t;
  const w = app.ix.works.get(workId);
  const mine = shared[workId] || [];
  const off = new Set(mine.filter(x => x.startsWith('-')).map(x => x.slice(1)));
  t = [...new Set([...(w ? autoTags(w) : []).filter(x => !off.has(x)), ...mine.filter(x => !x.startsWith('-'))])];
  merged.set(workId, t);
  return t;
}
// 運営者が保存する形に直す（自動の成分との違いだけを残す）
export function toShared(workId, tags) {
  const w = app.ix.works.get(workId);
  const auto = w ? autoTags(w) : [];
  return [...tags.filter(t => !auto.includes(t)), ...auto.filter(t => !tags.includes(t)).map(t => `-${t}`)];
}
// 選べる成分の一覧：はじめからあるもの＋運営者が足したもの
export function allTags() {
  const extra = new Set();
  for (const list of Object.values(shared)) for (const t of list) if (!t.startsWith('-')) extra.add(t);
  return [...new Set([...DEFAULT_TAGS, ...extra])];
}
