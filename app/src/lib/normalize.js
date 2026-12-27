// 検索用の文字の正規化。表示用の作品名は変えない。
// 全角・半角（NFKC）、カタカナ→ひらがな、英字の大文字・小文字、空白の有無を吸収する。
export function normalizeForSearch(s) {
  if (!s) return '';
  return s.normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '');
}
