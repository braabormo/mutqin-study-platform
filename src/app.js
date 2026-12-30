// ============================================================================
// مُتقِن — Main Platform Controller (Vite ES Module)
// Clean editorial UI — zero emojis, bundled KaTeX, crisp SVG icons.
// ============================================================================

import katex from "katex";
import { icon, hydrateStaticIcons } from "./lib/icons.js";
import { MASTER_AI_PROMPT, validateCurriculum } from "./lib/schema.js";
import {
  loadLocalStore,
  getState,
  getSettings,
  updateSettings,
  saveState,
  getCurricula,
  getActiveCurriculum,
  setActiveCurriculum,
  upsertCurriculum,
  deleteCurriculum,
  getProgress,
  getClusterProgress,
  resetActiveProgress,
  mergeCloudState,
  exportFullBackupJson,
  subscribeStateChange
} from "./lib/storage.js";
import {
  setDriveStatusListener,
  isDriveConnected,
  restoreDriveSession,
  signInGoogleDrive,
  signOutGoogleDrive,
  pullFromGoogleDrive,
  pushToGoogleDrive
} from "./lib/driveSync.js";
import { gradeActiveRecallWithAI } from "./lib/aiGrader.js";
import { downloadSpacedRepetitionIcs, downloadAnkiTsv } from "./lib/calendarExport.js";
import { mountWidget } from "./lib/widgets.js";

// UI State
let blurTermsMode = false;
let currentStudy = {
  clusterId: null,
  stage: 1,
  quizQueue: [],
  quizIndex: 0,
  selectedOption: null,
  selectedConfidence: null,
  quizFeedback: null,
  aiGrading: false,
  aiResult: null,
  recallDraft: "",
  recallAnswers: {}
};

let srsState = { dueOnly: true, queue: [], index: 0, revealed: false };
let interleaveState = {
  active: false,
  questions: [],
  index: 0,
  selectedOption: null,
  selectedConfidence: null,
  answered: false,
  results: []
};
let driveSyncDebounce = null;

// ============================================================================
// HELPERS
// ============================================================================
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function hasArabic(str) {
  return /[\u0600-\u06FF]/.test(String(str ?? ""));
}

function renderTex(latex, displayMode = false) {
  try {
    return katex.renderToString(latex, { displayMode, throwOnError: false, strict: false });
  } catch {
    return `<code dir="ltr">${escapeHtml(latex)}</code>`;
  }
}

