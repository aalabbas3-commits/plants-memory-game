'use strict';
// الإصدار: 1.0.24

const API_URL = 'https://script.google.com/macros/s/AKfycbyfeSB3gvBHTfHuCwozfPG-GUflo6AmJmer8HJSUStmY_IdCutZWJdnHTsVfIfdpHfc/exec';
const DEFAULT_LESSON_ID = 'PLANTS_01';
const CACHE_PREFIX = 'plants_bootstrap_v5_';
const PLAYER_STORAGE_KEY = 'plants_player';
const DEVICE_STORAGE_KEY = 'plants_device_id';
const RUN_STORAGE_PREFIX = 'plants_lesson_run_v1_';
const RUN_RESUME_KEY = 'plants_active_lesson_run_v1';
const VIEW_STORAGE_KEY = 'plants_current_view_v1';
const LEADERBOARD_CACHE_PREFIX = 'plants_leaderboard_v1_';
const LEADERBOARD_CACHE_TTL = 2 * 60 * 1000;
const BOOTSTRAP_CACHE_TTL = 90 * 1000;
const LESSON_LEADERBOARD_ROTATE_MS = 9000;
const CHALLENGE_CACHE_KEY = 'scientific_memory_challenges_v1';
const CHALLENGE_CACHE_TTL = 2 * 60 * 1000;
const params = new URLSearchParams(window.location.search);
const DIRECT_LESSON_ID = String(params.get('lesson') || params.get('lesson_id') || '').trim();
const HOME_SCIENCE_ICONS = Array.from({ length: 24 }, (_, index) => `assets/home-science-${String(index + 1).padStart(2, '0')}.webp`);
const LEADERBOARD_TROPHY_URL = 'https://aalabbas3-commits.github.io/plants-memory-game/assets/leaderboard/trophy.webp';
const LEADERBOARD_LOCK_URL = 'https://aalabbas3-commits.github.io/plants-memory-game/assets/leaderboard/lock.webp';
const LEADERBOARD_KEY_URL = 'https://aalabbas3-commits.github.io/plants-memory-game/assets/leaderboard/key.webp';

function decorativeIcon(url, className = 'ui-inline-icon') {
  if (!url) return '';
  return `<img class="${className}" src="${url}" alt="" aria-hidden="true" loading="lazy" decoding="async">`;
}

const state = {
  content: null,
  player: null,
  selectedLessonId: DIRECT_LESSON_ID || DEFAULT_LESSON_ID,
  loadPromise: null,
  leaderboardRequest: 0,
  leaderboardLoads: new Map(),
  lessonLeaderboardLoads: new Map(),
  lessonLeaderboardRows: new Map(),
  lessonLeaderboardLessons: [],
  lessonLeaderboardIndex: 0,
  lessonLeaderboardTimer: 0,
  challengeLeaderboardChallenges: [],
  challengeLeaderboardIndex: 0,
  challengeLeaderboardTimer: 0,
  homeScienceRendered: false,
  pendingLessonId: '',
  pendingChallengeId: '',
  usingCache: false,
  verifiedLessonCodes: new Set(),
  verifiedChallengeCodes: new Map(),
  challengeCatalog: { section_enabled: false, rows: [] },
  challengeCatalogLoadedAt: 0,
  imageValidationCache: new Map(),
  challengeMode: false,
  selectedChallenge: null,
  lessonContent: null,
  pendingResume: null,
  resumeCheckedLessons: new Set(),
  appearance: {
    themeId: 'THEME_05',
    displayModeId: 'normal',
    themeChosenByStudent: false,
    modeChosenByStudent: false
  },
  group: {
    teams: [],
    stealEnabled: false,
    activeTeamIndex: 0,
    questionTeamIndex: 0,
    questionAttempt: 1,
    awaitingSteal: false
  },
  lessonRun: {
    lessonId: '',
    completedLevels: new Map(),
    usedQuestionIds: new Set(),
    incorrectQuestionIds: new Set(),
    questionCycle: 1,
    lastQuestionId: '',
    sessionId: '',
    resultId: '',
    startPromise: null,
    saveQueue: Promise.resolve()
  },
  game: {
    level: null,
    deck: [],
    firstCard: null,
    secondCard: null,
    locked: false,
    matchedPairs: 0,
    moves: 0,
    roundToken: 0,
    nextLevel: null,
    currentQuestion: null,
    selectedOption: '',
    selectedDisplayOption: '',
    questionOptions: [],
    questionStartedAt: 0,
    questionTimerId: 0,
    questionSecondsLeft: 0,
    advanceAfterQuestion: false,
    rejectMatchedPairAfterQuestion: false,
    pendingMatchOwnerTeamIndex: -1,
    correctAnswers: 0,
    wrongAnswers: 0,
    score: 0,
    teamStats: [],
    answerLog: [],
    levelStartedAt: 0
  }
};

const $ = (selector) => document.querySelector(selector);

function showView(id) {
  ['loadingView', 'loginView', 'lessonView', 'challengeView', 'groupSetupView', 'readyView', 'gameView', 'resultView'].forEach((viewId) => {
    $(`#${viewId}`).hidden = viewId !== id;
  });
  document.body.classList.toggle('game-active', id === 'gameView');
  document.body.classList.toggle('home-active', id === 'loginView');
  if (id !== 'lessonView' && state.lessonLeaderboardTimer) {
    window.clearTimeout(state.lessonLeaderboardTimer);
    state.lessonLeaderboardTimer = 0;
  }
  if (id !== 'challengeView' && state.challengeLeaderboardTimer) {
    window.clearTimeout(state.challengeLeaderboardTimer);
    state.challengeLeaderboardTimer = 0;
  }
  try { sessionStorage.setItem(VIEW_STORAGE_KEY, id); } catch (_) {}
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  if (id === 'loginView') {
    renderHomeScienceIcons();
    if (state.content) window.setTimeout(() => loadHomeLeaderboard(), 0);
  }
}

function renderHomeScienceIcons() {
  if (state.homeScienceRendered || !window.matchMedia('(min-width: 901px)').matches) return;
  state.homeScienceRendered = true;
  const icons = shuffle(HOME_SCIENCE_ICONS).slice(0, 4);
  document.querySelectorAll('#loginView .science-tile img').forEach((image, index) => {
    const tile = image.closest('.science-tile');
    const fallbackColors = ['#d8e8ff', '#fff0be', '#dcd4ff', '#cff4df'];
    if (tile) tile.style.setProperty('--tile-color', fallbackColors[index % fallbackColors.length]);
    image.onload = () => applyScienceTileColor(image);
    image.loading = 'lazy';
    image.decoding = 'async';
    image.src = icons[index] || HOME_SCIENCE_ICONS[index];
  });
}

function applyScienceTileColor(image) {
  const tile = image.closest('.science-tile');
  if (!tile || !image.naturalWidth) return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, 32, 32);
    const pixels = context.getImageData(0, 0, 32, 32).data;
    let red = 0;
    let green = 0;
    let blue = 0;
    let weight = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const alpha = pixels[index + 3] / 255;
      if (alpha < .18) continue;
      const brightness = (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
      if (brightness > 244) continue;
      red += pixels[index] * alpha;
      green += pixels[index + 1] * alpha;
      blue += pixels[index + 2] * alpha;
      weight += alpha;
    }
    if (!weight) return;
    const average = [red / weight, green / weight, blue / weight];
    const pastel = average.map((channel) => Math.round(channel * .24 + 255 * .76));
    const edge = average.map((channel) => Math.round(channel * .42 + 255 * .58));
    tile.style.setProperty('--tile-color', `rgb(${pastel.join(',')})`);
    tile.style.setProperty('--tile-edge', `rgb(${edge.join(',')})`);
  } catch (_) {}
}

function isGroupMode() {
  return state.player?.game_mode === 'class';
}

function activeTeam() {
  return state.group.teams[state.group.activeTeamIndex] || null;
}

function nextTeamIndex(index = state.group.activeTeamIndex) {
  return state.group.teams.length ? (index + 1) % state.group.teams.length : 0;
}

function advanceTeam() {
  if (!isGroupMode() || !state.group.teams.length) return;
  state.group.activeTeamIndex = nextTeamIndex();
}

function defaultTeams(count = 2) {
  return Array.from({ length: count }, (_, index) => ({
    team_id: `TEAM_${index + 1}`,
    team_name: state.group.teams[index]?.team_name || `الفريق ${index + 1}`
  }));
}

function renderGroupSetup() {
  const count = Math.min(4, Math.max(2, state.group.teams.length || 2));
  const radio = document.querySelector(`input[name="team_count"][value="${count}"]`);
  if (radio) radio.checked = true;
  $('#questionStealEnabled').checked = Boolean(state.group.stealEnabled);
  renderTeamNameFields(count);
  $('#groupSetupMessage').textContent = '';
  showView('groupSetupView');
}

function renderTeamNameFields(count) {
  const teams = defaultTeams(count);
  $('#teamNameFields').innerHTML = teams.map((team, index) => `
    <label>اسم الفريق ${index + 1}
      <input type="text" name="team_name_${index + 1}" maxlength="60" value="${escapeHtml(team.team_name)}" placeholder="مثال: فريق الأوراق" required>
    </label>`).join('');
}

async function proceedAfterLessonSelection() {
  if (isGroupMode()) renderGroupSetup();
  else {
    restoreLessonRun(state.selectedLessonId);
    if(await offerResumeIfNeeded())return;
  renderReady();
  }
}

function emptyLessonRun(lessonId = state.selectedLessonId) {
  return {
    lessonId: String(lessonId || ''),
    completedLevels: new Map(),
    usedQuestionIds: new Set(),
    incorrectQuestionIds: new Set(),
    questionCycle: 1,
    lastQuestionId: '',
    sessionId: '',
    resultId: '',
    startPromise: null,
    saveQueue: Promise.resolve()
  };
}

function basePlayerIdentity() {
  if (!state.player) return '';
  return [
    state.player.game_mode || 'solo',
    state.player.student_name || '',
    state.player.class_name || '',
    state.player.school_name || ''
  ].map((value) => String(value).trim().toLowerCase()).join('|');
}

function runStorageKey(lessonId = state.selectedLessonId) {
  const playerIdentity = basePlayerIdentity();
  if (!playerIdentity) return '';
  const identity = [
    playerIdentity,
    ...(isGroupMode() ? state.group.teams.map((team) => team.team_name || '') : []),
    lessonId || ''
  ].map((value) => String(value).trim().toLowerCase()).join('|');
  return `${RUN_STORAGE_PREFIX}${encodeURIComponent(identity)}`;
}

function saveLessonRun(run = state.lessonRun) {
  if (state.challengeMode) return;
  const key = runStorageKey(run.lessonId);
  if (!key || !run.lessonId) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({
      lessonId: run.lessonId,
      completedLevels: [...run.completedLevels.entries()],
      usedQuestionIds: [...run.usedQuestionIds],
      incorrectQuestionIds: [...run.incorrectQuestionIds],
      questionCycle: run.questionCycle,
      lastQuestionId: run.lastQuestionId || '',
      sessionId: run.sessionId || '',
      resultId: run.resultId || ''
    }));
    sessionStorage.setItem(RUN_RESUME_KEY, JSON.stringify({
      lessonId: run.lessonId,
      playerIdentity: basePlayerIdentity(),
      teams: isGroupMode() ? state.group.teams : [],
      stealEnabled: isGroupMode() && state.group.stealEnabled
    }));
  } catch (_) {}
}

function resumableLessonId() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RUN_RESUME_KEY) || 'null');
    if (!saved || saved.playerIdentity !== basePlayerIdentity() || !saved.lessonId) return '';
    if (isGroupMode()) {
      state.group.teams = Array.isArray(saved.teams) ? saved.teams : [];
      state.group.stealEnabled = Boolean(saved.stealEnabled);
    }
    return sessionStorage.getItem(runStorageKey(saved.lessonId)) ? String(saved.lessonId) : '';
  } catch (_) {
    sessionStorage.removeItem(RUN_RESUME_KEY);
    return '';
  }
}

function restoreLessonRun(lessonId = state.selectedLessonId) {
  const run = emptyLessonRun(lessonId);
  const key = runStorageKey(lessonId);
  if (key) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (saved && String(saved.lessonId) === String(lessonId)) {
        run.completedLevels = new Map(Array.isArray(saved.completedLevels) ? saved.completedLevels : []);
        run.usedQuestionIds = new Set(Array.isArray(saved.usedQuestionIds) ? saved.usedQuestionIds.map(String) : []);
        run.incorrectQuestionIds = new Set(Array.isArray(saved.incorrectQuestionIds) ? saved.incorrectQuestionIds.map(String) : []);
        run.questionCycle = Math.max(1, Number(saved.questionCycle || 1));
        run.lastQuestionId = String(saved.lastQuestionId || '');
        run.sessionId = String(saved.sessionId || '');
        run.resultId = String(saved.resultId || '');
        if (run.sessionId && run.resultId) run.startPromise = Promise.resolve(run);
      }
    } catch (_) {
      sessionStorage.removeItem(key);
    }
  }
  state.lessonRun = run;
  return run;
}

function resetLessonRun(lessonId = state.selectedLessonId, clearStored = false) {
  const key = runStorageKey(lessonId);
  if (clearStored && key) {
    try {
      sessionStorage.removeItem(key);
      const marker = JSON.parse(sessionStorage.getItem(RUN_RESUME_KEY) || 'null');
      if (marker?.playerIdentity === basePlayerIdentity() && String(marker?.lessonId) === String(lessonId)) {
        sessionStorage.removeItem(RUN_RESUME_KEY);
      }
    } catch (_) {}
  }
  state.lessonRun = emptyLessonRun(lessonId);
}

function ensureLessonRunStarted() {
  const run = state.lessonRun;
  if (run.startPromise) return run.startPromise;
  const recordedPlayerName = isGroupMode()
    ? `جولة جماعية: ${state.group.teams.map((team) => team.team_name).join(' × ')}`
    : state.player.student_name;
  run.startPromise = apiPost('start_lesson_run', {
    student_name: recordedPlayerName,
    class_name: state.player.class_name,
    school_name: state.player.school_name,
    lesson_id: run.lessonId,
    game_mode: state.player.game_mode,
    level_id: '',
    theme_id: state.appearance.themeId,
    display_mode_id: state.appearance.displayModeId,
    device_id: deviceId()
  }).then((started) => {
    run.sessionId = started.session_id;
    run.resultId = started.result_id;
    saveLessonRun(run);
    return run;
  }).catch(() => {
    run.startPromise = null;
    return null;
  });
  return run.startPromise;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
}

function isActive(value) {
  if (value === false || value === 0) return false;
  return !['false', '0', 'no', 'لا', 'غير مفعل'].includes(String(value ?? '').trim().toLowerCase());
}

function explicitlyEnabled(value) {
  if (value === true || value === 1) return true;
  return ['true', '1', 'yes', 'نعم', 'مفعل', 'مفعّل'].includes(String(value ?? '').trim().toLowerCase());
}

function settingValue(key, fallback = '') {
  const settings = state.content?.settings;
  if (Array.isArray(settings)) {
    const row = settings.find((item) => isActive(item.active) && String(item.setting_key || '') === key);
    return row ? row.setting_value : fallback;
  }
  if (settings && typeof settings === 'object' && Object.prototype.hasOwnProperty.call(settings, key)) {
    return settings[key];
  }
  return fallback;
}

function activeThemes() {
  return (state.content?.themes || []).filter((theme) => isActive(theme.active));
}

function activeDisplayModes() {
  return (state.content?.display_modes || []).filter((mode) => isActive(mode.active));
}

function themeColor(themeId) {
  return ({ THEME_02: '#173f4a', THEME_04: '#123f39', THEME_05: '#087552', THEME_08: '#0b5960' })[themeId] || '#087552';
}

function applyAppearance(themeId = state.appearance.themeId, displayModeId = state.appearance.displayModeId, studentChoice = '') {
  state.appearance.themeId = themeId;
  state.appearance.displayModeId = displayModeId;
  if (studentChoice === 'theme') state.appearance.themeChosenByStudent = true;
  if (studentChoice === 'mode') state.appearance.modeChosenByStudent = true;
  document.body.dataset.theme = themeId;
  document.body.dataset.displayMode = displayModeId;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor(themeId));
  document.querySelectorAll('[data-theme-id]').forEach((button) => {
    const selected = button.dataset.themeId === themeId;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-checked', String(selected));
  });
  document.querySelectorAll('[data-display-mode-id]').forEach((button) => {
    const selected = button.dataset.displayModeId === displayModeId;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-checked', String(selected));
  });
  const themeName = activeThemes().find((theme) => String(theme.theme_id) === themeId)?.theme_name || 'الدفيئة المرحة';
  const modeName = activeDisplayModes().find((mode) => String(mode.display_mode_id) === displayModeId)?.display_mode_name || 'عادي';
  if ($('#appearanceSummary')) $('#appearanceSummary').textContent = `${themeName} · ${modeName}`;
}

function initializeAppearance() {
  const themes = activeThemes();
  const modes = activeDisplayModes();
  const defaultTheme = String(settingValue('default_theme', themes.find((theme) => isActive(theme.is_default))?.theme_id || 'THEME_05'));
  const defaultMode = String(settingValue('default_display_mode', settingValue('display_mode_id', settingValue('default_card_display_mode', modes.find((mode) => isActive(mode.is_default))?.display_mode_id || 'normal'))));
  const allowThemeChoice = isActive(settingValue('allow_student_theme_choice', true));
  const allowModeChoice = isActive(settingValue('allow_student_display_mode_choice', true));
  const selectedThemeIsAvailable = themes.some((theme) => String(theme.theme_id) === state.appearance.themeId);
  const selectedModeIsAvailable = modes.some((mode) => String(mode.display_mode_id) === state.appearance.displayModeId);
  const themeId = allowThemeChoice && state.appearance.themeChosenByStudent && selectedThemeIsAvailable
    ? state.appearance.themeId
    : defaultTheme;
  const displayModeId = allowModeChoice && state.appearance.modeChosenByStudent && selectedModeIsAvailable
    ? state.appearance.displayModeId
    : defaultMode;
  applyAppearance(
    themes.some((theme) => String(theme.theme_id) === themeId) ? themeId : (themes[0]?.theme_id || 'THEME_05'),
    modes.some((mode) => String(mode.display_mode_id) === displayModeId) ? displayModeId : (modes[0]?.display_mode_id || 'normal')
  );
}

