(() => {
  const dialog = document.getElementById('lyricIntro');
  const topics = typeof lyricTopics === 'undefined' ? [] : lyricTopics.slice(0, 22);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!dialog?.showModal || topics.length < 22 || motion.matches) return;

  const replay = new URLSearchParams(location.search).get('intro') === '1';
  const sessionKey = 'philemon-lyric-intro-seen';
  if (!replay) {
    if (location.hash) return;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
    } catch {}
  }

  const cloud = dialog.querySelector('.lyric-intro-cloud');
  const skip = dialog.querySelector('.lyric-intro-skip');
  const rows = [
    [18, 11, 16, 20],
    [7, 0, 12],
    [9, 2, 1, 17],
    [3, 4, 13],
    [19, 6, 8, 14],
    [21, 15, 5, 10],
  ];
  const minimumCount = topics.at(-1).count;
  const countSpread = topics[0].count - minimumCount || 1;
  const scales = topics.map(({ count }) => 1.35 + 3.45 * (count - minimumCount) / countSpread);
  const rowWidths = [];
  const rowHeights = [];

  for (const ranks of rows) {
    const row = document.createElement('div');
    row.className = 'lyric-intro-row';
    let width = 0;
    let height = 0;
    for (const rank of ranks) {
      const { label, count } = topics[rank];
      const size = scales[rank];
      const word = document.createElement('span');
      word.className = 'lyric-intro-word';
      word.dataset.count = count;
      word.textContent = label;
      word.style.setProperty('--type-scale', size.toFixed(4));
      word.style.setProperty('--reveal-delay', `${180 + rank * 105}ms`);
      if (rank <= 1 || rank === 6) word.classList.add('lyric-intro-accent');
      row.append(word);
      width += Array.from(label).length * size;
      height = Math.max(height, size);
    }
    cloud.append(row);
    rowWidths.push(width);
    rowHeights.push(height);
  }
  cloud.style.setProperty('--poster-width', Math.ceil(Math.max(...rowWidths) + 3));
  cloud.style.setProperty('--poster-height', Math.ceil(rowHeights.reduce((sum, size) => sum + size, 0) + 6));

  let timeout;
  const finish = () => {
    clearTimeout(timeout);
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove('lyric-intro-playing');
    motion.removeEventListener('change', onMotionChange);
  };
  const onMotionChange = event => { if (event.matches) finish(); };
  skip.addEventListener('click', finish);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  dialog.addEventListener('close', finish, { once: true });

  dialog.showModal();
  document.documentElement.classList.add('lyric-intro-playing');
  motion.addEventListener('change', onMotionChange);
  try { sessionStorage.setItem(sessionKey, '1'); } catch {}
  timeout = setTimeout(finish, 10_000);
})();
