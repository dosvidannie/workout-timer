(() => {
  'use strict';

  const workSeconds = 60;
  const restSeconds = 20;
  const transitionSeconds = 60;
  const bonusWindowSeconds = 220;
  const bonusWorkMs = 20_000;
  const bonusRestMs = 10_000;
  const bonusCycleMs = bonusWorkMs + bonusRestMs;
  const byId = id => document.getElementById(id);
  const panel = byId('timer');
  const play = byId('start-pause');
  const previous = byId('previous');
  const next = byId('next');
  const sound = byId('sound');
  const animation = byId('animation');
  const preview = byId('timer-image');
  const videos = [...document.querySelectorAll('img[data-gif]')];
  const storageKey = 'workout-week3-balance-2026-12-08-progression';
  const stages = [];
  const blockIntervals = [];
  let total = 0;

  function add(phase, title, seconds, section, details = {}) {
    total += seconds * 1000;
    stages.push({ phase, title, duration: seconds * 1000, end: total, section, ...details });
  }

  add('warm', 'разминка', 600, byId('warm'));
  const blocks = [...document.querySelectorAll('[data-block]')];
  blocks.forEach((block, blockIndex) => {
    const start = total;
    const firstInterval = stages.length;
    const standalone = block.dataset.mode === 'intervals';
    const groups = [...block.querySelectorAll(standalone ? '[data-exercise]' : '[data-progression]')];
    let exerciseNumber = 0;
    groups.forEach((group, groupIndex) => {
      const exercises = standalone ? [group] : [...group.querySelectorAll('[data-exercise]')];
      const labels = group.dataset.progression === 'levels' ? ['подводящее', 'усложнение'] : [];
      exercises.forEach((card, cardIndex) => {
        const heading = card.querySelector('h3');
        const title = heading.textContent;
        exerciseNumber += 1;
        const number = document.createElement('span');
        number.className = 'exercise-number';
        number.textContent = exerciseNumber + '. ';
        heading.prepend(number);
        const sides = [...card.querySelectorAll('[data-side]')].map(item => item.textContent);
        const visits = sides.length ? sides : [''];
        const immediate = card.dataset.sideChange === 'immediate';

        visits.forEach((side, sideIndex) => {
          const switchingSide = sideIndex > 0;
          if (switchingSide && !immediate) {
            add('rest', 'смена стороны', restSeconds, card, { changingSides: true });
          }
          add('work', title, workSeconds, card, {
            card, side, exerciseNumber, switchingSide,
            changingSides: switchingSide && immediate,
            workLabel: labels[cardIndex] ?? 'работа',
          });
        });
      });
      if (groupIndex < groups.length - 1) {
        add('rest', standalone ? 'отдых' : 'отдых после связки', restSeconds, group);
      }
    });
    const duration = total - start;
    if (blockIndex < blocks.length - 1) {
      add('transition', 'отдых между блоками', transitionSeconds, blocks[blockIndex + 1]);
    }
    blockIntervals.push({ block, duration, intervals: stages.slice(firstInterval) });
  });
  add('cool', 'заминка', 600, byId('cool'));
  add('bonus', 'запас · массаж пресса по желанию', bonusWindowSeconds, byId('bonus'));
  add('talk', 'общение', 300, byId('talk'));

  const mainIndex = stages.findIndex(stage => stage.phase === 'work');
  const cards = [...document.querySelectorAll('[data-exercise]')];
  const inventory = new Map(cards.map(card => [card, {
    weight: card.querySelector('[data-gear="dumbbell"]'),
    band: card.querySelector('[data-gear="band"]'),
    level: card.querySelector('[data-level]'),
  }]));

  function loadSettings() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
    sound.checked = saved.sound ?? true;
    animation.checked = saved.animation ?? !matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [card, gear] of inventory) {
      const value = saved.gear?.[card.id];
      if (!value) continue;
      gear.weight.checked = Boolean(value.weight);
      gear.band.checked = Boolean(value.band);
      gear.level.disabled = !gear.band.checked;
      if ([...gear.level.options].some(option => option.value === value.level)) {
        gear.level.value = value.level;
      }
    }
  }

  function saveSettings() {
    const gear = Object.fromEntries([...inventory].map(([card, controls]) => [card.id, {
      weight: controls.weight.checked, band: controls.band.checked, level: controls.level.value,
    }]));
    try {
      localStorage.setItem(storageKey, JSON.stringify({ sound: sound.checked, animation: animation.checked, gear }));
    } catch {}
  }

  function gearText(card) {
    const gear = inventory.get(card);
    if (!gear) return '';
    const items = ['коврик'];
    if (gear.band.checked) items.push('резинка · ' + gear.level.value);
    if (gear.weight.checked) items.push('гантель');
    else if (card.dataset.optionalWeight === 'true') items.push('гантель по желанию');
    return items.join(' + ');
  }

  const visibleVideos = new Set();
  function updateImages() {
    for (const img of videos) {
      const source = animation.checked && visibleVideos.has(img) ? img.dataset.gif : img.dataset.poster;
      if (img.getAttribute('src') !== source) img.src = source;
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visibleVideos.add(entry.target);
      else visibleVideos.delete(entry.target);
    }
    updateImages();
  }, { rootMargin: '150px' });
  videos.forEach(img => observer.observe(img));

  let index = 0;
  let remaining = stages[0].duration;
  let deadline = 0;
  let running = false;
  let finished = false;
  let activeCard;
  let audio;
  let screenLock;
  const bonusInput = byId('bonus-rounds');
  const bonusPlay = byId('bonus-play');
  let bonusRounds = Number(bonusInput.value);
  let bonusStart = null;
  let bonusElapsed = 0;
  let bonusStep = 0;

  function format(ms) {
    const seconds = Math.ceil(Math.max(0, ms) / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const tail = String(seconds % 60).padStart(2, '0');
    return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + tail : minutes + ':' + tail;
  }

  function renderIntervals() {
    const grid = byId('interval-grid');
    for (const { block, duration, intervals } of blockIntervals) {
      const box = document.createElement('section');
      const heading = document.createElement('h3');
      const list = document.createElement('ol');
      const blockNumber = blocks.indexOf(block) + 1;
      heading.textContent = blockNumber + '. ' + block.querySelector('h2').textContent + ' · ' + format(duration);
      for (const stage of intervals) {
        const row = document.createElement('li');
        const time = document.createElement('span');
        const name = document.createElement('span');
        const length = document.createElement('span');
        row.dataset.phase = stage.phase;
        time.textContent = format(stage.end - stage.duration);
        const workLabel = stage.workLabel === 'работа' ? '' : stage.workLabel;
        const description = [workLabel, stage.title, stage.side].filter(Boolean).join(' · ');
        name.textContent = stage.exerciseNumber ? stage.exerciseNumber + '. ' + description : description;
        length.textContent = format(stage.duration);
        row.append(time, name, length);
        list.append(row);
      }
      box.append(heading, list);
      grid.append(box);
    }
  }

  function setText(id, value) {
    const node = byId(id);
    if (node.textContent !== value) node.textContent = value;
  }

  function showPreview(card) {
    preview.hidden = !card;
    if (!card) return;
    const img = card.querySelector('img[data-gif]');
    const source = animation.checked ? img.dataset.gif : img.dataset.poster;
    if (preview.getAttribute('src') !== source) preview.src = source;
  }

  function render() {
    const stage = stages[index];
    const isBreak = stage?.phase === 'rest' || stage?.phase === 'transition';
    const upcoming = isBreak ? stages[index + 1] : stage;
    const card = upcoming?.card;
    const title = finished ? 'тренировка завершена' : isBreak ? 'дальше · ' + upcoming.title : stage.title;
    const workLabel = stage?.switchingSide ? stage.workLabel + ' · вторая сторона' : stage?.workLabel;
    const phase = finished ? 'готово' : stage.phase === 'work' ? workLabel : stage.title;
    panel.dataset.phase = finished ? 'done' : stage.phase;
    setText('clock', format(remaining));
    setText('remaining', 'осталось ' + format(stage ? remaining + total - stage.end : 0));
    setText('phase-label', phase === title ? '' : phase);
    setText('current-title', title);
    setText('current-side', upcoming?.side ?? '');
    setText('current-gear', gearText(card));
    byId('progress').value = stage ? 1 - remaining / stage.duration : 1;

    if (activeCard !== card) {
      activeCard?.removeAttribute('aria-current');
      activeCard = card;
      activeCard?.setAttribute('aria-current', 'step');
    }
    showPreview(card);

    play.textContent = finished ? 'заново' : running ? 'пауза' : remaining < stage.duration ? 'продолжить' : 'старт';
    previous.disabled = !finished && index === 0;
    next.disabled = finished;
    byId('reset').disabled = !running && index === 0 && remaining === stages[0].duration;
    byId('show-stage').hidden = finished;
  }

  function audioReady() {
    if (!sound.checked) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      audio ??= new Audio();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch {}
  }

  function signal() {
    const phase = stages[index]?.phase;
    const changingSides = stages[index]?.changingSides;
    const frequencies = changingSides ? [560, 760] : finished ? [680, 880] : [phase === 'work' ? 850 : 500];
    playTones(frequencies);
  }

  function playTones(frequencies) {
    if (!sound.checked || audio?.state !== 'running') return;
    frequencies.forEach((frequency, note) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const time = audio.currentTime + note * .16;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, time);
      gain.gain.exponentialRampToValueAtTime(.12, time + .02);
      gain.gain.exponentialRampToValueAtTime(.0001, time + .13);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(time);
      oscillator.stop(time + .14);
    });
  }

  async function keepScreenOn() {
    if ((!running && bonusStart === null) || screenLock || !navigator.wakeLock || document.hidden) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if ((running || bonusStart !== null) && !screenLock) screenLock = lock;
      else await lock.release();
      lock.addEventListener('release', () => { if (screenLock === lock) screenLock = null; });
    } catch {}
  }

  function releaseScreen() {
    if (running || bonusStart !== null) return;
    screenLock?.release().catch(() => {});
    screenLock = null;
  }

  function finish() {
    running = false;
    finished = true;
    remaining = 0;
    releaseScreen();
  }

  // Retain the running deadline across brief background or rendering delays.
  function tick() {
    if (!running) return;
    const now = performance.now();
    const before = index;
    while (stages[index] && now >= deadline) {
      index += 1;
      if (stages[index]) deadline += stages[index].duration;
    }
    if (index === stages.length) finish();
    else remaining = deadline - now;
    if (index !== before) signal();
    render();
  }

  function goTo(destination) {
    index = destination;
    if (index === stages.length) finish();
    else {
      finished = false;
      remaining = stages[index].duration;
      deadline = performance.now() + remaining;
    }
    render();
  }

  function resetTo(destination) {
    running = false;
    releaseScreen();
    goTo(destination);
  }

  play.addEventListener('click', () => {
    if (running) {
      tick();
      running = false;
      releaseScreen();
    } else {
      audioReady();
      if (finished) goTo(0);
      deadline = performance.now() + remaining;
      running = true;
      keepScreenOn();
    }
    render();
  });

  previous.addEventListener('click', () => {
    tick();
    goTo(Math.max(0, index - 1));
  });
  next.addEventListener('click', () => {
    const before = index;
    tick();
    if (!finished && index === before) goTo(index + 1);
  });
  byId('reset').addEventListener('click', () => resetTo(0));
  byId('main-start').addEventListener('click', () => {
    resetTo(mainIndex);
    stages[mainIndex].section.scrollIntoView({ block: 'start' });
  });
  byId('show-stage').addEventListener('click', () => {
    const stage = stages[index];
    if (!stage) return;
    const upcoming = stage.phase === 'rest' || stage.phase === 'transition' ? stages[index + 1] : stage;
    upcoming.section.scrollIntoView({ block: 'start' });
  });

  function updateBonus(emitSignal = false) {
    const duration = bonusRounds * bonusCycleMs;
    const wasRunning = bonusStart !== null;
    if (wasRunning) bonusElapsed = Math.min(duration, performance.now() - bonusStart);

    const done = bonusElapsed >= duration;
    const roundIndex = Math.floor(bonusElapsed / bonusCycleMs);
    const withinRound = bonusElapsed % bonusCycleMs;
    const resting = withinRound >= bonusWorkMs;
    const step = roundIndex * 2 + Number(resting);
    const timeLeft = (resting ? bonusCycleMs : bonusWorkMs) - withinRound;
    if (emitSignal && step !== bonusStep) {
      playTones(done ? [680, 880] : [resting ? 500 : 850]);
    }
    bonusStep = step;
    if (done && wasRunning) {
      bonusStart = null;
      releaseScreen();
    }

    const paused = bonusStart === null && bonusElapsed > 0 && !done;
    const phase = resting ? 'отдых' : 'массаж';
    setText('bonus-clock', format(done ? 0 : timeLeft));
    setText('bonus-phase', done ? 'готово' : paused ? phase + ' · пауза' : bonusStart !== null ? phase : 'готов к старту');
    setText('bonus-round', 'круг ' + Math.min(roundIndex + 1, bonusRounds) + ' из ' + bonusRounds);
    const reserve = bonusWindowSeconds * 1000 - duration;
    const fit = reserve >= 0 ? format(reserve) + ' в запасе' : 'на ' + format(-reserve) + ' дольше окна';
    setText('bonus-duration', format(duration) + ' всего · ' + fit);
    bonusPlay.textContent = done ? 'заново' : bonusStart !== null ? 'пауза' : paused ? 'продолжить' : 'старт';
    byId('bonus-reset').disabled = bonusStart === null && bonusElapsed === 0;
  }

  function resetBonus() {
    bonusElapsed = 0;
    bonusStart = null;
    bonusStep = 0;
    releaseScreen();
    updateBonus();
  }

  bonusInput.addEventListener('change', () => {
    const rounds = Number(bonusInput.value);
    if (Number.isSafeInteger(rounds) && rounds >= 1 && Number.isSafeInteger(rounds * bonusCycleMs) && rounds !== bonusRounds) {
      bonusRounds = rounds;
      resetBonus();
    }
    bonusInput.value = bonusRounds;
  });
  bonusPlay.addEventListener('click', () => {
    if (bonusStart !== null) {
      updateBonus(true);
      bonusStart = null;
      releaseScreen();
    } else {
      if (bonusElapsed >= bonusRounds * bonusCycleMs) resetBonus();
      audioReady();
      bonusStart = performance.now() - bonusElapsed;
      keepScreenOn();
    }
    updateBonus();
  });
  byId('bonus-reset').addEventListener('click', resetBonus);

  function updateTimers() {
    tick();
    if (bonusStart !== null) updateBonus(true);
  }

  for (const controls of inventory.values()) {
    const updateGear = () => {
      controls.level.disabled = !controls.band.checked;
      saveSettings();
      render();
    };
    controls.weight.addEventListener('change', updateGear);
    controls.band.addEventListener('change', updateGear);
    controls.level.addEventListener('change', updateGear);
  }
  sound.addEventListener('change', () => { saveSettings(); if (running || bonusStart !== null) audioReady(); });
  animation.addEventListener('change', () => { saveSettings(); updateImages(); render(); });
  document.addEventListener('visibilitychange', () => { updateTimers(); keepScreenOn(); });

  loadSettings();
  render();
  renderIntervals();
  updateBonus();
  setInterval(updateTimers, 125);
})();
