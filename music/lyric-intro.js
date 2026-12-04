(() => {
  const dialog = document.getElementById('lyricIntro');
  const topics = typeof lyricTopics === 'undefined' ? [] : lyricTopics.slice(0, 22);
  const verses = Object.values(window.SCORE_LYRICS || {});
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = dialog?.querySelector('canvas');
  const painter = canvas?.getContext('2d');
  if (!dialog?.showModal || !painter || !topics.length || !verses.length || motion.matches) return;

  const replay = new URLSearchParams(location.search).get('intro') === '1';
  const sessionKey = 'philemon-lyric-intro-seen';
  if (!replay) {
    if (location.hash) return;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
    } catch {}
  }

  // Every published lyric is assigned to one of ten posters. The larger lines are
  // excerpts from that poster's own section, alongside frequency-ranked topics.
  const scenes = 10;
  const seconds = 10;
  const corpus = Array.from(verses.join('\n'));
  const spread = Math.ceil(corpus.length / scenes);
  const language = window.PhilemonLanguage?.current;
  const family = language === 'zh-Hans'
    ? '"Philemon Noto Serif SC", SimSun, serif'
    : '"Philemon Serif TC", "Noto Serif TC", PMingLiU, Georgia, serif';
  const ink = '#f5eee0';
  const quietInk = '#c5bfb3';
  const wideLayout = [
    [0, 0, 2.8, 2, 'body'], [2.8, 0, 5.4, 2, 'headline'],
    [8.2, 0, 1.9, 4.2, 'vertical'], [10.1, 0, 1.9, 2, 'body'],
    [0, 2, 2.1, 2.6, 'vertical'], [2.1, 2, 6.1, 1.3, 'line'],
    [2.1, 3.3, 6.1, 1.3, 'body'], [10.1, 2, 1.9, 2.2, 'body'],
    [8.2, 4.2, 3.8, 1.3, 'line'], [0, 4.6, 4.2, 3.4, 'body'],
    [4.2, 4.6, 4, 3.4, 'headline'], [8.2, 5.5, 3.8, 2.5, 'body'],
  ];
  const tallLayout = [
    [0, 0, 3, 1.6, 'body'], [3, 0, 4.8, 2, 'headline'],
    [7.8, 0, 2.2, 5.3, 'vertical'], [0, 1.6, 3, 2.5, 'vertical'],
    [3, 2, 4.8, 1.15, 'line'], [3, 3.15, 4.8, 1.55, 'body'],
    [0, 4.1, 3, 1.2, 'body'], [0, 5.3, 6.4, 1.3, 'line'],
    [6.4, 5.3, 3.6, 2.8, 'body'], [0, 6.6, 2.2, 2.85, 'vertical'],
    [2.2, 6.6, 4.2, 2.5, 'headline'], [6.4, 8.1, 3.6, 1.35, 'line'],
    [0, 9.45, 3, 2.55, 'body'], [3, 9.45, 7, 2.55, 'body'],
  ];
  const format = text => window.PhilemonLanguage?.text(text) || text;

  function setFont(size, weight = 650) {
    painter.font = `${weight} ${size}px ${family}`;
  }

  function fitHorizontal(text, box, emphasis = 1) {
    const size = box.h * .93 * emphasis;
    setFont(size);
    painter.textBaseline = 'middle';
    painter.fillText(text, box.x, box.y + box.h * .53, box.w);
  }

  function fitVertical(text, box) {
    const columns = Math.min(2, Math.max(1, Math.ceil(Array.from(text).length / 6)));
    const letters = Array.from(text);
    const rows = Math.ceil(letters.length / columns);
    const step = Math.min(box.w / columns, box.h / rows);
    setFont(step * .97);
    painter.textBaseline = 'middle';
    letters.forEach((glyph, i) => {
      const x = box.x + box.w - (1 + Math.floor(i / rows)) * step;
      const y = box.y + (i % rows + .54) * step;
      painter.fillText(glyph, x, y, step);
    });
  }

  function printBody(characters, box) {
    if (!characters.length) return;
    let size = Math.sqrt(box.w * box.h / characters.length) * .94;
    let columns;
    do {
      columns = Math.max(1, Math.floor(box.w / size));
      if (columns * Math.floor(box.h / (size * 1.09)) >= characters.length) break;
      size *= .96;
    } while (size > .1);
    setFont(size, 400);
    painter.textBaseline = 'top';
    for (let start = 0; start < characters.length; start += columns) {
      const line = characters.slice(start, start + columns).join('').replace(/[\r\n]/g, ' ');
      painter.fillText(line, box.x, box.y + (start / columns) * size * 1.09, box.w);
    }
  }

  function render(index) {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const density = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    painter.setTransform(density, 0, 0, density, 0, 0);
    painter.fillStyle = '#0e0e0c';
    painter.fillRect(0, 0, width, height);

    const portrait = height > width * 1.18;
    const gutter = Math.min(width, height) * .008;
    const xUnit = width / (portrait ? 10 : 12);
    const yUnit = height / (portrait ? 12 : 8);
    const blocks = (portrait ? tallLayout : wideLayout).map(([x, y, w, h, kind]) => ({
      x: x * xUnit + gutter, y: y * yUnit + gutter,
      w: w * xUnit - 2 * gutter, h: h * yUnit - 2 * gutter, kind,
    }));

    const words = corpus.slice(index * spread, (index + 1) * spread);
    const displayWords = Array.from(format(words.join('')));
    const phrases = words.join('').split(/[\n，。！？；：、；,…]+/u)
      .map(phrase => format(phrase.trim()))
      .filter(phrase => Array.from(phrase).length >= 3 && Array.from(phrase).length <= 18);
    const totalBodyArea = blocks.reduce((sum, box) => sum + (box.kind === 'body' ? box.w * box.h : 0), 0);
    const topic = topics[index % topics.length];
    const topicScale = .69 + .31 * topic.count / topics[0].count;
    let usedArea = 0;
    let usedCharacters = 0;
    let headline = false;
    let phraseIndex = 0;

    for (const box of blocks) {
      if (box.kind === 'body') {
        usedArea += box.w * box.h;
        const end = Math.round(displayWords.length * usedArea / totalBodyArea);
        painter.fillStyle = quietInk;
        printBody(displayWords.slice(usedCharacters, end), box);
        usedCharacters = end;
        continue;
      }
      const sample = phrases[(phraseIndex++ * 11 + index) % phrases.length] || format(topic.label);
      painter.fillStyle = ink;
      if (box.kind === 'vertical') {
        fitVertical(Array.from(sample).slice(0, 11).join(''), box);
      } else if (box.kind === 'headline' && !headline) {
        fitHorizontal(format(topic.label), box, topicScale);
        headline = true;
      } else {
        fitHorizontal(sample, box);
      }
    }
    canvas.dataset.scene = String(index + 1);
    canvas.dataset.characters = String(words.length);
  }

  let timer;
  let timeout;
  let frame = 0;
  const finish = () => {
    clearInterval(timer);
    clearTimeout(timeout);
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove('lyric-intro-playing');
    window.removeEventListener('resize', repaint);
    motion.removeEventListener('change', onMotionChange);
  };
  const repaint = () => { if (dialog.open) render(frame); };
  const onMotionChange = event => { if (event.matches) finish(); };

  dialog.querySelector('.lyric-intro-skip').addEventListener('click', finish);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  dialog.addEventListener('close', finish, { once: true });
  dialog.showModal();
  document.documentElement.classList.add('lyric-intro-playing');
  motion.addEventListener('change', onMotionChange);
  window.addEventListener('resize', repaint);
  try { sessionStorage.setItem(sessionKey, '1'); } catch {}
  canvas.dataset.totalCharacters = String(corpus.length);
  repaint();
  document.fonts?.load(`650 32px ${family.split(',')[0]}`).then(repaint).catch(() => {});
  const started = performance.now();
  timer = setInterval(() => {
    const next = Math.min(scenes - 1, Math.floor((performance.now() - started) / (seconds * 1000 / scenes)));
    if (next !== frame) {
      frame = next;
      repaint();
    }
  }, 55);
  timeout = setTimeout(finish, seconds * 1000);
})();