function renderAppearanceControls() {
  const themes = activeThemes();
  const modes = activeDisplayModes();
  const showAppearancePanel = isActive(currentLesson()?.appearance_panel_enabled ?? true);
  const allowThemeChoice = isActive(settingValue('allow_student_theme_choice', true)) && themes.length > 1;
  const allowModeChoice = isActive(settingValue('allow_student_display_mode_choice', true)) && modes.length > 1;
  $('#appearancePanel').hidden = !showAppearancePanel || (!allowThemeChoice && !allowModeChoice);
  $('#themeChoiceGroup').hidden = !allowThemeChoice;
  $('#displayModeChoiceGroup').hidden = !allowModeChoice;
  $('#themeChoices').innerHTML = allowThemeChoice ? themes.map((theme) => `
    <button class="theme-choice" type="button" role="radio" aria-checked="false" data-theme-id="${escapeHtml(theme.theme_id)}">
      <span class="theme-swatch swatch-${escapeHtml(theme.theme_id.toLowerCase().replace('_', '-'))}" aria-hidden="true"><i></i></span>
      <strong>${escapeHtml(theme.theme_name || 'تصميم')}</strong>
      <small>${escapeHtml(theme.description || '')}</small>
    </button>`).join('') : '';
  const modeIcons = { normal: '▭', tilted: '◩', '3d': '⬢' };
  $('#displayModeChoices').innerHTML = allowModeChoice ? modes.map((mode) => `
    <button class="display-mode-choice" type="button" role="radio" aria-checked="false" data-display-mode-id="${escapeHtml(mode.display_mode_id)}">
      <span aria-hidden="true">${modeIcons[mode.display_mode_id] || '▭'}</span>
      <strong>${escapeHtml(mode.display_mode_name || 'عرض')}</strong>
      <small>${escapeHtml(mode.description || '')}</small>
    </button>`).join('') : '';
  applyAppearance();
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
}

async function apiPost(action, data) {
  const response = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, data })
  });
  if (!response.ok) throw new Error('تعذر الاتصال بقاعدة البيانات.');
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.error || 'لم تكتمل عملية الحفظ.');
  return payload.data;
}

function deviceId() {
  let id = '';
  try { id = localStorage.getItem(DEVICE_STORAGE_KEY) || ''; } catch (_) {}
  if (!id) {
    id = globalThis.crypto?.randomUUID?.() || `DEVICE_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    try { localStorage.setItem(DEVICE_STORAGE_KEY, id); } catch (_) {}
  }
  return id;
}

function displayImageUrls(value) {
  const url = String(value || '').trim();
  if (!url) return [];
  if (!url.includes('drive.google.com')) return [url];
  const idMatch = url.match(/[?&]id=([^&]+)/) || url.match(/\/d\/([^/]+)/);
  if (!idMatch) return [url];
  const fileId = encodeURIComponent(idMatch[1]);
  const thumbnailUrl = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`;
  return [
    thumbnailUrl,
    `${thumbnailUrl}&retry=${Date.now()}`,
    `https://lh3.googleusercontent.com/d/${fileId}=w1200`
  ];
}

function loadImageCandidate(url, timeoutMs = 6500) {
  return new Promise((resolve) => {
    if (!url) { resolve(''); return; }
    const image = new Image();
    let done = false;
    const finish = (value) => { if (done) return; done = true; window.clearTimeout(timer); image.onload = null; image.onerror = null; resolve(value); };
    const timer = window.setTimeout(() => finish(''), timeoutMs);
    image.onload = () => finish(url);
    image.onerror = () => finish('');
    image.decoding = 'async';
    image.src = url;
  });
}

async function resolveWorkingCardImage(card) {
  const raw = String(card?.image_url || '').trim();
  if (!raw) return '';
  if (state.imageValidationCache.has(raw)) return state.imageValidationCache.get(raw);
  const candidates = [...new Set(displayImageUrls(raw).filter(Boolean))];
  for (const url of candidates) {
    const working = await loadImageCandidate(url);
    if (working) { state.imageValidationCache.set(raw, working); return working; }
  }
  state.imageValidationCache.set(raw, '');
  return '';
}

async function buildValidatedDeck(level) {
  const cardCount = Number(level.card_count || 0);
  if (!cardCount || cardCount % 2 !== 0) throw new Error('عدد بطاقات هذا المستوى يجب أن يكون عددًا زوجيًا.');
  const pairCount = cardCount / 2;
  const uniqueCards = [];
  const seenCards = new Set();
  (state.content.cards || []).filter((card) => isActive(card.active) && String(card.image_url || '').trim()).forEach((card) => {
    const key = `${String(card.card_id || card.challenge_card_id || '').trim()}|${String(card.image_url || '').trim()}`;
    if (!key || seenCards.has(key)) return;
    seenCards.add(key);
    uniqueCards.push(card);
  });
  const candidates = shuffle(uniqueCards);
  if (candidates.length < pairCount) throw new Error(`هذا المستوى يحتاج ${pairCount} أزواج بصور صالحة، والمتاح ${candidates.length} فقط.`);

  const selected = [];
  const batchSize = 4;
  for (let i = 0; i < candidates.length && selected.length < pairCount; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const checked = await Promise.all(batch.map(async (card) => ({ card, image: await resolveWorkingCardImage(card) })));
    checked.forEach(({ card, image }) => {
      if (image && selected.length < pairCount) selected.push({ ...card, _resolved_image_url: image });
    });
  }
  if (selected.length < pairCount) {
    throw new Error(`تعذر تحميل عدد كافٍ من صور البطاقات. المطلوب ${pairCount} أزواج، والصالح الآن ${selected.length}.`);
  }
  return shuffle(selected.flatMap((card, pairIndex) => {
    const pairId = String(card.card_id || card.challenge_card_id || `PAIR_${pairIndex}`);
    return [0, 1].map((copyIndex) => ({
      uid: `${pairId}_${pairIndex}_${copyIndex}_${Date.now()}`, pairId, source: card, flipped: false, matched: false
    }));
  }));
}

function levelKey(level, index = -1) {
  const id = level?.level_id;
  return String(id === undefined || id === null || id === '' ? index : id);
}

function lessonStatus(lesson) {
  const status = String(lesson?.lesson_status || 'available').trim().toLowerCase();
  return ['available', 'locked', 'code', 'hidden'].includes(status) ? status : 'available';
}

function getActiveLessons() {
  return (state.content?.lessons || []).filter((lesson) => isActive(lesson.active) && lessonStatus(lesson) !== 'hidden');
}

function lessonAllowsGroupMode(lesson) {
  return isActive(lesson?.group_mode_enabled);
}

function getLessonsForSelectedMode() {
  const lessons = getActiveLessons();
  return isGroupMode() ? lessons.filter(lessonAllowsGroupMode) : lessons;
}

function updatePlayerModeLabels(group) {
  $('#playerNameLabel').textContent = group ? 'اسم منظم الجولة' : 'اسم الطالب';
  $('#studentName').placeholder = group ? 'اكتب اسم المنظم' : 'اكتب اسمك';
}

function applyGameModeAvailability() {
  const groupRadio = document.querySelector('input[name="game_mode"][value="class"]');
  const soloRadio = document.querySelector('input[name="game_mode"][value="solo"]');
  const groupCard = groupRadio.closest('.mode-card');
  const groupAvailable = Boolean(state.content) && getActiveLessons().some(lessonAllowsGroupMode);
  $('#gameModeField').hidden = false;
  groupCard.hidden = false;
  groupCard.classList.toggle('is-disabled', !groupAvailable);
  groupCard.setAttribute('aria-disabled', String(!groupAvailable));
  groupRadio.disabled = !groupAvailable;
  if (!groupAvailable) {
    soloRadio.checked = true;
    if (state.player) state.player.game_mode = 'solo';
    updatePlayerModeLabels(false);
  }
}

function enforceSelectedLessonMode() {
  if (!isGroupMode() || lessonAllowsGroupMode(currentLesson())) return;
  state.player.game_mode = 'solo';
  const soloRadio = document.querySelector('input[name="game_mode"][value="solo"]');
  if (soloRadio) soloRadio.checked = true;
  updatePlayerModeLabels(false);
}

function cacheKey(lessonId) {
  return `${CACHE_PREFIX}${lessonId}`;
}

function readCachedContentEntry(lessonId) {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey(lessonId)) || 'null');
    return cached?.data ? cached : null;
  } catch (_) {
    return null;
  }
}

function readCachedContent(lessonId) {
  return readCachedContentEntry(lessonId)?.data || null;
}

function isBootstrapCacheFresh(lessonId) {
  const cached = readCachedContentEntry(lessonId);
  return Boolean(cached?.saved_at) && Date.now() - Number(cached.saved_at || 0) < BOOTSTRAP_CACHE_TTL;
}

function saveCachedContent(lessonId, data) {
  try {
    localStorage.setItem(cacheKey(lessonId), JSON.stringify({ saved_at: Date.now(), data }));
  } catch (_) {
    // تستمر اللعبة حتى إذا منع المتصفح التخزين المحلي.
  }
}

function validateLesson(data, lessonId) {
  const activeLessons = (data.lessons || []).filter((lesson) => isActive(lesson.active));
  if (DIRECT_LESSON_ID && !activeLessons.some((lesson) => String(lesson.lesson_id) === lessonId)) {
    throw new Error('رابط الدرس غير صحيح أو أن الدرس غير مفعّل.');
  }
}

async function fetchBootstrap(lessonId) {
  const url = `${API_URL}?action=bootstrap&lesson_id=${encodeURIComponent(lessonId)}&_=${Date.now()}`;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error('تعذر الاتصال بقاعدة البيانات.');
    const payload = await response.json();
    if (!payload.ok || !payload.data) throw new Error(payload.error || 'لم تصل بيانات الدرس.');
    validateLesson(payload.data, lessonId);
    return payload.data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('استغرق الاتصال وقتًا أطول من المتوقع. حاول مرة أخرى.');
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function formatLeaderboardDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  const minutes = Math.floor(total / 60);
  const remainder = Math.floor(total % 60);
  return minutes ? `${minutes}:${String(remainder).padStart(2, '0')}` : `${remainder}ث`;
}

function renderLeaderboard(rows = [], lessonName = '') {
  const list = $('#leaderboardList');
  $('#leaderboardLesson').textContent = lessonName
    ? `${lessonName} · الصحيحة ثم الأسرع`
    : 'حسب الإجابات الصحيحة ثم الزمن';
  if (!rows.length) {
    list.innerHTML = '<li class="leaderboard-empty">لا توجد نتائج مكتملة بعد — كن أول المتصدرين!</li>';
    return;
  }
  list.innerHTML = rows.slice(0, 10).map((row) => `
    <li>
      <span class="leaderboard-name" title="${escapeHtml(row.student_name || '')}">${escapeHtml(row.student_name || 'طالب')}</span>
      <span class="leaderboard-score" title="${escapeHtml(String(row.score || 0))} درجة خلال ${escapeHtml(formatLeaderboardDuration(row.duration_seconds))}">
        <span class="leaderboard-points">${escapeHtml(String(row.score || 0))} درجة</span>
        <span class="leaderboard-duration">${escapeHtml(formatLeaderboardDuration(row.duration_seconds))}</span>
      </span>
    </li>`).join('');
}


function homeLeaderboardStudentKey(row = {}) {
  const name = String(row.student_name || '').trim().toLowerCase();
  const className = String(row.class_name || '').trim().toLowerCase();
  const school = String(row.school_name || row.school || '').trim().toLowerCase();
  return [name, className, school].filter(Boolean).join('|') || name || Math.random().toString(36);
}

function renderHomeLeaderboard(rows = []) {
  const list = $('#leaderboardList');
  if (!list) return;
  $('#leaderboardLesson').textContent = 'حسب الإجابات الصحيحة ثم الزمن';
  if (!rows.length) {
    list.innerHTML = '<li class="leaderboard-empty">لا توجد نتائج مكتملة بعد — كن أول المتصدرين!</li>';
    return;
  }
  list.innerHTML = rows.slice(0, 10).map((row) => {
    const student = escapeHtml(row.student_name || 'طالب');
    const lesson = escapeHtml(row.lesson_name || '');
    const nameTitle = lesson ? `${student} / ${lesson}` : student;
    return `
    <li>
      <span class="leaderboard-name" title="${nameTitle}"><strong>${student}</strong>${lesson ? `<small class="leaderboard-row-lesson"> / ${lesson}</small>` : ''}</span>
      <span class="leaderboard-score" title="${escapeHtml(String(row.score || 0))} درجة خلال ${escapeHtml(formatLeaderboardDuration(row.duration_seconds))}">
        <span class="leaderboard-points">${escapeHtml(String(row.score || 0))} درجة</span>
        <span class="leaderboard-duration">${escapeHtml(formatLeaderboardDuration(row.duration_seconds))}</span>
      </span>
    </li>`;
  }).join('');
}

async function loadHomeLeaderboard(forceRefresh = false) {
  const list = $('#leaderboardList');
  if (!list || !state.content) return [];
  const lessons = getActiveLessons().filter((lesson) => lessonStatus(lesson) !== 'hidden');
  if (!lessons.length) {
    renderHomeLeaderboard([]);
    return [];
  }

  // اعرض البيانات المخبأة فورًا إن وجدت، ثم حدّثها من الشبكة.
  const cachedCombined = [];
  lessons.forEach((lesson) => {
    const lessonId = String(lesson.lesson_id || '');
    const cachedRows = readCachedLeaderboard(lessonId)?.rows || [];
    cachedRows.forEach((row) => cachedCombined.push({ ...row, lesson_id: lessonId, lesson_name: lesson.lesson_name || '' }));
  });
  if (cachedCombined.length) renderHomeLeaderboard(rankHomeLeaderboardRows(cachedCombined));
  else list.innerHTML = '<li class="leaderboard-empty">جارٍ تحميل النتائج…</li>';

  const groups = await Promise.all(lessons.map(async (lesson) => {
    const lessonId = String(lesson.lesson_id || '');
    const rows = await fetchLessonLeaderboardRows(lessonId, forceRefresh);
    return rows.map((row) => ({ ...row, lesson_id: lessonId, lesson_name: lesson.lesson_name || '' }));
  }));
  const ranked = rankHomeLeaderboardRows(groups.flat());
  if (!$('#loginView')?.hidden) renderHomeLeaderboard(ranked);
  return ranked;
}

function rankHomeLeaderboardRows(rows = []) {
  const bestByStudent = new Map();
  rows.forEach((row) => {
    const key = homeLeaderboardStudentKey(row);
    const current = bestByStudent.get(key);
    const score = Number(row.score || 0);
    const duration = Number(row.duration_seconds || 0);
    const currentScore = Number(current?.score || 0);
    const currentDuration = Number(current?.duration_seconds || 0);
    if (!current || score > currentScore || (score === currentScore && duration < currentDuration)) {
      bestByStudent.set(key, row);
    }
  });
  return [...bestByStudent.values()].sort((a, b) => {
    const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
    if (scoreDiff) return scoreDiff;
    const timeDiff = Number(a.duration_seconds || 0) - Number(b.duration_seconds || 0);
    if (timeDiff) return timeDiff;
    return String(a.student_name || '').localeCompare(String(b.student_name || ''), 'ar');
  }).slice(0, 10);
}

function leaderboardCacheKey(lessonId) {
  return `${LEADERBOARD_CACHE_PREFIX}${lessonId}`;
}

function readCachedLeaderboard(lessonId) {
  try {
    const cached = JSON.parse(localStorage.getItem(leaderboardCacheKey(lessonId)) || 'null');
    if (!cached || !Array.isArray(cached.rows)) return null;
    return cached;
  } catch (_) {
    return null;
  }
}

function saveCachedLeaderboard(lessonId, rows) {
  try {
    localStorage.setItem(leaderboardCacheKey(lessonId), JSON.stringify({ saved_at: Date.now(), rows }));
  } catch (_) {}
}

async function loadLeaderboard(lessonId = state.selectedLessonId, forceRefresh = false) {
  lessonId = String(lessonId || DEFAULT_LESSON_ID);
  const list = $('#leaderboardList');
  if (!list) return;
  const lesson = (state.content?.lessons || []).find((item) => String(item.lesson_id) === lessonId);
  const cached = readCachedLeaderboard(lessonId);
  if (cached) renderLeaderboard(cached.rows, lesson?.lesson_name || '');
  else list.innerHTML = '<li class="leaderboard-empty">جارٍ تحميل النتائج…</li>';

  const cacheIsFresh = cached && Date.now() - Number(cached.saved_at || 0) < LEADERBOARD_CACHE_TTL;
  if (!forceRefresh && cacheIsFresh) return cached.rows;
  if (state.leaderboardLoads.has(lessonId)) return state.leaderboardLoads.get(lessonId);

  const requestId = ++state.leaderboardRequest;
  let timeoutId = 0;
  const loadPromise = (async () => {
    try {
      const url = `${API_URL}?action=leaderboard&lesson_id=${encodeURIComponent(lessonId)}&limit=10&_=${Date.now()}`;
      const controller = new AbortController();
      timeoutId = window.setTimeout(() => controller.abort(), 12000);
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'تعذر تحميل النتائج.');
      const rows = Array.isArray(payload.data?.rows) ? payload.data.rows : [];
      saveCachedLeaderboard(lessonId, rows);
      if (requestId !== state.leaderboardRequest) return rows;
      renderLeaderboard(rows, lesson?.lesson_name || '');
      return rows;
    } catch (_) {
      if (requestId !== state.leaderboardRequest) return;
      if (!cached) {
        $('#leaderboardLesson').textContent = lesson?.lesson_name || 'أفضل النتائج';
        list.innerHTML = '<li class="leaderboard-empty">ستظهر النتائج بعد تحديث خدمة البيانات.</li>';
      }
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
      state.leaderboardLoads.delete(lessonId);
    }
  })();
  state.leaderboardLoads.set(lessonId, loadPromise);
  return loadPromise;
}