function isolateLtrInRtlText(text) {
  if (!text) return "";
  // Process every contiguous non-Arabic span between Arabic words / Arabic punctuation
  return text.replace(/[^\u0600-\u06FF،؛؟«»]+/g, (chunk) => {
    let lead = "";
    let trail = "";
    let core = chunk;

    // Strip leading whitespace and sentence punctuation (keep leading sign/currency/bar if part of expression)
    const leadMatch = core.match(/^[\s:;,!.—–]+/);
    if (leadMatch) {
      lead += leadMatch[0];
      core = core.slice(leadMatch[0].length);
    }
    // Strip leading hyphen/dash only if followed by whitespace (not a negative number or −log)
    const leadDash = core.match(/^[-−](?=\s)/);
    if (leadDash) {
      lead += leadDash[0];
      core = core.slice(leadDash[0].length);
      const ws = core.match(/^\s+/);
      if (ws) { lead += ws[0]; core = core.slice(ws[0].length); }
    }

    // Strip trailing whitespace and sentence punctuation
    const trailMatch = core.match(/[\s:;,!.—–\-]+$/);
    if (trailMatch) {
      trail = trailMatch[0] + trail;
      core = core.slice(0, core.length - trailMatch[0].length);
    }

    // Balance parentheses () and brackets [] so Arabic-side parens stay outside the LTR span
    let changed = true;
    while (changed && core.length) {
      changed = false;
      if (core.startsWith(")") || core.startsWith("]")) {
        lead += core[0];
        core = core.slice(1);
        const ws = core.match(/^\s+/);
        if (ws) { lead += ws[0]; core = core.slice(ws[0].length); }
        changed = true;
      }
      if (core.endsWith("(") || core.endsWith("[")) {
        trail = core[core.length - 1] + trail;
        core = core.slice(0, -1);
        const ws = core.match(/\s+$/);
        if (ws) { trail = ws[0] + trail; core = core.slice(0, -ws[0].length); }
        changed = true;
      }
      const openP = (core.match(/\(/g) || []).length;
      const closeP = (core.match(/\)/g) || []).length;
      if (closeP > openP && core.endsWith(")")) {
        trail = ")" + trail;
        core = core.slice(0, -1);
        const ws = core.match(/[\s:;,!.]+$/);
        if (ws) { trail = ws[0] + trail; core = core.slice(0, -ws[0].length); }
        changed = true;
      } else if (openP > closeP && core.startsWith("(")) {
        lead += "(";
        core = core.slice(1);
        const ws = core.match(/^\s+/);
        if (ws) { lead += ws[0]; core = core.slice(ws[0].length); }
        changed = true;
      }
      const openB = (core.match(/\[/g) || []).length;
      const closeB = (core.match(/\]/g) || []).length;
      if (closeB > openB && core.endsWith("]")) {
        trail = "]" + trail;
        core = core.slice(0, -1);
        changed = true;
      } else if (openB > closeB && core.startsWith("[")) {
        lead += "[";
        core = core.slice(1);
        changed = true;
      }
    }

    const needsIsolation =
      /[A-Za-zα-ωΑ-Ωŷθλσ∂∇∑√∈ℝ≤≥≠≈×÷−±²³ᵀ₀-₉]/.test(core) ||
      /(?:^|[\s(\[])[+\-−]\d/.test(core) ||
      /\$\d/.test(core) ||
      /\d\s*[=<>/*^×÷+−-]\s*\d/.test(core);

    if (!core || !needsIsolation) return escapeHtml(chunk);
    return `${escapeHtml(lead)}<span class="bidi-ltr" dir="ltr">${escapeHtml(core)}</span>${escapeHtml(trail)}`;
  });
}

function formatPlainSegment(seg, isLtr) {
  if (!seg) return "";
  // Support lightweight **bold** formatting inside prose
  const parts = seg.split(/(\*\*[^*\n]+\*\*)/g);
  return parts
    .map((p) => {
      if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
        const inner = p.slice(2, -2);
        return `<strong>${isLtr ? escapeHtml(inner) : isolateLtrInRtlText(inner)}</strong>`;
      }
      return isLtr ? escapeHtml(p) : isolateLtrInRtlText(p);
    })
    .join("");
}

function renderRichText(str, { isLtr = false } = {}) {
  const input = String(str ?? "");
  if (!input) return "";

  const out = [];
  let i = 0;
  let plainBuf = "";

  const flushPlain = () => {
    if (plainBuf) {
      out.push(formatPlainSegment(plainBuf, isLtr));
      plainBuf = "";
    }
  };

  while (i < input.length) {
    // 1. Escaped dollar \$ -> literal $
    if (input[i] === "\\" && input[i + 1] === "$") {
      plainBuf += "$";
      i += 2;
      continue;
    }

    // 2. Display math: $$...$$
    if (input[i] === "$" && input[i + 1] === "$") {
      const end = input.indexOf("$$", i + 2);
      if (end !== -1 && end > i + 2) {
        const latex = input.slice(i + 2, end).trim();
        if (latex && !hasArabic(latex)) {
          flushPlain();
          out.push(`<div class="math-display" dir="ltr">${renderTex(latex, true)}</div>`);
          i = end + 2;
          continue;
        }
      }
    }

    // 3. Display math: \[...\]
    if (input[i] === "\\" && input[i + 1] === "[") {
      const end = input.indexOf("\\]", i + 2);
      if (end !== -1 && end > i + 2) {
        const latex = input.slice(i + 2, end).trim();
        if (latex && !hasArabic(latex)) {
          flushPlain();
          out.push(`<div class="math-display" dir="ltr">${renderTex(latex, true)}</div>`);
          i = end + 2;
          continue;
        }
      }
    }

    // 4. Inline math: \(...\)
    if (input[i] === "\\" && input[i + 1] === "(") {
      const end = input.indexOf("\\)", i + 2);
      if (end !== -1 && end > i + 2) {
        const latex = input.slice(i + 2, end).trim();
        if (latex && !hasArabic(latex)) {
          flushPlain();
          out.push(`<span class="math-inline" dir="ltr">${renderTex(latex, false)}</span>`);
          i = end + 2;
          continue;
        }
      }
    }

    // 5. Inline math: $...$ (strict currency guard so $100K–$300K or [$200k, $220k] stay plain text)
    if (input[i] === "$" && input[i + 1] !== "$" && input[i + 1] && !/\s/.test(input[i + 1])) {
      let end = -1;
      for (let j = i + 1; j < input.length; j++) {
        if (input[j] === "\n") break;
        if (input[j] === "$" && input[j - 1] !== "\\") {
          end = j;
          break;
        }
      }
      if (end > i + 1) {
        const candidate = input.slice(i + 1, end);
        const charAfter = input[end + 1] || "";
        const looksLikeCurrency =
          /\d/.test(charAfter) ||
          /^\d[\d,.]*[kKmMbB]?(?:\s*[,–—-])/.test(candidate);
        if (!/\s$/.test(candidate) && !hasArabic(candidate) && !looksLikeCurrency) {
          flushPlain();
          out.push(`<span class="math-inline" dir="ltr">${renderTex(candidate, false)}</span>`);
          i = end + 1;
          continue;
        }
      }
    }

    // 6. Inline code: `...`
    if (input[i] === "`") {
      const end = input.indexOf("`", i + 1);
      if (end > i + 1 && !input.slice(i + 1, end).includes("\n")) {
        const code = input.slice(i + 1, end);
        flushPlain();
        out.push(`<code class="en-inline" dir="ltr">${escapeHtml(code)}</code>`);
        i = end + 1;
        continue;
      }
    }

    plainBuf += input[i];
    i += 1;
  }

  flushPlain();
  return out.join("");
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function closeMobileSidebar() {
  document.getElementById("sidebar")?.classList.remove("open");
  document.getElementById("sidebarBackdrop")?.classList.remove("open");
}

// ============================================================================
// BOOTSTRAP
// ============================================================================
export async function boot() {
  hydrateStaticIcons();
  loadLocalStore();
  applyTheme(getSettings().darkMode);

  if (getCurricula().length === 0) {
    try {
      const catRes = await fetch(`./curricula/catalog.json?t=${Date.now()}`, { cache: "no-store" });
      let defaultPath = "./curricula/demo-onboarding.json";
      if (catRes.ok) {
        const cat = await catRes.json();
        const def = Array.isArray(cat) ? cat.find((x) => x.default) || cat[0] : null;
        if (def?.path) defaultPath = def.path;
      }
      const res = await fetch(defaultPath);
      if (res.ok) {
        const currData = await res.json();
        const check = validateCurriculum(currData);
        if (check.valid) upsertCurriculum(check.normalized, { setActive: true, skipCloud: true });
      }
    } catch {
      // Offline or missing catalog asset — user can import JSON directly
    }
  }

  subscribeStateChange((newState, { skipCloud }) => {
    if (!skipCloud && isDriveConnected()) {
      clearTimeout(driveSyncDebounce);
      driveSyncDebounce = setTimeout(() => {
        pushToGoogleDrive(newState).catch(() => {});
      }, 1200);
    }
  });

  setDriveStatusListener((status, text) => {
    const dot = document.getElementById("driveStatusDot");
    const label = document.getElementById("driveStatusText");
    const signInBtn = document.getElementById("driveSignInBtn");
    const syncNowBtn = document.getElementById("driveSyncNowBtn");
    if (dot) dot.className = `status-dot ${status}`;
    if (label) label.textContent = text;
    if (signInBtn && syncNowBtn) {
      signInBtn.textContent = isDriveConnected() ? "فصل" : "ربط Drive";
      syncNowBtn.style.display = isDriveConnected() ? "inline-flex" : "none";
    }
  });

  bindGlobalEvents();
  renderCurriculumSelect();
  switchView("dashboard");

  // Restore Drive session across refreshes without forcing re-login
  if (restoreDriveSession()) {
    pullFromGoogleDrive()
      .then((remote) => {
        if (remote) {
          mergeCloudState(remote);
          renderCurriculumSelect();
          renderDashboard();
        }
      })
      .catch(() => {});
  }
}

function applyTheme(isDark) {
  document.body.classList.toggle("dark-mode", Boolean(isDark));
  const btn = document.getElementById("themeToggleBtn");
  if (btn) {
    btn.innerHTML = isDark
      ? `${icon("sun", 14)}<span>الوضع الورقي</span>`
      : `${icon("moon", 14)}<span>الوضع الليلي</span>`;
  }
  updateSettings({ darkMode: Boolean(isDark) });
}

// ============================================================================
// NAVIGATION & TOPBAR
// ============================================================================
function switchView(viewName) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`view-${viewName}`)?.classList.add("active");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  closeMobileSidebar();

  if (viewName === "dashboard") renderDashboard();
  if (viewName === "srs") renderSrsView();
  if (viewName === "interleave") renderInterleaveLanding();
  if (viewName === "analytics") renderAnalytics();
  if (viewName === "settings") renderSettings();
}

function renderCurriculumSelect() {
  const sel = document.getElementById("curriculumSelect");
  const list = getCurricula();
  const active = getActiveCurriculum();
  if (!list.length) {
    sel.innerHTML = `<option value="">لا يوجد منهج — استورد JSON</option>`;
    return;
  }
  sel.innerHTML = list
    .map((c) => `<option value="${escapeHtml(c.id)}" ${active && c.id === active.id ? "selected" : ""}>${escapeHtml(c.shortTitle || c.title)}</option>`)
    .join("");
}

function updateTopbar() {
  const curr = getActiveCurriculum();
  const prog = getProgress();
  const cfg = getSettings();

  const aiChip = document.getElementById("aiStatusChip");
  const aiDot = document.getElementById("aiStatusDot");
  if (cfg.geminiApiKey) {
    aiChip.textContent = cfg.geminiModel;
    aiDot.className = "status-dot online";
  } else {
    aiChip.textContent = "تقييم محلي";
    aiDot.className = "status-dot";
  }

  if (!curr) {
    document.getElementById("activeCurriculumTitle").textContent = "مُتقِن";
    document.getElementById("overallProgressBar").style.width = "0%";
    document.getElementById("overallProgressText").textContent = "0%";
    return;
  }

  document.getElementById("activeCurriculumTitle").textContent = curr.shortTitle || curr.title;
  const total = curr.clusters.length;
  const mastered = curr.clusters.filter((c) => getClusterProgress(c.id)?.mastered).length;
  const pct = total ? Math.round((mastered / total) * 100) : 0;

  document.getElementById("overallProgressBar").style.width = `${pct}%`;
  document.getElementById("overallProgressText").textContent = `${pct}% (${mastered}/${total})`;
  document.getElementById("streakCount").textContent = prog?.streak || 0;

  const illCount = (prog?.illusions || []).length;
  document.getElementById("illusionCount").textContent = illCount;
  document.getElementById("illusionMetricWrap")?.classList.toggle("has-alert", illCount > 0);

  const due = getDueFlashcards(curr).length;
  const badge = document.getElementById("srsDueBadge");
  badge.textContent = due;
  badge.style.display = due > 0 ? "inline-block" : "none";
}

// ============================================================================
// VIEW 1: DASHBOARD
// ============================================================================
function isClusterUnlocked(idx) {
  const curr = getActiveCurriculum();
  const prog = getProgress();
  if (!prog || prog.strictMode === false) return true;
  if (idx === 0) return true;
  return Boolean(getClusterProgress(curr.clusters[idx - 1].id)?.mastered);
}

function renderDashboard() {
  const curr = getActiveCurriculum();
  updateTopbar();
  const grid = document.getElementById("clustersGrid");
  const alertBox = document.getElementById("curriculumAlertBox");

  if (!curr) {
    document.getElementById("curriculumHeroHeading").textContent = "مساحة المذاكرة فارغة";
    document.getElementById("curriculumHeroDesc").textContent = "استورد ملف منهج بصيغة Mutqin JSON لبدء الدراسة النشطة.";
    alertBox.style.display = "none";
    grid.innerHTML = "";
    return;
  }

  const prog = getProgress();
  document.getElementById("curriculumHeroHeading").textContent = curr.title;
  document.getElementById("curriculumHeroDesc").textContent = curr.description || "";
  document.getElementById("strictModeToggle").checked = prog.strictMode !== false;

  if (curr.alertNote) {
    alertBox.style.display = "block";
    alertBox.innerHTML = `<strong>ملاحظة منهجية:</strong> ${renderRichText(curr.alertNote)}`;
  } else {
    alertBox.style.display = "none";
  }

  grid.innerHTML = curr.clusters
    .map((cl, idx) => {
      const cp = getClusterProgress(cl.id);
      const unlocked = isClusterUnlocked(idx);
      const statusChip = cp.mastered
        ? `<span class="chip chip-ok">${icon("check", 12)} مُتقَنة</span>`
        : unlocked
        ? `<span class="chip chip-accent">متاحة</span>`
        : `<span class="chip">${icon("lock", 12)} مغلقة</span>`;

      return `
        <article class="cluster-card ${cp.mastered ? "mastered" : ""} ${!unlocked ? "locked" : ""}">
          <div class="cluster-card-top">
            <span class="cluster-index">CLUSTER ${pad2(cl.number)}</span>
            ${statusChip}
          </div>
          <h3 class="cluster-title">${escapeHtml(cl.title)}</h3>
          ${cl.enTitle ? `<div class="cluster-en">${escapeHtml(cl.enTitle)}</div>` : ""}
          <div class="cluster-stages">
            <div class="stage-pill ${cp.stageA ? "done" : ""}">${cp.stageA ? icon("check", 12) : "A"} فهم</div>
            <div class="stage-pill ${cp.stageB ? "done" : ""}">${cp.stageB ? icon("check", 12) : "B"} استرجاع</div>
            <div class="stage-pill ${cp.stageC ? "done" : ""}">${cp.stageC ? icon("check", 12) : "C"} اختبار</div>
          </div>
          <div class="cluster-card-foot">
            <span class="cluster-meta-line">${cl.concepts.length} مفاهيم · ~${cl.estimatedMinutes || 15} د</span>
            <button class="btn ${cp.mastered ? "btn-secondary" : "btn-primary"} btn-sm" data-start-cluster="${escapeHtml(cl.id)}" ${!unlocked ? "disabled" : ""}>
              <span>${!unlocked ? `أكمل ${pad2(idx)} أولاً` : cp.mastered ? "مراجعة" : "بدء المجموعة"}</span>
              ${unlocked ? icon("arrow-left", 14) : ""}
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("button[data-start-cluster]").forEach((btn) => {
    btn.addEventListener("click", () => startCluster(btn.dataset.startCluster));
  });
}

// ============================================================================
// VIEW 2: STUDY ENGINE (STAGES A -> B -> C)
// ============================================================================
function startCluster(clusterId) {
  const curr = getActiveCurriculum();
  const cl = curr?.clusters.find((c) => c.id === clusterId);
  if (!cl) return;

  const cp = getClusterProgress(clusterId);
  let initialStage = 1;
  if (cp.stageA && !cp.stageB) initialStage = 2;
  else if (cp.stageA && cp.stageB && !cp.stageC) initialStage = 3;

  blurTermsMode = false;
  currentStudy = {
    clusterId,
    stage: initialStage,
    quizQueue: [...(cl.quiz || [])],
    quizIndex: 0,
    selectedOption: null,
    selectedConfidence: null,
    quizFeedback: null,
    aiGrading: false,
    aiResult: null,
    recallDraft: "",
    recallAnswers: {}
  };

  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById("view-study").classList.add("active");
  renderStudyStage();
}

function updateStepper() {
  const cp = getClusterProgress(currentStudy.clusterId);
  document.querySelectorAll("#stageStepper .step").forEach((el) => {
    const s = Number(el.dataset.step);
    el.classList.remove("active", "done");
    if (s === currentStudy.stage) el.classList.add("active");
    if ((s === 1 && cp.stageA) || (s === 2 && cp.stageB) || (s === 3 && cp.stageC)) {
      if (s !== currentStudy.stage) el.classList.add("done");
    }
  });
}

function renderStudyStage() {
  updateStepper();
  const curr = getActiveCurriculum();
  const cl = curr.clusters.find((c) => c.id === currentStudy.clusterId);
  const container = document.getElementById("studyStageContainer");

  if (currentStudy.stage === 1) renderStageA(cl, container);
  else if (currentStudy.stage === 2) renderStageB(cl, container);
  else if (currentStudy.stage === 3) renderStageC(cl, container);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderBlock(blk, widgetMounts) {
  if (blk.type === "termCards") {
    return `
      <div class="term-cards-grid">
        ${(blk.cards || [])
          .map(
            (c) => `
          <div class="term-card">
            <div class="term-card-en en-blur-target" onclick="this.classList.toggle('unblurred')">${renderRichText(c.en, { isLtr: true })}</div>
            ${c.enSub ? `<div class="term-card-en-sub en-blur-target" onclick="this.classList.toggle('unblurred')">${renderRichText(c.enSub, { isLtr: true })}</div>` : ""}
            <div class="term-card-ar">${renderRichText(c.ar)}</div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }
  if (blk.type === "compareTable") {
    return `
      <div class="table-scroll">
        <table class="compare-table">
          <thead><tr>${(blk.headers || [])
            .map((h) =>
              hasArabic(h)
                ? `<th>${renderRichText(h)}</th>`
                : `<th class="cell-ltr" dir="ltr">${renderRichText(h, { isLtr: true })}</th>`
            )
            .join("")}</tr></thead>
          <tbody>
            ${(blk.rows || [])
              .map(
                (r) => `<tr>${r
                  .map((cell, ci) => {
                    const ltrCell = ci === 0 || !hasArabic(cell);
                    if (ci === 0) {
                      return `<td class="col-en" dir="ltr"><span class="en-blur-target" onclick="this.classList.toggle('unblurred')">${renderRichText(cell, { isLtr: true })}</span></td>`;
                    }
                    return ltrCell
                      ? `<td class="cell-ltr" dir="ltr">${renderRichText(cell, { isLtr: true })}</td>`
                      : `<td>${renderRichText(cell)}</td>`;
                  })
                  .join("")}</tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }
  if (blk.type === "flowSteps") {
    return `
      <div class="flow-steps">
        ${(blk.steps || [])
          .map(
            (st) => `
          <div class="flow-step">
            <span class="flow-step-num">${escapeHtml(st.num)}</span>
            <div class="flow-step-en en-blur-target" onclick="this.classList.toggle('unblurred')">${renderRichText(st.en, { isLtr: true })}</div>
            <div class="flow-step-ar">${renderRichText(st.ar)}</div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }
  if (blk.type === "mathCard") {
    return `
      <div class="math-block">
        <div class="math-equation">${renderTex(blk.latex, true)}</div>
        ${
          blk.symbols?.length
            ? `<div class="symbol-list">
                ${blk.symbols
                  .map(
                    (s) => `
                  <div class="symbol-row">
                    <div class="symbol-glyph">${renderTex(s.sym, false)}</div>
                    <div class="symbol-text"><strong dir="${hasArabic(s.name) ? "rtl" : "ltr"}">${renderRichText(s.name, { isLtr: !hasArabic(s.name) })}</strong><span>${renderRichText(s.ar)}</span></div>
                  </div>
                `
                  )
                  .join("")}
               </div>`
            : ""
        }
      </div>
    `;
  }
  if (blk.type === "workedExample") {
    return `
      <div class="worked-example">
        <div class="worked-example-head">
          <div class="worked-example-title">${renderRichText(blk.title || "مثال رقمي محلول خطوة بخطوة")}</div>
          <span class="chip chip-accent">مثال رقمي محلول</span>
        </div>
        ${blk.given ? `<div class="worked-example-given"><strong>المعطيات:</strong> ${renderRichText(blk.given)}</div>` : ""}
        <div class="worked-example-steps">
          ${(blk.steps || [])
            .map(
              (st, idx) => `
            <div class="worked-step">
              <span class="worked-step-num">${pad2(idx + 1)}</span>
              <div class="worked-step-body">
                ${st.label ? `<div class="worked-step-label">${renderRichText(st.label)}</div>` : ""}
                <div class="worked-step-detail">${renderRichText(st.detail)}</div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
        ${blk.result ? `<div class="worked-example-result"><strong>النتيجة والاستنتاج:</strong> ${renderRichText(blk.result)}</div>` : ""}
      </div>
    `;
  }
  if (blk.type === "codeBlock") {
    return `
      <pre class="code-block" dir="ltr">${escapeHtml(blk.code)}</pre>
      ${blk.caption ? `<p class="code-caption">${renderRichText(blk.caption)}</p>` : ""}
    `;
  }
  if (blk.type === "widget") {
    const wid = `w-${Math.random().toString(36).slice(2, 9)}`;
    widgetMounts.push({ id: wid, widgetType: blk.widgetType, config: blk.config || {} });
    return `
      <div class="widget-frame">
        <div class="widget-frame-head">
          <span class="widget-frame-title">${icon("terminal", 14)} ${renderRichText(blk.heading || "محاكي تفاعلي")}</span>
          <span class="chip">تفاعلي</span>
        </div>
        <div id="${wid}"></div>
      </div>
    `;
  }
  return "";
}

function renderStageA(cl, container) {
  const cp = getClusterProgress(cl.id);
  const widgetMounts = [];
  const totalMicro = cl.concepts.filter((k) => k.microCheck).length;
  const passedMicro = cl.concepts.filter((k) => k.microCheck && cp.microChecks[k.id]).length;
  const allMicroPassed = passedMicro >= totalMicro;

  const conceptsHtml = cl.concepts
    .map((k, idx) => {
      const passed = Boolean(cp.microChecks[k.id]);
      return `
        <section class="concept-block ${passed ? "passed" : ""}" id="concept-${escapeHtml(k.id)}">
          <div class="concept-header">
            <div class="concept-title-row">
              <span class="concept-num">${pad2(idx + 1)}</span>
              <h3 class="concept-title">${renderRichText(k.title)}</h3>
              ${k.enTerm ? `<span class="en-term en-blur-target" onclick="this.classList.toggle('unblurred')">${escapeHtml(k.enTerm)}</span>` : ""}
            </div>
            ${k.tag ? `<span class="chip">${escapeHtml(k.tag)}</span>` : ""}
          </div>

          ${k.story ? `<p class="story-prose">${renderRichText(k.story)}</p>` : ""}

          ${(k.blocks || []).map((b) => renderBlock(b, widgetMounts)).join("")}

          ${
            k.microCheck
              ? `
              <div class="micro-check">
                <div class="micro-check-head">
                  <span class="chip ${passed ? "chip-ok" : "chip-term"}">
                    ${passed ? `${icon("check", 12)} تم اجتياز الفحص` : "فحص فهم فوري · Micro-Check"}
                  </span>
                </div>
                <div class="en-question">${renderRichText(k.microCheck.question, { isLtr: true })}</div>
                <div class="option-list" data-mc-concept="${escapeHtml(k.id)}">
                  ${k.microCheck.options
                    .map(
                      (opt, oi) =>
                        `<button class="option-btn ${passed && oi === k.microCheck.correctIndex ? "correct" : ""}" data-mc-idx="${oi}">
                          <span class="option-letter">${String.fromCharCode(65 + oi)}</span>
                          <span>${renderRichText(opt, { isLtr: true })}</span>
                        </button>`
                    )
                    .join("")}
                </div>
                <div id="mc-fb-${escapeHtml(k.id)}">
                  ${
                    passed
                      ? `<div class="feedback-panel ok">
                          ${k.microCheck.enTakeaway ? `<div class="en-rule"><strong>Memorize:</strong> ${renderRichText(k.microCheck.enTakeaway, { isLtr: true })}</div>` : ""}
                          <p>${renderRichText(k.microCheck.arExplanation || "")}</p>
                        </div>`
                      : ""
                  }
                </div>
              </div>
            `
              : ""
          }
        </section>
      `;
    })
    .join("");

  const trapsHtml = (cl.examTraps || []).length
    ? `<div class="traps-section">
        <div class="traps-title">${icon("alert-triangle", 15)} فخاخ اختبارية شائعة (Exam Traps)</div>
        <ul>${cl.examTraps.map((t) => `<li>${renderRichText(t)}</li>`).join("")}</ul>
      </div>`
    : "";

  container.innerHTML = `
    <article class="sheet ${blurTermsMode ? "blur-mode" : ""}" id="studyReadingCard">
      <div class="sheet-header">
        <div>
          <span class="eyebrow-text">المرحلة A · الفهم والفحص الفوري (${passedMicro}/${totalMicro})</span>
          <h2 class="sheet-title">${escapeHtml(cl.title)}</h2>
          ${cl.enTitle ? `<div class="sheet-en-title">${escapeHtml(cl.enTitle)}</div>` : ""}
        </div>
        <button class="btn ${blurTermsMode ? "btn-primary" : "btn-secondary"} btn-sm" id="toggleBlurBtn">
          ${blurTermsMode ? `${icon("eye", 14)}<span>إظهار المصطلحات</span>` : `${icon("eye-off", 14)}<span>إخفاء المصطلحات</span>`}
        </button>
      </div>

      ${cl.bigPicture ? `<p class="big-picture-lead">${renderRichText(cl.bigPicture)}</p>` : ""}

      ${conceptsHtml}
      ${trapsHtml}

      <div class="sheet-footer">
        <span class="sheet-footer-note">
          ${allMicroPassed ? "أتممت جميع الفحوصات الفورية بنجاح." : `أجب على الفحوصات الفورية (${passedMicro}/${totalMicro}) للانتقال لمرحلة الاسترجاع.`}
        </span>
        <button class="btn btn-primary btn-lg" id="proceedStageBBtn" ${allMicroPassed ? "" : "disabled"}>
          <span>الانتقال للاسترجاع النشط</span>
          ${icon("arrow-left", 15)}
        </button>
      </div>
    </article>
  `;

  widgetMounts.forEach((w) => mountWidget(document.getElementById(w.id), w.widgetType, w.config));

  document.getElementById("toggleBlurBtn").addEventListener("click", () => {
    blurTermsMode = !blurTermsMode;
    document.getElementById("studyReadingCard").classList.toggle("blur-mode", blurTermsMode);
    const btn = document.getElementById("toggleBlurBtn");
    btn.innerHTML = blurTermsMode
      ? `${icon("eye", 14)}<span>إظهار المصطلحات</span>`
      : `${icon("eye-off", 14)}<span>إخفاء المصطلحات</span>`;
    btn.className = blurTermsMode ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm";
  });

  container.querySelectorAll(".option-list[data-mc-concept]").forEach((listEl) => {
    const cid = listEl.dataset.mcConcept;
    const concept = cl.concepts.find((x) => x.id === cid);
    listEl.querySelectorAll("button[data-mc-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = Number(btn.dataset.mcIdx);
        const ok = chosen === concept.microCheck.correctIndex;
        listEl.querySelectorAll("button").forEach((b, i) => {
          b.classList.remove("correct", "wrong");
          if (i === chosen) b.classList.add(ok ? "correct" : "wrong");
        });
        const fbEl = document.getElementById(`mc-fb-${cid}`);
        if (ok) {
          cp.microChecks[cid] = true;
          const nowAll = cl.concepts.filter((k) => k.microCheck).every((k) => cp.microChecks[k.id]);
          if (nowAll) cp.stageA = true;
          saveState();
          updateTopbar();
          document.getElementById(`concept-${cid}`)?.classList.add("passed");
          fbEl.innerHTML = `
            <div class="feedback-panel ok">
              <div class="feedback-title">${icon("check-circle", 15)} إجابة دقيقة</div>
              ${concept.microCheck.enTakeaway ? `<div class="en-rule"><strong>Memorize:</strong> ${renderRichText(concept.microCheck.enTakeaway, { isLtr: true })}</div>` : ""}
              <p>${renderRichText(concept.microCheck.arExplanation || "")}</p>
            </div>
          `;
          if (nowAll) {
            const pBtn = document.getElementById("proceedStageBBtn");
            if (pBtn) pBtn.disabled = false;
          }
        } else {
          fbEl.innerHTML = `<div class="feedback-panel err"><div class="feedback-title">إجابة غير دقيقة</div><p>راجع المفهوم أعلاه ثم أعد المحاولة.</p></div>`;
        }
      });
    });
  });

  document.getElementById("proceedStageBBtn").addEventListener("click", () => {
    cp.stageA = true;
    saveState();
    currentStudy.stage = 2;
    renderStudyStage();
  });
}

// --- STAGE B: BLANK-PAGE ACTIVE RECALL (SUPPORTS PER-CONCEPT QUESTIONS & SINGLE PROMPT) ---
function renderStageB(cl, container) {
  const ar = cl.activeRecall;
  const hasMulti = Array.isArray(ar.questions) && ar.questions.length > 0;
  const minWords = ar.minWords || 15;
  const minWordsPerQ = 5;
  const cfg = getSettings();
  const res = currentStudy.aiResult;
  const evalMap = new Map((res?.questionEvaluations || []).map((ev) => [ev.id, ev]));

  const editorAreaHtml = hasMulti
    ? `
      <p class="muted-copy" style="margin-bottom:16px;">${escapeHtml(ar.prompt || "أجب من ذاكرتك على الأسئلة التالية التي تغطي كل مفهوم في المجموعة:")}</p>
      <div class="recall-q-stack">
        ${ar.questions
          .map((rq, qi) => {
            const val = currentStudy.recallAnswers[rq.id] || "";
            const ev = evalMap.get(rq.id);
            const evChipClass = ev ? (ev.status === "strong" ? "chip-ok" : ev.status === "partial" ? "chip-term" : "chip-err") : "";
            return `
              <div class="recall-q-card">
                <div class="recall-q-head">
                  <div class="recall-q-meta">
                    <span class="concept-num">${pad2(qi + 1)}</span>
                    ${rq.conceptTitle ? `<span class="recall-q-concept">${escapeHtml(rq.conceptTitle)}</span>` : ""}
                  </div>
                  ${ev ? `<span class="chip ${evChipClass} tabular">${ev.score}%</span>` : `<span class="chip tabular" id="rq-wc-${escapeHtml(rq.id)}">0 كلمة</span>`}
                </div>
                <div class="recall-q-text">${renderRichText(rq.question)}</div>
                <textarea class="recall-editor compact" data-rq-id="${escapeHtml(rq.id)}" placeholder="اكتب ما تتذكره هنا (عربي مع المصطلحات الإنجليزية أو إنجليزي)...">${escapeHtml(val)}</textarea>
                ${
                  ev
                    ? `<div class="recall-q-eval ${ev.status}">
                        <p>${renderRichText(ev.feedback)}</p>
                        ${rq.referenceAnswer ? `<div class="en-rule" style="margin-top:8px;"><strong>Reference:</strong> ${renderRichText(rq.referenceAnswer, { isLtr: true })}</div>` : ""}
                      </div>`
                    : ""
                }
              </div>
            `;
          })
          .join("")}
      </div>
      <div class="word-meter">
        <span id="recallWordMeter">الأسئلة المُجابة: 0 / ${ar.questions.length}</span>
        <span id="recallLockBadge" class="chip">أجب على كل سؤال (5 كلمات على الأقل)</span>
      </div>
    `
    : `
      <div class="recall-prompt-box">${escapeHtml(ar.prompt)}</div>
      <textarea id="recallTextarea" class="recall-editor" placeholder="اكتب شرحك من ذاكرتك بالعربية مع تضمين المصطلحات الإنجليزية الأساسية، أو بالإنجليزية مباشرة...">${escapeHtml(currentStudy.recallDraft)}</textarea>
      <div class="word-meter">
        <span id="recallWordMeter">الكلمات: 0 / ${minWords}</span>
        <span id="recallLockBadge" class="chip">الحد الأدنى ${minWords} كلمة</span>
      </div>
    `;

  container.innerHTML = `
    <article class="sheet">
      <div class="sheet-header">
        <div>
          <span class="eyebrow-text">المرحلة B · الاسترجاع النشط على ورقة بيضاء</span>
          <h2 class="sheet-title">${hasMulti ? "اختبر تذكّرك لكل مفهوم من ذاكرتك" : "اشرح أفكار المجموعة من ذاكرتك"}</h2>
          <p class="page-desc" style="margin-top:4px;">
            ${
              cfg.geminiApiKey
                ? `مقيّم Gemini (${escapeHtml(cfg.geminiModel)}) مفعّل لتقييم كل إجابة وتحديد الفجوات والمصطلحات الإنجليزية الناقصة.`
                : `يعمل الفاحص المحلي للمصطلحات الآن. يمكنك تفعيل تقييم Gemini الذكي من الإعدادات.`
            }
          </p>
        </div>
        <button class="btn btn-ghost btn-sm" id="backToStageABtn">
          ${icon("arrow-right", 14)}
          <span>العودة للشرح</span>
        </button>
      </div>

      ${editorAreaHtml}

      <div class="btn-group">
        <button id="gradeRecallBtn" class="btn btn-primary btn-lg" disabled>
          ${icon("sparkles", 15)}
          <span>${currentStudy.aiGrading ? "جاري التقييم..." : cfg.geminiApiKey ? (hasMulti ? "تقييم جميع الإجابات بـ Gemini AI" : "تقييم الإجابة بـ Gemini AI") : "فحص المصطلحات وكشف النموذج"}</span>
        </button>
        ${!cfg.geminiApiKey ? `<button class="btn btn-secondary btn-sm" id="goSettingsForAiBtn">تفعيل Gemini AI</button>` : ""}
      </div>

      ${res ? renderAiGradeResult(res, ar, hasMulti) : ""}
    </article>
  `;

  const btn = document.getElementById("gradeRecallBtn");

  if (hasMulti) {
    const textareas = Array.from(container.querySelectorAll("textarea[data-rq-id]"));
    function updateMultiCount() {
      let readyCount = 0;
      textareas.forEach((ta) => {
        const qid = ta.dataset.rqId;
        currentStudy.recallAnswers[qid] = ta.value;
        const wc = ta.value.trim().split(/\s+/).filter(Boolean).length;
        const wcBadge = document.getElementById(`rq-wc-${qid}`);
        if (wcBadge) {
          wcBadge.textContent = `${wc} كلمة`;
          wcBadge.className = wc >= minWordsPerQ ? "chip chip-ok tabular" : "chip tabular";
        }
        if (wc >= minWordsPerQ) readyCount += 1;
      });
      document.getElementById("recallWordMeter").textContent = `الأسئلة المُجابة: ${readyCount} / ${ar.questions.length}`;
      const allReady = readyCount >= ar.questions.length && !currentStudy.aiGrading;
      btn.disabled = !allReady;
      const badge = document.getElementById("recallLockBadge");
      badge.textContent = readyCount >= ar.questions.length ? "جاهز للتقييم" : `أكمل جميع الأسئلة (${minWordsPerQ} كلمات على الأقل لكل سؤال)`;
      badge.className = readyCount >= ar.questions.length ? "chip chip-ok" : "chip";
    }
    textareas.forEach((ta) => ta.addEventListener("input", updateMultiCount));
    updateMultiCount();
  } else {
    const ta = document.getElementById("recallTextarea");
    function updateSingleCount() {
      currentStudy.recallDraft = ta.value;
      const words = ta.value.trim().split(/\s+/).filter(Boolean).length;
      document.getElementById("recallWordMeter").textContent = `الكلمات: ${words} / ${minWords}`;
      const ok = words >= minWords && !currentStudy.aiGrading;
      btn.disabled = !ok;
      const badge = document.getElementById("recallLockBadge");
      badge.textContent = words >= minWords ? "جاهز للتقييم" : `المطلوب ${minWords} كلمة على الأقل`;
      badge.className = words >= minWords ? "chip chip-ok" : "chip";
    }
    ta.addEventListener("input", updateSingleCount);
    updateSingleCount();
  }

  document.getElementById("backToStageABtn").addEventListener("click", () => {
    currentStudy.stage = 1;
    renderStudyStage();
  });

  document.getElementById("goSettingsForAiBtn")?.addEventListener("click", () => switchView("settings"));

  btn.addEventListener("click", async () => {
    currentStudy.aiGrading = true;
    btn.disabled = true;
    btn.innerHTML = `<span>جاري تحليل إجاباتك...</span>`;

    const qaPairs = hasMulti
      ? ar.questions.map((rq) => ({
          id: rq.id,
          conceptTitle: rq.conceptTitle,
          question: rq.question,
          requiredTerms: rq.requiredTerms || [],
          referenceAnswer: rq.referenceAnswer || "",
          answer: currentStudy.recallAnswers[rq.id] || ""
        }))
      : null;

    const result = await gradeActiveRecallWithAI({
      apiKey: cfg.geminiApiKey,
      model: cfg.geminiModel,
      clusterTitle: `${cl.title} (${cl.enTitle || ""})`,
      prompt: ar.prompt,
      referenceAnswer: ar.referenceAnswer,
      requiredTerms: ar.requiredTerms || [],
      userAnswer: hasMulti ? qaPairs.map((p) => p.answer).join("\n") : currentStudy.recallDraft,
      qaPairs
    });

    currentStudy.aiGrading = false;
    currentStudy.aiResult = result;
    const cp = getClusterProgress(cl.id);
    cp.aiScore = result.score;
    saveState();
    renderStudyStage();
  });

  document.getElementById("proceedStageCStrong")?.addEventListener("click", () => finishStageB(cl, true));
  document.getElementById("proceedStageCWeak")?.addEventListener("click", () => finishStageB(cl, false));
}

function renderAiGradeResult(res, ar, hasMulti = false) {
  const reqTerms = ar.requiredTerms || [];
  const combinedText = hasMulti
    ? Object.values(currentStudy.recallAnswers || {}).join(" ")
    : currentStudy.recallDraft || "";
  const lowerDraft = combinedText.toLowerCase();
  const scoreColor = res.score >= 80 ? "var(--ok-ink)" : res.score >= 60 ? "var(--term-ink)" : "var(--err-ink)";

  return `
    <div class="ai-grade-panel">
      <div class="ai-score-head">
        <div>
          <span class="chip ${res.mode === "ai" ? "chip-ok" : "chip-accent"}">
            ${res.mode === "ai" ? `Gemini (${escapeHtml(res.modelUsed)})` : "فحص محلي تلقائي"}
          </span>
          ${res.apiError ? `<p class="form-error" style="margin-top:6px;">تنبيه API: ${escapeHtml(res.apiError)} (تم التحويل للفحص المحلي)</p>` : ""}
        </div>
        <div class="ai-score-figure" style="color:${scoreColor};">${res.score}%</div>
      </div>

      <div class="ai-two-col">
        <div class="ai-col-card ok">
          <h5>نقاط القوة</h5>
          <ul>${(res.strengths || []).map((s) => `<li>${renderRichText(s)}</li>`).join("")}</ul>
        </div>
        <div class="ai-col-card gap">
          <h5>الفجوات المطلوب تثبيتها</h5>
          <ul>${(res.gaps || []).map((g) => `<li>${renderRichText(g)}</li>`).join("")}</ul>
        </div>
      </div>

      ${
        reqTerms.length
          ? `<div>
               <div class="section-label">المصطلحات الإنجليزية المطلوبة</div>
               <div class="kw-list">
                 ${reqTerms
                   .map((t) => {
                     const hit = lowerDraft.includes(t.toLowerCase()) && !(res.missingEnglishTerms || []).includes(t);
                     return `<span class="kw-chip ${hit ? "hit" : "miss"}">${hit ? "✓" : "×"} ${escapeHtml(t)}</span>`;
                   })
                   .join("")}
               </div>
             </div>`
          : ""
      }

      ${res.followUpQuestion ? `<div class="callout"><strong>سؤال متابعة لإغلاق الفجوة:</strong> ${renderRichText(res.followUpQuestion)}</div>` : ""}

      ${
        !hasMulti
          ? `<div>
              <div class="section-label">الإجابة المرجعية (English Reference)</div>
              <div class="en-rule" style="line-height:1.65;">${renderRichText(ar.referenceAnswer, { isLtr: true })}</div>
            </div>`
          : ""
      }

      <div class="btn-group">
        <button class="btn btn-primary" id="proceedStageCStrong">
          <span>الانتقال لاختبار المجموعة</span>
          ${icon("arrow-left", 14)}
        </button>
        <button class="btn btn-secondary" id="proceedStageCWeak">جدولة البطاقات للمراجعة الفورية ثم الانتقال</button>
      </div>
    </div>
  `;
}

function finishStageB(cl, strongRecall) {
  const cp = getClusterProgress(cl.id);
  cp.stageB = true;

  const prog = getProgress();
  const now = Date.now();
  (cl.flashcards || []).forEach((fc) => {
    if (!prog.srs[fc.id]) {
      prog.srs[fc.id] = { reps: strongRecall ? 1 : 0, interval: strongRecall ? 1 : 0, ease: 2.5, dueAt: strongRecall ? now + 86400000 : now };
    } else if (!strongRecall) {
      prog.srs[fc.id].dueAt = now;
    }
  });
  saveState();
  updateTopbar();

  currentStudy.stage = 3;
  currentStudy.quizQueue = [...(cl.quiz || [])];
  currentStudy.quizIndex = 0;
  currentStudy.selectedOption = null;
  currentStudy.selectedConfidence = null;
  currentStudy.quizFeedback = null;
  renderStudyStage();
}

// --- STAGE C: CLUSTER MASTERY QUIZ ---
function renderStageC(cl, container) {
  const queue = currentStudy.quizQueue;
  if (currentStudy.quizIndex >= queue.length) {
    const cp = getClusterProgress(cl.id);
    cp.stageC = true;
    cp.mastered = true;
    saveState();
    updateTopbar();

    const curr = getActiveCurriculum();
    const nextCl = curr.clusters[curr.clusters.findIndex((x) => x.id === cl.id) + 1];

    container.innerHTML = `
      <div class="surface state-panel">
        <div class="state-icon ok">${icon("award", 22)}</div>
        <h3>تم إتقان المجموعة ${pad2(cl.number)}: ${escapeHtml(cl.title)}</h3>
        <p>أكملت الفهم التفاعلي والاسترجاع النشط واختبار المجموعة. أُضيفت ${(cl.flashcards || []).length} بطاقة إلى جدول التكرار المتباعد SM-2.</p>
        <div class="btn-group" style="margin-top:8px;">
          <button class="btn btn-secondary" id="downloadClusterIcsBtn">
            ${icon("calendar", 15)}
            <span>تذكيرات التقويم (1-3-7-14 يوم)</span>
          </button>
          ${
            nextCl
              ? `<button class="btn btn-primary" id="goNextClusterBtn"><span>المجموعة التالية: ${escapeHtml(nextCl.title)}</span>${icon("arrow-left", 15)}</button>`
              : `<button class="btn btn-primary" id="goInterleaveFinalBtn"><span>ابدأ الاختبار المتداخل الشامل</span>${icon("arrow-left", 15)}</button>`
          }
        </div>
      </div>
    `;
    document.getElementById("downloadClusterIcsBtn").addEventListener("click", () => {
      downloadSpacedRepetitionIcs({ courseTitle: curr.shortTitle || curr.title, topicName: cl.enTitle || cl.title });
    });
    document.getElementById("goNextClusterBtn")?.addEventListener("click", () => startCluster(nextCl.id));
    document.getElementById("goInterleaveFinalBtn")?.addEventListener("click", () => switchView("interleave"));
    return;
  }

  const q = queue[currentStudy.quizIndex];
  const answered = currentStudy.quizFeedback !== null;

  container.innerHTML = `
    <article class="sheet">
      <div class="sheet-header" style="margin-bottom:20px; padding-bottom:14px;">
        <span class="eyebrow-text">المرحلة C · اختبار إتقان المجموعة</span>
        <span class="chip tabular" dir="ltr">Question ${currentStudy.quizIndex + 1} / ${queue.length}</span>
      </div>

      <div class="en-question">${renderRichText(q.question, { isLtr: true })}</div>

      <div class="option-list" id="quizOptions">
        ${q.options
          .map((opt, oi) => {
            let cls = "option-btn";
            if (!answered && currentStudy.selectedOption === oi) cls += " selected";
            if (answered) {
              if (oi === q.correctIndex) cls += " correct";
              else if (oi === currentStudy.selectedOption) cls += " wrong";
            }
            return `<button class="${cls}" data-oi="${oi}" ${answered ? "disabled" : ""}>
              <span class="option-letter">${String.fromCharCode(65 + oi)}</span>
              <span>${renderRichText(opt, { isLtr: true })}</span>
            </button>`;
          })
          .join("")}
      </div>

      ${
        !answered
          ? `
          <div class="confidence-bar">
            <span class="confidence-label">مستوى ثقتك قبل التحقق:</span>
            <div class="confidence-choices">
              <button class="conf-btn ${currentStudy.selectedConfidence === "high" ? "active" : ""}" data-c="high">متأكد تماماً</button>
              <button class="conf-btn ${currentStudy.selectedConfidence === "medium" ? "active" : ""}" data-c="medium">أظن ذلك</button>
              <button class="conf-btn ${currentStudy.selectedConfidence === "low" ? "active" : ""}" data-c="low">تخمين</button>
            </div>
          </div>
          <button class="btn btn-primary" id="submitQuizBtn" ${currentStudy.selectedOption === null || !currentStudy.selectedConfidence ? "disabled" : ""}>
            تأكيد الإجابة
          </button>
        `
          : `
          <div class="feedback-panel ${currentStudy.quizFeedback.isCorrect ? "ok" : "err"}">
            <div class="feedback-title">
              ${currentStudy.quizFeedback.isCorrect ? `${icon("check-circle", 15)} إجابة صحيحة` : "إجابة خاطئة — أُعيد السؤال لنهاية الجلسة"}
            </div>
            ${q.enTakeaway ? `<div class="en-rule"><strong>Exam Rule:</strong> ${renderRichText(q.enTakeaway, { isLtr: true })}</div>` : ""}
            <p>${renderRichText(q.arExplanation || "")}</p>
            ${
              currentStudy.quizFeedback.isIllusion
                ? `<div class="illusion-callout"><strong>وهم إتقان:</strong> كانت ثقتك عالية لكن الإجابة خاطئة — أُضيف إلى لوحة التشخيص وجُدولت البطاقات للمراجعة الفورية.</div>`
                : ""
            }
            <div style="margin-top:14px;">
              <button class="btn btn-primary btn-sm" id="nextQuizBtn"><span>السؤال التالي</span>${icon("arrow-left", 14)}</button>
            </div>
          </div>
        `
      }
    </article>
  `;

  container.querySelectorAll("#quizOptions button[data-oi]").forEach((b) => {
    b.addEventListener("click", () => { currentStudy.selectedOption = Number(b.dataset.oi); renderStudyStage(); });
  });
  container.querySelectorAll("button[data-c]").forEach((b) => {
    b.addEventListener("click", () => { currentStudy.selectedConfidence = b.dataset.c; renderStudyStage(); });
  });
  document.getElementById("submitQuizBtn")?.addEventListener("click", () => {
    const prog = getProgress();
    const isCorrect = currentStudy.selectedOption === q.correctIndex;
    const isIllusion = !isCorrect && currentStudy.selectedConfidence === "high";
    prog.totalAnswered += 1;
    if (isCorrect) { prog.totalCorrect += 1; prog.streak += 1; }
    else {
      prog.streak = 0;
      currentStudy.quizQueue.push({ ...q });
      if (isIllusion) {
        prog.illusions.push({
          question: q.question,
          clusterTitle: cl.title,
          chosenText: q.options[currentStudy.selectedOption],
          correctText: q.options[q.correctIndex],
          explanation: q.arExplanation || q.enTakeaway || "",
          timestamp: Date.now()
        });
        (cl.flashcards || []).forEach((fc) => { prog.srs[fc.id] = { reps: 0, interval: 0, ease: 2.3, dueAt: Date.now() }; });
      }
    }
    saveState();
    updateTopbar();
    currentStudy.quizFeedback = { isCorrect, isIllusion };
    renderStudyStage();
  });
  document.getElementById("nextQuizBtn")?.addEventListener("click", () => {
    currentStudy.quizIndex += 1;
    currentStudy.selectedOption = null;
    currentStudy.selectedConfidence = null;
    currentStudy.quizFeedback = null;
    renderStudyStage();
  });
}

// ============================================================================
// VIEW 3: SM-2 SPACED REPETITION
// ============================================================================
function getAllFlashcards(curr) {
  const list = [];
  (curr?.clusters || []).forEach((c) => {
    (c.flashcards || []).forEach((fc) => list.push({ ...fc, clusterTitle: `Cluster ${pad2(c.number)} · ${c.enTitle || c.title}` }));
  });
  return list;
}

function getDueFlashcards(curr) {
  const prog = getProgress();
  if (!prog || !curr) return [];
  const now = Date.now();
  return getAllFlashcards(curr).filter((fc) => prog.srs[fc.id] && prog.srs[fc.id].dueAt <= now);
}

function renderSrsView(practiceAll = null) {
  const curr = getActiveCurriculum();
  if (practiceAll !== null) srsState.dueOnly = !practiceAll;
  srsState.queue = srsState.dueOnly ? getDueFlashcards(curr) : getAllFlashcards(curr);
  srsState.index = 0;
  srsState.revealed = false;
  document.getElementById("srsDueOnlyBtn").classList.toggle("active", srsState.dueOnly);
  document.getElementById("srsPracticeAllBtn").classList.toggle("active", !srsState.dueOnly);
  renderSrsCard();
}

function renderSrsCard() {
  const container = document.getElementById("srsContainer");
  const curr = getActiveCurriculum();
  if (!curr || !srsState.queue.length || srsState.index >= srsState.queue.length) {
    const allCount = getAllFlashcards(curr).length;
    container.innerHTML = `
      <div class="surface state-panel">
        <div class="state-icon ok">${icon("check-circle", 20)}</div>
        <h3>${srsState.dueOnly ? "لا توجد بطاقات مستحقة الآن" : "اكتملت مراجعة جميع البطاقات"}</h3>
        <p>يمكنك مراجعة كامل بطاقات المنهج (${allCount}) الآن أو تصدير تذكيرات التقويم (.ics) للأيام القادمة.</p>
        <div class="btn-group" style="margin-top:6px;">
          ${allCount ? `<button class="btn btn-primary" id="srsAllNowBtn">مراجعة كل البطاقات (${allCount})</button>` : ""}
          <button class="btn btn-secondary" id="srsBackDashBtn">العودة لخريطة المنهج</button>
        </div>
      </div>
    `;
    document.getElementById("srsAllNowBtn")?.addEventListener("click", () => renderSrsView(true));
    document.getElementById("srsBackDashBtn")?.addEventListener("click", () => switchView("dashboard"));
    return;
  }

  const card = srsState.queue[srsState.index];
  container.innerHTML = `
    <div class="surface srs-card">
      <div class="srs-meta">
        <span class="chip" dir="ltr">${escapeHtml(card.clusterTitle)}</span>
        <span class="chip tabular" dir="ltr">${srsState.index + 1} / ${srsState.queue.length}</span>
      </div>
      <div class="srs-front">${renderRichText(card.front, { isLtr: true })}</div>
      ${
        !srsState.revealed
          ? `<p class="muted-copy" style="margin-bottom:18px;">استرجع الإجابة بالإنجليزية ذهنياً قبل كشفها.</p>
             <button class="btn btn-primary btn-lg" id="revealSrsBtn">إظهار الإجابة</button>`
          : `<div class="srs-back">
              <div class="field-eyebrow" style="color:var(--ok-ink); margin-bottom:6px;">Answer</div>
              <p style="white-space:pre-line; font-family:var(--font-latin); font-size:0.94rem; color:var(--ink-primary);">${renderRichText(card.back, { isLtr: true })}</p>
              ${card.arHint ? `<div class="srs-back-ar"><strong>التوضيح بالعربية:</strong> ${renderRichText(card.arHint)}</div>` : ""}
            </div>
            <div class="srs-ratings">
              <button class="rate-btn again" data-q="1"><strong>نسيتها</strong><small>10 دقائق</small></button>
              <button class="rate-btn hard" data-q="3"><strong>بصعوبة</strong><small>غداً</small></button>
              <button class="rate-btn good" data-q="4"><strong>جيد</strong><small>3 أيام</small></button>
              <button class="rate-btn easy" data-q="5"><strong>سهلة</strong><small>7+ أيام</small></button>
            </div>`
      }
    </div>
  `;

  document.getElementById("revealSrsBtn")?.addEventListener("click", () => { srsState.revealed = true; renderSrsCard(); });
  container.querySelectorAll(".rate-btn[data-q]").forEach((b) => {
    b.addEventListener("click", () => {
      const q = Number(b.dataset.q);
      const prog = getProgress();
      const prev = prog.srs[card.id] || { reps: 0, interval: 0, ease: 2.5, dueAt: Date.now() };
      let { reps, interval, ease } = prev;
      if (q < 3) { reps = 0; interval = 0; srsState.queue.push(card); }
      else {
        if (reps === 0) interval = q === 3 ? 1 : q === 4 ? 3 : 7;
        else if (reps === 1) interval = q === 3 ? 2 : q === 4 ? 6 : 10;
        else interval = Math.round(interval * ease);
        reps += 1;
      }
      ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
      prog.srs[card.id] = { reps, interval, ease, dueAt: interval === 0 ? Date.now() + 600000 : Date.now() + interval * 86400000 };
      saveState();
      updateTopbar();
      srsState.index += 1;
      srsState.revealed = false;
      renderSrsCard();
    });
  });
}

// ============================================================================
// VIEW 4: INTERLEAVED EXAM
// ============================================================================
function renderInterleaveLanding() {
  const container = document.getElementById("interleaveContainer");
  const curr = getActiveCurriculum();
  if (!curr) {
    container.innerHTML = `<div class="surface state-panel"><p>استورد منهجاً أولاً لبدء الاختبار المتداخل.</p></div>`;
    return;
  }
  if (!interleaveState.active) {
    const totalQ = curr.clusters.reduce((a, c) => a + (c.quiz?.length || 0), 0);
    container.innerHTML = `
      <div class="surface state-panel">
        <div class="state-icon">${icon("shuffle", 20)}</div>
        <h3>اختبار متداخل شامل بدون عناوين</h3>
        <p>يجمع ${totalQ} سؤالاً من جميع مجموعات المنهج بترتيب عشوائي مع معايرة الثقة لتدريب التمييز الدقيق.</p>
        <div class="btn-group" style="margin-top:6px;">
          <button class="btn btn-primary btn-lg" id="launchInt10Btn"><span>بدء جلسة 10 أسئلة</span>${icon("arrow-left", 15)}</button>
        </div>
      </div>
    `;
    document.getElementById("launchInt10Btn").addEventListener("click", () => startInterleave(10));
    return;
  }
  renderInterleaveQuestion();
}

function startInterleave(limit) {
  const curr = getActiveCurriculum();
  if (!curr) return;
  const pool = [];
  curr.clusters.forEach((c) => (c.quiz || []).forEach((q) => pool.push({ ...q, clusterTitle: `Cluster ${pad2(c.number)} · ${c.enTitle || c.title}` })));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  interleaveState = {
    active: true,
    questions: limit ? pool.slice(0, Math.min(limit, pool.length)) : pool,
    index: 0,
    selectedOption: null,
    selectedConfidence: null,
    answered: false,
    results: []
  };
  renderInterleaveQuestion();
}

function renderInterleaveQuestion() {
  const container = document.getElementById("interleaveContainer");
  if (interleaveState.index >= interleaveState.questions.length) {
    const total = interleaveState.results.length;
    const ok = interleaveState.results.filter((r) => r.isCorrect).length;
    const ill = interleaveState.results.filter((r) => r.isIllusion).length;
    const pct = total ? Math.round((ok / total) * 100) : 0;

    container.innerHTML = `
      <div class="sheet">
        <div class="state-panel" style="padding:12px 0 24px;">
          <div class="state-icon ${pct >= 80 ? "ok" : ""}">${icon("award", 22)}</div>
          <h3 class="tabular">النتيجة: ${ok} / ${total} (${pct}%)</h3>
          <p>${ill ? `تم رصد ${ill} حالة وهم إتقان خلال هذه الجلسة.` : "أداء منضبط — صفر أوهام إتقان."}</p>
        </div>
        ${interleaveState.results
          .filter((r) => !r.isCorrect)
          .map(
            (r) => `<div class="feedback-panel err" style="margin-bottom:12px;">
              <span class="chip" dir="ltr" style="margin-bottom:8px;">${escapeHtml(r.clusterTitle)}</span>
              <div class="en-question" style="font-size:0.9rem; margin-bottom:8px;">${renderRichText(r.question, { isLtr: true })}</div>
              <div class="en-rule"><strong>Correct:</strong> ${renderRichText(r.correctText, { isLtr: true })}</div>
              <p>${renderRichText(r.arExplanation || "")}</p>
            </div>`
          )
          .join("")}
        <div class="btn-group" style="justify-content:center; margin-top:20px;">
          <button class="btn btn-primary" id="reIntBtn">جلسة جديدة</button>
          <button class="btn btn-secondary" id="goAnaBtn">لوحة التشخيص</button>
        </div>
      </div>
    `;
    interleaveState.active = false;
    document.getElementById("reIntBtn").addEventListener("click", () => startInterleave(10));
    document.getElementById("goAnaBtn").addEventListener("click", () => switchView("analytics"));
    return;
  }

  const q = interleaveState.questions[interleaveState.index];
  const ans = interleaveState.answered;

  container.innerHTML = `
    <article class="sheet">
      <div class="sheet-header" style="margin-bottom:20px; padding-bottom:14px;">
        <span class="chip chip-term">Topic Hidden · Interleaving</span>
        <span class="chip tabular" dir="ltr">${interleaveState.index + 1} / ${interleaveState.questions.length}</span>
      </div>
      <div class="en-question">${renderRichText(q.question, { isLtr: true })}</div>
      <div class="option-list" id="intOpts">
        ${q.options
          .map((opt, oi) => {
            let cls = "option-btn";
            if (!ans && interleaveState.selectedOption === oi) cls += " selected";
            if (ans) {
              if (oi === q.correctIndex) cls += " correct";
              else if (oi === interleaveState.selectedOption) cls += " wrong";
            }
            return `<button class="${cls}" data-oi="${oi}" ${ans ? "disabled" : ""}>
              <span class="option-letter">${String.fromCharCode(65 + oi)}</span>
              <span>${renderRichText(opt, { isLtr: true })}</span>
            </button>`;
          })
          .join("")}
      </div>
      ${
        !ans
          ? `<div class="confidence-bar">
              <span class="confidence-label">مستوى ثقتك:</span>
              <div class="confidence-choices">
                <button class="conf-btn ${interleaveState.selectedConfidence === "high" ? "active" : ""}" data-c="high">متأكد تماماً</button>
                <button class="conf-btn ${interleaveState.selectedConfidence === "medium" ? "active" : ""}" data-c="medium">أظن ذلك</button>
                <button class="conf-btn ${interleaveState.selectedConfidence === "low" ? "active" : ""}" data-c="low">تخمين</button>
              </div>
            </div>
            <button class="btn btn-primary" id="subIntBtn" ${interleaveState.selectedOption === null || !interleaveState.selectedConfidence ? "disabled" : ""}>تحقق من الإجابة</button>`
          : `<div class="feedback-panel ${interleaveState.selectedOption === q.correctIndex ? "ok" : "err"}">
              <span class="chip" dir="ltr" style="margin-bottom:8px;">${escapeHtml(q.clusterTitle)}</span>
              ${q.enTakeaway ? `<div class="en-rule"><strong>Exam Rule:</strong> ${renderRichText(q.enTakeaway, { isLtr: true })}</div>` : ""}
              <p>${renderRichText(q.arExplanation || "")}</p>
              <div style="margin-top:12px;"><button class="btn btn-primary btn-sm" id="nxtIntBtn"><span>السؤال التالي</span>${icon("arrow-left", 14)}</button></div>
            </div>`
      }
    </article>
  `;

  container.querySelectorAll("#intOpts button[data-oi]").forEach((b) => b.addEventListener("click", () => { interleaveState.selectedOption = Number(b.dataset.oi); renderInterleaveQuestion(); }));
  container.querySelectorAll("button[data-c]").forEach((b) => b.addEventListener("click", () => { interleaveState.selectedConfidence = b.dataset.c; renderInterleaveQuestion(); }));
  document.getElementById("subIntBtn")?.addEventListener("click", () => {
    const isCorrect = interleaveState.selectedOption === q.correctIndex;
    const isIllusion = !isCorrect && interleaveState.selectedConfidence === "high";
    const prog = getProgress();
    prog.totalAnswered += 1;
    if (isCorrect) { prog.totalCorrect += 1; prog.streak += 1; }
    else {
      prog.streak = 0;
      if (isIllusion) {
        prog.illusions.push({
          question: q.question,
          clusterTitle: q.clusterTitle,
          chosenText: q.options[interleaveState.selectedOption],
          correctText: q.options[q.correctIndex],
          explanation: q.arExplanation || "",
          timestamp: Date.now()
        });
      }
    }
    saveState();
    updateTopbar();
    interleaveState.results.push({ ...q, isCorrect, isIllusion, correctText: q.options[q.correctIndex] });
    interleaveState.answered = true;
    renderInterleaveQuestion();
  });
  document.getElementById("nxtIntBtn")?.addEventListener("click", () => {
    interleaveState.index += 1;
    interleaveState.selectedOption = null;
    interleaveState.selectedConfidence = null;
    interleaveState.answered = false;
    renderInterleaveQuestion();
  });
}

// ============================================================================
// VIEW 5: ANALYTICS
// ============================================================================
function renderAnalytics() {
  const container = document.getElementById("analyticsContainer");
  const curr = getActiveCurriculum();
  const prog = getProgress();
  if (!curr || !prog) {
    container.innerHTML = `<div class="surface state-panel"><p>لا توجد بيانات تقدم بعد.</p></div>`;
    return;
  }

  const acc = prog.totalAnswered ? Math.round((prog.totalCorrect / prog.totalAnswered) * 100) : 0;
  const mastered = curr.clusters.filter((c) => getClusterProgress(c.id).mastered).length;
  const illusions = prog.illusions || [];

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><span>المجموعات المُتقَنة</span><strong>${mastered}/${curr.clusters.length}</strong></div>
      <div class="kpi-card"><span>دقة الاختبارات</span><strong>${acc}%</strong></div>
      <div class="kpi-card"><span>بطاقات نشطة (SM-2)</span><strong>${Object.keys(prog.srs || {}).length}</strong></div>
      <div class="kpi-card ${illusions.length ? "alert" : ""}"><span>أوهام الإتقان</span><strong>${illusions.length}</strong></div>
    </div>

    <div class="sheet">
      <div class="section-label" style="margin-bottom:14px;">سجل أوهام الإتقان (ثقة عالية + إجابة خاطئة)</div>
      ${
        illusions.length === 0
          ? `<p class="muted-copy">لم تُسجّل أي حالة وهم إتقان حتى الآن.</p>`
          : illusions
              .slice()
              .reverse()
              .map(
                (it) => `
                <div class="feedback-panel err" style="margin-bottom:12px;">
                  <span class="chip" style="margin-bottom:8px;">${escapeHtml(it.clusterTitle)}</span>
                  <div class="en-question" style="font-size:0.9rem; margin-bottom:8px;">${renderRichText(it.question, { isLtr: true })}</div>
                  <div class="en-rule" style="color:var(--err-ink);"><strong>Your Answer:</strong> ${renderRichText(it.chosenText, { isLtr: true })}</div>
                  <div class="en-rule" style="color:var(--ok-ink);"><strong>Correct:</strong> ${renderRichText(it.correctText, { isLtr: true })}</div>
                  <p>${renderRichText(it.explanation)}</p>
                </div>`
              )
              .join("")
      }
    </div>
  `;
}

// ============================================================================
// VIEW 6: SETTINGS
// ============================================================================
function renderSettings() {
  const cfg = getSettings();
  const container = document.getElementById("settingsContainer");

  container.innerHTML = `
    <section class="surface settings-card">
      <div class="settings-card-head">
        <h3>تقييم الاسترجاع النشط (Gemini API)</h3>
        <p>يقرأ شرحك في المرحلة B ويُرجع نسبة الاستيعاب، نقاط القوة، الفجوات، والمصطلحات الإنجليزية الناقصة.</p>
      </div>
      <div class="field-group">
        <label for="cfgGeminiKey">Gemini API Key</label>
        <input type="password" id="cfgGeminiKey" class="text-input" dir="ltr" placeholder="AIza..." value="${escapeHtml(cfg.geminiApiKey)}" />
      </div>
      <div class="field-group">
        <label for="cfgGeminiModel">النموذج</label>
        <select id="cfgGeminiModel" class="select-control" dir="ltr">
          <option value="gemini-4-hydrogen" ${cfg.geminiModel === "gemini-4-hydrogen" ? "selected" : ""}>gemini-4-hydrogen (Balanced — Recommended)</option>
          <option value="gemini-3.5-flash-lite" ${cfg.geminiModel === "gemini-3.5-flash-lite" ? "selected" : ""}>gemini-3.5-flash-lite (Fastest)</option>
          <option value="gemini-4-neon" ${cfg.geminiModel === "gemini-4-neon" ? "selected" : ""}>gemini-4-neon (Deepest Evaluation)</option>
        </select>
      </div>
      <div class="btn-group">
        <button class="btn btn-primary btn-sm" id="saveGeminiBtn">حفظ الإعدادات</button>
        <span id="geminiSaveMsg" class="inline-feedback"></span>
      </div>
      <details class="setup-details">
        <summary>كيفية الحصول على مفتاح Gemini API</summary>
        <ol>
          <li>افتح <code>aistudio.google.com</code> وأنشئ API Key مجاناً.</li>
          <li>الصقه في الحقل أعلاه واضغط حفظ — يُحفظ المفتاح محلياً في متصفحك فقط.</li>
        </ol>
      </details>
    </section>

    <section class="surface settings-card">
      <div class="settings-card-head">
        <h3>المزامنة السحابية عبر Google Drive</h3>
        <p>مزامنة المناهج والتقدم وجدول SM-2 في ملف <code>mutqin-cloud-sync.json</code> داخل AppData الخاص بحسابك لتكملة الدراسة من أي جهاز.</p>
      </div>
      <div class="field-group">
        <label for="cfgGoogleClient">Google OAuth 2.0 Web Client ID</label>
        <input type="text" id="cfgGoogleClient" class="text-input" dir="ltr" placeholder="1234567890-xxxx.apps.googleusercontent.com" value="${escapeHtml(cfg.googleClientId)}" />
      </div>
      <div class="btn-group">
        <button class="btn btn-primary btn-sm" id="saveDriveBtn">حفظ والربط مع Google Drive</button>
        <span id="driveSaveMsg" class="inline-feedback"></span>
      </div>
      <details class="setup-details">
        <summary>خطوات إنشاء Client ID (مرة واحدة)</summary>
        <ol>
          <li>افتح <code>console.cloud.google.com</code> وفعّل <strong>Google Drive API</strong>.</li>
          <li>أنشئ <strong>OAuth Client ID (Web application)</strong>.</li>
          <li>أضف رابط الموقع في <em>Authorized JavaScript origins</em> (مثل <code>http://localhost:8080</code> و <code>https://braabormo.github.io</code>).</li>
          <li>انسخ الـ Client ID هنا واضغط الربط.</li>
        </ol>
      </details>
    </section>

    <section class="surface settings-card">
      <div class="settings-card-head">
        <h3>النسخ الاحتياطي وإدارة البيانات</h3>
        <p>تصدير أو استعادة جميع المناهج وتقدمك بملف JSON واحد.</p>
      </div>
      <div class="btn-group">
        <button class="btn btn-secondary btn-sm" id="settingsExportBtn">${icon("download", 14)}<span>تصدير النسخة الكاملة</span></button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
          ${icon("upload", 14)}<span>استعادة نسخة</span>
          <input type="file" id="restoreBackupInput" accept=".json" style="display:none;" />
        </label>
        <button class="btn btn-danger-ghost btn-sm" id="resetCurrBtn">إعادة ضبط تقدم المنهج الحالي</button>
      </div>
      <span id="backupMsg" class="inline-feedback"></span>
    </section>
  `;

  document.getElementById("saveGeminiBtn").addEventListener("click", () => {
    updateSettings({
      geminiApiKey: document.getElementById("cfgGeminiKey").value.trim(),
      geminiModel: document.getElementById("cfgGeminiModel").value
    });
    updateTopbar();
    document.getElementById("geminiSaveMsg").textContent = "تم الحفظ";
  });

  document.getElementById("saveDriveBtn").addEventListener("click", async () => {
    const cid = document.getElementById("cfgGoogleClient").value.trim();
    updateSettings({ googleClientId: cid });
    const msg = document.getElementById("driveSaveMsg");
    try {
      await handleDriveSignInFlow();
      msg.style.color = "var(--ok-ink)";
      msg.textContent = "تم الربط والمزامنة بنجاح";
    } catch (err) {
      msg.style.color = "var(--err-ink)";
      msg.textContent = err.message;
    }
  });

  document.getElementById("settingsExportBtn").addEventListener("click", triggerBackupDownload);
  document.getElementById("restoreBackupInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        mergeCloudState(JSON.parse(reader.result));
        renderCurriculumSelect();
        updateTopbar();
        document.getElementById("backupMsg").textContent = "تمت استعادة البيانات بنجاح";
      } catch (err) {
        document.getElementById("backupMsg").textContent = `خطأ: ${err.message}`;
      }
    };
    reader.readAsText(file);
  });

  document.getElementById("resetCurrBtn").addEventListener("click", () => {
    if (confirm("هل أنت متأكد من مسح تقدمك في المنهج الحالي؟")) {
      resetActiveProgress();
      updateTopbar();
      document.getElementById("backupMsg").textContent = "تمت إعادة الضبط";
    }
  });
}

async function handleDriveSignInFlow() {
  const cfg = getSettings();
  await signInGoogleDrive(cfg.googleClientId);
  const remote = await pullFromGoogleDrive();
  if (remote) {
    mergeCloudState(remote);
    renderCurriculumSelect();
    renderDashboard();
  }
  await pushToGoogleDrive(getState());
}

function triggerBackupDownload() {
  const blob = new Blob([exportFullBackupJson()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mutqin-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

// ============================================================================
// MODALS & GLOBAL EVENTS
// ============================================================================
function openManageModal() {
  const listEl = document.getElementById("manageCurriculaList");
  const list = getCurricula();
  listEl.innerHTML = list.length
    ? list
        .map(
          (c) => `
        <div class="manage-row">
          <div>
            <strong>${escapeHtml(c.title)}</strong>
            <div class="manage-row-meta">${c.clusters.length} مجموعات · <code>${escapeHtml(c.id)}</code></div>
          </div>
          <div class="btn-group">
            <button class="btn btn-secondary btn-xs" data-exp-c="${escapeHtml(c.id)}">تصدير</button>
            <button class="btn btn-danger-ghost btn-xs" data-del-c="${escapeHtml(c.id)}">حذف</button>
          </div>
        </div>
      `
        )
        .join("")
    : `<p class="muted-copy">لا توجد مناهج محفوظة بعد.</p>`;

  listEl.querySelectorAll("button[data-exp-c]").forEach((b) => {
    b.addEventListener("click", () => {
      const c = getCurricula().find((x) => x.id === b.dataset.expC);
      const blob = new Blob([JSON.stringify(c, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${c.id}.json`;
      a.click();
    });
  });

  listEl.querySelectorAll("button[data-del-c]").forEach((b) => {
    b.addEventListener("click", () => {
      if (confirm("حذف هذا المنهج وتقدمه نهائياً؟")) {
        deleteCurriculum(b.dataset.delC);
        renderCurriculumSelect();
        openManageModal();
        renderDashboard();
      }
    });
  });

  document.getElementById("manageModal").classList.add("open");
}

function bindGlobalEvents() {
  document.querySelectorAll(".nav-item").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.view)));
  document.getElementById("aiBadgeChip").addEventListener("click", () => switchView("settings"));

  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("sidebarBackdrop").classList.toggle("open");
  });
  document.getElementById("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

  document.getElementById("themeToggleBtn").addEventListener("click", () => applyTheme(!document.body.classList.contains("dark-mode")));
  document.getElementById("exportBackupBtn").addEventListener("click", triggerBackupDownload);

  document.getElementById("curriculumSelect").addEventListener("change", (e) => {
    setActiveCurriculum(e.target.value);
    interleaveState.active = false;
    switchView("dashboard");
  });

  document.getElementById("continueStudyBtn").addEventListener("click", () => {
    const curr = getActiveCurriculum();
    if (!curr) { document.getElementById("importModal").classList.add("open"); return; }
    const next = curr.clusters.find((c) => !getClusterProgress(c.id).mastered) || curr.clusters[0];
    if (next) startCluster(next.id);
  });

  document.getElementById("backToDashboardBtn").addEventListener("click", () => switchView("dashboard"));

  document.getElementById("strictModeToggle").addEventListener("change", (e) => {
    const prog = getProgress();
    if (!prog) return;
    prog.strictMode = e.target.checked;
    saveState();
    renderDashboard();
  });

  document.getElementById("downloadDayIcsBtn").addEventListener("click", () => {
    const curr = getActiveCurriculum();
    if (curr) downloadSpacedRepetitionIcs({ courseTitle: curr.shortTitle || curr.title });
  });

  document.getElementById("exportSrsIcsBtn").addEventListener("click", () => {
    const curr = getActiveCurriculum();
    if (curr) downloadSpacedRepetitionIcs({ courseTitle: curr.shortTitle || curr.title, topicName: "SM-2 Review" });
  });
  document.getElementById("exportAnkiBtn").addEventListener("click", () => downloadAnkiTsv(getActiveCurriculum()));
  document.getElementById("srsDueOnlyBtn").addEventListener("click", () => renderSrsView(false));
  document.getElementById("srsPracticeAllBtn").addEventListener("click", () => renderSrsView(true));

  document.getElementById("startInterleaveBtn").addEventListener("click", () => startInterleave(10));
  document.getElementById("startFullMockBtn").addEventListener("click", () => startInterleave(null));

  document.getElementById("driveSignInBtn").addEventListener("click", async () => {
    if (isDriveConnected()) {
      signOutGoogleDrive();
      return;
    }
    const cfg = getSettings();
    if (!cfg.googleClientId) {
      switchView("settings");
      return;
    }
    try {
      await handleDriveSignInFlow();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("driveSyncNowBtn").addEventListener("click", () => {
    pushToGoogleDrive(getState()).catch((e) => alert(e.message));
  });

  // Import Modal
  const closeImport = () => document.getElementById("importModal").classList.remove("open");
  async function loadLibraryCatalog() {
    const sec = document.getElementById("libraryCatalogSection");
    const listEl = document.getElementById("libraryCatalogList");
    if (!sec || !listEl) return;
    try {
      const res = await fetch(`./curricula/catalog.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const items = await res.json();
      if (!Array.isArray(items) || !items.length) return;
      const installedIds = new Set(getCurricula().map((c) => c.id));
      sec.style.display = "flex";
      listEl.innerHTML = items
        .map(
          (item) => `
          <div class="manage-row">
            <div>
              <strong>${escapeHtml(item.title)}</strong>
              <div class="manage-row-meta">${escapeHtml(item.subtitle || "")}</div>
            </div>
            <button class="btn ${installedIds.has(item.id) ? "btn-secondary" : "btn-primary"} btn-xs" data-load-catalog="${escapeHtml(item.path)}">
              ${installedIds.has(item.id) ? "تحديث" : "تحميل"}
            </button>
          </div>`
        )
        .join("");

      listEl.querySelectorAll("button[data-load-catalog]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          btn.textContent = "جاري التحميل...";
          try {
            const sep = btn.dataset.loadCatalog.includes("?") ? "&" : "?";
            const r = await fetch(`${btn.dataset.loadCatalog}${sep}t=${Date.now()}`, { cache: "no-store" });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const parsed = await r.json();
            const check = validateCurriculum(parsed);
            if (!check.valid) throw new Error(check.errors.join(" | "));
            upsertCurriculum(check.normalized, { setActive: true });
            renderCurriculumSelect();
            closeImport();
            switchView("dashboard");
          } catch (err) {
            document.getElementById("importErrorMsg").textContent = `تعذّر التحميل: ${err.message}`;
            btn.disabled = false;
            btn.textContent = "تحميل";
          }
        });
      });
    } catch {
      sec.style.display = "none";
    }
  }

  document.getElementById("openImportModalBtn").addEventListener("click", () => {
    document.getElementById("importErrorMsg").textContent = "";
    loadLibraryCatalog();
    document.getElementById("importModal").classList.add("open");
  });
  document.getElementById("closeImportModalBtn").addEventListener("click", closeImport);
  document.getElementById("cancelImportBtn").addEventListener("click", closeImport);

  document.getElementById("copyMasterPromptBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(MASTER_AI_PROMPT);
      document.getElementById("copyConfirmMsg").textContent = "تم نسخ الأمر القياسي";
    } catch {
      document.getElementById("jsonPasteInput").value = MASTER_AI_PROMPT;
      document.getElementById("copyConfirmMsg").textContent = "وُضع الأمر في الحقل أدناه لنسخه";
    }
  });

  document.getElementById("downloadSchemaBtn").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = "./schema/mutqin-schema-v1.json";
    a.download = "mutqin-schema-v1.json";
    a.click();
  });

  document.getElementById("jsonFileInput").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const lbl = document.getElementById("jsonFileLabel");
    if (lbl) lbl.textContent = f.name;
    const reader = new FileReader();
    reader.onload = () => { document.getElementById("jsonPasteInput").value = reader.result; };
    reader.readAsText(f);
  });

  document.getElementById("confirmImportBtn").addEventListener("click", () => {
    const errEl = document.getElementById("importErrorMsg");
    errEl.textContent = "";
    try {
      const raw = document.getElementById("jsonPasteInput").value.trim();
      const parsed = JSON.parse(raw);
      const result = validateCurriculum(parsed);
      if (!result.valid) {
        errEl.innerHTML = result.errors.map((e) => `• ${escapeHtml(e)}`).join("<br>");
        return;
      }
      upsertCurriculum(result.normalized, { setActive: true });
      renderCurriculumSelect();
      closeImport();
      switchView("dashboard");
    } catch (err) {
      errEl.textContent = `خطأ في صيغة JSON: ${err.message}`;
    }
  });

  // Manage Modal
  document.getElementById("manageCurriculaBtn").addEventListener("click", openManageModal);
  const closeManage = () => document.getElementById("manageModal").classList.remove("open");
  document.getElementById("closeManageModalBtn").addEventListener("click", closeManage);
  document.getElementById("doneManageModalBtn").addEventListener("click", closeManage);
}
