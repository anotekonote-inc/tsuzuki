// 次の連載日を求める。サイトや雑誌の「毎週月曜」などの決まりだけで計算し、休載や合併号は考えない。
// 戻り値：{ date: '2026-12-28', guess: 推定か } または null（連載日が分からない）
const WD = '日月火水木金土';
const DAY = 864e5;
const at = (iso) => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);

export function nextDate(w, today) {
  if (w.next && w.next >= today) return { date: w.next, guess: false };
  const s = w.schedule || '';
  const guess = /推定|前後|頃/.test(s);
  const t0 = at(today);
  const weekdayFrom = (from, wd) => from + ((wd - new Date(from).getUTCDay() + 7) % 7) * DAY;
  let m;
  if ((m = s.match(/^毎週([日月火水木金土])曜/))) return { date: isoOf(weekdayFrom(t0, WD.indexOf(m[1]))), guess };
  if ((m = s.match(/^隔週([日月火水木金土])曜/))) {
    const first = weekdayFrom(t0, WD.indexOf(m[1]));
    const last = w.ch?.last;
    if (!last) return { date: isoOf(first), guess: true };
    // 最新話から2週間おきに数える
    const weeks = Math.round((first - at(last)) / DAY / 7);
    return { date: isoOf(weeks % 2 ? first + 7 * DAY : first), guess };
  }
  const [y, mo] = today.split('-').map(Number);
  if ((m = s.match(/^毎月第(\d)([日月火水木金土])曜/))) {
    for (let k = 0; k < 2; k++) {
      const d = weekdayFrom(Date.UTC(y, mo - 1 + k, 1), WD.indexOf(m[2])) + (Number(m[1]) - 1) * 7 * DAY;
      if (d >= t0) return { date: isoOf(d), guess };
    }
  }
  if ((m = s.match(/^毎月(\d+)日/))) {
    for (let k = 0; k < 2; k++) {
      const last = new Date(Date.UTC(y, mo + k, 0)).getUTCDate(); // その月の末日（31日がない月は末日にする）
      const d = Date.UTC(y, mo - 1 + k, Math.min(Number(m[1]), last));
      if (d >= t0) return { date: isoOf(d), guess };
    }
  }
  return null;
}