async function fetchLessonLeaderboardRows(lessonId, forceRefresh = false) {
  lessonId = String(lessonId || '');
  if (!lessonId) return [];
  const cached = readCachedLeaderboard(lessonId);
  if (cached?.rows) state.lessonLeaderboardRows.set(lessonId, cached.rows);
  const fresh = cached && Date.now() - Number(cached.saved_at || 0) < LEADERBOARD_CACHE_TTL;
  if (!forceRefresh && fresh) return cached.rows;
  if (state.lessonLeaderboardLoads.has(lessonId)) return state.lessonLeaderboardLoads.get(lessonId);

  const promise = (async () => {
    let timeoutId = 0;
    try {
      const controller = new AbortController();
      timeoutId = window.setTimeout(() => controller.abort(), 12000);
      const url = `${API_URL}?action=leaderboard&lesson_id=${encodeURIComponent(lessonId)}&limit=10&_=${Date.now()}`;
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || 'تعذر تحميل النتائج.');
      const rows = Array.isArray(payload.data?.rows) ? payload.data.rows : [];
      state.lessonLeaderboardRows.set(lessonId, rows);
      saveCachedLeaderboard(lessonId, rows);
      return rows;
    } catch (_) {
      return cached?.rows || [];
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
      state.lessonLeaderboardLoads.delete(lessonId);
    }
  })();
  state.lessonLeaderboardLoads.set(lessonId, promise);
  return promise;
}

function lessonTopFiveMarkup(rows = []) {
  const names = rows.slice(0, 5).map((row) => String(row.student_name || 'طالب').trim()).filter(Boolean);
  if (!names.length) return '<span class="lesson-best5-empty">لا توجد نتائج بعد</span>';
  const namesMarkup = names.map((name) => `<span class="lesson-best5-name">${escapeHtml(name)}</span>`).join('');
  return `<span class="lesson-best5-track"><span class="lesson-best5-seq">${namesMarkup}</span><span class="lesson-best5-seq is-duplicate" aria-hidden="true">${namesMarkup}</span></span>`;
}

function refreshLessonBestFiveMotion(target) {
  if (!target) return;
  const track = target.querySelector('.lesson-best5-track');
  const primarySeq = track?.querySelector('.lesson-best5-seq:not(.is-duplicate)');
  if (!track || !primarySeq) {
    target.classList.remove('is-scrolling', 'is-measuring');
    target.style.removeProperty('--best5-loop-width');
    return;
  }
  const apply = () => {
    target.classList.remove('is-scrolling');
    target.classList.add('is-measuring');
    target.style.removeProperty('--best5-loop-width');
    track.style.removeProperty('--best5-duration');

    const trackStyles = window.getComputedStyle(track);
    const gap = parseFloat(trackStyles.columnGap || trackStyles.gap || '0') || 0;
    const primaryWidth = Math.ceil(primarySeq.scrollWidth || primarySeq.getBoundingClientRect().width);
    const overflow = Math.max(0, primaryWidth - target.clientWidth);

    target.classList.remove('is-measuring');

    if (overflow > 6) {
      target.style.setProperty('--best5-loop-width', `${primaryWidth + gap}px`);
      track.style.setProperty('--best5-duration', `${Math.max(13, Math.min(25, 10 + primaryWidth / 52)).toFixed(1)}s`);
      target.classList.add('is-scrolling');
    }
  };
  window.requestAnimationFrame(apply);
}

function updateLessonBestFive(lessonId, rows = []) {
  const target = document.querySelector(`[data-best5-lesson="${CSS.escape(String(lessonId))}"] .lesson-best5-names`);
  if (!target) return;
  target.innerHTML = lessonTopFiveMarkup(rows);
  refreshLessonBestFiveMotion(target);
}

function renderLessonLeaderboardRows(rows = []) {
  const list = $('#lessonLeaderboardList');
  if (!list) return;
  if (!rows.length) {
    list.innerHTML = '<li class="lesson-leaderboard-empty">لا توجد نتائج مكتملة لهذا الدرس حتى الآن.</li>';
    return;
  }
  list.innerHTML = rows.slice(0, 10).map((row, index) => `
    <li>
      <span class="lesson-leaderboard-rank">${index + 1}</span>
      <span class="lesson-leaderboard-name">${escapeHtml(row.student_name || 'طالب')}</span>
      <span class="lesson-leaderboard-result"><strong>${escapeHtml(String(row.score || 0))}</strong><small>${escapeHtml(formatLeaderboardDuration(row.duration_seconds))}</small></span>
    </li>`).join('');
}

function renderLessonLeaderboardDots() {
  const dots = $('#lessonLeaderboardDots');
  if (!dots) return;
  dots.innerHTML = state.lessonLeaderboardLessons.map((lesson, index) => `
    <button type="button" class="lesson-leaderboard-dot${index === state.lessonLeaderboardIndex ? ' active' : ''}" data-lesson-board-index="${index}" aria-label="عرض أفضل 10 في ${escapeHtml(lesson.lesson_name || 'الدرس')}"></button>`).join('');
}

function scheduleLessonLeaderboardRotation() {
  if (state.lessonLeaderboardTimer) window.clearTimeout(state.lessonLeaderboardTimer);
  if (state.lessonLeaderboardLessons.length < 2 || $('#lessonView')?.hidden) return;
  state.lessonLeaderboardTimer = window.setTimeout(() => {
    showLessonLeaderboardAt(state.lessonLeaderboardIndex + 1, true);
  }, LESSON_LEADERBOARD_ROTATE_MS);
}

async function showLessonLeaderboardAt(index, fromAuto = false) {
  const lessons = state.lessonLeaderboardLessons;
  if (!lessons.length) return;
  const normalized = (Number(index) % lessons.length + lessons.length) % lessons.length;
  state.lessonLeaderboardIndex = normalized;
  const lesson = lessons[normalized];
  const lessonId = String(lesson.lesson_id || '');
  $('#lessonLeaderboardLesson').textContent = lesson.lesson_name || 'الدرس';
  $('#lessonLeaderboardMeta').textContent = 'أفضل نتيجة مكتملة لكل طالب · عند التساوي تُقدَّم السرعة';
  renderLessonLeaderboardDots();

  const cachedRows = state.lessonLeaderboardRows.get(lessonId) || readCachedLeaderboard(lessonId)?.rows || null;
  if (cachedRows) renderLessonLeaderboardRows(cachedRows);
  else $('#lessonLeaderboardList').innerHTML = '<li class="lesson-leaderboard-empty">جارٍ تحميل النتائج…</li>';

  const rows = await fetchLessonLeaderboardRows(lessonId);
  if (state.lessonLeaderboardIndex === normalized && String(state.lessonLeaderboardLessons[normalized]?.lesson_id || '') === lessonId) {
    renderLessonLeaderboardRows(rows);
  }
  updateLessonBestFive(lessonId, rows);
  scheduleLessonLeaderboardRotation();
}

function setupLessonLeaderboard(lessons = []) {
  state.lessonLeaderboardLessons = [];
  state.lessonLeaderboardIndex = 0;
  const board = $('#lessonLeaderboard');
  if (!board) return;
  board.hidden = true;
  $('#lessonLeaderboardDots').innerHTML = '';
  $('#lessonLeaderboardList').innerHTML = '';
  prepareLessonRankings(lessons);
}

async function prepareLessonRankings(lessons = []) {
  const board = $('#lessonLeaderboard');
  if (!board) return;
  const visibleLessons = lessons.filter((lesson) => String(lesson.lesson_id || ''));

  // اعرض أفضل 5 من الكاش مباشرة، ثم حدّث كل الدروس بالتوازي بدل الانتظار درسًا بعد درس.
  visibleLessons.forEach((lesson) => {
    const lessonId = String(lesson.lesson_id || '');
    const cached = state.lessonLeaderboardRows.get(lessonId) || readCachedLeaderboard(lessonId)?.rows || null;
    if (Array.isArray(cached)) updateLessonBestFive(lessonId, cached);
  });

  const results = await Promise.all(visibleLessons.map(async (lesson) => {
    const lessonId = String(lesson.lesson_id || '');
    const rows = await fetchLessonLeaderboardRows(lessonId);
    updateLessonBestFive(lessonId, rows);
    return { lesson, rows };
  }));

  if ($('#lessonView')?.hidden) return;
  const eligible = results.filter((item) => item.rows.length).map((item) => item.lesson);
  state.lessonLeaderboardLessons = eligible;
  state.lessonLeaderboardIndex = 0;
  board.hidden = eligible.length === 0;
  if (!eligible.length) return;
  await showLessonLeaderboardAt(0);
}

function applyContent(data, lessonId, fromCache = false) {
  state.challengeMode = false;
  state.selectedChallenge = null;
  state.content = data;
  state.lessonContent = data;
  state.selectedLessonId = lessonId;
  state.usingCache = fromCache;
  initializeAppearance();
  renderLoginContent();
  if (!$('#loginView').hidden) loadHomeLeaderboard();
}

function setContentLoading() {
  $('#contentStatus').hidden = true;
  $('#contentStatus').innerHTML = '';
}

function setContentError(message) {
  $('#contentStatus').hidden = false;
  $('#contentStatus').innerHTML = `<span class="status-chip status-error">${escapeHtml(message)}</span>`;
}

async function beginInitialLoad() {
  const lessonId = state.selectedLessonId;
  const cached = readCachedContent(lessonId);
  if (cached) applyContent(cached, lessonId, true);
  else setContentLoading();

  // إذا كانت بيانات الدرس حديثة جدًا نستخدمها فورًا بلا طلب Bootstrap إضافي.
  if (cached && isBootstrapCacheFresh(lessonId)) {
    state.usingCache = false;
    return cached;
  }

  if (state.loadPromise) return state.loadPromise;
  state.loadPromise = fetchBootstrap(lessonId)
    .then((data) => {
      saveCachedContent(lessonId, data);
      applyContent(data, lessonId, false);
      return data;
    })
    .catch((error) => {
      if (cached) {
        state.usingCache = true;
        renderLoginContent('تعذر التحديث؛ ستُستخدم البيانات المحفوظة');
        return cached;
      }
      setContentError(error.message || 'تعذر تحميل الدروس. تحقق من الإنترنت ثم حاول مجددًا.');
      throw error;
    })
    .finally(() => {
      state.loadPromise = null;
    });

  state.loadPromise.catch(() => {});
  return state.loadPromise;
}

function currentLesson() {
  return (state.content?.lessons || []).find((item) => String(item.lesson_id) === state.selectedLessonId);
}

function renderLoginContent(note = '') {
  $('#contentStatus').hidden = true;
  $('#contentStatus').innerHTML = '';
  applyGameModeAvailability();
}

function restorePlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAYER_STORAGE_KEY) || 'null');
    if (!saved) return null;
    state.player = saved;
    $('#studentName').value = saved.student_name || '';
    $('#className').value = saved.class_name || '';
    $('#schoolName').value = saved.school_name || 'مدرسة جرير الابتدائية بالقطيف';
    const savedMode = ['solo', 'class'].includes(saved.game_mode) ? saved.game_mode : 'solo';
    const mode = document.querySelector(`input[name="game_mode"][value="${savedMode}"]`);
    if (mode) mode.checked = true;
    return saved;
  } catch (_) {
    localStorage.removeItem(PLAYER_STORAGE_KEY);
    return null;
  }
}


function challengeStatus(challenge) {
  const status = String(challenge?.challenge_status || 'available').trim().toLowerCase();
  return ['available', 'locked', 'code', 'hidden'].includes(status) ? status : 'available';
}

function visibleChallenges() {
  if (!state.challengeCatalog?.section_enabled) return [];
  return (state.challengeCatalog.rows || []).filter((challenge) => isActive(challenge.active) && challengeStatus(challenge) !== 'hidden');
}

function challengeSectionMode() {
  if (!state.challengeCatalog?.section_enabled) return 'hidden';
  const visible = visibleChallenges();
  if (!visible.length) return 'hidden';
  return visible.some((challenge) => ['available', 'code'].includes(challengeStatus(challenge))) ? 'open' : 'locked';
}

function challengeSectionVisible() {
  return challengeSectionMode() !== 'hidden';
}

function challengeSectionLockedMessage() {
  return String(state.challengeCatalog?.section_locked_message || 'قريبًا').trim() || 'قريبًا';
}

function readChallengeCache() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CHALLENGE_CACHE_KEY) || 'null');
    if (!cached || Date.now() - Number(cached.saved_at || 0) > CHALLENGE_CACHE_TTL) return null;
    return cached.data || null;
  } catch (_) { return null; }
}

function saveChallengeCache(data) {
  try { sessionStorage.setItem(CHALLENGE_CACHE_KEY, JSON.stringify({ saved_at: Date.now(), data })); } catch (_) {}
}

