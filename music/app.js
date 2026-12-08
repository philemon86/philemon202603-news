(() => {
  const $ = (id) => document.getElementById(id);
  const data = window.SCORES || [];
  const audio = $('audio');
  const stringsCanvas = $('stringsCanvas');
  const sctx = stringsCanvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lyricFlowToggle = $('lyricFlowToggle');
  const lyricFlowStorageKey = 'tjc-lyric-flow-override';
  let lyricFlowOverride = false;
  try {
    lyricFlowOverride = localStorage.getItem(lyricFlowStorageKey) === 'on';
  } catch {
    // The control still works for this visit when storage is unavailable.
  }

  let filter = 'all';
  let current = null;
  let queue = [];
  let request = 0;
  let ranking = { status: 'idle', rows: [], updatedAt: null };
  let rankingRequest = 0;
  let filteredSongs = [];

  // 試聽開關控制曲目音檔，波浪音效由播放器音量與靜音控制。
  let auditionEnabled = true;
  const songsByCode = new Map(data.map(song => [song.id, song]));

  const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.5h3.5v13H7zm6.5 0H17v13h-3.5z"/></svg>';
  const ICON_VOL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/></svg>';
  const ICON_MUTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.59 3 2.7 2.7-1.41 1.41L15.17 13.4l-2.7 2.71-1.41-1.41 2.7-2.7-2.7-2.7 1.41-1.41 2.7 2.7 2.71-2.7 1.41 1.41L16.59 12z"/></svg>';

  let toastTimer = null;
  function showQuietToast(msg) {
    const el = $('quietToast');
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2200);
  }

  // ======================================================================
  // 1. 曲目試聽開關
  // ======================================================================
  const soundButton = $('auditionSwitch');
  const instrumentButton = $('instrumentButton');

  soundButton.addEventListener('click', () => {
    auditionEnabled = !auditionEnabled;
    soundButton.setAttribute('aria-checked', String(auditionEnabled));
    if (!auditionEnabled) {
      clearTimeout(pluckPlayTimer);
      request++;
      audio.pause();
      $('playerStatus').textContent = '';
    }
    syncUI();
  });

  // ======================================================================
  // 2. 觸碰樂器錄音
  // ======================================================================
  const SAMPLE_KEYS = [45, 48, 51, 54, 57, 60, 63, 66, 69];
  const WAVE_BANKS = {
    organ: {
      label: '管風琴', url: 'audio/church-organ.mp3?v=b5938fdc6d', keys: SAMPLE_KEYS, slot: 1.90, duration: 1.74,
      levels: [.28, .15, .11], delays: [0, .011, .022]
    },
    piano: {
      label: '鋼琴', url: 'audio/salamander-soft.mp3?v=4c4210c24d', keys: SAMPLE_KEYS, slot: 2.25, duration: 2.12,
      levels: [.38, .16, .11], delays: [0, .018, .040]
    },
    guitar: {
      label: '吉他', url: 'audio/classical-guitar.mp3?v=4c09ffb296', keys: [45, 48, 50, 54, 57, 60, 63, 66, 69], slot: 2.10, duration: 1.97,
      levels: [.36, .17, .12], delays: [0, .025, .049]
    }
  };
  // Melody, bass and harmony notes from a shared set of D-major voicings.
  const OCEAN_CHORDS = [
    [50, 45, 54], [52, 47, 55], [54, 50, 57],
    [57, 50, 54], [59, 47, 50], [62, 45, 54],
    [64, 45, 61], [66, 50, 57], [69, 50, 54]
  ];
  const instruments = [...Object.keys(WAVE_BANKS), 'off'];
  const instrumentIcons = instrumentButton.querySelectorAll('[data-instrument-icon]');
  let instrument = instruments[0];
  let audioCtx;
  let waveOutput;
  let latestWaveHit = 0;
  const waveVoices = new Set();

  instrumentButton.addEventListener('click', () => {
    instrument = instruments[(instruments.indexOf(instrument) + 1) % instruments.length];
    const label = WAVE_BANKS[instrument]?.label;
    instrumentButton.title = label || '觸碰音效已關閉';
    instrumentButton.setAttribute('aria-label', label ? `切換樂器，目前為${label}` : '切換樂器，觸碰音效已關閉');
    instrumentButton.toggleAttribute('data-muted', !label);
    for (const icon of instrumentIcons) {
      icon.toggleAttribute('hidden', icon.dataset.instrumentIcon !== instrument);
    }
    stopWaveSounds();
    playWaveChord(0, .40, true);
  });

  function stopWaveSounds() {
    latestWaveHit++;
    for (const voice of waveVoices) fadeVoice(voice);
  }

  audio.addEventListener('volumechange', () => {
    waveOutput?.gain.setTargetAtTime(audio.muted ? 0 : audio.volume, audioCtx.currentTime, .015);
  });

  function ensureAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      if (!audioCtx || audioCtx.state === 'closed') {
        audioCtx = new Ctx();
        waveOutput = audioCtx.createGain();
        waveOutput.gain.value = audio.muted ? 0 : audio.volume;
        waveOutput.connect(audioCtx.destination);
      }
      if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch {
      return null;
    }
  }

  function loadWaveBank(bank) {
    if (!bank.load) {
      bank.load = fetch(bank.url).then(response => {
        if (!response.ok) throw new Error('Wave sample unavailable');
        return response.arrayBuffer();
      }).catch(() => {
        bank.load = null;
        return null;
      });
    }
    return bank.load;
  }

  function prepareWaveBank(ctx, bank) {
    if (!bank.decode && !bank.buffer) {
      bank.decode = loadWaveBank(bank)
        .then(bytes => bytes && ctx.decodeAudioData(bytes))
        .then(buffer => { bank.buffer = buffer; })
        .catch(() => {})
        .finally(() => {
          bank.decode = null;
          bank.load = null;
        });
    }
    return bank.decode;
  }

  function warmWaveBank() {
    if (navigator.connection?.saveData) return;
    const loadSelected = () => {
      const bank = WAVE_BANKS[instrument];
      if (bank && !bank.buffer) loadWaveBank(bank);
    };
    if (window.requestIdleCallback) window.requestIdleCallback(loadSelected, { timeout: 1200 });
    else setTimeout(loadSelected, 250);
  }

  if (document.readyState === 'complete') warmWaveBank();
  else window.addEventListener('load', warmWaveBank, { once: true });

  function unlockWaveSound() {
    const bank = WAVE_BANKS[instrument];
    if (!bank || audio.muted || !audio.volume) return;
    const ctx = ensureAudioCtx();
    if (ctx) prepareWaveBank(ctx, bank);
  }

  function fadeVoice(voice) {
    const now = audioCtx.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, .012);
    voice.source.stop(now + .055);
    waveVoices.delete(voice);
  }

  function playWaveVoice(ctx, bank, key, when, level) {
    let index = 0;
    for (let i = 1; i < bank.keys.length; i++) {
      if (Math.abs(key - bank.keys[i]) < Math.abs(key - bank.keys[index])) index = i;
    }
    if (waveVoices.size >= 8) fadeVoice(waveVoices.values().next().value);

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = bank.buffer;
    source.playbackRate.value = 2 ** ((key - bank.keys[index]) / 12);
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(waveOutput);
    const voice = { source, gain };
    source.onended = () => {
      waveVoices.delete(voice);
      source.disconnect();
      gain.disconnect();
    };
    source.start(when, index * bank.slot, bank.duration);
    waveVoices.add(voice);
  }

  function playWaveChord(tone, strength, chord) {
    const bank = WAVE_BANKS[instrument];
    if (!bank || audio.muted || !audio.volume) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const hit = ++latestWaveHit;
    const touchedAt = performance.now();
    const play = () => {
      if (!bank.buffer || hit !== latestWaveHit || audio.muted || !audio.volume ||
          document.hidden || performance.now() - touchedAt > 650) return;
      const keys = OCEAN_CHORDS[tone];
      const when = ctx.currentTime + .008;
      const level = (.68 + strength * .32) * (isPlaying() ? .66 : 1);
      for (let i = 0; i < (chord ? keys.length : 1); i++) {
        playWaveVoice(ctx, bank, keys[i], when + bank.delays[i], level * bank.levels[i]);
      }
    };
    if (bank.buffer) play();
    else prepareWaveBank(ctx, bank)?.then(play);
  }

  const isPlaying = () => auditionEnabled && !audio.paused && !audio.ended;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const buy = (s) => s.product === false
    ? ''
    : 'https://www.pbooks.com.tw/products/' + (s.product || s.id.toLowerCase());
  const scorePrice = (s) => s.product === false || s.pr == null ? null : Number(s.pr);
  const source = (s) => 'https://raw.githubusercontent.com/philemon86/tjc-music/' + (s.audioRef || 'main') + '/' + encodeURIComponent(s.s || s.id) + '.mp3';
  const time = (n) => Number.isFinite(n) ? Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0') : '0:00';

  // ======================================================================
  // 3. 原站資料索引與「純歌詞緊密字塊」快取
  // ======================================================================
  [...new Set(data.map((s) => s.c))].sort((a, b) => a.localeCompare(b, 'zh-Hant')).forEach((s) => $('author').add(new Option(s, s)));
  [...new Set(data.map(scorePrice).filter(Number.isFinite))]
    .sort((a, b) => a - b).forEach((s) => $('price').add(new Option('NT$ ' + s, s)));

  const lyricByCode = window.SCORE_LYRICS || {};
  const lyricsFor = (song) => lyricByCode[song.lyricsRef || song.id] || '';
  const canListen = (song) => song.v === 'P';
  const earlyCode = /^H(?:[1-9]\d?|100)(?:-|$)/;
  // Keep one shuffle per visit. Unplayable scores tend to appear later within each batch.
  const sequenceOrder = new Map(data.map(song => [
    song.id,
    Math.random() + (canListen(song) ? 0 : .48) + (earlyCode.test(song.id) ? 2 : 0)
  ]));
  const playableSequence = data.filter(canListen)
    .sort((a, b) => sequenceOrder.get(a.id) - sequenceOrder.get(b.id));
  const lyricSearch = (value) => PhilemonLanguage.normalize(value).replace(/[\p{P}\p{Z}\s]/gu, '');

  const { topics: lyricTopics, byVerse: topicKeysByVerse } = buildLyricTopics(
    Object.values(lyricByCode),
    PhilemonLanguage.normalize
  );
  const topicByKey = new Map(lyricTopics.map((topic) => [topic.key, topic]));
  const emptyTopics = new Set();
  const topicsFor = (song) => topicKeysByVerse.get(lyricsFor(song)) || emptyTopics;

  const searchIndex = new Map(data.map((song) => [song.id, {
    titleFields: [song.n, song.id, ...(song.aliases || [])].map(PhilemonLanguage.normalize),
    authorFields: [song.c, song.l].filter(Boolean).map(PhilemonLanguage.normalize),
    lyrics: lyricSearch(lyricsFor(song)),
    topics: topicsFor(song)
  }]));

  const searchTerms = () => PhilemonLanguage.normalize($('search').value).trim().split(/\s+/).filter(Boolean);

  function evaluateSongMatch(song, terms) {
    if (!terms.length) return { matched: true, tier: 0, reasons: [] };
    const entry = searchIndex.get(song.id);
    let titleHit = false;
    let authorHit = false;
    let tagHit = false;
    let lyricHit = false;
    const matchedTags = new Set();

    for (const term of terms) {
      if (term.startsWith('#')) {
        const key = term.slice(1);
        if (!entry.topics.has(key)) return { matched: false };
        tagHit = true;
        matchedTags.add(key);
        continue;
      }
      const tHit = entry.titleFields.some((v) => v.includes(term));
      const aHit = entry.authorFields.some((v) => v.includes(term));
      let tgHit = false;
      for (const tk of entry.topics) {
        const topicObj = topicByKey.get(tk);
        const labelNorm = topicObj ? PhilemonLanguage.normalize(topicObj.label) : tk;
        if (tk.includes(term) || labelNorm.includes(term)) {
          tgHit = true;
          matchedTags.add(tk);
        }
      }
      const lTerm = lyricSearch(term);
      const lHit = Boolean(lTerm && entry.lyrics.includes(lTerm));

      if (!tHit && !aHit && !tgHit && !lHit) return { matched: false };
      if (tHit) titleHit = true;
      if (aHit) authorHit = true;
      if (tgHit) tagHit = true;
      if (lHit) lyricHit = true;
    }

    // 嚴格優先序：1 歌名 → 2 作者 → 3 標籤 → 4 歌詞
    const tier = titleHit ? 1 : (authorHit ? 2 : (tagHit ? 3 : 4));
    const reasons = [];
    if (titleHit) reasons.push('歌名');
    if (authorHit) reasons.push('作者');
    if (tagHit) reasons.push('標籤');
    if (lyricHit) reasons.push('歌詞');

    return {
      matched: true,
      tier,
      reasons,
      titleHit,
      authorHit,
      tagHit,
      lyricHit,
      matchedTags: [...matchedTags]
    };
  }

  document.querySelector('[data-filter="all"] span').textContent = data.length;
  document.querySelector('[data-filter="playable"] span').textContent = data.filter(canListen).length;

  const { clamp, wrap, GlyphAtlas, RippleField, createCurrent, contourY, traceCurrent } = window.LyricCurrents;
  const wideLayout = window.matchMedia('(min-width: 768px) and (min-height: 600px), (min-width: 768px) and (pointer: fine)');
  const ripple = new RippleField();
  const glyphCache = new Map();
  const FEATURED_SCORE = /^H(?:24[1-9]|25[0-2])(?:-|$)/;
  const MAX_GLYPH_SLOPE = Math.sin(.27);
  const IDLE_SCROLL_DELAY = 2000;
  const IDLE_SCROLL_SPEED = 15;
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
  const detailLink = $('floatingDetailLink');
  const detailButton = $('readFloatingLyrics');
  const floatingName = $('floatingSongName');
  const ruler = $('signalRuler');
  const thumb = $('signalThumb');
  const rowStates = new Map();
  let canvasW = 0;
  let canvasH = 0;
  let wideLyrics = false;
  let rowH = 50;
  let dpr = 1;
  let atlas;
  let playingAtlas;
  let scrollY = 0;
  let scrollVel = 0;
  let idleScrollAt = performance.now() + IDLE_SCROLL_DELAY;
  const pressedPointers = new Set();
  let flowTime = 0;
  let frame = 0;
  let lastFrame = 0;
  let oceanPaused = false;
  let activeDetailRowIdx = null;
  let gesture = null;
  let rulerDragging = false;
  let lastRipple = -Infinity;
  let pluckPlayTimer = null;

  function postponeIdleScroll() {
    idleScrollAt = performance.now() + IDLE_SCROLL_DELAY;
  }

  window.addEventListener('pointerdown', event => {
    pressedPointers.add(event.pointerId);
    postponeIdleScroll();
  }, { passive: true, capture: true });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, event => {
      pressedPointers.delete(event.pointerId);
      postponeIdleScroll();
    }, { passive: true, capture: true });
  }
  for (const type of ['pointermove', 'keydown', 'focusin']) {
    window.addEventListener(type, postponeIdleScroll, { passive: true });
  }
  window.addEventListener('blur', () => {
    pressedPointers.clear();
    gesture = null;
    rulerDragging = false;
    scrollVel = 0;
    postponeIdleScroll();
  });

  function resetGlyphs() {
    const family = document.documentElement.lang === 'zh-Hans'
      ? '"Philemon Noto Serif SC", "Songti SC", SimSun, serif'
      : '"Philemon Serif TC", "Noto Serif TC", "Songti TC", serif';
    const size = wideLyrics ? 17 : canvasW <= 640 ? 14 : 15;
    const weight = wideLyrics ? 500 : 400;
    const pixelRatio = Math.max(1.5, dpr * (wideLyrics ? 1.5 : 1.25));
    atlas = new GlyphAtlas(size, family, pixelRatio, '#f4efe6', weight);
    playingAtlas = new GlyphAtlas(size, family, pixelRatio, '#ffeabc', weight);
    glyphCache.clear();
    requestFrame();
  }

  function getSongGlyphs(song) {
    if (glyphCache.has(song.id)) return glyphCache.get(song.id);
    const lyrics = lyricsFor(song).split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line && !/^(?:【[^】]+】|〔[^〕]+〕)$/u.test(line))
      .join('\u2002');
    const text = PhilemonLanguage.text(lyrics || song.n);
    const chars = segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
    let width = 0;
    const glyphs = chars.map(char => {
      const type = atlas.measure(char);
      const glyph = { type: char.trim() ? atlas.rasterize(type) : null, center: width + type.advance * .5 };
      width += type.advance;
      return glyph;
    });
    const stream = { glyphs, width, size: FEATURED_SCORE.test(song.id) ? 1.30 : 1 };
    glyphCache.set(song.id, stream);
    return stream;
  }

  function currentFor(row) {
    if (!rowStates.has(row)) rowStates.set(row, createCurrent(row, canvasW));
    return rowStates.get(row);
  }

  function songForRow(row) {
    return filteredSongs.length ? filteredSongs[wrap(row, filteredSongs.length)] : null;
  }

  function rowBaseline(row) {
    return (row + .5) * rowH - scrollY;
  }

  function findRowAt(x, y) {
    const estimate = Math.floor((y + scrollY) / rowH);
    let best = estimate;
    let distance = Infinity;
    for (let row = estimate - 1; row <= estimate + 1; row++) {
      const dy = Math.abs(y - contourY(currentFor(row), x, canvasW, rowBaseline(row), row * rowH, flowTime));
      if (dy < distance) {
        distance = dy;
        best = row;
      }
    }
    return best;
  }

  function disturb(x, y, strength, now) {
    if (reducedMotion.matches && !lyricFlowOverride) return;
    ripple.disturb(x, y, strength, now);
    lastRipple = now;
    requestFrame();
  }

  function pluck(row, x, y, strength, chord = false) {
    const tone = wrap(row, OCEAN_CHORDS.length);
    playWaveChord(tone, strength, chord);
    const now = performance.now();
    disturb(x, y, 3 + strength * 3, now);
    window.__injectOceanRipple?.(x, y, .4 + strength * .4);

    const song = songForRow(row);
    if (auditionEnabled && song && canListen(song)) {
      clearTimeout(pluckPlayTimer);
      pluckPlayTimer = setTimeout(() => play(song), 150);
    }
  }

  function resizeStrings() {
    const oldHeight = rowH;
    const oldWidth = canvasW;
    const oldDpr = dpr;
    const wasWide = wideLyrics;
    canvasW = window.innerWidth;
    canvasH = window.innerHeight;
    wideLyrics = wideLayout.matches;
    rowH = canvasW <= 640 ? 50 : 54;
    scrollY = scrollY * rowH / oldHeight;
    const deviceDpr = window.devicePixelRatio || 1;
    dpr = wideLyrics ? clamp(deviceDpr, 1.5, 2) : Math.min(deviceDpr, canvasW <= 640 ? 1.5 : 1.75);
    const width = Math.round(canvasW * dpr);
    const height = Math.round(canvasH * dpr);
    if (stringsCanvas.width !== width) stringsCanvas.width = width;
    if (stringsCanvas.height !== height) stringsCanvas.height = height;
    sctx.imageSmoothingQuality = wideLyrics ? 'medium' : 'low';
    if (oldWidth !== canvasW) rowStates.clear();
    ripple.resize(canvasW, canvasH);
    if (!atlas || oldHeight !== rowH || oldDpr !== dpr || wasWide !== wideLyrics) resetGlyphs();
    else requestFrame();
  }

  window.addEventListener('resize', resizeStrings, { passive: true });
  wideLayout.addEventListener('change', resizeStrings);
  resizeStrings();
  document.fonts?.addEventListener('loadingdone', resetGlyphs);
  document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
    resetGlyphs();
    refreshList();
    syncUI();
  }));
  function syncLyricMotion() {
    lyricFlowToggle.hidden = !reducedMotion.matches;
    lyricFlowToggle.setAttribute('aria-checked', String(lyricFlowOverride));
    lyricFlowToggle.textContent = lyricFlowOverride ? '暫停流動' : '播放流動';
    postponeIdleScroll();
    ripple.clear();
    lastFrame = 0;
    if (reducedMotion.matches && !lyricFlowOverride) scrollVel = 0;
    requestFrame();
  }
  lyricFlowToggle.addEventListener('click', () => {
    lyricFlowOverride = !lyricFlowOverride;
    try {
      if (lyricFlowOverride) localStorage.setItem(lyricFlowStorageKey, 'on');
      else localStorage.removeItem(lyricFlowStorageKey);
    } catch {
      // The current page keeps the selected setting.
    }
    syncLyricMotion();
  });
  reducedMotion.addEventListener('change', syncLyricMotion);
  syncLyricMotion();

  $('brandResetBtn').addEventListener('click', () => {
    scrollY = 0;
    scrollVel = 0;
    activeDetailRowIdx = null;
    requestFrame();
  });

  function modalIsOpen() {
    return $('details').open || $('filterDrawer').open || $('lyricIntro')?.open;
  }

  function moveBy(amount) {
    postponeIdleScroll();
    if (reducedMotion.matches) scrollY += amount;
    else scrollVel = clamp(scrollVel + amount * 4, -1300, 1300);
    requestFrame();
  }

  window.addEventListener('wheel', event => {
    if (modalIsOpen()) return;
    event.preventDefault();
    moveBy(clamp(event.deltaY * .28, -140, 140));
  }, { passive: false });

  window.addEventListener('keydown', event => {
    if (modalIsOpen() || document.activeElement?.tagName === 'INPUT') return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    moveBy(event.key === 'ArrowDown' ? 38 : -38);
  });

  stringsCanvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    unlockWaveSound();
    const { clientX: x, clientY: y, pointerId } = event;
    const now = performance.now();
    scrollVel = 0;
    activeDetailRowIdx = findRowAt(x, y);
    gesture = {
      pointerId, x, y, startX: x, startY: y, scroll: false,
      touch: event.pointerType === 'touch', movedAt: now, row: activeDetailRowIdx, nextNote: now + 140
    };
    stringsCanvas.setPointerCapture(pointerId);
    disturb(x, y, gesture.touch ? 2.5 : 5, now);
    requestFrame();
  });

  stringsCanvas.addEventListener('pointermove', event => {
    if (!event.isPrimary) return;
    const { clientX: x, clientY: y } = event;
    window.__setOceanGlow?.(x / canvasW, y / canvasH);
    if (!gesture) {
      if (event.pointerType === 'mouse') activeDetailRowIdx = findRowAt(x, y);
      requestFrame();
      return;
    }
    if (event.pointerId !== gesture.pointerId) return;

    const dx = x - gesture.x;
    const dy = y - gesture.y;
    const moved = Math.hypot(dx, dy);
    const dragX = Math.abs(x - gesture.startX);
    const dragY = Math.abs(y - gesture.startY);
    const now = performance.now();
    if (gesture.touch && dragY > 9 && dragY > dragX * 1.18) gesture.scroll = true;
    if (gesture.scroll) {
      scrollY -= dy;
      if (!reducedMotion.matches) {
        const speed = -dy * 1000 / Math.max(12, now - gesture.movedAt);
        scrollVel = scrollVel * .6 + clamp(speed, -1150, 1150) * .4;
      }
      activeDetailRowIdx = null;
    }

    if (now - lastRipple >= 34 && moved > 2) {
      disturb(x, y, Math.min(5, 1.7 + moved * .14), now);
    }
    if (!gesture.scroll) {
      const row = findRowAt(x, y);
      activeDetailRowIdx = row;
      if (event.pointerType !== 'touch' && row !== gesture.row && now >= gesture.nextNote && dragY > 18) {
        pluck(row, x, y, .55);
        gesture.row = row;
        gesture.nextNote = now + 155;
      }
    }
    gesture.x = x;
    gesture.y = y;
    gesture.movedAt = now;
    requestFrame();
  });

  stringsCanvas.addEventListener('pointerup', event => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (!gesture.scroll && songForRow(activeDetailRowIdx)) {
      activeDetailRowIdx = findRowAt(event.clientX, event.clientY);
      const tap = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < 14;
      pluck(activeDetailRowIdx, event.clientX, event.clientY, .66, tap);
    }
    if (performance.now() - gesture.movedAt > 90) scrollVel = 0;
    gesture = null;
    requestFrame();
  });

  function cancelGesture(event) {
    if (gesture?.pointerId !== event.pointerId) return;
    gesture = null;
    scrollVel = 0;
    requestFrame();
  }

  stringsCanvas.addEventListener('pointercancel', cancelGesture);
  stringsCanvas.addEventListener('lostpointercapture', cancelGesture);

  ruler.addEventListener('pointerdown', event => {
    rulerDragging = true;
    ruler.setPointerCapture(event.pointerId);
    scrubRuler(event.clientY);
  });
  ruler.addEventListener('pointermove', event => { if (rulerDragging) scrubRuler(event.clientY); });
  ruler.addEventListener('lostpointercapture', () => { rulerDragging = false; });

  function scrubRuler(clientY) {
    const rect = ruler.getBoundingClientRect();
    const ratio = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const n = Math.max(1, filteredSongs.length);
    const currentLoop = Math.floor(Math.floor(scrollY / rowH) / n);
    scrollY = (currentLoop * n + ratio * n) * rowH;
    scrollVel = 0;
    activeDetailRowIdx = null;
    requestFrame();
  }

  detailButton.addEventListener('click', () => {
    if (activeDetailRowIdx === null) return;
    const song = songForRow(activeDetailRowIdx);
    if (song) detail(song);
  });

  function drawCurrent(current, stream, playing) {
    const { arc, x, y } = current;
    const scale = current.scale * stream.size;
    const speedScale = scale * current.spacing;
    const period = stream.width * speedScale + current.gap;
    const extent = arc[arc.length - 1];
    const start = -wrap(current.offset, period);
    let segment = 0;
    let along = 0;
    let normal = 0;
    let arcStart = 0;
    sctx.globalAlpha = playing ? .96 : wideLyrics ? .16 + current.opacity * .84 : current.opacity;

    for (let origin = start; origin < extent; origin += period) {
      let lo = 0;
      let hi = stream.glyphs.length;
      // Skip glyphs before the visible curve instead of traversing a whole song each frame.
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (origin + stream.glyphs[mid].center * speedScale < 0) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < stream.glyphs.length; i++) {
        const glyph = stream.glyphs[i];
        const distance = origin + glyph.center * speedScale;
        if (distance > extent) break;
        if (!glyph.type) continue;
        if (!segment || arc[segment] < distance) {
          do { segment++; } while (arc[segment] < distance);
          const from = segment - 1;
          arcStart = arc[from];
          const dx = x[segment] - x[from];
          const dy = y[segment] - y[from];
          const rise = clamp(dy / Math.hypot(dx, dy), -MAX_GLYPH_SLOPE, MAX_GLYPH_SLOPE);
          const run = Math.sqrt(1 - rise * rise);
          const length = arc[segment] - arcStart;
          along = (dx * run + dy * rise) / length;
          normal = (dy * run - dx * rise) / length;
          sctx.setTransform(run * dpr, rise * dpr, -rise * dpr, run * dpr, x[from] * dpr, y[from] * dpr);
        }
        const type = playing ? glyph.highlight : glyph.type;
        const offset = distance - arcStart;
        sctx.drawImage(type.bitmap, type.x, type.y, type.width, type.height,
          offset * along - type.left * scale, offset * normal - type.top * scale,
          type.cssWidth * scale, type.cssHeight * scale);
      }
    }
  }

  function requestFrame() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(renderFrame);
  }

  function renderFrame(now) {
    frame = 0;
    if (document.hidden || modalIsOpen()) {
      lastFrame = 0;
      setOceanPaused(false);
      return;
    }
    const moving = !reducedMotion.matches || lyricFlowOverride;
    const interacting = canvasW <= 640 && (gesture?.touch || rulerDragging || Math.abs(scrollVel) > 75);
    setOceanPaused(moving && Boolean(interacting));
    const budget = 1000 / (canvasW > 640 ? 45 : interacting ? 60 : 30);
    if (moving && lastFrame && now - lastFrame + 1 < budget) {
      requestFrame();
      return;
    }
    const dt = lastFrame ? Math.min(.065, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    if (moving) flowTime += dt;
    if (!gesture?.scroll) {
      scrollY += scrollVel * dt;
      scrollVel *= Math.exp(-6.1 * dt);
      if (Math.abs(scrollVel) < .4) scrollVel = 0;
    }
    if (moving && filteredSongs.length && now > idleScrollAt && !scrollVel && !gesture &&
        !rulerDragging && !pressedPointers.size && !detailLink.contains(document.activeElement)) {
      const ramp = Math.min(1, (now - idleScrollAt) / 850);
      scrollY += IDLE_SCROLL_SPEED * ramp * dt;
    }
    ripple.update(now);
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, stringsCanvas.width, stringsCanvas.height);

    const count = filteredSongs.length;
    if (count) {
      const lo = Math.floor(scrollY / rowH) - 1;
      const hi = Math.ceil((scrollY + canvasH) / rowH) + 1;
      const middle = Math.floor((scrollY + canvasH * .5) / rowH);
      const marker = `${(wrap(middle, count) / Math.max(1, count - 1) * 90).toFixed(1)}%`;
      if (thumb.style.top !== marker) thumb.style.top = marker;

      const activeSongId = isPlaying() ? current?.id : null;
      const pressedRow = gesture && !gesture.scroll && !gesture.touch ? activeDetailRowIdx : null;
      // Complete atlas writes before sampling the same canvases to draw the frame.
      for (let row = lo; row <= hi; row++) {
        const song = songForRow(row);
        const stream = getSongGlyphs(song);
        if ((song.id === activeSongId || row === pressedRow) && !stream.highlighted) {
          for (const glyph of stream.glyphs) {
            if (glyph.type) glyph.highlight = playingAtlas.rasterize(playingAtlas.measure(glyph.type.char));
          }
          stream.highlighted = true;
        }
      }
      for (let row = lo; row <= hi; row++) {
        const song = songForRow(row);
        const lane = currentFor(row);
        const playing = song.id === activeSongId;
        if (moving) lane.offset += lane.speed * dt * (playing ? .5 : 1);
        traceCurrent(lane, canvasW, rowBaseline(row), row * rowH, flowTime, ripple);
        drawCurrent(lane, getSongGlyphs(song), playing || row === pressedRow);
      }
      for (const row of rowStates.keys()) {
        if (row < lo - 12 || row > hi + 12) rowStates.delete(row);
      }
    }

    const song = activeDetailRowIdx === null ? null : songForRow(activeDetailRowIdx);
    const top = song ? contourY(currentFor(activeDetailRowIdx), canvasW - 90, canvasW,
      rowBaseline(activeDetailRowIdx), activeDetailRowIdx * rowH, flowTime) : 0;
    const visible = Boolean(song && !gesture?.touch && top > 77 && top < canvasH - 66);
    detailLink.hidden = !visible;
    if (visible) {
      const name = PhilemonLanguage.text(song.n);
      if (floatingName.textContent !== name) floatingName.textContent = name;
      const position = `${Math.round(top)}px`;
      if (detailLink.style.getPropertyValue('--current-y') !== position) detailLink.style.setProperty('--current-y', position);
    }
    if (moving || scrollVel || ripple.until) requestFrame();
  }

  function setOceanPaused(paused) {
    if (oceanPaused === paused) return;
    oceanPaused = paused;
    window.__pauseOceanBackground?.(paused);
  }

  for (const id of ['details', 'filterDrawer', 'lyricIntro']) $(id)?.addEventListener('close', () => {
    postponeIdleScroll();
    requestFrame();
  });
  document.addEventListener('visibilitychange', () => {
    lastFrame = 0;
    pressedPointers.clear();
    postponeIdleScroll();
    requestFrame();
  });

  // ======================================================================
  // 6. 「找歌去」嚴格優先序搜尋（歌名 → 作者 → 標籤 → 歌詞）+ 高亮命中摘句
  // ======================================================================
  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightText(text, terms) {
    const display = PhilemonLanguage.text(text);
    const plainTerms = terms.filter((t) => !t.startsWith('#') && t.length > 0);
    if (!plainTerms.length) return esc(display);
    const pattern = new RegExp(`(${plainTerms.map(escapeRegExp).join('|')})`, 'gi');
    return display.split(pattern).map((part, idx) =>
      idx % 2 === 1 ? `<mark class="hl">${esc(part)}</mark>` : esc(part)
    ).join('');
  }

  function extractLyricSnippet(song, terms) {
    const raw = lyricsFor(song);
    if (!raw) return '';
    const plainTerms = terms.filter((t) => !t.startsWith('#') && t.length > 0);
    const hashTerms = terms.filter((t) => t.startsWith('#')).map((t) => {
      const obj = topicByKey.get(t.slice(1));
      return obj ? PhilemonLanguage.normalize(obj.label) : t.slice(1);
    });
    const targets = plainTerms.length ? plainTerms : hashTerms;
    if (!targets.length) return '';

    const lines = raw
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^【[^】]+】$/u.test(l) && !/^〔[^〕]+〕$/u.test(l));

    for (const line of lines) {
      const normLine = PhilemonLanguage.normalize(line);
      for (const term of targets) {
        const pos = normLine.indexOf(term);
        if (pos !== -1) {
          const chars = Array.from(line);
          // 依原句定位擷取約 20 字前後文
          const start = Math.max(0, pos - 7);
          const end = Math.min(chars.length, pos + term.length + 11);
          const prefix = start > 0 ? '…' : '';
          const suffix = end < chars.length ? '…' : '';
          const slice = chars.slice(start, end).join('');
          return `${prefix}${highlightText(slice, targets)}${suffix}`;
        }
      }
    }
    return '';
  }

  function computeFilteredWithMatches() {
    const terms = searchTerms();
    const selectedPrice = $('price').value;
    const order = $('sort').value;
    const results = [];
    for (const s of data) {
      if (!(filter === 'all' || (filter === 'ranking' ? s.v === 'P' : canListen(s)))) continue;
      if (filter === 'ranking' && !ranking.rows.some((row) => row.id === s.id)) continue;
      if ($('author').value && s.c !== $('author').value) continue;
      if (selectedPrice && scorePrice(s) !== Number(selectedPrice)) continue;

      const match = evaluateSongMatch(s, terms);
      if (!match.matched) continue;
      results.push({ song: s, match });
    }

    function baseCompare({ song: a }, { song: b }) {
      const byCode = () => a.id.localeCompare(b.id, undefined, { numeric: true });
      if (filter === 'ranking') {
        const plays = id => ranking.rows.find(row => row.id === id)?.count || 0;
        return plays(b.id) - plays(a.id) || byCode();
      }
      if (order === 'price') {
        return (scorePrice(a) ?? Number.MAX_SAFE_INTEGER) - (scorePrice(b) ?? Number.MAX_SAFE_INTEGER);
      }
      if (order === 'pages') return a.pg - b.pg;
      if (order === 'sequence') return sequenceOrder.get(a.id) - sequenceOrder.get(b.id);
      return byCode();
    }

    results.sort((a, b) => (a.match.tier - b.match.tier) || baseCompare(a, b));
    return { results, terms };
  }

  const TIER_TITLES = {
    1: '一、歌名相符',
    2: '二、作者相符',
    3: '三、標籤相符',
    4: '四、歌詞相符'
  };

  const TIER_BADGES = {
    1: '找到：歌名',
    2: '找到：作者',
    3: '找到：標籤',
    4: '找到：歌詞'
  };

  function renderDrawerRow(item, terms, isSearching) {
    const s = item.song;
    const m = item.match;
    const isCur = current?.id === s.id;

    const titleHtml = isSearching && m.titleHit ? highlightText(s.n, terms) : esc(PhilemonLanguage.text(s.n));
    const authorLine = s.c === s.l
      ? `詞曲 ${isSearching && m.authorHit ? highlightText(s.c, terms) : esc(PhilemonLanguage.text(s.c))}`
      : `作詞 ${isSearching && m.authorHit ? highlightText(s.l, terms) : esc(PhilemonLanguage.text(s.l))} · 作曲 ${isSearching && m.authorHit ? highlightText(s.c, terms) : esc(PhilemonLanguage.text(s.c))}`;

    let badgesHtml = '';
    if (isSearching && m.tier > 0) {
      badgesHtml += `<span class="match-badge">${TIER_BADGES[m.tier]}</span>`;
      const secondary = m.reasons.slice(1);
      if (secondary.length) {
        badgesHtml += `<span class="match-badge match-badge-sub">亦含：${secondary.join('・')}</span>`;
      }
    }

    let snippetHtml = '';
    if (isSearching) {
      if (m.tier === 3 || (m.tagHit && m.matchedTags.length)) {
        const tagsStr = m.matchedTags.map((tk) => {
          const obj = topicByKey.get(tk);
          return `#${esc(PhilemonLanguage.text(obj ? obj.label : tk))}`;
        }).join('　');
        const lyricPeek = extractLyricSnippet(s, terms);
        snippetHtml = `<span class="match-snippet"><span class="match-snippet-label">標籤</span><mark class="hl">${tagsStr}</mark>${lyricPeek ? `　「${lyricPeek}」` : ''}</span>`;
      } else if (m.tier === 4 || m.lyricHit) {
        const lyricPeek = extractLyricSnippet(s, terms);
        if (lyricPeek) {
          snippetHtml = `<span class="match-snippet"><span class="match-snippet-label">歌詞</span>「${lyricPeek}」</span>`;
        }
      }
    }

    const productUrl = buy(s);
    const amount = scorePrice(s);
    const offerLabel = amount !== null ? ` · NT$ ${amount}` : !productUrl ? ' · 僅供試聽' : '';
    return `<article class="drawer-song-row ${isCur ? 'is-current' : ''}" data-code="${s.id}">
      <button type="button" class="drawer-song-meta" aria-haspopup="dialog" aria-controls="details" data-drawer-detail="${s.id}">
        <span class="drawer-title-line">
          <span class="drawer-song-title">${titleHtml}</span>
          ${badgesHtml}
        </span>
        <span class="drawer-song-sub">${esc(s.id)} · ${authorLine}${offerLabel}</span>
        ${snippetHtml}
      </button>
      ${productUrl ? `<a class="drawer-detail-btn" href="${productUrl}" target="_blank" rel="noopener" aria-label="選購 ${esc(s.n)} 樂譜">商品 ↗</a>` : ''}
    </article>`;
  }

  function renderDrawerList(results, terms) {
    const isSearching = terms.length > 0;
    const summaryBar = $('searchSummaryBar');
    const listEl = $('drawerSongList');

    if (!results.length) {
      summaryBar.hidden = true;
      listEl.innerHTML = '';
      return;
    }

    if (!isSearching) {
      summaryBar.hidden = true;
      listEl.innerHTML = results.map((item) => renderDrawerRow(item, terms, false)).join('');
      return;
    }

    // 依 1 歌名 → 2 作者 → 3 標籤 → 4 歌詞 分組呈現
    const groups = { 1: [], 2: [], 3: [], 4: [] };
    for (const item of results) groups[item.match.tier].push(item);

    const summaryParts = [`<span>共 ${results.length} 首</span>`];
    const shortNames = { 1: '歌名', 2: '作者', 3: '標籤', 4: '歌詞' };
    for (const t of [1, 2, 3, 4]) {
      if (groups[t].length) {
        summaryParts.push(`<button type="button" data-jump-tier="${t}">${shortNames[t]} ${groups[t].length}</button>`);
      }
    }
    summaryBar.innerHTML = summaryParts.join('<span aria-hidden="true">·</span>');
    summaryBar.hidden = false;

    let html = '';
    for (const t of [1, 2, 3, 4]) {
      if (!groups[t].length) continue;
      html += `<div class="search-tier-header" id="searchTier${t}">
        <span>${TIER_TITLES[t]}</span>
        <small>${groups[t].length} 首</small>
      </div>`;
      html += groups[t].map((item) => renderDrawerRow(item, terms, true)).join('');
    }
    listEl.innerHTML = html;
  }


  function refreshList() {
    const computed = computeFilteredWithMatches();
    filteredSongs = computed.results.map((r) => r.song);
    activeDetailRowIdx = null;
    requestFrame();

    const hasFilter = Boolean($('search').value || $('author').value || $('price').value || filter !== 'all');
    $('emptyState').hidden = !!filteredSongs.length;
    $('drawerCount').textContent = `共 ${filteredSongs.length} 首曲目`;
    $('drawerReset').hidden = !hasFilter;
    $('clearSearch').hidden = !$('search').value;
    $('rankingPeriodWrap').hidden = filter !== 'ranking';
    $('sort').disabled = filter === 'ranking';

    const badge = $('filterBadge');
    badge.hidden = !hasFilter;
    if (hasFilter) badge.textContent = filteredSongs.length;

    document.querySelectorAll('[data-filter]').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === filter);
      b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
    });

    syncTopicButtons();
    renderDrawerList(computed.results, computed.terms);
  }

  function syncUI() {
    const activePlay = isPlaying();
    window.__oceanEnergy = activePlay ? 0.72 : 0;
    requestFrame();
    $('playerBar').classList.toggle('is-active', Boolean(current) && auditionEnabled);
    $('toggle').innerHTML = activePlay ? ICON_PAUSE : ICON_PLAY;
    $('toggle').setAttribute('aria-label', activePlay ? '暫停' : '播放');
    ['toggle', 'previous', 'next', 'nowTitle'].forEach((id) => { $(id).disabled = !current; });

    if (current) {
      $('nowTitle').textContent = PhilemonLanguage.text(current.n);
      $('nowSub').textContent = `${current.id} · ${PhilemonLanguage.text(current.c)}`;
    }
    const playerBuy = $('playerBuy');
    const productUrl = current ? buy(current) : '';
    playerBuy.hidden = !productUrl;
    if (productUrl) playerBuy.href = productUrl;
    else playerBuy.removeAttribute('href');

    const detailPlay = document.querySelector('[data-detail-play]');
    if (detailPlay) {
      const playingThis = current?.id === detailPlay.dataset.detailPlay && activePlay;
      detailPlay.textContent = playingThis ? 'Ⅱ 暫停試聽' : '▶ 試聽歌曲';
    }
    for (const row of $('drawerSongList').querySelectorAll('[data-code]')) {
      row.classList.toggle('is-current', current?.id === row.dataset.code);
    }
  }

  async function play(s, newQueue = true) {
    if (!s || !canListen(s)) return;
    if (!auditionEnabled) {
      soundButton.classList.remove('is-pulsing');
      void soundButton.offsetWidth;
      soundButton.classList.add('is-pulsing');
      showQuietToast('曲目試聽已關閉，請按上方喇叭開啟。');
      return;
    }
    if (current?.id === s.id) {
      if (!audio.paused) {
        audio.pause();
        return;
      }
    } else {
      if (newQueue) {
        const matches = filteredSongs.filter(canListen);
        queue = matches.length > 1 && matches.some((track) => track.id === s.id)
          ? matches : playableSequence;
      }
      current = s;
      PhilemonAnalytics.select(s);
      audio.src = source(s);
      $('elapsed').textContent = '0:00';
      $('duration').textContent = '0:00';
      $('seek').value = 0;
    }
    if (audio.ended) {
      PhilemonAnalytics.select(s);
      audio.currentTime = 0;
    }
    const token = ++request;
    $('playerStatus').textContent = '正在載入試聽…';
    syncUI();
    try {
      await audio.play();
      if (token === request) $('playerStatus').textContent = '';
    } catch (e) {
      if (token === request && e.name !== 'AbortError') {
        $('playerStatus').textContent = '音訊暫時無法載入，請按播放重試。';
      }
    }
    syncUI();
  }

  function step(direction) {
    if (!current || !queue.length || !auditionEnabled) return;
    const i = queue.findIndex((s) => s.id === current.id);
    play(queue[(i + direction + queue.length) % queue.length], false);
  }

  function topicButton({ key, label, count }, showCount = false) {
    return `<button type="button" class="lyric-topic" data-lyric-topic="${esc(key)}" aria-pressed="false">`
      + `${esc(PhilemonLanguage.text(label))}${showCount ? `<small>${count}</small>` : ''}</button>`;
  }

  function renderTopicDirectory() {
    $('lyricTopics').hidden = !lyricTopics.length;
    $('topicDirectoryList').innerHTML = lyricTopics.map((topic) => topicButton(topic, true)).join('');
  }

  function applyLyricTopic(button) {
    const topic = topicByKey.get(button.dataset.lyricTopic);
    if (!topic) return;
    const { key, label } = topic;
    const search = $('search');
    search.value = searchTerms().join(' ') === '#' + key ? '' : '#' + PhilemonLanguage.text(label);
    if ($('details').open) {
      $('details').close();
      if (!$('filterDrawer').open) $('filterDrawer').showModal();
    }
    search.dispatchEvent(new Event('input'));
  }

  function syncTopicButtons() {
    const selected = new Set(searchTerms());
    for (const button of document.querySelectorAll('[data-lyric-topic]')) {
      button.setAttribute('aria-pressed', String(selected.has('#' + button.dataset.lyricTopic)));
    }
  }

  function renderLyricLine(line) {
    if (/^【[^】]+】$/u.test(line)) return `<h4 class="lyric-section">${esc(PhilemonLanguage.text(line))}</h4>`;
    if (/^〔[^〕]+〕$/u.test(line)) return `<span class="lyric-role">${esc(PhilemonLanguage.text(line))}</span>`;
    const phrases = line.split(/(?<=[，。！？；])(?=[^，。！？；」』”’）)])/u);
    return `<span class="lyric-line">${phrases.map((p) => `<span class="lyric-phrase">${esc(PhilemonLanguage.text(p))}</span>`).join('')}</span>`;
  }

  function renderLyrics(song) {
    const verse = lyricsFor(song);
    const stanzas = verse.split(/(\n{2,})/).map((part, index) => index % 2 ? part :
      `<div class="lyric-stanza">${part.split('\n').map(renderLyricLine).join('\n')}</div>`
    ).join('');
    return `<section class="song-lyrics" aria-label="歌詞"><h3>歌詞</h3>${verse
      ? `<div class="lyric-text">${stanzas}</div>`
      : '<p class="note">這首曲目的歌詞尚未刊載。</p>'}</section>`;
  }

  function renderScoreProfile(song) {
    const profile = (window.SCORE_METADATA || {})[song.id];
    if (!profile) return '';
    const fields = [
      ['譜式', profile.notation],
      ['歌詞語言', profile.language],
      ['開頭拍號', profile.meter],
      ['調性或調號', profile.key],
      ['調號', profile.keySignature]
    ].filter(([, v]) => v);
    if (!fields.length) return '';
    return `<section class="score-profile" aria-label="譜面資料">
      <h3>譜面資料</h3>
      <dl>${fields.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    </section>`;
  }

  function detail(song) {
    const productUrl = buy(song);
    const amount = scorePrice(song);
    $('detailCode').textContent = song.id;
    $('detailHeading').textContent = PhilemonLanguage.text(song.n);
    $('detailByline').textContent = song.c === song.l
      ? `詞曲 ${PhilemonLanguage.text(song.c)}`
      : `作詞 ${PhilemonLanguage.text(song.l)}　／　作曲 ${PhilemonLanguage.text(song.c)}`;
    $('detailActions').innerHTML = `${canListen(song)
      ? `<button type="button" data-detail-play="${song.id}">▶ 試聽歌曲</button>`
      : '<span style="color:var(--ink-dim);font-size:.82rem">目前無試聽音訊</span>'}
      ${productUrl ? `<a href="${productUrl}" target="_blank" rel="noopener">前往商品頁 ↗</a>` : '<span>僅供試聽</span>'}`;

    const topics = topicsFor(song);
    const keywords = lyricTopics.filter((topic) => topics.has(topic.key)).slice(0, 8);

    $('detailContent').innerHTML = `<div class="detail-inner">
      <div>${renderLyrics(song)}${renderScoreProfile(song)}</div>
      <aside class="detail-margin">
        <section class="score-information">
          <h3>樂譜資訊</h3>
          <dl><dt>頁數</dt><dd>${song.pg} 頁</dd>${amount !== null ? `<dt>價格</dt><dd>NT$ ${amount}</dd>` : ''}</dl>
          ${song.s && song.s !== song.id ? `<p class="note">此編制使用同曲共用試聽音訊（${esc(song.s)}）。</p>` : ''}
        </section>
        ${keywords.length ? `<section class="detail-topics" aria-label="本曲標籤">
          <h3>本曲標籤</h3>
          <div class="topic-stream">${keywords.map((t) => topicButton(t)).join('')}</div>
        </section>` : ''}
      </aside>
    </div>`;

      $('details').showModal();
    $('detailContent').scrollTop = 0;
    syncTopicButtons();
    syncUI();
  }

  // 事件綁定
  const openDrawer = () => {
    if (!$('filterDrawer').open) $('filterDrawer').showModal();
  };
  $('openFilterDrawer').onclick = openDrawer;
  const openCatalogLink = () => {
    if (location.hash === '#library') openDrawer();
  };
  window.addEventListener('hashchange', openCatalogLink);
  $('closeFilterDrawer').onclick = () => $('filterDrawer').close();
  $('filterDrawer').onclick = (e) => {
    if (e.target === $('filterDrawer')) $('filterDrawer').close();
    const jumpBtn = e.target.closest('[data-jump-tier]');
    if (jumpBtn) {
      const target = $('searchTier' + jumpBtn.dataset.jumpTier);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const topic = e.target.closest('[data-lyric-topic]');
    if (topic) applyLyricTopic(topic);
    const row = e.target.closest('.drawer-song-row');
    if (!row) return;
    if (e.target.closest('a, button:not([data-drawer-detail])')) return;
    row.querySelector('[data-drawer-detail]').focus({ preventScroll: true });
    detail(songsByCode.get(row.dataset.code));
  };

  $('details').onclick = (e) => {
    if (e.target.closest('.close') || e.target === $('details')) $('details').close();
    const topic = e.target.closest('[data-lyric-topic]');
    if (topic) applyLyricTopic(topic);
    const p = e.target.closest('[data-detail-play]');
    if (p) play(data.find((s) => s.id === p.dataset.detailPlay));
  };

  $('nowTitle').onclick = () => current && detail(current);
  $('toggle').onclick = () => current && play(current, false);
  $('previous').onclick = () => step(-1);
  $('next').onclick = () => step(1);

  audio.volume = 0.8;
  audio.onplay = audio.onpause = () => syncUI();
  audio.onplaying = () => { $('playerStatus').textContent = ''; };
  audio.onwaiting = () => { $('playerStatus').textContent = '音訊緩衝中…'; };
  audio.onerror = () => {
    if (!current || !auditionEnabled) return;
    $('playerStatus').textContent = '音訊暫時無法載入，請按播放重試。';
    syncUI();
  };
  audio.onended = () => {
    if (audio.ended && auditionEnabled && queue.length > 1) step(1);
    else syncUI();
  };
  audio.ontimeupdate = () => {
    PhilemonAnalytics.count(audio);
    $('elapsed').textContent = time(audio.currentTime);
    $('seek').value = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
  };
  audio.onloadedmetadata = () => {
    $('duration').textContent = time(audio.duration);
    $('seek').disabled = !Number.isFinite(audio.duration);
  };
  $('seek').oninput = () => {
    if (Number.isFinite(audio.duration)) audio.currentTime = (Number($('seek').value) * audio.duration) / 100;
  };
  $('volume').oninput = () => {
    audio.volume = +$('volume').value;
    audio.muted = false;
    $('mute').innerHTML = ICON_VOL;
  };
  $('mute').onclick = () => {
    audio.muted = !audio.muted;
    $('mute').innerHTML = audio.muted ? ICON_MUTE : ICON_VOL;
  };

  for (const id of ['search', 'author', 'price', 'sort']) {
    $(id).addEventListener(id === 'search' ? 'input' : 'change', refreshList);
  }

  document.querySelectorAll('[data-filter]').forEach((b) => {
    b.onclick = () => {
      filter = b.dataset.filter;
      refreshList();
      if (filter === 'ranking') loadRanking();
    };
  });

  function resetAll() {
    filter = 'all';
    ['search', 'author', 'price'].forEach((id) => { $(id).value = ''; });
    $('sort').value = 'sequence';
    refreshList();
  }

  $('emptyReset').onclick = $('drawerReset').onclick = resetAll;
  $('clearSearch').onclick = () => { $('search').value = ''; refreshList(); $('search').focus(); };

  async function loadRanking() {
    const token = ++rankingRequest;
    ranking = { status: 'loading', rows: [], updatedAt: null };
    try {
      const response = await fetch('./rankings.json', { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw Error('unavailable');
      const snapshot = await response.json();
      const body = snapshot.periods?.[$('rankingPeriod').value] || snapshot;
      if (token !== rankingRequest) return;
      if (!['ready', 'not_configured', 'unavailable'].includes(body.status) || !Array.isArray(body.rows)) throw Error('invalid');
      const known = new Set(data.map((s) => s.id));
      document.querySelector('[data-filter=ranking]').hidden = body.status !== 'ready';
      ranking = {
        status: body.status,
        updatedAt: body.updatedAt,
        rows: body.rows
          .filter((r) => known.has(r.id) && Number.isSafeInteger(r.count) && r.count > 0)
          .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id, undefined, { numeric: true }))
      };
    } catch {
      if (token !== rankingRequest) return;
      ranking = { status: 'unavailable', rows: [], updatedAt: null };
    }
    if (filter === 'ranking' && ranking.status !== 'ready') filter = 'all';
    refreshList();
  }

  $('rankingPeriod').onchange = () => loadRanking();

  renderTopicDirectory();
  refreshList();
  loadRanking();
  openCatalogLink();
  requestFrame();
})();
