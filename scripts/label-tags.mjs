// レーベル（コミックスの名前）と掲載誌から、「読者層」と「成分」を決める（scripts/build.mjs が使う）
// ・読者層：子ども・少年・少女・青年・女性。レーベル名からの推定なので、外れることがある（とくに 少年と青年、少女と女性）
//   作品の要素ではないので、成分（ファンタジー など）には混ぜず、別の絞り込みにする
// ・成分：ホラー・百合・エッセイなど、専門のレーベル・雑誌だけ。いろいろな作品が出るレーベルは、当てずっぽうになるので入れない
// 当てはまるものがなければ、何も付けない

// アプリに送るときの番号（app/src/classics.js の AUDIENCES と同じ並び。0 は分からない）
export const AUDIENCES = ['', '子ども', '少年', '少女', '青年', '女性'];

// 空白・中点・記号・大文字小文字・全角半角のちがいをなくして比べる
const flat = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s・･.\-_’'!]+/g, '');

// 上から順に見て、最初に当てはまったもの（「ちゃおホラー」のような細かい名前より先に、大きなくくりが来ないように並べる）
const AUDIENCE_RULES = [
  ['子ども', /てんとう虫|コロコロ|ボンボン|ドラゴンジュニア|ドラゴンjr|最強ジャンプ/],
  ['女性', /クイーンズ|ヤングユー|officeyou|オフィスユー|フィールコミックス|feel(?!web)|be?love|ビーラブ|kiss|コミックスキス|judy|ジュディ|プチコミック|flowers|フラワーズ|姉系|姉フレンド|ハーレクイン|harlequin|ハーモニィ|ロマンス|missy|ミッシィ|エメラルド|恋愛max|恋愛宣言|まんがグリム|レディ|ladies|silky|シルキー|cocohana|コーラス|onblue|melody|ハツキス|bunkasha|マーガレットレインボー|秋田レディース|プリンセスgold|フォアミセス|elegance|エレガンス|ネムキ|眠れぬ夜|jour/],
  ['少女', /マーガレット|フラワー|りぼん|なかよし|フレンド|花とゆめ|プリンセス|princess|ちゃお|ベツコミ|shocomi|少女|ミミ$|デザート|dessert|あすか|asuka|セブンティーン|ぶ[〜~ー]?け|wings|ウィングス|lala|ciel|シエル|zerosum|ゼロサム|ひとみコミ|ボニータ|bonita|ティーンコミックス|bslog|ビーズログ|コミックジーン|シルフ|avarus|cheese|cookie/],
  ['青年', /ビッグコミック|bigcomic|モーニング|morning|ヤンマガ|ヤング|young|アフタヌーン|イブニング|アクション|action|ゴラク|マンサン|nichibun|ニチブン|bunch|バンチ|beam|ビーム|ゼノン|zenon|サンデーgx|サンデージェネックス|spコミックス|spcomics|jets|ykコミックス|ykcomics|スペリオール|スピリッツ|ikki|芳文社コミックス|週刊漫画times|ミスターマガジン|チャンピオンred|コミックリュウ|comicリュウ|ハルタ|harta|グランドジャンプ|ビジネスジャンプ|スーパージャンプ|ウルトラジャンプ|近代麻雀/],
  ['少年', /少年|sh[oō]nen|ジャンプ|jump|サンデー|チャンピオン|マガジン(?!be)|^講談社コミックス(月マ)?$|ガンガン|gファンタジー|gfantasy|シリウス|コミックスエース|ドラゴンコミックス|ドラゴンエイジ|ブレイド|blade|電撃コミックス|dengekicomics|サンコミックス|ヒットコミックス|ゲッサン/],
];
export function audienceOf(...names) {
  for (const name of names) {
    const n = flat(name);
    if (!n) continue;
    const i = AUDIENCE_RULES.findIndex(([, re]) => re.test(n));
    if (i >= 0) return AUDIENCES.indexOf(AUDIENCE_RULES[i][0]);
  }
  return 0;
}

const TAG_RULES = [
  ['日常', /きらら|mangatimekr|まんがタイムkr/],
  ['4コマ', /mangatimecomics|まんがタイム(?!kr|きらら)|4コマ|まんがくらぶ/],
  ['恋愛', /ハーレクイン|harlequin|ロマンスコミックス|恋愛|missy|ミッシィ|エメラルド/],
  ['ホラー', /ホラー|ハロウィン|恐怖|怪談|怪奇|ひばり|眠れぬ夜|horror/],
  ['ミステリー', /ミステリー|mystery|推理/],
  ['百合', /百合|yurihime/],
  ['エッセイ', /エッセイ|essay/],
  ['歴史', /歴史(?!群像)|時代劇|戦国/],
  ['ファンタジー', /regina|レジーナ|フロースコミック|モンスターコミックス|ガルドコミックス/],
  ['スポーツ', /ゴルフ|野球/],
  ['ギャンブル', /麻雀|パチスロ|パチンコ/],
  ['グルメ', /思い出食堂|ぐる漫|グルメ/],
];
export function labelTags(...names) {
  const all = names.map(flat);
  return TAG_RULES.filter(([, re]) => all.some(n => re.test(n))).map(([t]) => t);
}
