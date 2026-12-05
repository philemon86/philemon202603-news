(() => {
  const $ = (id) => document.getElementById(id);
  const data = window.SCORES || [];
  const audio = $('audio');
  const stringsCanvas = $('stringsCanvas');
  const sctx = stringsCanvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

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
  // 1. 純圖示試聽開關：短按切換，長按 (>= 350ms) 顯示「開啟試聽 / 關閉試聽」
  // ======================================================================
  const auditionBtn = $('auditionSwitch');
  const auditionTooltip = $('auditionTooltip');
  let longPressTimer = null;
  let longPressTriggered = false;
  let tooltipHideTimer = null;

  function updateAuditionVisual() {
    auditionBtn.setAttribute('aria-checked', String(auditionEnabled));
    $('auditionIconOn').toggleAttribute('hidden', !auditionEnabled);
    $('auditionIconOff').toggleAttribute('hidden', auditionEnabled);
  }

  function showAuditionTooltip(autoHideMs = 0) {
    auditionTooltip.textContent = auditionEnabled ? '曲目試聽已開啟' : '曲目試聽已關閉';
    auditionTooltip.classList.add('is-visible');
    clearTimeout(tooltipHideTimer);
    if (autoHideMs > 0) {
      tooltipHideTimer = setTimeout(() => {
        auditionTooltip.classList.remove('is-visible');
      }, autoHideMs);
    }
  }

  function hideAuditionTooltip() {
    clearTimeout(tooltipHideTimer);
    auditionTooltip.classList.remove('is-visible');
  }

  function setAuditionEnabled(nextState) {
    auditionEnabled = nextState;
    updateAuditionVisual();
    if (!auditionEnabled) {
      // 關閉試聽：立刻停止任何播放中的歌曲並隱藏播放器
      clearTimeout(pluckPlayTimer);
      request++;
      audio.pause();
      $('playerStatus').textContent = '';
      $('playerBar').classList.remove('is-active');
    }
    syncUI();
    showAuditionTooltip(1150);
  }

  auditionBtn.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    longPressTriggered = false;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
      longPressTriggered = true;
      showAuditionTooltip(0);
    }, 350);
  });

  const endAuditionPress = () => {
    clearTimeout(longPressTimer);
    if (longPressTriggered) {
      clearTimeout(tooltipHideTimer);
      tooltipHideTimer = setTimeout(hideAuditionTooltip, 450);
    }
  };

  auditionBtn.addEventListener('pointerup', endAuditionPress);
  auditionBtn.addEventListener('pointercancel', endAuditionPress);
  auditionBtn.addEventListener('pointerleave', () => {
    clearTimeout(longPressTimer);
    if (longPressTriggered) hideAuditionTooltip();
  });

  auditionBtn.addEventListener('click', (e) => {
    if (longPressTriggered) {
      e.preventDefault();
      longPressTriggered = false;
      return;
    }
    setAuditionEnabled(!auditionEnabled);
  });

  auditionBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  // ======================================================================
  // 2. 波浪鋼琴音效
  // ======================================================================
  let audioCtx = null;
  function ensureAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx || audioCtx.state === 'closed') audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  const OCEAN_SCALE = [
    146.83, 164.81, 196.00, 220.00, 246.94,
    293.66, 329.63, 392.00, 440.00, 493.88,
    587.33, 659.25
  ];

  const pianoPartials = [1, .57, .36, .24, .15, .1, .064, .039];
  const pianoBuffers = new Map();
  const pianoVoices = new Set();

  function makePianoNote(ctx, frequency) {
    const sampleRate = 24000;
    const duration = 1.45;
    const buffer = ctx.createBuffer(1, Math.round(sampleRate * duration), sampleRate);
    const samples = buffer.getChannelData(0);
    const partials = pianoPartials.map((amplitude, index) => {
      const harmonic = index + 1;
      return {
        rate: 2 * Math.PI * frequency * harmonic * Math.sqrt(1 + .00032 * harmonic ** 2),
        amplitude,
        decay: 2.2 + harmonic * 1.15
      };
    });

    // A short hammer attack excites slightly detuned strings. Upper partials decay first.
    let peak = 0;
    for (let index = 0; index < samples.length; index++) {
      const time = index / sampleRate;
      const attack = 1 - Math.exp(-time * 850);
      const release = Math.min(1, (duration - time) / .14);
      let value = 0;
      for (const { rate, amplitude, decay } of partials) {
        const phase = time * rate;
        value += amplitude * Math.exp(-time * decay)
          * (.72 * Math.sin(phase) + .28 * Math.sin(phase * 1.0018));
      }
      samples[index] = value * attack * release;
      peak = Math.max(peak, Math.abs(samples[index]));
    }
    if (peak > 0) {
      const scale = .86 / peak;
      for (let index = 0; index < samples.length; index++) samples[index] *= scale;
    }
    return buffer;
  }

  function playPianoNote(frequency, velocity) {
    if (audio.muted || audio.volume === 0) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      if (!pianoBuffers.has(frequency)) pianoBuffers.set(frequency, makePianoNote(ctx, frequency));
      if (pianoVoices.size >= 5) {
        const oldest = pianoVoices.values().next().value;
        oldest.stop();
        pianoVoices.delete(oldest);
      }
      const src = ctx.createBufferSource();
      src.buffer = pianoBuffers.get(frequency);
      const gain = ctx.createGain();
      gain.gain.value = velocity * audio.volume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        pianoVoices.delete(src);
        src.disconnect();
        gain.disconnect();
      };
      src.start();
      pianoVoices.add(src);
    } catch {}
  }

  const isPlaying = () => auditionEnabled && !audio.paused && !audio.ended;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const buy = (s) => 'https://www.pbooks.com.tw/products/' + (s.product || s.id.toLowerCase());
  const source = (s) => 'https://raw.githubusercontent.com/philemon86/tjc-music/' + (s.audioRef || 'main') + '/' + encodeURIComponent(s.s || s.id) + '.mp3';
  const time = (n) => Number.isFinite(n) ? Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0') : '0:00';

  // ======================================================================
  // 3. 原站資料索引與「純歌詞緊密字塊」快取
  // ======================================================================
  [...new Set(data.map((s) => s.c))].sort((a, b) => a.localeCompare(b, 'zh-Hant')).forEach((s) => $('author').add(new Option(s, s)));
  [...new Set(data.map((s) => +s.pr))].sort((a, b) => a - b).forEach((s) => $('price').add(new Option('NT$ ' + s, s)));

  const lyricByCode = window.SCORE_LYRICS || {};
  const lyricsFor = (song) => lyricByCode[song.lyricsRef || song.id] || '';
  const canListen = (song) => song.v === 'P';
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

  // 緊密純歌詞單字快取（單字旋轉讓弧線與順流微轉最絲滑）
  const glyphCache = new Map();
  let cachedFontSpec = '';

  function getFontSpec() {
    const isMobile = window.innerWidth <= 640;
    const sizePx = isMobile ? 14 : 15;
    const family = document.documentElement.lang === 'zh-Hans'
      ? '"Philemon Noto Serif SC", "Songti SC", SimSun, serif'
      : '"Philemon Serif TC", "Noto Serif TC", "Songti TC", serif';
    return { sizePx, font: `400 ${sizePx}px ${family}` };
  }

  function buildPureStreamText(song) {
    const raw = lyricsFor(song).trim();
    if (!raw) {
      const title = PhilemonLanguage.text(song.n);
      return `${title}　${title}　${title}　`;
    }
    const cleaned = raw
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !/^【[^】]+】$/u.test(line) && !/^〔[^〕]+〕$/u.test(line))
      .join('\u2009');
    const text = PhilemonLanguage.text(cleaned || song.n);
    return `${text}\u2003\u2003`;
  }

  function getSongGlyphs(song) {
    const spec = getFontSpec();
    if (cachedFontSpec !== spec.font) {
      glyphCache.clear();
      cachedFontSpec = spec.font;
    }
    if (glyphCache.has(song.id)) return glyphCache.get(song.id);

    const streamText = buildPureStreamText(song);
    const chars = Array.from(streamText);
    const glyphs = [];
    sctx.font = spec.font;

    let totalW = 0;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const w = Math.max(3.5, sctx.measureText(ch).width - 0.55); // 收緊左右字距
      glyphs.push({ ch, w });
      totalW += w;
    }

    const result = { glyphs, totalW: Math.max(200, totalW) };
    glyphCache.set(song.id, result);
    return result;
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { glyphCache.clear(); });
  }
  document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
    glyphCache.clear();
    refreshList();
    syncUI();
  }));

  // ======================================================================
  // 4. 無限垂直捲動 + 順流微轉弧線波浪 + 無白線物理撥弦
  // ======================================================================
  let canvasW = 0;
  let canvasH = 0;
  let rowH = 44;
  let scrollY = 0;
  let scrollVel = 0;
  let dpr = 1;

  const rowStates = new Map();
  let hookedRowIdx = null;
  let activeDetailRowIdx = null;
  let pointerDown = false;
  let lastPointerY = 0;
  let pointerDownY = 0;
  let pointerDownTime = 0;
  let isTouchScrolling = false;
  let pluckPlayTimer = null;

  function getRowState(rowIdx) {
    let st = rowStates.get(rowIdx);
    if (!st) {
      const hash = Math.abs(Math.sin(rowIdx * 12.9898) * 43758.5453);
      st = {
        offset: (hash % 1) * 900,
        baseSpeed: 22 + (Math.abs(rowIdx * 7) % 16), // 22 ~ 37 px/s，全部由右向左
        speedMult: 1,
        phase: (rowIdx * 0.62) % (Math.PI * 2),
        arcSign: (rowIdx % 2 === 0 ? 1 : -1) * (0.65 + (hash % 0.55)),
        bendY: 0,
        targetBendY: 0,
        hookX: 0.5,
        vibAmp: 0,
        vibStart: -9999,
        vibX: 0.5
      };
      rowStates.set(rowIdx, st);
    }
    return st;
  }

  function songForRow(rowIdx) {
    const n = filteredSongs.length;
    if (!n) return null;
    return filteredSongs[((rowIdx % n) + n) % n];
  }

  function snapString(rowIdx, xPx, pullStrength = 26, triggerAudioPlay = true) {
    const st = getRowState(rowIdx);
    st.vibAmp = Math.min(34, Math.max(16, Math.abs(pullStrength)));
    st.vibStart = performance.now();
    st.vibX = Math.max(0.06, Math.min(0.94, xPx / Math.max(1, canvasW)));
    st.targetBendY = 0;

    const scaleIdx = ((rowIdx % OCEAN_SCALE.length) + OCEAN_SCALE.length) % OCEAN_SCALE.length;
    playPianoNote(OCEAN_SCALE[scaleIdx], .12 + .08 * (st.vibAmp / 34));

    const rowScreenY = rowIdx * rowH - scrollY + rowH * 0.54;
    if (typeof window.__injectOceanRipple === 'function') {
      window.__injectOceanRipple(xPx, rowScreenY, st.vibAmp / 26);
    }

    if (triggerAudioPlay && auditionEnabled) {
      const song = songForRow(rowIdx);
      if (song && canListen(song)) {
        clearTimeout(pluckPlayTimer);
        pluckPlayTimer = setTimeout(() => play(song), 150);
      }
    }
  }

  function resizeStrings() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasW = window.innerWidth;
    canvasH = window.innerHeight;
    rowH = canvasW <= 640 ? 42 : 44;
    stringsCanvas.width = Math.round(canvasW * dpr);
    stringsCanvas.height = Math.round(canvasH * dpr);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    glyphCache.clear();
  }
  window.addEventListener('resize', resizeStrings, { passive: true });
  resizeStrings();

  $('brandResetBtn').addEventListener('click', () => {
    scrollY = 0;
    scrollVel = 0;
  });

  window.addEventListener('wheel', (e) => {
    if ($('details').open || $('filterDrawer').open) return;
    e.preventDefault();
    scrollVel += e.deltaY * 0.34;
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if ($('details').open || $('filterDrawer').open || document.activeElement?.tagName === 'INPUT') return;
    if (e.key === 'ArrowDown') { scrollVel += 110; e.preventDefault(); }
    else if (e.key === 'ArrowUp') { scrollVel -= 110; e.preventDefault(); }
  });

  stringsCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    ensureAudioCtx();
    pointerDown = true;
    lastPointerY = e.clientY;
    pointerDownY = e.clientY;
    pointerDownTime = performance.now();
    isTouchScrolling = false;

    const rIdx = Math.floor((e.clientY + scrollY) / rowH);
    hookedRowIdx = rIdx;
    activeDetailRowIdx = rIdx;
    const st = getRowState(rIdx);
    st.hookX = e.clientX / Math.max(1, canvasW);
  });

  stringsCanvas.addEventListener('pointermove', (e) => {
    if (typeof window.__setOceanGlow === 'function') {
      window.__setOceanGlow(e.clientX / Math.max(1, canvasW), e.clientY / Math.max(1, canvasH));
    }

    const dy = e.clientY - lastPointerY;
    lastPointerY = e.clientY;

    if (pointerDown && e.pointerType === 'touch') {
      if (Math.abs(e.clientY - pointerDownY) > 12) isTouchScrolling = true;
      if (isTouchScrolling) {
        scrollY -= dy;
        scrollVel = -dy * 14;
        return;
      }
    }

    const currentRowIdx = Math.floor((e.clientY + scrollY) / rowH);
    const maxPull = pointerDown ? 44 : 28;
    const snapThreshold = pointerDown ? 40 : 25;

    if (hookedRowIdx !== null) {
      const st = getRowState(hookedRowIdx);
      const rowBaseY = hookedRowIdx * rowH - scrollY + rowH * 0.54;
      const pull = e.clientY - rowBaseY;
      st.hookX = Math.max(0.06, Math.min(0.94, e.clientX / Math.max(1, canvasW)));

      if (Math.abs(pull) > snapThreshold) {
        if (pointerDown) snapString(hookedRowIdx, e.clientX, pull, true);
        hookedRowIdx = currentRowIdx;
        activeDetailRowIdx = currentRowIdx;
      } else {
        st.targetBendY = Math.max(-maxPull, Math.min(maxPull, pull * 0.88));
      }
    } else {
      hookedRowIdx = currentRowIdx;
      activeDetailRowIdx = currentRowIdx;
    }
  });

  stringsCanvas.addEventListener('pointerup', (e) => {
    if (!pointerDown || !e.isPrimary) return;
    const dt = performance.now() - pointerDownTime;
    const moved = Math.abs(e.clientY - pointerDownY);

    if (hookedRowIdx !== null && !isTouchScrolling) {
      const st = getRowState(hookedRowIdx);
      if (dt < 260 && moved < 14) {
        snapString(hookedRowIdx, e.clientX, 24, true);
      } else if (Math.abs(st.bendY) > 7) {
        snapString(hookedRowIdx, e.clientX, st.bendY * 1.15, true);
      }
      st.targetBendY = 0;
    }
    pointerDown = false;
    isTouchScrolling = false;
  });

  function releaseString() {
    if (hookedRowIdx !== null) getRowState(hookedRowIdx).targetBendY = 0;
    hookedRowIdx = null;
    pointerDown = false;
  }

  stringsCanvas.addEventListener('pointerleave', releaseString);
  stringsCanvas.addEventListener('pointercancel', releaseString);

  // 右側深海刻度尺拖曳
  let rulerDragging = false;
  const ruler = $('signalRuler');
  ruler.addEventListener('pointerdown', (e) => {
    rulerDragging = true;
    ruler.setPointerCapture(e.pointerId);
    scrubRuler(e.clientY);
  });
  ruler.addEventListener('pointermove', (e) => { if (rulerDragging) scrubRuler(e.clientY); });
  ruler.addEventListener('pointerup', () => { rulerDragging = false; });

  function scrubRuler(clientY) {
    const rect = ruler.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const n = Math.max(1, filteredSongs.length);
    const currentLoop = Math.floor(Math.floor(scrollY / rowH) / n);
    scrollY = (currentLoop * n + ratio * n) * rowH;
    scrollVel = 0;
  }

  const detailLink = $('floatingDetailLink');
  detailLink.addEventListener('click', () => {
    if (activeDetailRowIdx !== null) {
      const song = songForRow(activeDetailRowIdx);
      if (song) detail(song);
    }
  });

  // ======================================================================
  // 5. 60fps 主渲染迴圈：弧線行進波 + 順流微轉 + 無白線字體震顫殘影
  // ======================================================================
  let lastTime = performance.now();

  function computeWaveY(x, w, baseY, st, now, isPlayingRow, timeShiftSec = 0) {
    const u = x / Math.max(1, w);
    // 1. 柔和長波湧 + 細波起伏 + 輕微弧度，讓每一排歌詞都不是直直的
    let waveY = 0;
    if (!reducedMotion.matches) {
      const longSwell = Math.sin(x * 0.0024 - now * 0.00075 + st.phase) * 8.5;
      const rippleWave = Math.sin(x * 0.0062 - now * 0.00145 + st.phase * 1.7) * 3.8;
      const gentleArc = Math.sin(Math.PI * u) * 5.2 * st.arcSign;
      waveY = longSwell + rippleWave + gentleArc;
    }

    // 2. 黏住拉彎形變
    let bendOffset = 0;
    if (!reducedMotion.matches && Math.abs(st.bendY) > 0.05 && timeShiftSec === 0) {
      const hx = st.hookX;
      const env = u < hx ? (u / Math.max(0.01, hx)) : ((1 - u) / Math.max(0.01, 1 - hx));
      bendOffset = st.bendY * Math.pow(Math.max(0, env), 1.32);
    }

    // 3. 撥弦多諧波阻尼震動
    let vibOffset = 0;
    const sinceVib = (now - st.vibStart) / 1000 + timeShiftSec;
    if (!reducedMotion.matches && st.vibAmp > 0.15 && sinceVib >= 0 && sinceVib < 2.2) {
      const decay = Math.exp(-2.45 * sinceVib);
      const h1 = Math.sin(Math.PI * u) * Math.cos(38 * sinceVib);
      const h2 = 0.42 * Math.sin(2 * Math.PI * u) * Math.cos(76 * sinceVib);
      const h3 = 0.2 * Math.sin(3 * Math.PI * u) * Math.cos(114 * sinceVib);
      vibOffset = st.vibAmp * decay * (h1 + h2 + h3);
    } else if (isPlayingRow && !reducedMotion.matches && timeShiftSec === 0) {
      vibOffset = Math.sin(Math.PI * u) * Math.sin(now * 0.0052 + st.phase) * 3.0;
    }

    return baseY + waveY + bendOffset + vibOffset;
  }

  function renderFrame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    scrollY += scrollVel * dt;
    scrollVel *= Math.pow(0.0016, dt);
    if (Math.abs(scrollVel) < 0.4) scrollVel = 0;

    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.clearRect(0, 0, canvasW, canvasH);

    const n = filteredSongs.length;
    if (!n) {
      detailLink.hidden = true;
      detailLink.classList.remove('is-visible');
      requestAnimationFrame(renderFrame);
      return;
    }

    const spec = getFontSpec();
    const activePlay = isPlaying();
    const firstRow = Math.floor((scrollY - rowH) / rowH);
    const lastRow = Math.ceil((scrollY + canvasH + rowH) / rowH);

    const centerRow = Math.floor((scrollY + canvasH * 0.5) / rowH);
    const songIdxInLoop = ((centerRow % n) + n) % n;
    $('signalThumb').style.top = `${((songIdxInLoop / Math.max(1, n - 1)) * 90).toFixed(1)}%`;

    if (rowStates.size > 160) {
      for (const key of rowStates.keys()) {
        if (key < firstRow - 20 || key > lastRow + 20) rowStates.delete(key);
      }
    }

    // 垂直捲動慣性帶來的極細微順流傾角
    const scrollTilt = Math.max(-0.075, Math.min(0.075, scrollVel * 0.00018));

    let detailLinkShown = false;
    sctx.font = spec.font;
    sctx.textBaseline = 'middle';

    for (let rIdx = firstRow; rIdx <= lastRow; rIdx++) {
      const song = songForRow(rIdx);
      if (!song) continue;
      const st = getRowState(rIdx);
      const baseY = rIdx * rowH - scrollY + rowH * 0.54;

      const isHooked = (rIdx === hookedRowIdx);
      const isThisPlaying = (current?.id === song.id && activePlay);
      const sinceVib = (now - st.vibStart) / 1000;
      const isVibrating = !reducedMotion.matches && st.vibAmp > 0.2 && sinceVib >= 0 && sinceVib < 2.2;

      const targetMult = isHooked ? 0.03 : (isThisPlaying ? 0.36 : 1.0);
      st.speedMult += (targetMult - st.speedMult) * Math.min(1, dt * 8);
      if (!reducedMotion.matches) {
        st.offset += st.baseSpeed * st.speedMult * dt;
      }

      st.bendY += (st.targetBendY - st.bendY) * Math.min(1, dt * 16);

      // 水平流動微傾角：由右向左流動時，字體順著流向微傾一點點
      const driftTilt = reducedMotion.matches ? 0 : -0.042 * st.speedMult;

      const { glyphs, totalW } = getSongGlyphs(song);
      const scrollMod = ((st.offset % totalW) + totalW) % totalW;
      let drawX = -scrollMod;

      const vibDecay = isVibrating ? Math.exp(-2.45 * sinceVib) : 0;
      const pulseDist = isVibrating ? sinceVib * 1.85 : 9;
      const baseAlpha = (isHooked || isThisPlaying || isVibrating) ? 0.96 : 0.66;

      while (drawX < canvasW + 24) {
        for (let i = 0; i < glyphs.length; i++) {
          const g = glyphs[i];
          const cx = drawX + g.w * 0.5;
          if (drawX + g.w > -18 && drawX < canvasW + 18) {
            const y0 = computeWaveY(cx - 7, canvasW, baseY, st, now, isThisPlaying, 0);
            const y1 = computeWaveY(cx + 7, canvasW, baseY, st, now, isThisPlaying, 0);
            const cy = (y0 + y1) * 0.5;
            // 當地波浪切線角 + 順流微轉 + 捲動慣性微傾
            const angle = Math.atan2(y1 - y0, 14) * 1.28 + driftTilt + scrollTilt;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);

            // 撥弦震動時：2 層水光字體殘影
            if (isVibrating && vibDecay > 0.08) {
              for (let ghost = 1; ghost <= 2; ghost++) {
                const gy = computeWaveY(cx, canvasW, baseY, st, now, isThisPlaying, ghost * 0.024);
                sctx.setTransform(dpr * cosA, dpr * sinA, -dpr * sinA, dpr * cosA, dpr * cx, dpr * gy);
                sctx.fillStyle = `rgba(144, 213, 230, ${(0.28 * vibDecay / ghost).toFixed(3)})`;
                sctx.fillText(g.ch, -g.w * 0.5, 0);
              }
            }

            const u = cx / Math.max(1, canvasW);
            const nearPulse = isVibrating && Math.abs(Math.abs(u - st.vibX) - pulseDist) < 0.09;

            sctx.setTransform(dpr * cosA, dpr * sinA, -dpr * sinA, dpr * cosA, dpr * cx, dpr * cy);
            if (isThisPlaying || nearPulse) {
              sctx.fillStyle = `rgba(255, 234, 188, ${Math.min(1, baseAlpha + 0.04).toFixed(2)})`;
            } else {
              sctx.fillStyle = `rgba(244, 239, 230, ${baseAlpha.toFixed(2)})`;
            }
            sctx.fillText(g.ch, -g.w * 0.5, 0);
          }
          drawX += g.w;
          if (drawX > canvasW + 24) break;
        }
      }

      // 互動列右側浮現「歌名 · 細讀歌詞 ↗」
      if (rIdx === activeDetailRowIdx && baseY > 60 && baseY < canvasH - 76) {
        const name = PhilemonLanguage.text(song.n);
        if ($('floatingSongName').textContent !== name) $('floatingSongName').textContent = name;
        detailLink.style.top = `${baseY.toFixed(1)}px`;
        detailLink.classList.add('is-visible');
        detailLinkShown = true;
      }
    }

    detailLink.hidden = !detailLinkShown;
    if (!detailLinkShown) detailLink.classList.remove('is-visible');
    requestAnimationFrame(renderFrame);
  }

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
    const results = [];
    for (const s of data) {
      if (!(filter === 'all' || (filter === 'ranking' ? s.v === 'P' : canListen(s)))) continue;
      if (filter === 'ranking' && !ranking.rows.some((row) => row.id === s.id)) continue;
      if ($('author').value && s.c !== $('author').value) continue;
      if ($('price').value && String(s.pr) !== $('price').value) continue;

      const match = evaluateSongMatch(s, terms);
      if (!match.matched) continue;
      results.push({ song: s, match });
    }

    const baseCompare = (a, b) =>
      filter === 'ranking'
        ? (ranking.rows.find((r) => r.id === b.song.id)?.count || 0) - (ranking.rows.find((r) => r.id === a.song.id)?.count || 0) || a.song.id.localeCompare(b.song.id, undefined, { numeric: true })
        : $('sort').value === 'price'
          ? a.song.pr - b.song.pr
          : $('sort').value === 'pages'
            ? a.song.pg - b.song.pg
            : a.song.id.localeCompare(b.song.id, undefined, { numeric: true });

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
    const playingThis = isCur && isPlaying();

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

    return `<article class="drawer-song-row ${isCur ? 'is-current' : ''}" data-code="${s.id}">
      ${canListen(s)
        ? `<button type="button" class="drawer-play-btn" data-drawer-play="${s.id}" aria-label="${playingThis ? '暫停' : '播放'} ${esc(s.n)}">${playingThis ? 'Ⅱ' : '▶'}</button>`
        : '<span class="drawer-no-audio">無音檔</span>'}
      <button type="button" class="drawer-song-meta" aria-haspopup="dialog" aria-controls="details" data-drawer-detail="${s.id}">
        <span class="drawer-title-line">
          <span class="drawer-song-title">${titleHtml}</span>
          ${badgesHtml}
        </span>
        <span class="drawer-song-sub">${esc(s.id)} · ${authorLine} · NT$ ${s.pr}</span>
        ${snippetHtml}
      </button>
      <a class="drawer-detail-btn" href="${buy(s)}" target="_blank" rel="noopener" aria-label="選購 ${esc(s.n)} 樂譜">商品 ↗</a>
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
    $('playerBar').classList.toggle('is-active', Boolean(current) && auditionEnabled);
    $('toggle').innerHTML = activePlay ? ICON_PAUSE : ICON_PLAY;
    $('toggle').setAttribute('aria-label', activePlay ? '暫停' : '播放');
    ['toggle', 'previous', 'next', 'nowTitle'].forEach((id) => { $(id).disabled = !current; });

    if (current) {
      $('nowTitle').textContent = PhilemonLanguage.text(current.n);
      $('nowSub').textContent = `${current.id} · ${PhilemonLanguage.text(current.c)}`;
      $('playerBuy').hidden = false;
      $('playerBuy').href = buy(current);
    }

    const detailPlay = document.querySelector('[data-detail-play]');
    if (detailPlay) {
      const playingThis = current?.id === detailPlay.dataset.detailPlay && activePlay;
      detailPlay.textContent = playingThis ? 'Ⅱ 暫停試聽' : '▶ 試聽歌曲';
    }
    for (const row of $('drawerSongList').querySelectorAll('[data-code]')) {
      const song = songsByCode.get(row.dataset.code);
      const selected = current?.id === song.id;
      row.classList.toggle('is-current', selected);
      const button = row.querySelector('[data-drawer-play]');
      if (!button) continue;
      const playing = selected && activePlay;
      const symbol = playing ? 'Ⅱ' : '▶';
      if (button.textContent !== symbol) button.textContent = symbol;
      const label = PhilemonLanguage.text(`${playing ? '暫停' : '播放'} ${song.n}`);
      if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
    }
  }

  async function play(s, newQueue = true) {
    if (!s || s.v !== 'P') return;
    if (!auditionEnabled) {
      auditionBtn.classList.remove('is-pulsing');
      void auditionBtn.offsetWidth;
      auditionBtn.classList.add('is-pulsing');
      showQuietToast('曲目試聽已關閉，請使用上方開關。');
      return;
    }
    if (current?.id === s.id) {
      if (!audio.paused) {
        audio.pause();
        return;
      }
    } else {
      if (newQueue) queue = filteredSongs.filter((v) => v.v === 'P');
      if (!queue.some((v) => v.id === s.id)) queue = [s];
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
    $('detailCode').textContent = song.id;
    $('detailHeading').textContent = PhilemonLanguage.text(song.n);
    $('detailByline').textContent = song.c === song.l
      ? `詞曲 ${PhilemonLanguage.text(song.c)}`
      : `作詞 ${PhilemonLanguage.text(song.l)}　／　作曲 ${PhilemonLanguage.text(song.c)}`;
    $('detailActions').innerHTML = `${canListen(song)
      ? `<button type="button" data-detail-play="${song.id}">▶ 試聽歌曲</button>`
      : '<span style="color:var(--ink-dim);font-size:.82rem">目前無試聽音訊</span>'}
      <a href="${buy(song)}" target="_blank" rel="noopener">前往商品頁 ↗</a>`;

    const topics = topicsFor(song);
    const keywords = lyricTopics.filter((topic) => topics.has(topic.key)).slice(0, 8);

    $('detailContent').innerHTML = `<div class="detail-inner">
      <div>${renderLyrics(song)}${renderScoreProfile(song)}</div>
      <aside class="detail-margin">
        <section class="score-information">
          <h3>樂譜資訊</h3>
          <dl><dt>頁數</dt><dd>${song.pg} 頁</dd><dt>價格</dt><dd>NT$ ${song.pr}</dd></dl>
          ${song.s ? `<p class="note">此編制使用同曲共用試聽音訊（${esc(song.s)}）。</p>` : ''}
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
    const playButton = e.target.closest('[data-drawer-play]');
    if (playButton) {
      play(songsByCode.get(playButton.dataset.drawerPlay));
      return;
    }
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
    const i = queue.findIndex((s) => s.id === current?.id);
    if (i >= 0 && i < queue.length - 1) play(queue[i + 1], false);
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
    $('sort').value = 'code';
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

  updateAuditionVisual();
  renderTopicDirectory();
  refreshList();
  loadRanking();
  openCatalogLink();
  requestAnimationFrame(renderFrame);
})();
