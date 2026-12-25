// ============================================================================
// Local + Cloud-Ready Unified State Manager
// All curricula, progress, SM-2 schedules, and illusions live in ONE portable
// JSON state object that syncs seamlessly with Google Drive or backup files.
// ============================================================================

const STORAGE_KEY = "mutqin_platform_state_v1";
const SETTINGS_KEY = "mutqin_platform_settings_v1";

const DEFAULT_STATE = () => ({
  version: "1.0",
  updatedAt: Date.now(),
  activeCurriculumId: null,
  curricula: [], // array of validated Mutqin Schema v1.0 curricula
  progress: {}   // curriculumId -> { clusters, srs, streak, totalAnswered, totalCorrect, illusions, strictMode }
});

const DEFAULT_SETTINGS = () => ({
  geminiApiKey: "",
  geminiModel: "gemini-3.5-flash-lite",
  // Public Google OAuth Web Client ID (safe in frontend; restricted by origins + test users)
  googleClientId: "412239917874-rmqkt0e4avh4ipbk1783df26oh9416p5.apps.googleusercontent.com",
  darkMode: false
});

let state = DEFAULT_STATE();
let settings = DEFAULT_SETTINGS();
let onStateChangeListeners = [];

export function subscribeStateChange(fn) {
  onStateChangeListeners.push(fn);
}

function notifyChange(skipCloud = false) {
  state.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  onStateChangeListeners.forEach((fn) => fn(state, { skipCloud }));
}

export function loadLocalStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = { ...DEFAULT_STATE(), ...parsed };
    }
  } catch (e) {
    state = DEFAULT_STATE();
  }

  try {
    const rawSettings = localStorage.getItem(SETTINGS_KEY);
    if (rawSettings) {
      settings = { ...DEFAULT_SETTINGS(), ...JSON.parse(rawSettings) };
    }
  } catch (e) {
    settings = DEFAULT_SETTINGS();
  }
}

export function getState() {
  return state;
}

export function getSettings() {
  return settings;
}

export function updateSettings(patch) {
  settings = { ...settings, ...patch };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function saveState(skipCloud = false) {
  notifyChange(skipCloud);
}

export function getCurricula() {
  return state.curricula;
}

export function getActiveCurriculum() {
  if (!state.curricula.length) return null;
  return state.curricula.find((c) => c.id === state.activeCurriculumId) || state.curricula[0];
}

export function setActiveCurriculum(id) {
  state.activeCurriculumId = id;
  saveState(false);
}

export function upsertCurriculum(curriculum, { setActive = true, skipCloud = false } = {}) {
  const idx = state.curricula.findIndex((c) => c.id === curriculum.id);
  if (idx >= 0) {
    state.curricula[idx] = curriculum;
  } else {
    state.curricula.push(curriculum);
  }
  if (setActive || !state.activeCurriculumId) {
    state.activeCurriculumId = curriculum.id;
  }
  saveState(skipCloud);
}

export function deleteCurriculum(id) {
  state.curricula = state.curricula.filter((c) => c.id !== id);
  delete state.progress[id];
  if (state.activeCurriculumId === id) {
    state.activeCurriculumId = state.curricula[0]?.id || null;
  }
  saveState(false);
}

export function getProgress(curriculumId = null) {
  const cid = curriculumId || getActiveCurriculum()?.id;
  if (!cid) return null;
  if (!state.progress[cid]) {
    state.progress[cid] = {
      clusters: {}, // clusterId -> { microChecks: { [conceptId]: bool }, stageA: bool, stageB: bool, stageC: bool, mastered: bool, aiScore: number }
      srs: {},      // cardId -> { reps, interval, ease, dueAt }
      streak: 0,
      totalAnswered: 0,
      totalCorrect: 0,
      illusions: [],
      strictMode: true
    };
  }
  return state.progress[cid];
}

export function getClusterProgress(clusterId, curriculumId = null) {
  const prog = getProgress(curriculumId);
  if (!prog) return null;
  if (!prog.clusters[clusterId]) {
    prog.clusters[clusterId] = {
      microChecks: {},
      stageA: false,
      stageB: false,
      stageC: false,
      mastered: false,
      aiScore: null
    };
  }
  return prog.clusters[clusterId];
}

export function resetActiveProgress() {
  const active = getActiveCurriculum();
  if (!active) return;
  delete state.progress[active.id];
  saveState(false);
}

// Merge remote cloud state (Google Drive or imported backup) cleanly
export function mergeCloudState(remote) {
  if (!remote || typeof remote !== "object" || !Array.isArray(remote.curricula)) {
    throw new Error("ملف النسخة الاحتياطية غير صالح.");
  }

  // Merge curricula by id (remote wins if newer)
  const localNewer = (state.updatedAt || 0) > (remote.updatedAt || 0);
  const map = new Map();
  state.curricula.forEach((c) => map.set(c.id, c));
  remote.curricula.forEach((c) => {
    if (!map.has(c.id) || !localNewer) map.set(c.id, c);
  });
  state.curricula = Array.from(map.values());

  // Merge progress per curriculum
  if (remote.progress && typeof remote.progress === "object") {
    Object.entries(remote.progress).forEach(([cid, rProg]) => {
      if (!state.progress[cid] || !localNewer) {
        state.progress[cid] = rProg;
      }
    });
  }

  if (!state.activeCurriculumId && remote.activeCurriculumId) {
    state.activeCurriculumId = remote.activeCurriculumId;
  }
  saveState(true); // save locally without triggering immediate sync loop
}

export function exportFullBackupJson() {
  return JSON.stringify(state, null, 2);
}
