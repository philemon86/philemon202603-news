const lyricStopWords = new Set(`
  我的 我們 你的 你們 祢的 祢們 祂的 他的 他們 自己 彼此 這裡
  因為 所以 雖然 如果 無論 只要 不要 是否 如何 為何 什麼 何等
  然而 但是 可是 或者 並且 然後 都是 這是 曾經 彷彿 如同
  我要 我在 我到 我不 神所 而來 願意 哈利 路亞
  一切 所有 凡事 不再 沒有 成為 直到 時刻 時候 時常 必定 必得
  來到 進入 看見 知道 聽見 得到 隨時 面前 向前 到底 路上
  段落 聲部 女高音 女低音 男高音 男低音 旁白 勸慰者 序曲 主曲
`.trim().split(/\s+/));

const lyricPhrases = ['哈利路亞', '和散那', '主耶穌', '十字架', '天國', '交託', '恩典', '得勝'];
const englishTopics = new Set('god jesus lord love grace faith hope glory peace praise heaven prayer life light holy hallelujah'.split(' '));

function buildLyricTopics(verses, normalize) {
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;
  const labels = new Map();
  const counts = new Map();
  const byVerse = new Map();
  const stopWords = new Set([...lyricStopWords].map(normalize));

  for (const verse of new Set(verses.filter(Boolean))) {
    const words = new Set();
    const text = verse.replace(/^\s*(?:【[^】]+】|〔[^〕]+〕|（[^）]+）)/gmu, '');
    function add(word) {
      const key = normalize(word);
      if (!stopWords.has(key)) {
        labels.set(key, labels.get(key) || word);
        words.add(key);
      }
    }
    if (segmenter) {
      for (const { segment, isWordLike } of segmenter.segment(text)) {
        if (!isWordLike) continue;
        if (/^\p{Script=Han}{2,}$/u.test(segment) || segment === '愛') add(segment);
        else if (englishTopics.has(segment.toLowerCase())) add(segment.toLowerCase());
      }
    }
    for (const phrase of lyricPhrases) {
      if (text.includes(phrase)) add(phrase);
    }
    for (const key of words) counts.set(key, (counts.get(key) || 0) + 1);
    byVerse.set(verse, words);
  }

  const topics = [...counts].filter(([, count]) => count >= 8)
    .map(([key, count]) => ({ key, count, label: labels.get(key) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-Hant'));
  const topicKeys = new Set(topics.map(topic => topic.key));
  for (const [verse, words] of byVerse) {
    byVerse.set(verse, new Set([...words].filter(key => topicKeys.has(key))));
  }
  return { topics, byVerse };
}
