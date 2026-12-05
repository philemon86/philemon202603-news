const lyricStopWords = new Set(`
  我的 我們 你的 你們 祢的 祢們 祂的 他的 他們 自己 彼此 這裡
  因為 所以 雖然 如果 無論 只要 不要 是否 如何 為何 什麼 何等
  然而 但是 可是 或者 並且 然後 都是 這是 曾經 彷彿 如同
  我要 我在 我到 我不 神所 而來 願意 哈利 路亞
  一切 所有 凡事 不再 沒有 成為 直到 時刻 時候 時常 必定 必得
  來到 進入 看見 知道 聽見 得到 隨時 面前 向前 到底 路上
  段落 聲部 女高音 女低音 男高音 男低音 旁白 勸慰者 序曲 主曲
`.trim().split(/\s+/));

// Corpus vocabulary also keeps the complete tag directory available without Intl.Segmenter.
const knownLyricTopics = `
  耶穌 愛 慈愛 生命 永遠 恩典 平安 耶和華 榮耀 感謝 主耶穌 力量 救主 喜樂 聖靈
  軟弱 盼望 禱告 天父 一生 保守 心靈 世上 安慰 幫助 讚美 真理 心中 仰望 信心
  祈求 人生 同行 真神 跟隨 憐憫 永不 旨意 天上 看顧 倚靠 天國 世界 交託 患難
  同心 指引 相信 福氣 憂傷 永生 依靠 能力 基督 黑暗 引領 主恩 勝過 福音 雙手
  充滿 重擔 智慧 痛苦 傳揚 聖名 歌唱 應許 十架 拯救 堅定 順服 聖潔 腳步 道路
  頌讚 歡喜 靈魂 公義 日子 世人 永恆 光明 扶持 阿們 保護 哈利路亞 苦難 恩惠 帶領
  得救 救贖 敬畏 溫暖 歌頌 十字架 內心 脫離 等候 溫柔 試煉 獻上 引導 生活 作為
  君王 快樂 美好 得勝 眷顧 勞苦 頌揚 遠離 賞賜 親近 應允 願主 一生一世 方向 全能
  困苦 奉獻 信實 為主 旅途 堅強 創造 罪惡 認識 聲音 謙卑 歡欣 天使 天堂 失去
  至高 奇妙 孤單 承受 冠冕 勇敢 迷惘 堅固 徬徨 敬拜 試探 話語 滿足 憂慮 遵行
  懇求 臨到 顯明 不能 全然 如今 安息 安歇 更新 明白 相愛 重新 缺乏 高聲 得力
  尊貴 尋求 感動 領受 學習 離開 權能 歡呼 Lord
`.trim().split(/\s+/);
const englishTopics = new Set('god jesus lord love grace faith hope glory peace praise heaven prayer life light holy hallelujah'.split(' '));

function buildLyricTopics(verses, normalize) {
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;
  const labels = new Map(knownLyricTopics.map(label => [normalize(label), label]));
  const counts = new Map();
  const byVerse = new Map();
  const stopWords = new Set([...lyricStopWords].map(normalize));
  const documents = [...new Set(verses.filter(Boolean))].map(verse => [
    verse, verse.replace(/^\s*(?:【[^】]+】|〔[^〕]+〕|（[^）]+）)/gmu, ''),
  ]);

  if (segmenter) {
    const vocabulary = new Map();
    const documentFrequency = new Map();
    for (const [, text] of documents) {
      const words = new Set();
      for (const { segment, isWordLike } of segmenter.segment(text)) {
        if (!isWordLike) continue;
        const word = segment.toLowerCase();
        if (!/^\p{Script=Han}{2,}$/u.test(word) && !englishTopics.has(word)) continue;
        const key = normalize(word);
        if (stopWords.has(key) || labels.has(key)) continue;
        vocabulary.set(key, vocabulary.get(key) || word);
        words.add(key);
      }
      for (const key of words) documentFrequency.set(key, (documentFrequency.get(key) || 0) + 1);
    }
    for (const [key, count] of documentFrequency) {
      if (count >= 8) labels.set(key, vocabulary.get(key));
    }
  }

  for (const [verse, text] of documents) {
    const normalized = normalize(text);
    const latinWords = new Set(normalized.match(/[a-z]+/g) || []);
    const words = new Set();
    for (const key of labels.keys()) {
      const matches = /^[a-z]+$/.test(key) ? latinWords.has(key) : normalized.includes(key);
      if (!matches) continue;
      words.add(key);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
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
