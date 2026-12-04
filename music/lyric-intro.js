(() => {
  const dialog = document.getElementById('lyricIntro');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const replay = new URLSearchParams(location.search).get('intro') === '1';
  if (!dialog?.showModal || motion.matches || (location.hash && !replay)) return;

  const lyrics = window.SCORE_LYRICS || {};
  const seenScores = new Set();
  const seenLyrics = new Set();
  const library = [];
  const han = /\p{Script=Han}/gu;
  const heading = /^(?:[【〔\[].+[】〕\]]|[（(](?:副歌|主歌|尾奏|反覆|合唱|間奏|第[一二三四五六\d]+節|Verse|Chorus)[^）)]*[）)]|(?:Verse|Chorus|Refrain|Bridge)\s*\d*[:：]?)$/iu;

  function excerpt(text, title) {
    const titleKey = title.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    const lines = text.split(/\r?\n/).flatMap(line => {
      const words = line.trim().replace(/^(?:[【〔\[][^】〕\]]+[】〕\]]\s*|\d+[.、]\s*)/u, '');
      if (!words || heading.test(line.trim()) || !/\p{L}/u.test(words)) return [''];
      return words.split(/(?<=[。！？])\s*(?![」』）”])/u);
    });
    let best = [];
    let bestScore = -Infinity;
    for (const [index, line] of lines.entries()) {
      if (!line) continue;
      const following = lines[index + 1];
      const length = Array.from(line).length;
      const chinese = (line.match(han) || []).length > length / 2;
      const target = chinese ? 15 : 44;
      const key = line.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
      const complete = /[。！？.!?]["”’」』）)]*$/u.test(line);
      const hasTitle = titleKey.length > 1 && key.includes(titleKey);
      const unfinished = /[，、；：,;:]$/u.test(line);
      const score = -Math.abs(length - target) / target + Number(complete) * .43
        - Number(unfinished) * .45
        + Number(hasTitle && length >= target * .55) * .55 - index * .015;
      if (score <= bestScore) continue;
      best = [line];
      bestScore = score;
      const nextLength = following ? Array.from(following).length : 0;
      const sameScript = following && ((following.match(han) || []).length > nextLength / 2) === chinese;
      if (sameScript && following !== line && !/[，、；：,;:]$/u.test(following) && nextLength >= target * .35
        && length + nextLength <= target * 2.45) best.push(following);
    }
    return best;
  }

  for (const song of window.SCORES || []) {
    const source = lyrics[song.lyricsRef || song.id];
    const code = song.id.split('-')[0];
    if (!source || seenScores.has(code) || seenLyrics.has(source)) continue;
    const lines = excerpt(source, song.n);
    if (!lines.length) continue;
    library.push({ code: song.id, title: song.n, lines });
    seenScores.add(code);
    seenLyrics.add(source);
  }
  if (library.length < 3) return;

  const sessionKey = 'philemon-lyric-intro-last-songs';
  let previous = [];
  try {
    previous = (sessionStorage.getItem(sessionKey) || '').split(',');
  } catch {}
  const fresh = library.filter(song => !previous.includes(song.code));
  const pool = fresh.length >= 3 ? fresh : library;
  const songs = [];
  while (songs.length < 3) songs.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  try {
    sessionStorage.setItem(sessionKey, songs.map(song => song.code).join(','));
  } catch {}

  const stage = dialog.querySelector('.lyric-intro-stage');
  const starts = [0, 3100, 6400];
  const duration = 10000;
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' })
    : null;
  const openingMark = /[（(「『【〔〈《“‘]$/u;
  const closingMark = /^[，。、：；！？）)」』】〕〉》”’…,.!?;:]/u;

  function setLyricLine(phrase, line) {
    if (!segmenter || !/\p{Script=Han}/u.test(line)) {
      phrase.textContent = line;
      return;
    }
    const words = Array.from(segmenter.segment(line), part => part.segment);
    phrase.classList.add('lyric-intro-word-wrap');
    phrase.append(words[0]);
    for (let index = 1; index < words.length; index++) {
      if (!openingMark.test(words[index - 1]) && !closingMark.test(words[index])) {
        phrase.append(document.createElement('wbr'));
      }
      phrase.append(words[index]);
    }
  }

  function addMarquee() {
    const background = document.createElement('div');
    background.className = 'lyric-intro-marquee';
    background.setAttribute('aria-hidden', 'true');
    const excerpts = songs.flatMap(song => song.lines);
    for (let row = 0; row < 4; row++) {
      const track = document.createElement('div');
      track.className = 'lyric-intro-marquee-track';
      const words = document.createElement('span');
      words.className = 'lyric-intro-marquee-text';
      const sequence = Array.from({ length: 12 }, (_, index) => excerpts[(index + row) % excerpts.length]);
      words.textContent = sequence.join('　·　') + '　·　';
      track.append(words, words.cloneNode(true));
      background.append(track);
    }
    stage.append(background);
  }

  function showScene(index) {
    const song = songs[index];
    const scene = document.createElement('section');
    scene.className = 'lyric-intro-scene';
    scene.dataset.scene = index + 1;
    scene.dataset.code = song.code;
    scene.style.setProperty('--scene-time', (starts[index + 1] ?? duration) - starts[index] + 'ms');

    const credit = document.createElement('p');
    credit.className = 'lyric-intro-credit';
    const code = document.createElement('span');
    code.textContent = song.code;
    credit.append(code, document.createTextNode(song.title));

    const quote = document.createElement('blockquote');
    quote.className = 'lyric-intro-quote';
    quote.setAttribute('data-no-convert', '');
    const longest = Math.max(...song.lines.map(line => Array.from(line).length));
    if (index === 1 && longest <= 24 && song.lines.every(line => (line.match(han) || []).length >= line.length * .6)) {
      quote.classList.add('lyric-intro-vertical');
      quote.style.setProperty('--vertical-size', `${64 / longest}cqh`);
    }
    for (const line of song.lines) {
      const phrase = document.createElement('span');
      const units = Array.from(line).reduce((sum, glyph) => sum + (/[\u0020-\u007e]/u.test(glyph) ? .52 : 1), 0);
      phrase.style.setProperty('--line-size', `${81 / Math.max(10, units)}cqw`);
      setLyricLine(phrase, window.PhilemonLanguage?.text(line) ?? line);
      quote.append(phrase);
    }

    scene.append(quote, credit);
    stage.querySelector('.lyric-intro-scene')?.remove();
    stage.append(scene);
  }

  let timers = [];
  function finish() {
    timers.forEach(clearTimeout);
    timers = [];
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove('lyric-intro-playing');
    motion.removeEventListener('change', onMotionChange);
  }

  function onMotionChange(event) {
    if (event.matches) finish();
  }

  dialog.querySelector('.lyric-intro-skip').addEventListener('click', finish);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  dialog.addEventListener('close', finish, { once: true });
  addMarquee();
  showScene(0);
  dialog.showModal();
  document.documentElement.classList.add('lyric-intro-playing');
  motion.addEventListener('change', onMotionChange);
  timers = starts.slice(1).map((start, index) => setTimeout(() => showScene(index + 1), start));
  timers.push(setTimeout(finish, duration));
})();