async function fetchChallenges() {
  const url = `${API_URL}?action=challenges&_=${Date.now()}`;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error('تعذر تحميل التحديات.');
    const payload = await response.json();
    if (!payload.ok || !payload.data) throw new Error(payload.error || 'تعذر تحميل التحديات.');
    return payload.data;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function ensureChallengesLoaded(force = false) {
  if (!force && state.challengeCatalogLoadedAt && Date.now() - state.challengeCatalogLoadedAt < CHALLENGE_CACHE_TTL) return state.challengeCatalog;
  const cached = !force ? readChallengeCache() : null;
  if (cached) {
    state.challengeCatalog = cached;
    state.challengeCatalogLoadedAt = Date.now();
  }
  try {
    const data = await fetchChallenges();
    state.challengeCatalog = data;
    state.challengeCatalogLoadedAt = Date.now();
    saveChallengeCache(data);
  } catch (_) {
    if (!cached) state.challengeCatalog = { section_enabled: false, rows: [] };
  }
  return state.challengeCatalog;
}


function challengeVirtualLessonId(challengeId) {
  return `CHALLENGE__${String(challengeId || '')}`;
}

function challengeLessonNames(challenge) {
  const ids = Array.isArray(challenge?.lesson_ids) ? challenge.lesson_ids.map(String) : [];
  if (!ids.length) return [];
  const lessons = state.lessonContent?.lessons || state.content?.lessons || [];
  const map = new Map(lessons.map((lesson) => [String(lesson.lesson_id || ''), String(lesson.lesson_name || '').trim()]));
  return ids.map((id) => map.get(id) || '').filter(Boolean);
}

function updateChallengeBestFive(challengeId, rows = []) {
  const target = document.querySelector(`[data-best5-challenge="${CSS.escape(String(challengeId))}"] .lesson-best5-names`);
  if (!target) return;
  target.innerHTML = lessonTopFiveMarkup(rows);
  refreshLessonBestFiveMotion(target);
}

function renderChallengeLeaderboardRows(rows = []) {
  const list = $('#challengeLeaderboardList');
  if (!list) return;
  if (!rows.length) {
    list.innerHTML = '<li class="lesson-leaderboard-empty">لا توجد نتائج مكتملة لهذا التحدي حتى الآن.</li>';
    return;
  }
  list.innerHTML = rows.slice(0, 10).map((row, index) => `
    <li>
      <span class="lesson-leaderboard-rank">${index + 1}</span>
      <span class="lesson-leaderboard-name">${escapeHtml(row.student_name || 'طالب')}</span>
      <span class="lesson-leaderboard-result"><strong>${escapeHtml(String(row.score || 0))}</strong><small>${escapeHtml(formatLeaderboardDuration(row.duration_seconds))}</small></span>
    </li>`).join('');
}

function renderChallengeLeaderboardDots() {
  const dots = $('#challengeLeaderboardDots');
  if (!dots) return;
  dots.innerHTML = state.challengeLeaderboardChallenges.map((challenge, index) => `
    <button type="button" class="lesson-leaderboard-dot${index === state.challengeLeaderboardIndex ? ' active' : ''}" data-challenge-board-index="${index}" aria-label="عرض أفضل 10 في ${escapeHtml(challenge.challenge_name || 'التحدي')}"></button>`).join('');
}

function scheduleChallengeLeaderboardRotation() {
  if (state.challengeLeaderboardTimer) window.clearTimeout(state.challengeLeaderboardTimer);
  if (state.challengeLeaderboardChallenges.length < 2 || $('#challengeView')?.hidden) return;
  state.challengeLeaderboardTimer = window.setTimeout(() => {
    showChallengeLeaderboardAt(state.challengeLeaderboardIndex + 1, true);
  }, LESSON_LEADERBOARD_ROTATE_MS);
}

async function showChallengeLeaderboardAt(index, fromAuto = false) {
  const challenges = state.challengeLeaderboardChallenges;
  if (!challenges.length) return;
  const normalized = (Number(index) % challenges.length + challenges.length) % challenges.length;
  state.challengeLeaderboardIndex = normalized;
  const challenge = challenges[normalized];
  const challengeId = String(challenge.challenge_id || '');
  const virtualId = challengeVirtualLessonId(challengeId);
  $('#challengeLeaderboardChallenge').textContent = challenge.challenge_name || 'التحدي';
  $('#challengeLeaderboardMeta').textContent = 'أفضل نتيجة مكتملة لكل طالب · عند التساوي تُقدَّم السرعة';
  renderChallengeLeaderboardDots();

  const cachedRows = state.lessonLeaderboardRows.get(virtualId) || readCachedLeaderboard(virtualId)?.rows || null;
  if (cachedRows) renderChallengeLeaderboardRows(cachedRows);
  else $('#challengeLeaderboardList').innerHTML = '<li class="lesson-leaderboard-empty">جارٍ تحميل النتائج…</li>';

  const rows = await fetchLessonLeaderboardRows(virtualId);
  if (state.challengeLeaderboardIndex === normalized && String(state.challengeLeaderboardChallenges[normalized]?.challenge_id || '') === challengeId) {
    renderChallengeLeaderboardRows(rows);
  }
  updateChallengeBestFive(challengeId, rows);
  scheduleChallengeLeaderboardRotation();
}

function setupChallengeLeaderboard(challenges = []) {
  state.challengeLeaderboardChallenges = [];
  state.challengeLeaderboardIndex = 0;
  const board = $('#challengeLeaderboard');
  if (!board) return;
  board.hidden = true;
  $('#challengeLeaderboardDots').innerHTML = '';
  $('#challengeLeaderboardList').innerHTML = '';
  prepareChallengeRankings(challenges);
}

async function prepareChallengeRankings(challenges = []) {
  const board = $('#challengeLeaderboard');
  if (!board) return;
  const visible = challenges.filter((challenge) => String(challenge.challenge_id || ''));

  const results = await Promise.all(visible.map(async (challenge) => {
    const challengeId = String(challenge.challenge_id || '');
    const virtualId = challengeVirtualLessonId(challengeId);
    const cached = state.lessonLeaderboardRows.get(virtualId) || readCachedLeaderboard(virtualId)?.rows || null;
    if (Array.isArray(cached)) updateChallengeBestFive(challengeId, cached);
    const rows = await fetchLessonLeaderboardRows(virtualId);
    updateChallengeBestFive(challengeId, rows);
    return { challenge, rows };
  }));

  if ($('#challengeView')?.hidden) return;
  const eligible = results.filter((item) => item.rows.length).map((item) => item.challenge);
  state.challengeLeaderboardChallenges = eligible;
  state.challengeLeaderboardIndex = 0;
  board.hidden = eligible.length === 0;
  if (!eligible.length) return;
  await showChallengeLeaderboardAt(0);
}

function renderChallengePicker() {
  const challenges = visibleChallenges();
  $('#challengePlayerName').textContent = state.player?.student_name || '';

  $('#challengeGrid').innerHTML = challenges.length ? challenges.map((challenge, index) => {
    const id = String(challenge.challenge_id || '');
    const status = challengeStatus(challenge);
    const locked = status === 'locked';
    const coded = status === 'code';
    const cover = lessonCoverUrl(challenge.card_image_url || '');
    const linkedLessons = challengeLessonNames(challenge);
    const description = locked
      ? (challenge.locked_message || 'قريبًا')
      : (challenge.description || 'تحدٍ تعليمي ممتع');
    const statusText = locked ? 'مغلق' : coded ? 'يتطلب كود' : 'متاح';
    const statusIcon = locked
      ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-status-icon')
      : coded
        ? decorativeIcon(LEADERBOARD_KEY_URL, 'lesson-status-icon')
        : '<span class="lesson-status-check" aria-hidden="true">✓</span>';
    const action = locked ? (challenge.locked_message || 'قريبًا') : coded ? 'الدخول بالكود' : 'ابدأ التحدي';

    return `
      <button class="lesson-cover-card challenge-cover-card${locked ? ' is-locked' : ''}${coded ? ' is-coded' : ''}" type="button" data-challenge-id="${escapeHtml(id)}" title="${escapeHtml(description)}">
        <span class="lesson-cover-media${cover ? '' : ' no-image'}">
          ${cover ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(challenge.challenge_name || `التحدي ${index + 1}`)}" loading="lazy" decoding="async">` : `<span class="lesson-cover-fallback" aria-hidden="true">${locked ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-cover-fallback-icon') : coded ? decorativeIcon(LEADERBOARD_KEY_URL, 'lesson-cover-fallback-icon') : decorativeIcon(LEADERBOARD_TROPHY_URL, 'lesson-cover-fallback-icon')}</span>`}
          <span class="lesson-card-status status-${escapeHtml(status)}"><span aria-hidden="true">${statusIcon}</span>${escapeHtml(statusText)}</span>
          <span class="lesson-cover-title">${escapeHtml(challenge.challenge_name || `التحدي ${index + 1}`)}</span>
        </span>
        <span class="lesson-cover-body challenge-card-body">
          ${description ? `<small>${escapeHtml(description)}</small>` : ''}
          ${linkedLessons.length ? `<span class="challenge-linked-lessons"><strong>الدروس:</strong> ${linkedLessons.map(escapeHtml).join(' · ')}</span>` : ''}
          <span class="lesson-card-best5" data-best5-challenge="${escapeHtml(id)}">
            <span class="lesson-best5-title"><img src="${LEADERBOARD_TROPHY_URL}" alt="" aria-hidden="true" loading="lazy" decoding="async"><span>أفضل 5</span></span>
            <span class="lesson-best5-names"><span class="lesson-best5-empty">جارٍ التحميل…</span></span>
          </span>
          <span class="lesson-cover-action${locked ? ' is-disabled' : ''}${coded ? ' is-code' : ''}">${escapeHtml(action)} <span aria-hidden="true">${locked ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-action-icon') : coded ? decorativeIcon(LEADERBOARD_KEY_URL, 'lesson-action-icon') : '←'}</span></span>
        </span>
      </button>`;
  }).join('') : '<article class="level-card"><h3>لا توجد تحديات متاحة حاليًا</h3><p>ستظهر التحديات هنا عند تفعيلها.</p></article>';

  $('#challengeAccessLegend').hidden = !challenges.some((challenge) => ['locked', 'code'].includes(challengeStatus(challenge)));
  showView('challengeView');
  setupChallengeLeaderboard(challenges);
}

function challengeById(challengeId) {
  return visibleChallenges().find((challenge) => String(challenge.challenge_id) === String(challengeId));
}

function showLockedChallenge(challenge) {
  $('#lessonAccessTitle').textContent = challenge?.challenge_name || 'التحدي';
  $('#lessonAccessMessage').textContent = challenge?.locked_message || 'قريبًا';
  $('#lessonCodeFields').hidden = true;
  $('#lessonCodeInput').value = '';
  $('#lessonCodeStatus').textContent = '';
  $('#lessonCodeSubmit').hidden = true;
  $('#lessonAccessDialog').dataset.accessKind = 'challenge';
  $('#lessonAccessDialog').showModal();
}

function requestChallengeCode(challenge) {
  const dialog = $('#lessonAccessDialog');
  $('#lessonAccessTitle').textContent = challenge?.challenge_name || 'الدخول إلى التحدي';
  $('#lessonAccessMessage').textContent = 'هذا التحدي يتطلب كود دخول.';
  $('#lessonCodeFields').hidden = false;
  $('#lessonCodeInput').value = '';
  $('#lessonCodeStatus').textContent = '';
  $('#lessonCodeSubmit').hidden = false;
  dialog.dataset.accessKind = 'challenge';
  dialog.dataset.challengeId = String(challenge.challenge_id || '');
  dialog.dataset.lessonId = '';
  dialog.showModal();
  window.setTimeout(() => $('#lessonCodeInput').focus(), 50);
}

async function verifyChallengeAccessCode(challengeId, code) {
  const url = `${API_URL}?action=verify_challenge_code&challenge_id=${encodeURIComponent(challengeId)}&code=${encodeURIComponent(code)}&_=${Date.now()}`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('تعذر التحقق من الكود.');
  const payload = await response.json();
  if (!payload.ok || !payload.data) throw new Error(payload.error || 'تعذر التحقق من الكود.');
  return payload.data;
}

async function fetchChallengeBootstrap(challengeId, code = '') {
  const url = `${API_URL}?action=challenge_bootstrap&challenge_id=${encodeURIComponent(challengeId)}&code=${encodeURIComponent(code)}&_=${Date.now()}`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('تعذر تحميل التحدي.');
  const payload = await response.json();
  if (!payload.ok || !payload.data) throw new Error(payload.error || 'تعذر تحميل التحدي.');
  return payload.data;
}

function challengeVirtualLesson(challenge) {
  return {
    lesson_id: `CHALLENGE__${challenge.challenge_id}`,
    lesson_name: challenge.challenge_name || 'التحدي',
    subject: 'التحدي',
    group_mode_enabled: true,
    appearance_panel_enabled: false,
    sequential_levels_enabled: false,
    lesson_status: 'available',
    active: true
  };
}

async function applyChallengeContent(data) {
  const base = state.lessonContent || state.content;
  const challenge = data.challenge || {};
  const virtualLesson = challengeVirtualLesson(challenge);
  const pseudoLevel = {
    level_id: `CHALLENGE_LEVEL__${challenge.challenge_id}`,
    lesson_id: virtualLesson.lesson_id,
    level_name: challenge.challenge_name || 'التحدي',
    card_count: Number(challenge.card_count || 6),
    row_layout: challenge.row_layout || '',
    min_difficulty: Number(challenge.min_difficulty || 1),
    max_difficulty: Number(challenge.max_difficulty || 4),
    question_time_seconds: Number(challenge.question_time_seconds || 30),
    hints_allowed: false,
    unlock_rule: 'always',
    sort_order: 1,
    active: true
  };
  state.challengeMode = true;
  state.selectedChallenge = challenge;
  state.selectedLessonId = virtualLesson.lesson_id;
  state.content = {
    api_version: data.api_version,
    lesson_id: virtualLesson.lesson_id,
    lessons: [...(base?.lessons || []), virtualLesson],
    topics: [],
    cards: data.cards || [],
    questions: data.questions || [],
    levels: [pseudoLevel],
    themes: base?.themes || [],
    display_modes: base?.display_modes || [],
    settings: {}
  };
  resetLessonRun(state.selectedLessonId, true);
  return proceedAfterLessonSelection();
}

async function selectChallenge(challengeId, verifiedCode = '') {
  const challenge = challengeById(challengeId);
  if (!challenge) return;
  const status = challengeStatus(challenge);
  if (status === 'hidden') return;
  if (status === 'locked') { showLockedChallenge(challenge); return; }
  const savedCode = state.verifiedChallengeCodes.get(String(challengeId)) || '';
  if (status === 'code' && !savedCode && !verifiedCode) { requestChallengeCode(challenge); return; }
  const accessCode = verifiedCode || savedCode;
  state.pendingChallengeId = String(challengeId);
  showLoading('جارٍ تجهيز التحدي…', '');
  try {
    const data = await fetchChallengeBootstrap(challengeId, accessCode);
    if (!(data.cards || []).length) throw new Error('لا توجد بطاقات متاحة لهذا التحدي.');
    if (!(data.questions || []).length) throw new Error('لا توجد أسئلة مؤهلة للتحدي بعد.');
    state.pendingChallengeId = '';
    await applyChallengeContent(data);
  } catch (error) {
    $('#loadingMessage').textContent = error.message || 'تعذر تجهيز التحدي.';
    $('#retryButton').hidden = false;
  }
}

function leaveChallengeToContentPicker() {
  if (state.lessonContent) {
    state.content = state.lessonContent;
    state.selectedLessonId = DIRECT_LESSON_ID || DEFAULT_LESSON_ID;
  }
  state.challengeMode = false;
  state.selectedChallenge = null;
  state.game.roundToken += 1;
  state.game.level = null;
  renderLessonPicker();
}

function lessonCoverUrl(value) {
  const candidates = displayImageUrls(value || '');
  return candidates[0] || '';
}

function lessonCardDescription(lesson, status) {
  if (status === 'locked') return lesson.locked_message || 'قريبًا';
  if (status === 'code') return lesson.description || 'هذا الدرس يتطلب كود دخول';
  return lesson.description || '';
}

function lessonActionLabel(status) {
  if (status === 'locked') return 'قريبًا';
  if (status === 'code') return 'الدخول بالكود';
  return 'ابدأ الدرس';
}

function renderLessonPicker() {
  const lessons = [...getLessonsForSelectedMode()].sort((a, b) => {
    const aOrder = Number(a.sort_order || 9999);
    const bOrder = Number(b.sort_order || 9999);
    return aOrder - bOrder || String(a.lesson_name || '').localeCompare(String(b.lesson_name || ''), 'ar');
  });
  $('#lessonPlayerName').textContent = state.player?.student_name || '';

  const lessonCards = lessons.map((lesson, index) => {
    const lessonId = String(lesson.lesson_id || '');
    const isCurrent = lessonId === state.selectedLessonId;
    const status = lessonStatus(lesson);
    const locked = status === 'locked';
    const coded = status === 'code';
    const cover = lessonCoverUrl(lesson.card_image_url);
    const description = lessonCardDescription(lesson, status);
    const action = lessonActionLabel(status);
    const statusText = locked ? 'مغلق' : coded ? 'يتطلب كود' : 'متاح';
    const statusIcon = locked ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-status-icon') : coded ? decorativeIcon(LEADERBOARD_KEY_URL, 'lesson-status-icon') : '<span class="lesson-status-check" aria-hidden="true">✓</span>';

    return `
      <button class="lesson-cover-card${isCurrent ? ' current' : ''}${locked ? ' is-locked' : ''}${coded ? ' is-coded' : ''}" type="button" data-lesson-id="${escapeHtml(lessonId)}" data-lesson-status="${escapeHtml(status)}" title="${escapeHtml(description)}">
        <span class="lesson-cover-media${cover ? '' : ' no-image'}">
          ${cover ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(lesson.lesson_name || `الدرس ${index + 1}`)}" loading="lazy" decoding="async">` : `<span class="lesson-cover-fallback" aria-hidden="true">${locked ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-cover-fallback-icon') : coded ? decorativeIcon(LEADERBOARD_KEY_URL, 'lesson-cover-fallback-icon') : '🔬'}</span>`}
          <span class="lesson-card-status status-${escapeHtml(status)}"><span aria-hidden="true">${statusIcon}</span>${escapeHtml(statusText)}</span>
          <span class="lesson-cover-title">${escapeHtml(lesson.lesson_name || `الدرس ${index + 1}`)}</span>
        </span>
        <span class="lesson-cover-body">
          ${description ? `<small>${escapeHtml(description)}</small>` : ''}
          <span class="lesson-card-best5" data-best5-lesson="${escapeHtml(lessonId)}">
            <span class="lesson-best5-title"><img src="${LEADERBOARD_TROPHY_URL}" alt="" aria-hidden="true" loading="lazy" decoding="async"><span>أفضل 5</span></span>
            <span class="lesson-best5-names"><span class="lesson-best5-empty">جارٍ التحميل…</span></span>
          </span>
          <span class="lesson-cover-action${locked ? ' is-disabled' : ''}${coded ? ' is-code' : ''}">${escapeHtml(action)} <span aria-hidden="true">${locked ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-action-icon') : coded ? decorativeIcon(LEADERBOARD_KEY_URL, 'lesson-action-icon') : '←'}</span></span>
        </span>
      </button>`;
  }).join('');

  const challengeMode = challengeSectionMode();
  const challengeLocked = challengeMode === 'locked';
  const challengeCover = lessonCoverUrl(state.challengeCatalog?.section_card_image_url || '');
  const challengeDescription = challengeLocked ? challengeSectionLockedMessage() : 'تحديات متنوعة من درس واحد أو عدة دروس';
  const challengeCard = challengeMode !== 'hidden' ? `
    <button class="lesson-cover-card challenge-entry-card${challengeLocked ? ' is-locked' : ''}" type="button" data-open-challenges data-challenge-section-locked="${challengeLocked ? '1' : '0'}" title="${escapeHtml(challengeDescription)}">
      <span class="lesson-cover-media challenge-cover-media${challengeCover ? '' : ' no-image'}">
        ${challengeCover ? `<img src="${escapeHtml(challengeCover)}" alt="قسم التحدي" loading="lazy" decoding="async">` : '<span class="lesson-cover-fallback" aria-hidden="true">🏆</span>'}
        <span class="lesson-card-status status-challenge"><img class="lesson-status-icon" src="${LEADERBOARD_TROPHY_URL}" alt="" aria-hidden="true" loading="lazy" decoding="async">التحدي</span>
        <span class="lesson-cover-title">التحدي</span>
      </span>
      <span class="lesson-cover-body challenge-cover-body">
        <small>${escapeHtml(challengeDescription)}</small>
        <span class="lesson-cover-action challenge-action${challengeLocked ? ' is-disabled' : ''}">${challengeLocked ? escapeHtml(challengeSectionLockedMessage()) : 'دخول قسم التحدي'} <span aria-hidden="true">${challengeLocked ? decorativeIcon(LEADERBOARD_LOCK_URL, 'lesson-action-icon') : '←'}</span></span>
      </span>
    </button>` : '';

  // قسم التحدي ثابت كأول بطاقة من جهة اليمين متى كان ظاهرًا.
  $('#lessonGrid').innerHTML = challengeCard + lessonCards;
  $('#lessonAccessLegend').hidden = !lessons.some((lesson) => ['locked', 'code'].includes(lessonStatus(lesson)));
  $('#lessonPickerTitle').textContent = challengeSectionVisible() ? 'الدروس والتحدي' : 'الدروس';
  showView('lessonView');
  setupLessonLeaderboard(lessons);
}

function showLoading(message, lessonId) {
  state.pendingLessonId = lessonId;
  $('#loadingMessage').textContent = message;
  $('#retryButton').hidden = true;
  showView('loadingView');
}

function lessonById(lessonId) {
  return (state.content?.lessons || []).find((lesson) => String(lesson.lesson_id) === String(lessonId));
}

function showLockedLesson(lesson) {
  $('#lessonAccessTitle').textContent = lesson?.lesson_name || 'الدرس';
  $('#lessonAccessMessage').textContent = lesson?.locked_message || 'قريبًا';
  $('#lessonCodeFields').hidden = true;
  $('#lessonCodeInput').value = '';
  $('#lessonCodeStatus').textContent = '';
  $('#lessonCodeSubmit').hidden = true;
  $('#lessonAccessDialog').dataset.accessKind = 'lesson';
  $('#lessonAccessDialog').showModal();
}

function requestLessonCode(lesson) {
  $('#lessonAccessTitle').textContent = lesson?.lesson_name || 'الدخول إلى الدرس';
  $('#lessonAccessMessage').textContent = 'هذا الدرس يتطلب كود دخول.';
  $('#lessonCodeFields').hidden = false;
  $('#lessonCodeInput').value = '';
  $('#lessonCodeStatus').textContent = '';
  $('#lessonCodeSubmit').hidden = false;
  $('#lessonAccessDialog').dataset.accessKind = 'lesson';
  $('#lessonAccessDialog').dataset.challengeId = '';
  $('#lessonAccessDialog').dataset.lessonId = String(lesson.lesson_id || '');
  $('#lessonAccessDialog').showModal();
  window.setTimeout(() => $('#lessonCodeInput').focus(), 50);
}

async function verifyLessonAccessCode(lessonId, code) {
  const url = `${API_URL}?action=verify_lesson_code&lesson_id=${encodeURIComponent(lessonId)}&code=${encodeURIComponent(code)}&_=${Date.now()}`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('تعذر التحقق من الكود.');
  const payload = await response.json();
  if (!payload.ok || !payload.data) throw new Error(payload.error || 'تعذر التحقق من الكود.');
  return payload.data;
}

async function guardLessonAccess(lesson) {
  const status = lessonStatus(lesson);
  if (status === 'hidden') return false;
  if (status === 'locked') {
    showLockedLesson(lesson);
    return false;
  }
  if (status === 'code' && !state.verifiedLessonCodes.has(String(lesson.lesson_id))) {
    requestLessonCode(lesson);
    return false;
  }
  return true;
}

async function selectLesson(lessonId) {
  state.pendingChallengeId = '';
  const listedLesson = lessonById(lessonId);
  if (listedLesson && !(await guardLessonAccess(listedLesson))) return;
  if (lessonId === state.selectedLessonId && state.content) {
    enforceSelectedLessonMode();
    await proceedAfterLessonSelection();
    return;
  }

  const cached = readCachedContent(lessonId);
  if (cached) {
    applyContent(cached, lessonId, true);
    enforceSelectedLessonMode();
    await proceedAfterLessonSelection();
    fetchBootstrap(lessonId).then((data) => {
      saveCachedContent(lessonId, data);
      applyContent(data, lessonId, false);
      enforceSelectedLessonMode();
      if (!$('#readyView').hidden) renderReady();
    }).catch(() => {});
    return;
  }

  showLoading('جارٍ تجهيز الدرس المختار…', lessonId);
  try {
    const data = await fetchBootstrap(lessonId);
    saveCachedContent(lessonId, data);
    applyContent(data, lessonId, false);
    enforceSelectedLessonMode();
    await proceedAfterLessonSelection();
  } catch (error) {
    $('#loadingMessage').textContent = error.message || 'تعذر تجهيز الدرس. تحقق من الإنترنت.';
    $('#retryButton').hidden = false;
  }
}

async function ensureContent() {
  if (state.content) return state.content;
  if (state.loadPromise) return state.loadPromise;
  await beginInitialLoad();
  if (state.loadPromise) return state.loadPromise;
  if (!state.content) throw new Error('تعذر تحميل الدروس. تحقق من الإنترنت ثم حاول مجددًا.');
  return state.content;
}

async function continueAfterLogin() {
  await ensureContent();
  await ensureChallengesLoaded();
  let lessons = getLessonsForSelectedMode();
  if (!lessons.length && isGroupMode()) {
    state.player.game_mode = 'solo';
    document.querySelector('input[name="game_mode"][value="solo"]').checked = true;
    updatePlayerModeLabels(false);
    lessons = getActiveLessons();
  }
  if (!lessons.length) throw new Error('لا توجد دروس مفعّلة حاليًا.');

  if (DIRECT_LESSON_ID) {
    await selectLesson(DIRECT_LESSON_ID);
    return;
  }
  if (lessons.length > 1 || challengeSectionVisible()) {
    renderLessonPicker();
    return;
  }
  await selectLesson(String(lessons[0].lesson_id));
}

async function findIncompleteRun(lessonId){
 if(!state.player||isGroupMode())return null;
 const q=new URLSearchParams({action:'find_incomplete_run',lesson_id:String(lessonId||''),student_name:state.player.student_name||'',class_name:state.player.class_name||'',school_name:state.player.school_name||'',device_id:deviceId(),_:String(Date.now())});
 const r=await fetch(`${API_URL}?${q.toString()}`,{cache:'no-store'});if(!r.ok)return null;const p=await r.json();return p?.ok&&p?.data?.found?p.data:null;
}
function snapshotFromServerLevel(r,answersForLevel){const id=String(r.level_id||'');const aa=answersForLevel||[];return{lessonId:state.selectedLessonId,levelId:id,matchedPairs:Number(r.matched_pairs||0),correctAnswers:Number(r.correct_answers||0),wrongAnswers:Number(r.wrong_answers||0),score:Number(r.score||0),moves:Number(r.moves||0),teamStats:[],answerLog:aa.map(a=>({question_id:a.question_id,question_text:a.question_text,selected_answer:a.selected_answer,correct_answer:a.correct_answer,is_correct:isActive(a.is_correct),feedback:a.feedback||'',response_time_ms:Number(a.response_time_ms||0)})),durationSeconds:Number(r.duration_seconds||0),saveStarted:true};}
function applyServerResume(x){const run=emptyLessonRun(state.selectedLessonId);run.sessionId=String(x.session_id||'');run.resultId=String(x.result_id||'');run.startPromise=Promise.resolve(run);const answers=x.answers||[];const byLevel=new Map();answers.forEach(a=>{const key=String(a.level_id||'');if(!byLevel.has(key))byLevel.set(key,[]);byLevel.get(key).push(a);});(x.level_results||[]).forEach(r=>{const k=String(r.level_id||'');if(k)run.completedLevels.set(k,snapshotFromServerLevel(r,byLevel.get(k)||[]));});run.usedQuestionIds=new Set(answers.map(a=>String(a.question_id||'')).filter(Boolean));run.incorrectQuestionIds=new Set(answers.filter(a=>String(a.is_correct).toLowerCase()==='false'||a.is_correct===false).map(a=>String(a.question_id||'')).filter(Boolean));run.questionCycle=1;run.lastQuestionId=String(answers.length?answers[answers.length-1].question_id||'':'');state.lessonRun=run;saveLessonRun(run);}
async function offerResumeIfNeeded(){if(isGroupMode())return false;const id=String(state.selectedLessonId||'');if(!id||state.resumeCheckedLessons.has(id))return false;state.resumeCheckedLessons.add(id);try{const x=await findIncompleteRun(id);if(!x)return false;state.pendingResume=x;const n=(x.level_results||[]).length;const contentName=state.challengeMode?'التحدي':'الدرس';$('#resumeRoundText').textContent=n?`لديك جولة سابقة غير مكتملة في هذا ${contentName}، وقد أكملت فيها ${n} ${n===1?'مستوى':'مستويات'}.`:`لديك جولة سابقة غير مكتملة في هذا ${contentName}.`;$('#resumeRoundDialog').showModal();return true;}catch(_){return false;}}
function renderReady() {
  if (state.lessonRun.lessonId !== String(state.selectedLessonId)) restoreLessonRun(state.selectedLessonId);
  const modeName = state.player.game_mode === 'class' ? 'اللعب الجماعي' : 'اللعب الفردي';
  $('#playerName').textContent = state.player.student_name;
  $('#readyGreeting').innerHTML = isGroupMode()
    ? `الفرق جاهزة: <span id="playerName">${state.group.teams.map((team) => escapeHtml(team.team_name)).join(' · ')}</span>`
    : `مرحبًا <span id="playerName">${escapeHtml(state.player.student_name)}</span>`;
  $('#playerDetails').textContent = `${state.player.class_name} · ${state.player.school_name}`;
  $('#modeBadge').textContent = modeName;
  const lesson = currentLesson();
  $('#readyLessonTitle').textContent = state.challengeMode ? `تحدي ${state.selectedChallenge?.challenge_name || ''}` : (lesson?.lesson_name ? `درس ${lesson.lesson_name}` : 'الدرس');
  $('#changeLessonButton').textContent = state.challengeMode ? 'العودة إلى المحتوى' : 'تغيير الدرس';
  $('#changeLessonButton').hidden = state.challengeMode ? false : (Boolean(DIRECT_LESSON_ID) || (getLessonsForSelectedMode().length < 2 && !challengeSectionVisible()));
  $('#editTeamsButton').hidden = !isGroupMode();
  renderAppearanceControls();

  const levels = (state.content.levels || []).filter((level) => isActive(level.active));
  const sequential = sequentialLevelsEnabled();
  $('#levelSequenceHint').hidden = !sequential;
  $('#completedRunBanner').hidden = !levels.length || !levels.every((level, index) => state.lessonRun.completedLevels.has(levelKey(level, index)));
  $('#levelsGrid').innerHTML = levels.length ? levels.map((level, index) => {
    const completed = state.lessonRun.completedLevels.has(levelKey(level, index));
    const locked = isLevelLocked(level, index, levels);
    const statusText = locked ? 'أكمل المستوى السابق' : completed ? '✓ مكتمل — أعد المستوى' : 'ابدأ المستوى';
    return `
    <button class="level-card${locked ? ' is-locked' : ''}${completed ? ' is-completed' : ''}" type="button" data-level-id="${escapeHtml(levelKey(level, index))}" data-locked="${locked}" ${locked ? 'disabled aria-disabled="true"' : ''}>
      <span class="level-number${locked ? ' is-lock' : ''}" aria-label="${locked ? 'المستوى مقفل' : `المستوى ${index + 1}`}">${locked ? '<span aria-hidden="true">🔒</span>' : index + 1}</span>
      <h3>${escapeHtml(level.level_name || `المستوى ${index + 1}`)}</h3>
      <p>${escapeHtml(level.card_count || 0)} بطاقات · ${escapeHtml(level.question_time_seconds || 30)} ثانية للسؤال</p>
      <span class="level-start">${statusText}</span>
    </button>`;
  }).join('') : '<article class="level-card"><h3>لا توجد مستويات مفعّلة</h3><p>يمكن إضافتها من لوحة المعلم.</p></article>';
  $('#levelMessage').textContent = '';
  showView('readyView');
}

function cardFaceMarkup(card) {
  const imageUrls = card._resolved_image_url ? [card._resolved_image_url, ...displayImageUrls(card.image_url).filter((url) => url !== card._resolved_image_url)] : displayImageUrls(card.image_url);
  const imageUrl = imageUrls[0] || '';
  const title = card.card_title || 'بطاقة نباتية';
  if (imageUrl) {
    return `<span class="memory-card-visual"><img src="${escapeHtml(imageUrl)}" data-image-candidates="${escapeHtml(JSON.stringify(imageUrls))}" alt="${escapeHtml(card.image_description || title)}" loading="eager" decoding="async"><span class="card-fallback" aria-hidden="true">🌱</span></span>`;
  }
  return `<span class="memory-card-visual no-image"><span class="card-fallback" aria-hidden="true">🌱</span></span>`;
}

function buildDeck(level) {
  const cardCount = Number(level.card_count || 0);
  if (!cardCount || cardCount % 2 !== 0) throw new Error('عدد بطاقات هذا المستوى يجب أن يكون عددًا زوجيًا.');
  const pairCount = cardCount / 2;
  const availableCards = (state.content.cards || []).filter((card) => isActive(card.active));
  if (availableCards.length < pairCount) {
    throw new Error(`هذا المستوى يحتاج ${pairCount} أزواج، والمتاح حاليًا ${availableCards.length} فقط.`);
  }
  const selectedPairs = shuffle(availableCards).slice(0, pairCount);
  return shuffle(selectedPairs.flatMap((card, pairIndex) => {
    const pairId = String(card.card_id || `PAIR_${pairIndex}`);
    return [0, 1].map((copyIndex) => ({
      uid: `${pairId}_${pairIndex}_${copyIndex}_${Date.now()}`,
      pairId,
      source: card,
      flipped: false,
      matched: false
    }));
  }));
}

const SMART_ROW_LAYOUTS = Object.freeze({
  2: [2],
  4: [2, 2],
  6: [3, 3],
  8: [4, 4],
  10: [4, 3, 3],
  12: [4, 4, 4],
  14: [4, 5, 5],
  16: [5, 6, 5],
  18: [6, 5, 4, 3],
  20: [5, 5, 5, 5]
});

function parseRowLayout(value, cardCount) {
  const rows = String(value || '').trim().split(/[^0-9]+/).filter(Boolean).map(Number);
  if (!rows.length || rows.some((count) => !Number.isInteger(count) || count < 1 || count > 10)) return null;
  return rows.reduce((sum, count) => sum + count, 0) === cardCount ? rows : null;
}

function balancedRows(cardCount, maximumPerRow) {
  const rowCount = Math.max(1, Math.ceil(cardCount / maximumPerRow));
  const smallestRow = Math.floor(cardCount / rowCount);
  const largerRows = cardCount % rowCount;
  return Array.from({ length: rowCount }, (_, index) => smallestRow + (index < largerRows ? 1 : 0));
}

function smartRows(cardCount) {
  if (SMART_ROW_LAYOUTS[cardCount]) return [...SMART_ROW_LAYOUTS[cardCount]];
  const maximumPerRow = cardCount <= 8 ? 4 : cardCount <= 24 ? 6 : 7;
  return balancedRows(cardCount, maximumPerRow);
}

function responsiveRows(cardCount, availableWidth, availableHeight) {
  const gap = availableWidth <= 560 ? 7 : 11;
  if (availableWidth <= 560) {
    if (cardCount === 8) return [2, 3, 3];
    const minimumMobileCardWidth = 76;
    const columnsAllowedByWidth = Math.floor((availableWidth + gap) / (minimumMobileCardWidth + gap));
    const maximumColumns = Math.min(4, cardCount, Math.max(2, columnsAllowedByWidth));
    return balancedRows(cardCount, maximumColumns).reverse();
  }
  let best = null;
  const minimumComfortableCardWidth = 96;
  const columnsAllowedByWidth = Math.floor((availableWidth + gap) / (minimumComfortableCardWidth + gap));
  const maximumColumns = Math.min(7, cardCount, Math.max(2, columnsAllowedByWidth));

  for (let columns = 2; columns <= maximumColumns; columns += 1) {
    const rows = balancedRows(cardCount, columns).reverse();
    const actualColumns = Math.max(...rows);
    const rowCount = rows.length;
    const widthLimit = (availableWidth - gap * (actualColumns - 1)) / actualColumns;
    const heightLimit = ((availableHeight - gap * (rowCount - 1)) / rowCount) * 0.8;
    const cardWidth = Math.min(widthLimit, heightLimit);
    if (!best || cardWidth > best.cardWidth) best = { rows, cardWidth };
  }

  return best?.rows || [cardCount];
}

function resolvedRowLayout(level, cardCount, viewportWidth, availableHeight) {
  if (viewportWidth <= 850) {
    return responsiveRows(cardCount, viewportWidth, Math.max(180, availableHeight || 480));
  }
  return parseRowLayout(level?.row_layout, cardCount) || smartRows(cardCount);
}

function memoryCardMarkup(card) {
  const revealed = card.flipped || card.matched;
  const classes = ['memory-card', revealed ? 'is-flipped' : '', card.matched ? 'is-matched' : ''].filter(Boolean).join(' ');
  const label = card.matched
    ? `زوج مكتشف: ${card.source.card_title || 'بطاقة'}`
    : card.flipped
      ? `بطاقة مكشوفة: ${card.source.card_title || 'بطاقة'}`
      : 'بطاقة مغلقة';
  return `<button class="${classes}" type="button" data-card-uid="${escapeHtml(card.uid)}" aria-label="${escapeHtml(label)}" ${card.matched ? 'disabled' : ''}>
    <span class="memory-card-inner">
      <span class="memory-card-face memory-card-back" aria-hidden="true"><span class="card-back-emblem">🌿</span></span>
      <span class="memory-card-face memory-card-front">${cardFaceMarkup(card.source)}</span>
    </span>
  </button>`;
}

function renderBoard(forcedRows = null) {
  const grid = $('#memoryGrid');
  const boardSurface = grid.parentElement;
  const gameStage = boardSurface?.closest('.game-stage');
  if (boardSurface) boardSurface.dataset.cardCount = String(state.game.deck.length);
  if (gameStage) gameStage.dataset.cardCount = String(state.game.deck.length);
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const initialWidth = Math.min(window.innerWidth, 1120);
  const rows = forcedRows || resolvedRowLayout(state.game.level, state.game.deck.length, initialWidth, viewportHeight - 180);
  let offset = 0;
  grid.dataset.rowLayout = rows.join('-');
  grid.dataset.rowCount = String(rows.length);
  grid.innerHTML = rows.map((rowLength) => {
    const rowCards = state.game.deck.slice(offset, offset + rowLength);
    offset += rowLength;
    return `<div class="memory-row">${rowCards.map(memoryCardMarkup).join('')}</div>`;
  }).join('');
  grid.querySelectorAll('img').forEach((image) => {
    let candidates = [];
    try { candidates = JSON.parse(image.dataset.imageCandidates || '[]'); } catch (_) {}
    let candidateIndex = 1;
    image.addEventListener('load', () => image.parentElement?.classList.remove('image-failed'));
    image.addEventListener('error', () => {
      if (candidateIndex < candidates.length) {
        const nextUrl = candidates[candidateIndex];
        candidateIndex += 1;
        window.setTimeout(() => { if (image.isConnected) image.src = nextUrl; }, 260 * candidateIndex);
        return;
      }
      image.parentElement?.classList.add('image-failed');
      image.remove();
    });
  });
  window.requestAnimationFrame(fitBoardToViewport);
}

function fitBoardToViewport() {
  const grid = $('#memoryGrid');
  if (!grid || $('#gameView').hidden || !state.game.deck.length) return;
  const viewportWidth = window.innerWidth;
  const gap = viewportWidth <= 560 ? 7 : 11;
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const boardSurface = grid.parentElement;
  const availableWidth = Math.min(boardSurface?.clientWidth || grid.clientWidth, 1120);
  const boardTop = boardSurface?.getBoundingClientRect().top ?? grid.getBoundingClientRect().top;
  const reservedBottomSpace = viewportWidth <= 560 ? 30 : viewportWidth <= 850 ? 42 : 56;
  const viewportAvailableHeight = viewportHeight - boardTop - 10;
  const availableHeight = Math.max(120, viewportAvailableHeight - reservedBottomSpace);
  const rows = resolvedRowLayout(state.game.level, state.game.deck.length, availableWidth, availableHeight);
  if (grid.dataset.rowLayout !== rows.join('-')) {
    renderBoard(rows);
    return;
  }
  const columnCount = Math.max(...rows);
  const rowCount = rows.length;
  const isPortraitLevelTwo = viewportWidth <= 560 && state.game.deck.length === 8;
  const widthReferenceColumns = isPortraitLevelTwo ? 3.7 : columnCount;
  const widthLimit = (availableWidth - gap * (widthReferenceColumns - 1)) / widthReferenceColumns;
  const heightLimit = (availableHeight - gap * (rowCount - 1)) / rowCount;
  const sizeLimit = viewportWidth <= 560 ? widthLimit : Math.min(widthLimit, heightLimit * 0.8);
  const cardWidth = Math.max(28, Math.floor(sizeLimit));
  const cardHeight = Math.floor(cardWidth * 1.25);
  const boardWidth = cardWidth * columnCount + gap * (columnCount - 1);
  grid.dataset.rowCount = String(rowCount);
  grid.style.width = `${Math.min(availableWidth, boardWidth)}px`;
  grid.style.rowGap = `${gap}px`;
  grid.style.setProperty('--board-column-gap', `${gap}px`);
  grid.querySelectorAll('.memory-card').forEach((card) => {
    card.style.flex = `0 0 ${cardWidth}px`;
    card.style.width = `${cardWidth}px`;
    card.style.height = `${cardHeight}px`;
  });
}

function updateGameHud(message = '') {
  $('#movesCount').textContent = state.game.moves;
  $('#matchedCount').textContent = state.game.matchedPairs;
  $('#pairsCount').textContent = state.game.deck.length / 2;
  const pairTotal = state.game.deck.length / 2;
  const progress = pairTotal ? Math.min(100, Math.round((state.game.matchedPairs / pairTotal) * 100)) : 0;
  $('#sideMatchedCount').textContent = `${state.game.matchedPairs} / ${pairTotal}`;
  $('#sideMovesCount').textContent = state.game.moves;
  $('#sideProgressFill').style.width = `${progress}%`;
  $('#sideActivePlayer').textContent = isGroupMode() ? (activeTeam()?.team_name || 'الفريق') : (state.player?.student_name || 'الطالب');
  if (message) $('#gameMessage').textContent = message;
  renderTeamScoreboard();
}

function renderTeamScoreboard() {
  const board = $('#teamScoreboard');
  if (!isGroupMode()) {
    board.hidden = true;
    board.innerHTML = '';
    return;
  }
  board.hidden = false;
  board.innerHTML = liveTeamStats().map((team, index) => `
    <div class="team-score ${index === state.group.activeTeamIndex ? 'active' : ''}">
      <div class="team-name-line"><span>${index === state.group.activeTeamIndex ? 'الدور الآن:' : 'الفريق:'}</span><strong>${escapeHtml(team.team_name)}</strong></div>
      <strong class="team-points">النقاط: ${team.score}</strong>
      <small>${team.matched_pairs} أزواج</small>
    </div>`).join('');
}

function liveTeamStats() {
  const savedById = new Map(teamTotals().map((team) => [team.team_id, team]));
  const currentAlreadySaved = state.game.level && state.lessonRun.completedLevels.has(levelKey(state.game.level));
  return state.group.teams.map((team, index) => {
    const saved = savedById.get(team.team_id) || {};
    const current = currentAlreadySaved ? {} : (state.game.teamStats[index] || {});
    return {
      ...team,
      matched_pairs: Number(saved.matched_pairs || 0) + Number(current.matched_pairs || 0),
      correct_answers: Number(saved.correct_answers || 0) + Number(current.correct_answers || 0),
      wrong_answers: Number(saved.wrong_answers || 0) + Number(current.wrong_answers || 0),
      score: Number(saved.score || 0) + Number(current.score || 0),
      moves: Number(saved.moves || 0) + Number(current.moves || 0)
    };
  });
}

function teamStat(index) {
  return state.game.teamStats[index] || null;
}

function cardButton(uid) {
  return [...$('#memoryGrid').querySelectorAll('[data-card-uid]')].find((button) => button.dataset.cardUid === uid);
}

function setCardVisual(card, flipped, matched = false) {
  const button = cardButton(card.uid);
  if (!button) return;
  button.classList.toggle('is-flipped', flipped || matched);
  button.classList.toggle('is-matched', matched);
  button.disabled = matched;
  button.setAttribute('aria-label', matched ? `زوج مكتشف: ${card.source.card_title || 'بطاقة'}` : flipped ? `بطاقة مكشوفة: ${card.source.card_title || 'بطاقة'}` : 'بطاقة مغلقة');
}

function resetTurn() {
  state.game.firstCard = null;
  state.game.secondCard = null;
  state.game.locked = false;
}

function transferPendingMatchToTeam(teamIndex) {
  if (!isGroupMode()) return;
  const originalIndex = Number(state.game.pendingMatchOwnerTeamIndex);
  if (!Number.isInteger(originalIndex) || originalIndex < 0 || originalIndex === teamIndex) return;
  const original = teamStat(originalIndex);
  const recipient = teamStat(teamIndex);
  if (original) original.matched_pairs = Math.max(0, Number(original.matched_pairs || 0) - 1);
  if (recipient) recipient.matched_pairs = Number(recipient.matched_pairs || 0) + 1;
  state.game.pendingMatchOwnerTeamIndex = teamIndex;
}

function rejectPendingMatchedPair() {
  const first = state.game.firstCard;
  const second = state.game.secondCard;
  if (!first || !second) return;

  if (first.matched || second.matched) {
    first.matched = false;
    second.matched = false;
    first.flipped = false;
    second.flipped = false;
    state.game.matchedPairs = Math.max(0, Number(state.game.matchedPairs || 0) - 1);

    if (isGroupMode()) {
      const ownerIndex = Number(state.game.pendingMatchOwnerTeamIndex);
      const owner = Number.isInteger(ownerIndex) && ownerIndex >= 0 ? teamStat(ownerIndex) : null;
      if (owner) owner.matched_pairs = Math.max(0, Number(owner.matched_pairs || 0) - 1);
    }

    setCardVisual(first, false, false);
    setCardVisual(second, false, false);
  }
  state.game.pendingMatchOwnerTeamIndex = -1;
}

function questionOptionEntries(question) {
  return ['A', 'B', 'C', 'D'].map((letter, index) => ({
    letter,
    sourceLetter: letter,
    text: String(question[`option_${index + 1}`] || '').trim()
  })).filter((option) => option.text);
}

function shuffledQuestionOptionEntries(question) {
  const entries = shuffle(questionOptionEntries(question));
  return entries.map((option, index) => ({
    ...option,
    letter: ['A', 'B', 'C', 'D'][index]
  }));
}

function normalizedCorrectOption(question) {
  const raw = String(question.correct_option || '').trim().toUpperCase();
  if (['A', 'B', 'C', 'D'].includes(raw)) return raw;
  const numeric = Number(raw);
  return Number.isInteger(numeric) && numeric >= 1 && numeric <= 4 ? ['A', 'B', 'C', 'D'][numeric - 1] : '';
}

/** دورة الأسئلة: لا تتكرر الأسئلة إلا بعد استهلاك كامل المجموعة المؤهلة. */
function questionExhaustionPolicy(level = state.game.level || {}) {
  // التحديات تستخدم حصريًا مجموعة الأسئلة التي جهزها الخادم لها.
  if (state.challengeMode) return 'expand';
  return String(level.question_exhaustion_policy || 'expand') === 'strict' ? 'strict' : 'expand';
}

function activeQuestionPool() {
  // state.content.questions مقيدة أصلًا بالدرس، وبالتحديات مرتبطة بالدروس المختارة
  // وخانة «التحدي»؛ لا نقرأ هنا أسئلة من دروس أخرى.
  return (state.content.questions || []).filter((question) =>
    isActive(question.active) && String(question.question_id || '').trim());
}

function questionsForMatch(card) {
  const level = state.game.level || {};
  const minimum = Number(level.min_difficulty || 1);
  const maximum = Number(level.max_difficulty || 4);
  const strict = questionExhaustionPolicy(level) === 'strict';
  const all = activeQuestionPool();
  const inRange = all.filter((question) => {
    const difficulty = Number(question.difficulty || 1);
    return difficulty >= minimum && difficulty <= maximum;
  });
  const allowed = strict ? inRange : all;
  if (!allowed.length) return [];
  let unused = allowed.filter((question) => !state.lessonRun.usedQuestionIds.has(String(question.question_id)));
  if (!unused.length) {
    // لا نُعيد تدوير الأسئلة قبل نفاد جميع الأسئلة المؤهلة فعلًا.
    state.lessonRun.usedQuestionIds.clear();
    state.lessonRun.questionCycle = (state.lessonRun.questionCycle || 1) + 1;
    unused = allowed;
    saveLessonRun();
  }
  // في التوسع: أسئلة نطاق المستوى أولًا؛ وما تبقّى من الدرس بعدها.
  if (!strict) {
    const preferred = unused.filter((question) => {
      const difficulty = Number(question.difficulty || 1);
      return difficulty >= minimum && difficulty <= maximum;
    });
    if (preferred.length) unused = preferred;
  }
  const topicId = String(card?.source?.topic_id || '');
  const sameTopic = topicId ? unused.filter((question) => String(question.topic_id || '') === topicId) : [];
  // نمنع إعادة السؤال الأخير مباشرة متى توفر بديل، حتى بعد بدء دورة جديدة.
  const lastId = String(state.lessonRun.lastQuestionId || '');
  const preferred = sameTopic.length ? sameTopic : unused;
  const withoutLast = preferred.filter((question) => String(question.question_id) !== lastId);
  if (withoutLast.length) return withoutLast;
  const alternative = unused.filter((question) => String(question.question_id) !== lastId);
  return alternative.length ? alternative : preferred;
}

function stopQuestionTimer() {
  window.clearInterval(state.game.questionTimerId);
  state.game.questionTimerId = 0;
}

function renderQuestionTimer() {
  $('#questionTimer').textContent = state.game.questionSecondsLeft;
  $('.question-timer').classList.toggle('is-urgent', state.game.questionSecondsLeft <= 5);
}

function startQuestionTimer(seconds) {
  stopQuestionTimer();
  state.game.questionSecondsLeft = seconds;
  renderQuestionTimer();
  state.game.questionTimerId = window.setInterval(() => {
    state.game.questionSecondsLeft -= 1;
    renderQuestionTimer();
    if (state.game.questionSecondsLeft <= 0) submitQuestionAnswer(true);
  }, 1000);
}

function pickBalancedQuestion(candidates = []) {
  if (!candidates.length) return null;
  const reviewing = (state.lessonRun.questionCycle || 1) > 1;
  const ranked = candidates.map((question) => ({
    question,
    reviewPriority: reviewing && state.lessonRun.incorrectQuestionIds.has(String(question.question_id || '')) ? 0 : 1,
    usage: Math.max(0, Number(question.usage_count || 0))
  })).sort((a, b) => a.reviewPriority - b.reviewPriority || a.usage - b.usage);
  const topPriority = ranked[0].reviewPriority;
  const priorityCandidates = ranked.filter((entry) => entry.reviewPriority === topPriority);
  const minimum = priorityCandidates[0]?.usage || 0;
  // نراجع الأخطاء في الدورة الثانية مع مراعاة الاستخدام والعشوائية.
  let pool = priorityCandidates.filter((item) => item.usage <= minimum + 1).slice(0, 6);
  if (!pool.length) pool = ranked.slice(0, Math.min(4, ranked.length));
  return shuffle(pool.map((item) => item.question))[0] || ranked[0].question;
}

function openQuestionForMatch(card) {
  const candidates = questionsForMatch(card);
  if (!candidates.length) {
    // لا تُمنح مطابقة مجانية إذا خلا البنك من الأسئلة الصالحة.
    if (isGroupMode()) {
      state.game.rejectMatchedPairAfterQuestion = true;
      state.game.advanceAfterQuestion = true;
    } else {
      // نعيد البطاقتين إلى وضع الإغلاق بدل تسجيل مطابقة بلا سؤال.
      state.game.rejectMatchedPairAfterQuestion = true;
    }
    rejectPendingMatchedPair();
    state.game.rejectMatchedPairAfterQuestion = false;
    if (isGroupMode()) advanceTeam();
    state.game.advanceAfterQuestion = false;
    resetTurn();
    updateGameHud('لا توجد أسئلة صالحة لهذا المستوى. راجع بنك الأسئلة أو نطاق الصعوبة في لوحة المعلم.');
    return;
  }
  const question = pickBalancedQuestion(candidates);
  state.game.currentQuestion = question;
  state.group.questionTeamIndex = state.group.activeTeamIndex;
  state.group.questionAttempt = 1;
  state.group.awaitingSteal = false;
  state.game.advanceAfterQuestion = false;
  state.game.rejectMatchedPairAfterQuestion = false;
  state.lessonRun.usedQuestionIds.add(String(question.question_id));
  state.lessonRun.lastQuestionId = String(question.question_id);
  saveLessonRun();
  state.game.selectedOption = '';
  state.game.selectedDisplayOption = '';
  state.game.questionOptions = shuffledQuestionOptionEntries(question);
  state.game.questionStartedAt = Date.now();
  $('#questionText').textContent = question.question_text || 'اختر الإجابة الصحيحة.';
  $('#questionTitle').textContent = isGroupMode() ? `السؤال للفريق: ${activeTeam()?.team_name || ''}` : 'اختر الإجابة الصحيحة';
  $('#questionOptions').innerHTML = state.game.questionOptions.map((option) => `
    <button class="question-option" type="button" role="radio" aria-checked="false" data-option="${option.letter}" data-source-option="${option.sourceLetter}">
      <span class="question-option-letter">${option.letter}</span>
      <span>${escapeHtml(option.text)}</span>
    </button>`).join('');
  $('#questionFeedback').hidden = true;
  $('#questionFeedback').className = 'question-feedback';
  $('#submitAnswerButton').disabled = true;
  $('#submitAnswerButton').textContent = 'اعتماد الإجابة';
  $('#questionDialog').showModal();
  // لا نسمح للمتصفح بإظهار تركيز افتراضي على الخيار A عند فتح النافذة.
  $('#questionText').setAttribute('tabindex', '-1');
  window.requestAnimationFrame(() => $('#questionText').focus({ preventScroll: true }));
  const seconds = Math.max(5, Number(state.game.level?.question_time_seconds || question.time_seconds || 30));
  startQuestionTimer(seconds);
}

function beginStealAttempt() {
  state.group.awaitingSteal = false;
  state.group.questionAttempt = 2;
  state.group.activeTeamIndex = nextTeamIndex(state.group.questionTeamIndex);
  state.group.questionTeamIndex = state.group.activeTeamIndex;
  state.game.selectedOption = '';
  state.game.selectedDisplayOption = '';
  state.game.questionStartedAt = Date.now();
  $('#questionTitle').textContent = `السؤال الآن للفريق: ${activeTeam()?.team_name || ''}`;
  $('#questionOptions').querySelectorAll('[data-option]').forEach((button) => {
    button.disabled = false;
    button.classList.remove('is-selected', 'is-correct', 'is-wrong');
    button.setAttribute('aria-checked', 'false');
  });
  $('#questionFeedback').hidden = true;
  $('#questionFeedback').className = 'question-feedback';
  $('#submitAnswerButton').disabled = true;
  $('#submitAnswerButton').textContent = 'اعتماد الإجابة';
  const seconds = Math.max(5, Number(state.game.level?.question_time_seconds || state.game.currentQuestion?.time_seconds || 30));
  startQuestionTimer(seconds);
  renderTeamScoreboard();
}

function selectQuestionOption(displayLetter, sourceLetter) {
  if (!state.game.currentQuestion || !$('#questionFeedback').hidden) return;
  state.game.selectedOption = sourceLetter || displayLetter;
  state.game.selectedDisplayOption = displayLetter;
  $('#questionOptions').querySelectorAll('[data-option]').forEach((button) => {
    const selected = button.dataset.option === displayLetter;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-checked', String(selected));
  });
  $('#submitAnswerButton').disabled = false;
}

function submitQuestionAnswer(timedOut = false) {
  const question = state.game.currentQuestion;
  if (!question || !$('#questionFeedback').hidden) return;
  if (!timedOut && !state.game.selectedOption) return;
  stopQuestionTimer();
  const correctOption = normalizedCorrectOption(question);
  const isCorrect = !timedOut && state.game.selectedOption === correctOption;
  const responseSeconds = Math.max(0, Math.round((Date.now() - state.game.questionStartedAt) / 1000));
  if (isCorrect) {
    state.game.correctAnswers += 1;
    state.game.score += Math.max(1, Number(question.points || 1));
  } else {
    state.game.wrongAnswers += 1;
    state.lessonRun.incorrectQuestionIds.add(String(question.question_id || ''));
    saveLessonRun();
  }
  const answeringTeam = isGroupMode() ? teamStat(state.group.questionTeamIndex) : null;
  if (answeringTeam) {
    if (isCorrect) {
      answeringTeam.correct_answers += 1;
      answeringTeam.score += Math.max(1, Number(question.points || 1));
    } else {
      answeringTeam.wrong_answers += 1;
    }
  }
  state.game.answerLog.push({
    question_id: String(question.question_id || ''),
    card_id: String(state.game.firstCard?.source?.card_id || ''),
    selected_option: timedOut ? '' : state.game.selectedDisplayOption,
    is_correct: isCorrect,
    response_time_seconds: responseSeconds,
    attempt_number: isGroupMode() ? state.group.questionAttempt : 1,
    team_id: answeringTeam?.team_id || '',
    team_name: answeringTeam?.team_name || '',
    question_text: String(question.question_text || ''),
    selected_answer: String(state.game.questionOptions.find((option) => option.letter === state.game.selectedDisplayOption)?.text || ''),
    correct_answer: String(question.correct_answer || questionOptionEntries(question).find((option) => option.sourceLetter === correctOption)?.text || ''),
    feedback: String(question.feedback || '')
  });
  const canSteal = isGroupMode() && !isCorrect && state.group.stealEnabled && state.group.questionAttempt === 1;
  $('#questionOptions').querySelectorAll('[data-option]').forEach((button) => {
    button.disabled = true;
    button.classList.remove('is-selected');
    if (!canSteal && button.dataset.sourceOption === correctOption) button.classList.add('is-correct');
    if (!isCorrect && button.dataset.option === state.game.selectedDisplayOption) button.classList.add('is-wrong');
  });
  const feedback = String(question.feedback || '').trim();
  const answer = String(question.correct_answer || questionOptionEntries(question).find((option) => option.sourceLetter === correctOption)?.text || '').trim();
  const heading = isCorrect ? 'إجابة صحيحة، أحسنت!' : timedOut ? 'انتهى الوقت.' : 'الإجابة غير صحيحة.';
  const details = isCorrect
    ? (feedback || 'أحسنت، تابع إلى الزوج التالي.')
    : canSteal
      ? `تنتقل فرصة الإجابة إلى ${state.group.teams[nextTeamIndex(state.group.questionTeamIndex)]?.team_name || 'الفريق التالي'}.`
      : [answer ? `الإجابة الصحيحة: ${answer}.` : '', feedback].filter(Boolean).join(' ') || 'تابع إلى الزوج التالي.';
  $('#questionFeedback').className = `question-feedback ${isCorrect ? 'correct' : 'wrong'}`;
  $('#questionFeedback').innerHTML = `<strong>${escapeHtml(heading)}</strong>${escapeHtml(details)}`;
  $('#questionFeedback').hidden = false;
  $('#submitAnswerButton').disabled = false;
  if (canSteal) {
    // انتقال السؤال مسموح مرة واحدة فقط: من صاحب المطابقة إلى الفريق التالي.
    state.group.awaitingSteal = true;
    state.game.rejectMatchedPairAfterQuestion = false;
    $('#submitAnswerButton').textContent = 'انتقال السؤال للفريق التالي';
  } else {
    if (isGroupMode() && isCorrect && state.group.questionAttempt === 2) {
      // إذا نجح الفريق الذي أخذ السؤال، تصبح المطابقة محسوبة له.
      transferPendingMatchToTeam(state.group.questionTeamIndex);
    }
    if (isGroupMode() && !isCorrect) {
      // إذا لم توجد فرصة أخذ، أو فشلت فرصة الأخذ الوحيدة، تُلغى المطابقة وتُغلق البطاقتان.
      state.game.rejectMatchedPairAfterQuestion = true;
      // بعد فشل المحاولة الأخيرة ينتقل الدور للفريق التالي بالنسبة للفريق الذي أجاب أخيرًا.
      state.game.advanceAfterQuestion = true;
    } else {
      state.game.rejectMatchedPairAfterQuestion = false;
      state.game.advanceAfterQuestion = false;
    }
    $('#submitAnswerButton').textContent = 'متابعة';
  }
  renderTeamScoreboard();
}

function finishMatchedPair() {
  stopQuestionTimer();
  if ($('#questionDialog').open) $('#questionDialog').close();
  state.game.currentQuestion = null;

  const rejected = isGroupMode() && state.game.rejectMatchedPairAfterQuestion;
  if (rejected) rejectPendingMatchedPair();

  if (state.game.advanceAfterQuestion) advanceTeam();
  state.game.advanceAfterQuestion = false;
  state.game.rejectMatchedPairAfterQuestion = false;
  if (!rejected) state.game.pendingMatchOwnerTeamIndex = -1;

  resetTurn();
  updateGameHud(isGroupMode()
    ? (rejected ? `أُغلقت البطاقتان؛ الدور الآن: ${activeTeam()?.team_name || ''}.` : `الدور الآن: ${activeTeam()?.team_name || ''}.`)
    : 'تطابق رائع! ابحث عن الزوج التالي.');
  if (state.game.matchedPairs === state.game.deck.length / 2) completeLevel();
  else window.requestAnimationFrame(fitBoardToViewport);
}

function completedGameSnapshot() {
  return {
    lessonId: state.selectedLessonId,
    levelId: levelKey(state.game.level),
    matchedPairs: state.game.matchedPairs,
    correctAnswers: state.game.correctAnswers,
    wrongAnswers: state.game.wrongAnswers,
    score: state.game.score,
    moves: state.game.moves,
    teamStats: state.game.teamStats.map((team) => ({ ...team })),
    answerLog: state.game.answerLog.map((answer) => ({ ...answer })),
    durationSeconds: Math.max(0, Math.round((Date.now() - state.game.levelStartedAt) / 1000)),
    saveStarted: false
  };
}

function teamTotals(run = state.lessonRun) {
  const totals = new Map(state.group.teams.map((team) => [team.team_id, {
    ...team, matched_pairs: 0, correct_answers: 0, wrong_answers: 0, score: 0, moves: 0
  }]));
  [...run.completedLevels.values()].forEach((level) => {
    (level.teamStats || []).forEach((team) => {
      const total = totals.get(team.team_id);
      if (!total) return;
      total.matched_pairs += Number(team.matched_pairs || 0);
      total.correct_answers += Number(team.correct_answers || 0);
      total.wrong_answers += Number(team.wrong_answers || 0);
      total.score += Number(team.score || 0);
      total.moves += Number(team.moves || 0);
    });
  });
  return [...totals.values()].sort((a, b) => b.score - a.score || b.matched_pairs - a.matched_pairs || a.moves - b.moves);
}

function rankedTeamTotals(run = state.lessonRun) {
  const rows = teamTotals(run);
  let previousKey = '';
  let rank = 0;
  return rows.map((team, index) => {
    const key = `${team.score}|${team.matched_pairs}|${team.moves}`;
    if (key !== previousKey) rank = index + 1;
    previousKey = key;
    return { ...team, rank };
  });
}

function activeLevels() {
  return (state.content.levels || []).filter((level) => isActive(level.active));
}

function sequentialLevelsEnabled() {
  return explicitlyEnabled(currentLesson()?.sequential_levels_enabled);
}

function isLevelLocked(level, index, levels = activeLevels()) {
  if (!sequentialLevelsEnabled()) return false;
  const firstIncompleteIndex = levels.findIndex((item, itemIndex) => !state.lessonRun.completedLevels.has(levelKey(item, itemIndex)));
  return firstIncompleteIndex !== -1 && index > firstIncompleteIndex;
}

function lessonTotals(run = state.lessonRun) {
  const rows = [...run.completedLevels.values()];
  return rows.reduce((totals, row) => ({
    levels: totals.levels + 1,
    matchedPairs: totals.matchedPairs + row.matchedPairs,
    correctAnswers: totals.correctAnswers + row.correctAnswers,
    wrongAnswers: totals.wrongAnswers + row.wrongAnswers,
    score: totals.score + row.score,
    moves: totals.moves + row.moves,
    durationSeconds: totals.durationSeconds + row.durationSeconds,
    answers: totals.answers.concat(row.answerLog)
  }), { levels: 0, matchedPairs: 0, correctAnswers: 0, wrongAnswers: 0, score: 0, moves: 0, durationSeconds: 0, answers: [] });
}

function formatGameDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return minutes ? `${minutes} د ${remainder} ث` : `${remainder} ث`;
}

function renderFinalResult() {
  const totals = lessonTotals();
  const answerCount = totals.correctAnswers + totals.wrongAnswers;
  const stars = answerCount ? Math.round((totals.correctAnswers / answerCount) * 5) : 0;
  const teams = isGroupMode() ? rankedTeamTotals() : [];
  if (isGroupMode()) {
    const winners = teams.filter((team) => team.rank === 1);
    $('#finalHeading').innerHTML = winners.length > 1
      ? `تعادل رائع بين ${winners.map((team) => escapeHtml(team.team_name)).join(' و ')}!`
      : `الفائز: ${escapeHtml(winners[0]?.team_name || '')}!`;
    $('#finalTeamResults').hidden = false;
    $('#finalTeamResults').innerHTML = teams.map((team) => `
      <article class="final-team-card ${team.rank === 1 ? 'winner' : ''}">
        <span>المركز ${team.rank}</span><strong>${escapeHtml(team.team_name)}</strong>
        <small>${team.score} نقطة · ${team.correct_answers} صحيحة · ${team.matched_pairs} أزواج</small>
      </article>`).join('');
  } else {
    $('#finalHeading').innerHTML = `أحسنت يا <span id="finalPlayerName">${escapeHtml(state.player?.student_name || '')}</span>!`;
    $('#finalTeamResults').hidden = true;
    $('#finalTeamResults').innerHTML = '';
  }
  $('#finalLessonName').textContent = state.challengeMode ? `تحدي ${state.selectedChallenge?.challenge_name || ''}` : `درس ${currentLesson()?.lesson_name || ''}`;
  $('#finalLevels').textContent = totals.levels;
  $('#finalCorrect').textContent = totals.correctAnswers;
  $('#finalWrong').textContent = totals.wrongAnswers;
  $('#finalScore').textContent = totals.score;
  $('#finalMoves').textContent = totals.moves;
  $('#finalPairs').textContent = totals.matchedPairs;
  $('#finalDuration').textContent = formatGameDuration(totals.durationSeconds);
  $('#finalStars').innerHTML = Array.from({ length: 5 }, (_, index) => `<span class="${index < stars ? '' : 'empty-star'}">★</span>`).join('');
  $('#reviewFinalErrorsButton').hidden = totals.wrongAnswers === 0;
  $('#finalSaveStatus').textContent = 'جارٍ حفظ تقدم المستوى الأخير…';
  showView('resultView');
}

function renderFinalErrors() {
  const errors = lessonTotals().answers.filter((answer) => !answer.is_correct);
  $('#finalErrorsList').innerHTML = errors.length ? errors.map((answer, index) => `
    <article class="final-error-item">
      <h3>${index + 1}. ${escapeHtml(answer.question_text || 'السؤال')}</h3>
      <p><strong>إجابتك:</strong> ${escapeHtml(answer.selected_answer || 'لم تُجب قبل انتهاء الوقت')}</p>
      <p><strong>الإجابة الصحيحة:</strong> ${escapeHtml(answer.correct_answer || '—')}</p>
      ${answer.feedback ? `<p><strong>التغذية الراجعة:</strong> ${escapeHtml(answer.feedback)}</p>` : ''}
    </article>`).join('') : '<p>لا توجد أسئلة خاطئة، أحسنت!</p>';
  $('#finalErrorsDialog').showModal();
}

async function persistCompletedLevel(run, completedGame, isFinalLevel, totals) {
  if (completedGame.saveStarted) return;
  completedGame.saveStarted = true;
  try {
    const startedRun = await run.startPromise;
    if (!startedRun?.sessionId || !startedRun?.resultId) throw new Error('لم تبدأ محاولة الدرس.');
    await apiPost('save_level_result', {
      session_id: run.sessionId,
      result_id: run.resultId,
      level_id: completedGame.levelId,
      matched_pairs: completedGame.matchedPairs,
      correct_answers: completedGame.correctAnswers,
      wrong_answers: completedGame.wrongAnswers,
      score: completedGame.score,
      stars: completedGame.answerLog.length ? Math.round((completedGame.correctAnswers / completedGame.answerLog.length) * 5) : 0,
      duration_seconds: completedGame.durationSeconds,
      moves: completedGame.moves
    });
    if (completedGame.answerLog.length) {
      await apiPost('save_answers', { answers: completedGame.answerLog.map((answer) => ({
        ...answer,
        session_id: run.sessionId,
        result_id: run.resultId,
        level_id: completedGame.levelId
      })) });
    }
    if (isGroupMode()) {
      await apiPost('save_team_results', {
        session_id: run.sessionId,
        result_id: run.resultId,
        teams: rankedTeamTotals(run)
      });
    }
    const answerCount = totals.correctAnswers + totals.wrongAnswers;
    await apiPost('update_result', {
      result_id: run.resultId,
      matched_pairs: totals.matchedPairs,
      correct_answers: totals.correctAnswers,
      wrong_answers: totals.wrongAnswers,
      score: totals.score,
      stars: answerCount ? Math.round((totals.correctAnswers / answerCount) * 5) : 0,
      duration_seconds: totals.durationSeconds,
      completed: isFinalLevel
    });
    if (isFinalLevel) await apiPost('complete_session', { session_id: run.sessionId });
    if (isFinalLevel) $('#finalSaveStatus').textContent = 'تم حفظ جميع نتائج المستويات.';
    else if (!$('#levelCompletePanel').hidden && levelKey(state.game.level) === completedGame.levelId) $('#completeSummary').textContent = 'تم حفظ تقدم هذا المستوى، ويمكنك الانتقال للمستوى التالي.';
  } catch (error) {
    const detail = String(error?.message || '').trim();
    const message = `تعذر حفظ تقدم هذا المستوى الآن${detail ? `: ${detail}` : '.'}`;
    if (isFinalLevel) $('#finalSaveStatus').textContent = message;
    else if (!$('#levelCompletePanel').hidden && levelKey(state.game.level) === completedGame.levelId) $('#completeSummary').textContent = message;
  }
}

function saveCompletedLevel(run, completedGame, isFinalLevel, totals) {
  const task = () => persistCompletedLevel(run, completedGame, isFinalLevel, totals);
  run.saveQueue = run.saveQueue.then(task, task);
  return run.saveQueue;
}

function completeLevel() {
  const levels = activeLevels();
  const run = state.lessonRun;
  const currentLevelKey = levelKey(state.game.level);
  const currentIndex = levels.findIndex((level) => levelKey(level) === currentLevelKey);
  const completedGame = completedGameSnapshot();
  run.completedLevels.set(currentLevelKey, completedGame);
  saveLessonRun(run);
  const totals = lessonTotals(run);
  const unfinished = levels.filter((level) => !run.completedLevels.has(levelKey(level)));
  const isFinalLevel = unfinished.length === 0;
  if (isFinalLevel) {
    renderFinalResult();
  } else {
    const laterUnfinished = levels.slice(currentIndex + 1).find((level) => !run.completedLevels.has(levelKey(level)));
    state.game.nextLevel = laterUnfinished || unfinished[0];
    $('#nextLevelButton').hidden = false;
    $('#levelCompleteTitle').textContent = `أحسنت! أكملت ${state.game.level.level_name || 'المستوى'}`;
    $('#completeSummary').textContent = 'يمكنك الانتقال إلى المستوى التالي.';
    $('#levelCompletePanel').hidden = false;
    $('#gameMessage').textContent = 'اكتملت جميع الأزواج بنجاح.';
  }
  saveCompletedLevel(run, completedGame, isFinalLevel, totals);
}

function beginNewRound() {
  const confirmed = window.confirm('هل تريد بدء جولة جديدة؟ سيُصفّر تقدم هذه الجولة، وستبقى نتائجك السابقة محفوظة لدى المعلم.');
  if (!confirmed) return;
  resetLessonRun(state.selectedLessonId, true);
  state.game.roundToken += 1;
  state.game.level = null;
  state.game.nextLevel = null;
  renderReady();
}

function compareCards(roundToken) {
  const first = state.game.firstCard;
  const second = state.game.secondCard;
  state.game.moves += 1;
  if (isGroupMode()) {
    const current = teamStat(state.group.activeTeamIndex);
    if (current) current.moves += 1;
  }
  updateGameHud();

  if (first.pairId === second.pairId) {
    window.setTimeout(() => {
      if (roundToken !== state.game.roundToken) return;
      first.matched = true;
      second.matched = true;
      state.game.matchedPairs += 1;
      if (isGroupMode()) {
        const current = teamStat(state.group.activeTeamIndex);
        if (current) current.matched_pairs += 1;
        state.game.pendingMatchOwnerTeamIndex = state.group.activeTeamIndex;
        state.game.rejectMatchedPairAfterQuestion = false;
      }
      setCardVisual(first, true, true);
      setCardVisual(second, true, true);
      updateGameHud('تطابق رائع! أجب عن سؤال الزوج.');
      openQuestionForMatch(first);
    }, 420);
    return;
  }

  window.setTimeout(() => {
    if (roundToken !== state.game.roundToken) return;
    first.flipped = false;
    second.flipped = false;
    setCardVisual(first, false);
    setCardVisual(second, false);
    resetTurn();
    if (isGroupMode()) advanceTeam();
    updateGameHud(isGroupMode() ? `غير متطابقتين؛ الدور الآن: ${activeTeam()?.team_name || ''}.` : 'غير متطابقتين، حاول تذكّر موقعيهما.');
  }, 950);
}

function revealCard(uid) {
  if (state.game.locked) return;
  const card = state.game.deck.find((item) => item.uid === uid);
  if (!card || card.matched || card.flipped) return;
  card.flipped = true;
  setCardVisual(card, true);

  if (!state.game.firstCard) {
    state.game.firstCard = card;
    $('#gameMessage').textContent = 'اختر بطاقة ثانية.';
    return;
  }
  state.game.secondCard = card;
  state.game.locked = true;
  compareCards(state.game.roundToken);
}

async function startLevel(level) {
  try {
    const levelMessage = $('#levelMessage');
    if (levelMessage) levelMessage.textContent = 'جارٍ تجهيز صور البطاقات…';
    state.game.roundToken += 1;
    const token = state.game.roundToken;
    state.game.level = level;
    const pool = activeQuestionPool();
    const strict = questionExhaustionPolicy(level) === 'strict';
    const hasEligibleQuestion = pool.some((question) => {
      const difficulty = Number(question.difficulty || 1);
      return !strict || (difficulty >= Number(level.min_difficulty || 1) && difficulty <= Number(level.max_difficulty || 4));
    });
    if (!hasEligibleQuestion) {
      if (levelMessage) levelMessage.textContent = 'لا توجد أسئلة مناسبة لهذا المستوى. راجع بنك الأسئلة أو إعداد نطاق الصعوبة.';
      state.game.level = null;
      return;
    }
    state.game.deck = state.challengeMode ? await buildValidatedDeck(level) : buildDeck(level);
    if (token !== state.game.roundToken) return;
    state.game.firstCard = null;
    state.game.secondCard = null;
    state.game.locked = false;
    state.game.matchedPairs = 0;
    state.game.moves = 0;
    state.game.nextLevel = null;
    state.game.currentQuestion = null;
    state.game.selectedOption = '';
    state.game.correctAnswers = 0;
    state.game.wrongAnswers = 0;
    state.game.score = 0;
    state.group.activeTeamIndex = 0;
    state.group.questionTeamIndex = 0;
    state.group.questionAttempt = 1;
    state.group.awaitingSteal = false;
    state.game.advanceAfterQuestion = false;
    state.game.rejectMatchedPairAfterQuestion = false;
    state.game.pendingMatchOwnerTeamIndex = -1;
    state.game.teamStats = isGroupMode() ? state.group.teams.map((team) => ({
      ...team, matched_pairs: 0, correct_answers: 0, wrong_answers: 0, score: 0, moves: 0
    })) : [];
    state.game.answerLog = [];
    state.game.levelStartedAt = Date.now();
    stopQuestionTimer();
    if ($('#questionDialog').open) $('#questionDialog').close();
    ensureLessonRunStarted();
    $('#gameLessonName').textContent = state.challengeMode ? (state.selectedChallenge?.challenge_name || 'التحدي') : (currentLesson()?.lesson_name || 'الدرس');
    $('#gameLevelName').textContent = level.level_name || 'المستوى';
    $('#sideLessonTitle').textContent = level.level_name || 'المستوى';
    $('#levelCompletePanel').hidden = true;
    renderBoard();
    updateGameHud(isGroupMode() ? `يبدأ الفريق: ${activeTeam()?.team_name || ''}. اكشف بطاقتين.` : 'اكشف بطاقتين للبحث عن صورة متطابقة.');
    if ($('#levelMessage')) $('#levelMessage').textContent = '';
    showView('gameView');
  } catch (error) {
    $('#levelMessage').textContent = error.message || 'تعذر بدء هذا المستوى.';
  }
}

$('#studentForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#formMessage').textContent = '';
  const values = Object.fromEntries(new FormData(event.currentTarget).entries());
  values.student_name = String(values.student_name || '').trim();
  values.class_name = String(values.class_name || '').trim();
  values.school_name = String(values.school_name || '').trim();
  if (values.student_name.length < 2) {
    $('#formMessage').textContent = 'اكتب اسم الطالب بصورة صحيحة.';
    return;
  }
  if (!values.class_name || !values.school_name) {
    $('#formMessage').textContent = 'أكمل بيانات الفصل والمدرسة.';
    return;
  }
  state.player = values;
  resetLessonRun(state.selectedLessonId);
  try {
    localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(values));
  } catch (_) {}

  const submitButton = $('#continueFormButton');
  submitButton.disabled = true;
  submitButton.textContent = 'جارٍ تجهيز الدروس…';
  try {
    await continueAfterLogin();
  } catch (error) {
    $('#formMessage').textContent = error.message || 'تعذر تجهيز الدروس. حاول مجددًا.';
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'متابعة';
  }
});

document.querySelectorAll('input[name="game_mode"]').forEach((input) => input.addEventListener('change', () => {
  const group = document.querySelector('input[name="game_mode"]:checked')?.value === 'class';
  updatePlayerModeLabels(group);
}));

document.querySelectorAll('input[name="team_count"]').forEach((input) => input.addEventListener('change', () => {
  const existing = [...$('#teamNameFields').querySelectorAll('input[type="text"]')].map((field) => field.value.trim());
  state.group.teams = existing.map((teamName, index) => ({ team_id: `TEAM_${index + 1}`, team_name: teamName || `الفريق ${index + 1}` }));
  renderTeamNameFields(Number(input.value));
}));

$('#groupSetupForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const count = Number(document.querySelector('input[name="team_count"]:checked')?.value || 2);
  const names = Array.from({ length: count }, (_, index) => String(event.currentTarget.elements[`team_name_${index + 1}`]?.value || '').trim());
  if (names.some((name) => name.length < 2)) {
    $('#groupSetupMessage').textContent = 'اكتب اسمًا واضحًا لكل فريق.';
    return;
  }
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
    $('#groupSetupMessage').textContent = 'اجعل اسم كل فريق مختلفًا.';
    return;
  }
  state.group.teams = names.map((teamName, index) => ({ team_id: `TEAM_${index + 1}`, team_name: teamName }));
  state.group.stealEnabled = $('#questionStealEnabled').checked;
  restoreLessonRun(state.selectedLessonId);
  renderReady();
});

$('#backButton').addEventListener('click', () => showView('loginView'));
$('#backFromLessonsButton').addEventListener('click', () => showView('loginView'));
$('#changeLessonButton').addEventListener('click', () => { if (state.challengeMode) leaveChallengeToContentPicker(); else renderLessonPicker(); });
$('#editTeamsButton').addEventListener('click', renderGroupSetup);
document.querySelectorAll('[data-open-feedback]').forEach((button) => button.addEventListener('click', () => {
  $('#feedbackForm').reset();
  $('#feedbackStatus').textContent = '';
  $('#feedbackStatus').classList.remove('is-success');
  $('#feedbackDialog').showModal();
  window.setTimeout(() => $('#feedbackType').focus(), 0);
}));
const closeFeedbackDialog = () => {
  if ($('#feedbackDialog').open) $('#feedbackDialog').close();
};
$('#closeFeedbackButton').addEventListener('click', closeFeedbackDialog);
$('#cancelFeedbackButton').addEventListener('click', closeFeedbackDialog);
$('#feedbackDialog').addEventListener('click', (event) => {
  if (event.target === $('#feedbackDialog')) closeFeedbackDialog();
});
$('#feedbackForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const noteText = String($('#feedbackText').value || '').trim();
  const status = $('#feedbackStatus');
  status.classList.remove('is-success');
  if (noteText.length < 3) {
    status.textContent = 'اكتب الرسالة بصورة أوضح قبل الإرسال.';
    $('#feedbackText').focus();
    return;
  }

  const sendButton = $('#sendFeedbackButton');
  sendButton.disabled = true;
  sendButton.textContent = 'جارٍ الإرسال…';
  status.textContent = '';
  try {
    await apiPost('save_note', {
      session_id: state.lessonRun.sessionId || '',
      student_name: state.player?.student_name || '',
      class_name: state.player?.class_name || '',
      lesson_id: state.selectedLessonId || DEFAULT_LESSON_ID,
      note_type: $('#feedbackType').value,
      note_text: noteText
    });
    status.textContent = 'تم إرسال رسالتك للمعلم بنجاح.';
    status.classList.add('is-success');
    $('#feedbackText').value = '';
    window.setTimeout(closeFeedbackDialog, 900);
  } catch (error) {
    status.textContent = error.message || 'تعذر إرسال الرسالة. تحقق من الإنترنت وحاول مرة أخرى.';
  } finally {
    sendButton.disabled = false;
    sendButton.textContent = 'إرسال للمعلم';
  }
});
$('#backFromGroupButton').addEventListener('click', () => {
  if (state.challengeMode) renderChallengePicker();
  else if (!DIRECT_LESSON_ID && (getActiveLessons().length > 1 || challengeSectionVisible())) renderLessonPicker();
  else showView('loginView');
});
$('#lessonLeaderboardPrev')?.addEventListener('click', () => showLessonLeaderboardAt(state.lessonLeaderboardIndex - 1));
$('#lessonLeaderboardNext')?.addEventListener('click', () => showLessonLeaderboardAt(state.lessonLeaderboardIndex + 1));
$('#lessonLeaderboardDots')?.addEventListener('click', (event) => {
  const dot = event.target.closest('[data-lesson-board-index]');
  if (dot) showLessonLeaderboardAt(Number(dot.dataset.lessonBoardIndex || 0));
});
$('#challengeLeaderboardPrev')?.addEventListener('click', () => showChallengeLeaderboardAt(state.challengeLeaderboardIndex - 1));
$('#challengeLeaderboardNext')?.addEventListener('click', () => showChallengeLeaderboardAt(state.challengeLeaderboardIndex + 1));
$('#challengeLeaderboardDots')?.addEventListener('click', (event) => {
  const dot = event.target.closest('[data-challenge-board-index]');
  if (dot) showChallengeLeaderboardAt(Number(dot.dataset.challengeBoardIndex || 0));
});

$('#lessonGrid').addEventListener('click', (event) => {
  const challengeEntry = event.target.closest('[data-open-challenges]');
  if (challengeEntry) {
    if (challengeEntry.dataset.challengeSectionLocked === '1') {
      $('#lessonAccessTitle').textContent = 'التحدي';
      $('#lessonAccessMessage').textContent = 'لا توجد تحديات مفتوحة حاليًا.';
      $('#lessonCodeFields').hidden = true;
      $('#lessonCodeSubmit').hidden = true;
      $('#lessonAccessDialog').dataset.accessKind = 'challenge-section';
      $('#lessonAccessDialog').showModal();
      return;
    }
    renderChallengePicker();
    return;
  }
  const button = event.target.closest('[data-lesson-id]');
  if (button) selectLesson(button.dataset.lessonId);
});
$('#challengeGrid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-challenge-id]');
  if (button) selectChallenge(button.dataset.challengeId);
});
$('#backFromChallengesButton').addEventListener('click', renderLessonPicker);
$('#closeLessonAccessButton').addEventListener('click', () => $('#lessonAccessDialog').close());
$('#lessonCodeSubmit').addEventListener('click', async () => {
  const dialog = $('#lessonAccessDialog');
  const accessKind = String(dialog.dataset.accessKind || 'lesson');
  const lessonId = String(dialog.dataset.lessonId || '');
  const challengeId = String(dialog.dataset.challengeId || '');
  const code = $('#lessonCodeInput').value.trim();
  if (!code) {
    $('#lessonCodeStatus').textContent = 'أدخل الكود أولًا.';
    return;
  }
  const button = $('#lessonCodeSubmit');
  button.disabled = true;
  $('#lessonCodeStatus').textContent = 'جارٍ التحقق…';
  try {
    const result = accessKind === 'challenge'
      ? await verifyChallengeAccessCode(challengeId, code)
      : await verifyLessonAccessCode(lessonId, code);
    if (!result.valid) {
      $('#lessonCodeStatus').textContent = result.message || 'الكود غير صحيح.';
      return;
    }
    dialog.close();
    if (accessKind === 'challenge') {
      state.verifiedChallengeCodes.set(challengeId, code);
      await selectChallenge(challengeId, code);
    } else {
      state.verifiedLessonCodes.add(lessonId);
      await selectLesson(lessonId);
    }
  } catch (error) {
    $('#lessonCodeStatus').textContent = error.message || 'تعذر التحقق من الكود.';
  } finally {
    button.disabled = false;
  }
});
$('#lessonCodeInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    $('#lessonCodeSubmit').click();
  }
});
$('#continuePreviousRoundButton').addEventListener('click',()=>{const x=state.pendingResume;if(!x)return;const b=$('#continuePreviousRoundButton');b.disabled=true;b.textContent='جارٍ المتابعة…';window.requestAnimationFrame(()=>{try{applyServerResume(x);state.pendingResume=null;$('#resumeRoundDialog').close();renderReady();}catch(error){console.error('Resume round failed:',error);$('#resumeRoundText').textContent='تعذر استعادة الجولة السابقة. حاول مرة أخرى أو ابدأ جولة جديدة.';}finally{b.disabled=false;b.textContent='متابعة الجولة';}});});
$('#startFreshRoundButton').addEventListener('click',async()=>{const x=state.pendingResume,b=$('#startFreshRoundButton');b.disabled=true;try{if(x?.session_id&&x?.result_id)await apiPost('abandon_lesson_run',{session_id:x.session_id,result_id:x.result_id});state.pendingResume=null;resetLessonRun(state.selectedLessonId,true);$('#resumeRoundDialog').close();renderReady();}catch(error){$('#resumeRoundText').textContent=error.message||'تعذر بدء جولة جديدة. حاول مرة أخرى.';}finally{b.disabled=false;}});
$('#levelsGrid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-level-id]');
  if (!button) return;
  const levels = (state.content.levels || []).filter((level) => isActive(level.active));
  const levelIndex = levels.findIndex((item, index) => levelKey(item, index) === button.dataset.levelId);
  const level = levels[levelIndex];
  if (!level) return;
  if (button.dataset.locked === 'true' || isLevelLocked(level, levelIndex, levels)) {
    $('#levelMessage').textContent = 'أكمل المستوى السابق أولًا لفتح هذا المستوى.';
    return;
  }
  startLevel(level);
});
$('#themeChoices').addEventListener('click', (event) => {
  const button = event.target.closest('[data-theme-id]');
  if (button) applyAppearance(button.dataset.themeId, state.appearance.displayModeId, 'theme');
});
$('#displayModeChoices').addEventListener('click', (event) => {
  const button = event.target.closest('[data-display-mode-id]');
  if (button) applyAppearance(state.appearance.themeId, button.dataset.displayModeId, 'mode');
});
$('#memoryGrid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-card-uid]');
  if (button) revealCard(button.dataset.cardUid);
});
$('#questionOptions').addEventListener('click', (event) => {
  const button = event.target.closest('[data-option]');
  if (button) selectQuestionOption(button.dataset.option, button.dataset.sourceOption);
});
$('#submitAnswerButton').addEventListener('click', () => {
  if ($('#questionFeedback').hidden) submitQuestionAnswer(false);
  else if (state.group.awaitingSteal) beginStealAttempt();
  else finishMatchedPair();
});
$('#questionDialog').addEventListener('cancel', (event) => event.preventDefault());
$('#reviewFinalErrorsButton').addEventListener('click', renderFinalErrors);
$('#closeFinalErrorsButton').addEventListener('click', () => $('#finalErrorsDialog').close());
$('#restartLessonButton').addEventListener('click', beginNewRound);
$('#newRoundButton').addEventListener('click', beginNewRound);
$('#finalBackToLevelsButton').addEventListener('click', renderReady);
$('#restartLevelButton').addEventListener('click', () => {
  if (state.game.level) startLevel(state.game.level);
});
$('#playAgainButton').addEventListener('click', () => {
  if (state.game.level) startLevel(state.game.level);
});
$('#nextLevelButton').addEventListener('click', () => {
  if (state.game.nextLevel) startLevel(state.game.nextLevel);
});
$('#backToLevelsButton').addEventListener('click', () => {
  state.game.roundToken += 1;
  renderReady();
});
$('#retryButton').addEventListener('click', () => {
  if (state.pendingChallengeId) selectChallenge(state.pendingChallengeId);
  else if (state.pendingLessonId) selectLesson(state.pendingLessonId);
  else startApplication();
});
window.addEventListener('resize', () => window.requestAnimationFrame(fitBoardToViewport));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => window.requestAnimationFrame(fitBoardToViewport));
}

const restoredPlayer = restorePlayer();
document.querySelector('input[name="game_mode"]:checked')?.dispatchEvent(new Event('change'));
let storedViewId = '';
try { storedViewId = sessionStorage.getItem(VIEW_STORAGE_KEY) || ''; } catch (_) {}
const resumableViews = new Set(['readyView', 'gameView', 'resultView']);
const resumeLessonId = restoredPlayer && resumableViews.has(storedViewId) ? resumableLessonId() : '';

async function startApplication() {
  const canResume = resumeLessonId && (!DIRECT_LESSON_ID || DIRECT_LESSON_ID === resumeLessonId);
  if (canResume) state.selectedLessonId = resumeLessonId;

  state.pendingLessonId = '';
  state.pendingChallengeId = '';
  setContentLoading();

  if (!canResume) {
    showView('loginView');
    applyGameModeAvailability();
    beginInitialLoad().catch((error) => {
      setContentError(error.message || 'تعذر تحميل الدروس. تحقق من الإنترنت ثم حاول مجددًا.');
    });
    return;
  }

  $('#loadingMessage').textContent = 'جارٍ استعادة تقدمك…';
  $('#retryButton').hidden = true;
  showView('loadingView');

  const revealLoadedApplication = async () => {
    if (canResume) {
      await selectLesson(resumeLessonId);
      if (isGroupMode()) {
        restoreLessonRun(resumeLessonId);
        renderReady();
      }
    } else {
      showView('loginView');
    }
  };

  const cached = readCachedContent(state.selectedLessonId);
  if (cached) {
    applyContent(cached, state.selectedLessonId, true);
    await revealLoadedApplication();
    beginInitialLoad().catch(() => {});
    return;
  }

  try {
    await beginInitialLoad();
    await revealLoadedApplication();
  } catch (error) {
    $('#loadingMessage').textContent = error.message || 'تعذر تجهيز الدرس. تحقق من الإنترنت.';
    $('#retryButton').hidden = false;
  }
}

startApplication();

let bestFiveResizeRaf = 0;
window.addEventListener('resize', () => {
  if (bestFiveResizeRaf) return;
  bestFiveResizeRaf = window.requestAnimationFrame(() => {
    bestFiveResizeRaf = 0;
    document.querySelectorAll('.lesson-best5-names').forEach((target) => refreshLessonBestFiveMotion(target));
  });
});
