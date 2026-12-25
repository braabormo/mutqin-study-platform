// ============================================================================
// مُتقِن — Main Platform Controller (ES Module)
// 100% Universal Curriculum Engine (Mutqin Schema v1.0)
// ============================================================================

import { MASTER_AI_PROMPT, validateCurriculum } from "./schema.js";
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
} from "./storage.js";
import {
  setDriveStatusListener,
  isDriveConnected,
  signInGoogleDrive,
  signOutGoogleDrive,
  pullFromGoogleDrive,
  pushToGoogleDrive
} from "./driveSync.js";
import { gradeActiveRecallWithAI } from "./aiGrader.js";
import { downloadSpacedRepetitionIcs, downloadAnkiTsv } from "./calendarExport.js";
import { mountWidget } from "./widgets.js";

// UI State
let blurTermsMode = false;
let currentStudy = {
  clusterId: null,
  stage: 1, // 1=A (Concepts+MicroChecks), 2=B (AI Active Recall), 3=C (Cluster Quiz)
  quizQueue: [],
  quizIndex: 0,
  selectedOption: null,
  selectedConfidence: null,
  quizFeedback: null,
  aiGrading: false,
  aiResult: null,
  recallDraft: ""
};

let srsState = { dueOnly: true, queue: [], index: 0, revealed: false };
let interleaveState = { active: false, questions: [], index: 0, selectedOption: null, selectedConfidence: null, answered: false, results: [] };
let driveSyncDebounce = null;

// ============================================================================
// HELPERS: ESCAPE & KATEX
// ============================================================================
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderTex(latex, displayMode = false) {
  if (window.katex?.renderToString) {
    try {
      return window.katex.renderToString(latex, { displayMode, throwOnError: false, strict: false });
    } catch {
      return `<code dir="ltr">${escapeHtml(latex)}</code>`;
    }
  }
  return `<code dir="ltr">${escapeHtml(latex)}</code>`;
}

// ============================================================================
// BOOTSTRAP & AUTO-CLOUD SYNC
// ============================================================================
async function boot() {
  loadLocalStore();
  applyTheme(getSettings().darkMode);

  // Load demo onboarding curriculum if user has ZERO curricula yet
  if (getCurricula().length === 0) {
    try {
      const res = await fetch("./curricula/demo-onboarding.json");
      if (res.ok) {
        const demo = await res.json();
        const check = validateCurriculum(demo);
        if (check.valid) upsertCurriculum(check.normalized, { setActive: true, skipCloud: true });
      }
    } catch (e) {
      // Ignore if opened via file:// without server; user can still import JSON
    }
  }

  // Subscribe to state changes -> debounced push to Google Drive if connected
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
    if (dot) dot.className = `sync-status-dot ${status}`;
    if (label) label.textContent = text;
    if (signInBtn && syncNowBtn) {
      signInBtn.textContent = isDriveConnected() ? "☁️ خروج من Drive" : "☁️ ربط Google Drive";
      syncNowBtn.style.display = isDriveConnected() ? "inline-flex" : "none";
    }
  });

  bindGlobalEvents();
  renderCurriculumSelect();
  switchView("dashboard");
}

function applyTheme(isDark) {
  document.body.classList.toggle("dark-mode", Boolean(isDark));
  const btn = document.getElementById("themeToggleBtn");
  if (btn) btn.textContent = isDark ? "☀️ وضع ورقي (أفضل للحفظ)" : "🌙 وضع ليلي";
  updateSettings({ darkMode: Boolean(isDark) });
}

// ============================================================================
// NAVIGATION & TOPBAR
// ============================================================================
function switchView(viewName) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`view-${viewName}`)?.classList.add("active");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  document.getElementById("sidebar").classList.remove("open");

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
  const aiWrap = document.getElementById("aiBadgeChip");
  if (cfg.geminiApiKey) {
    aiChip.textContent = `AI: ${cfg.geminiModel}`;
    aiWrap.classList.add("ai-on");
  } else {
    aiChip.textContent = "AI: محلي (أضف Key)";
    aiWrap.classList.remove("ai-on");
  }

  if (!curr) {
    document.getElementById("activeCurriculumTitle").textContent = "مُتقِن — استورد منهجك الأول";
    document.getElementById("overallProgressBar").style.width = "0%";
    document.getElementById("overallProgressText").textContent = "0%";
    return;
  }

  document.getElementById("activeCurriculumTitle").textContent = curr.title;
  const total = curr.clusters.length;
  const mastered = curr.clusters.filter((c) => getClusterProgress(c.id)?.mastered).length;
  const pct = total ? Math.round((mastered / total) * 100) : 0;

  document.getElementById("overallProgressBar").style.width = `${pct}%`;
  document.getElementById("overallProgressText").textContent = `${pct}% مُتقَن (${mastered}/${total} مجموعات)`;
  document.getElementById("streakCount").textContent = prog?.streak || 0;
  document.getElementById("illusionCount").textContent = (prog?.illusions || []).length;

  const due = getDueFlashcards(curr).length;
  const badge = document.getElementById("srsDueBadge");
  badge.textContent = due;
  badge.style.display = due > 0 ? "inline-block" : "none";
}

// ============================================================================
// VIEW 1: DASHBOARD (CLUSTERS ROADMAP)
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
    document.getElementById("curriculumHeroHeading").textContent = "أهلاً بك في منصة مُتقِن العالمية";
    document.getElementById("curriculumHeroDesc").textContent = "اضغط «+ استيراد منهج JSON» لإدخال أي منهج والبدء بالتعلم النشط فوراً.";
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
    alertBox.innerHTML = `<strong>🚨 تنبيه هام في هذا المنهج:</strong> ${escapeHtml(curr.alertNote)}`;
  } else {
    alertBox.style.display = "none";
  }

  grid.innerHTML = curr.clusters
    .map((cl, idx) => {
      const cp = getClusterProgress(cl.id);
      const unlocked = isClusterUnlocked(idx);
      const badge = cp.mastered
        ? `<span class="tag tag-green">✓ مُتقَنة</span>`
        : unlocked
        ? `<span class="tag tag-blue">🔓 جاهزة</span>`
        : `<span class="tag" style="background:var(--surface-3); color:var(--text-muted);">🔒 مغلقة</span>`;

      return `
        <div class="cluster-card ${cp.mastered ? "mastered" : ""} ${!unlocked ? "locked" : ""}">
          <div class="cluster-top">
            <span class="cluster-num">المجموعة ${cl.number} • ${cl.concepts.length} مفاهيم • ~${cl.estimatedMinutes || 15} د</span>
            ${badge}
          </div>
          <h4>${escapeHtml(cl.title)}</h4>
          <div class="cluster-en-sub">${escapeHtml(cl.enTitle || "")}</div>
          <div class="stage-dots">
            <div class="stage-dot ${cp.stageA ? "done" : ""}">${cp.stageA ? "✓" : "A"} فهم وفحص</div>
            <div class="stage-dot ${cp.stageB ? "done" : ""}">${cp.stageB ? "✓" : "B"} استرجاع AI</div>
            <div class="stage-dot ${cp.stageC ? "done" : ""}">${cp.stageC ? "✓" : "C"} اختبار</div>
          </div>
          <button class="btn ${cp.mastered ? "btn-outline" : "btn-primary"} btn-sm full-width" data-start-cluster="${escapeHtml(cl.id)}" ${!unlocked ? "disabled" : ""}>
            ${!unlocked ? `أكمل المجموعة ${idx} لفتحها 🔒` : cp.mastered ? "مراجعة المجموعة ↻" : "ابدأ المذاكرة ←"}
          </button>
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll("button[data-start-cluster]").forEach((btn) => {
    btn.addEventListener("click", () => startCluster(btn.dataset.startCluster));
  });
}

// ============================================================================
// VIEW 2: CLUSTER STUDY ENGINE (STAGES A -> B -> C)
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
    recallDraft: ""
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

// --- STAGE A: CONCEPTS + BLOCKS + WIDGETS + PER-CONCEPT MICRO-CHECKS ---
function renderBlock(blk, widgetMounts) {
  if (blk.type === "termCards") {
    return `
      <div class="term-cards-grid">
        ${(blk.cards || [])
          .map(
            (c) => `
          <div class="term-card">
            <div class="term-card-en" onclick="this.classList.toggle('unblurred')">${escapeHtml(c.en)}</div>
            ${c.enSub ? `<div class="term-card-en-sub" onclick="this.classList.toggle('unblurred')">${escapeHtml(c.enSub)}</div>` : ""}
            <div class="term-card-ar">${escapeHtml(c.ar)}</div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }
  if (blk.type === "compareTable") {
    return `
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead><tr>${(blk.headers || []).map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
          <tbody>
            ${(blk.rows || [])
              .map(
                (r) => `<tr>${r
                  .map((cell, ci) =>
                    ci === 0
                      ? `<td class="col-en"><span class="en-blur-target" onclick="this.classList.toggle('unblurred')">${escapeHtml(cell)}</span></td>`
                      : `<td>${escapeHtml(cell)}</td>`
                  )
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
            <div class="flow-step-en en-blur-target" onclick="this.classList.toggle('unblurred')">${escapeHtml(st.en)}</div>
            <div class="flow-step-ar">${escapeHtml(st.ar)}</div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }
  if (blk.type === "mathCard") {
    return `
      <div class="math-card">
        <div class="math-display">${renderTex(blk.latex, true)}</div>
        ${
          blk.symbols?.length
            ? `<div style="font-size:0.8rem; font-weight:700; color:var(--blue); margin-bottom:6px;">تفكيك الرموز من الصفر:</div>
               <div class="symbol-grid">
                ${blk.symbols
                  .map(
                    (s) => `
                  <div class="symbol-item">
                    <div class="symbol-pill">${renderTex(s.sym, false)}</div>
                    <div class="symbol-desc"><strong>${escapeHtml(s.name)}</strong><span>${escapeHtml(s.ar)}</span></div>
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
  if (blk.type === "codeBlock") {
    return `
      <div class="formula-box">${escapeHtml(blk.code)}</div>
      ${blk.caption ? `<p style="font-size:0.82rem; color:var(--text-muted);">${escapeHtml(blk.caption)}</p>` : ""}
    `;
  }
  if (blk.type === "widget") {
    const wid = `w-${Math.random().toString(36).slice(2, 9)}`;
    widgetMounts.push({ id: wid, widgetType: blk.widgetType, config: blk.config || {} });
    return `
      <div class="widget-box">
        <div class="widget-head">
          <h5>🎛️ ${escapeHtml(blk.heading || "تطبيق تفاعلي")}</h5>
          <span class="tag tag-green">تفاعل بيدك</span>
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
        <div class="concept-section ${passed ? "passed" : ""}" id="concept-${escapeHtml(k.id)}">
          <div class="concept-head">
            <h4>
              <span class="tag tag-blue">${idx + 1}</span>
              <span>${escapeHtml(k.title)}</span>
              ${k.enTerm ? `<span class="en-inline en-blur-target" onclick="this.classList.toggle('unblurred')">${escapeHtml(k.enTerm)}</span>` : ""}
            </h4>
            ${k.tag ? `<span class="tag tag-blue">${escapeHtml(k.tag)}</span>` : ""}
          </div>

          ${k.story ? `<div class="story-box"><strong>💡 افهمها من الصفر:</strong> ${escapeHtml(k.story)}</div>` : ""}

          ${(k.blocks || []).map((b) => renderBlock(b, widgetMounts)).join("")}

          ${
            k.microCheck
              ? `
              <div class="micro-check-box">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                  <span class="tag ${passed ? "tag-green" : "tag-amber"}">${passed ? "✓ تم اجتياز الفحص الفوري" : "⚡ فحص فهم فوري (Micro-Check EN)"}</span>
                </div>
                <div class="en-question-box">${escapeHtml(k.microCheck.question)}</div>
                <div class="option-list" data-mc-concept="${escapeHtml(k.id)}">
                  ${k.microCheck.options
                    .map(
                      (opt, oi) =>
                        `<button class="option-btn ${passed && oi === k.microCheck.correctIndex ? "correct" : ""}" data-mc-idx="${oi}">${String.fromCharCode(65 + oi)}. ${escapeHtml(opt)}</button>`
                    )
                    .join("")}
                </div>
                <div id="mc-fb-${escapeHtml(k.id)}">
                  ${
                    passed
                      ? `<div class="feedback-box ok">
                          ${k.microCheck.enTakeaway ? `<div class="en-takeaway"><strong>📌 Memorize (EN):</strong> ${escapeHtml(k.microCheck.enTakeaway)}</div>` : ""}
                          <p>${escapeHtml(k.microCheck.arExplanation || "")}</p>
                        </div>`
                      : ""
                  }
                </div>
              </div>
            `
              : ""
          }
        </div>
      `;
    })
    .join("");

  const trapsHtml = (cl.examTraps || []).length
    ? `<div class="trap-box"><strong>🚨 Exam Traps — فخاخ الاختبار في هذه المجموعة:</strong>
        <ul style="padding-right:18px; margin-top:6px;">${cl.examTraps.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
      </div>`
    : "";

  container.innerHTML = `
    <div class="card ${blurTermsMode ? "blur-mode" : ""}" id="studyReadingCard">
      <div class="study-top-bar">
        <div>
          <span class="tag tag-blue">المرحلة A — الفهم المنظّم والفحص الفوري (${passedMicro}/${totalMicro})</span>
          <h3 style="margin-top:6px;">المجموعة ${cl.number}: ${escapeHtml(cl.title)}</h3>
          ${cl.enTitle ? `<div class="study-top-en">${escapeHtml(cl.enTitle)}</div>` : ""}
        </div>
        <button class="btn ${blurTermsMode ? "btn-primary" : "btn-outline"} btn-sm" id="toggleBlurBtn">
          ${blurTermsMode ? "👁️ إظهار المصطلحات الإنجليزية" : "🫣 إخفاء المصطلحات للاختبار السريع"}
        </button>
      </div>

      ${cl.bigPicture ? `<div class="big-picture-box"><strong>🗺️ الصورة الكبيرة:</strong> ${escapeHtml(cl.bigPicture)}</div>` : ""}

      ${conceptsHtml}
      ${trapsHtml}

      <div style="margin-top:22px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding-top:16px; border-top:1px solid var(--border);">
        <span style="font-size:0.84rem; color:var(--text-muted);">
          ${allMicroPassed ? "✅ اجتزت كل فحوصات الفهم الفورية!" : `🔒 أجب على جميع الفحوصات الفورية (${passedMicro}/${totalMicro}) لفتح مرحلة الاسترجاع النشط.`}
        </span>
        <button class="btn btn-primary btn-lg" id="proceedStageBBtn" ${allMicroPassed ? "" : "disabled"}>
          الانتقال للاسترجاع النشط وتقييم الذكاء الاصطناعي (Stage B) ←
        </button>
      </div>
    </div>
  `;

  // Mount generic widgets
  widgetMounts.forEach((w) => mountWidget(document.getElementById(w.id), w.widgetType, w.config));

  document.getElementById("toggleBlurBtn").addEventListener("click", () => {
    blurTermsMode = !blurTermsMode;
    document.getElementById("studyReadingCard").classList.toggle("blur-mode", blurTermsMode);
    const btn = document.getElementById("toggleBlurBtn");
    btn.textContent = blurTermsMode ? "👁️ إظهار المصطلحات الإنجليزية" : "🫣 إخفاء المصطلحات للاختبار السريع";
    btn.className = blurTermsMode ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm";
  });

  // Micro-check click handlers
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
            <div class="feedback-box ok">
              <strong>✓ ممتاز! فهمت هذا المفهوم.</strong>
              ${concept.microCheck.enTakeaway ? `<div class="en-takeaway"><strong>📌 Memorize (EN):</strong> ${escapeHtml(concept.microCheck.enTakeaway)}</div>` : ""}
              <p>${escapeHtml(concept.microCheck.arExplanation || "")}</p>
            </div>
          `;
          if (nowAll) {
            const pBtn = document.getElementById("proceedStageBBtn");
            if (pBtn) pBtn.disabled = false;
          }
        } else {
          fbEl.innerHTML = `<div class="feedback-box err"><strong>✗ ليس دقيقاً بعد</strong> — ارجع للشرح أو المحاكي فوق السطر ثم أعد المحاولة.</div>`;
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

// --- STAGE B: BLANK-PAGE ACTIVE RECALL + GEMINI AI GRADER ---
function renderStageB(cl, container) {
  const ar = cl.activeRecall;
  const minWords = ar.minWords || 15;
  const cfg = getSettings();
  const res = currentStudy.aiResult;

  container.innerHTML = `
    <div class="card">
      <div class="study-top-bar">
        <div>
          <span class="tag tag-amber">المرحلة B — الاسترجاع النشط على ورقة بيضاء + تقييم الذكاء الاصطناعي</span>
          <h3 style="margin-top:6px;">أُخفي الشرح عمداً — اشرح أفكار المجموعة من ذاكرتك!</h3>
          <p style="font-size:0.83rem; color:var(--text-muted); margin-top:4px;">
            ${
              cfg.geminiApiKey
                ? `🤖 <strong>مقيّم Gemini (${escapeHtml(cfg.geminiModel)}) مفعّل!</strong> سيقرأ إجابتك (عربي أو إنجليزي)، يصحّح أخطاءك الفهمية، ويحدد المصطلحات الإنجليزية الناقصة.`
                : `💡 تلميح: يمكنك تفعيل <strong>تقييم Gemini AI المجاني</strong> من تبويب «⚙️ الإعدادات» لتقييم دقة شرحك بذكاء — والآن سيعمل الفاحص التلقائي للمصطلحات الإنجليزية.`
            }
          </p>
        </div>
        <button class="btn btn-ghost btn-sm" id="backToStageABtn">← مراجعة الشرح</button>
      </div>

      <div class="feynman-prompt">📝 ${escapeHtml(ar.prompt)}</div>

      <textarea id="recallTextarea" class="recall-input" placeholder="اكتب شرحك من ذاكرتك هنا (عربي مع تضمين المصطلحات الإنجليزية الأساسية، أو إنجليزي كامل)...">${escapeHtml(currentStudy.recallDraft)}</textarea>

      <div class="word-meter">
        <span id="recallWordMeter">عدد الكلمات: 0 / ${minWords}</span>
        <span id="recallLockBadge" class="tag tag-amber">🔒 اكتب ${minWords} كلمة على الأقل</span>
      </div>

      <div class="btn-row">
        <button id="gradeRecallBtn" class="btn btn-primary btn-lg" disabled>
          ${currentStudy.aiGrading ? "⏳ جاري التقييم بالذكاء الاصطناعي..." : cfg.geminiApiKey ? "🤖 قيّم إجابتي بالذكاء الاصطناعي (Gemini)" : "✓ افحص مصطلحاتي واكشف النموذج"}
        </button>
        ${!cfg.geminiApiKey ? `<button class="btn btn-outline btn-sm" id="goSettingsForAiBtn">⚙️ تفعيل Gemini AI</button>` : ""}
      </div>

      ${res ? renderAiGradeResult(res, ar) : ""}
    </div>
  `;

  const ta = document.getElementById("recallTextarea");
  const btn = document.getElementById("gradeRecallBtn");

  function updateCount() {
    currentStudy.recallDraft = ta.value;
    const words = ta.value.trim().split(/\s+/).filter(Boolean).length;
    document.getElementById("recallWordMeter").textContent = `عدد الكلمات: ${words} / ${minWords}`;
    const ok = words >= minWords && !currentStudy.aiGrading;
    btn.disabled = !ok;
    const badge = document.getElementById("recallLockBadge");
    badge.textContent = words >= minWords ? "🔓 جاهز للتقييم!" : `🔒 اكتب ${minWords} كلمة على الأقل`;
    badge.className = words >= minWords ? "tag tag-green" : "tag tag-amber";
  }

  ta.addEventListener("input", updateCount);
  updateCount();

  document.getElementById("backToStageABtn").addEventListener("click", () => {
    currentStudy.stage = 1;
    renderStudyStage();
  });

  document.getElementById("goSettingsForAiBtn")?.addEventListener("click", () => switchView("settings"));

  btn.addEventListener("click", async () => {
    currentStudy.aiGrading = true;
    btn.disabled = true;
    btn.textContent = "⏳ جاري تحليل إجابتك...";

    const result = await gradeActiveRecallWithAI({
      apiKey: cfg.geminiApiKey,
      model: cfg.geminiModel,
      clusterTitle: `${cl.title} (${cl.enTitle || ""})`,
      prompt: ar.prompt,
      referenceAnswer: ar.referenceAnswer,
      requiredTerms: ar.requiredTerms || [],
      userAnswer: ta.value
    });

    currentStudy.aiGrading = false;
    currentStudy.aiResult = result;
    const cp = getClusterProgress(cl.id);
    cp.aiScore = result.score;
    saveState();
    renderStudyStage();
  });

  // Bind post-grade actions if result rendered
  document.getElementById("proceedStageCStrong")?.addEventListener("click", () => finishStageB(cl, true));
  document.getElementById("proceedStageCWeak")?.addEventListener("click", () => finishStageB(cl, false));
}

function renderAiGradeResult(res, ar) {
  const reqTerms = ar.requiredTerms || [];
  const lowerDraft = (currentStudy.recallDraft || "").toLowerCase();
  const scoreColor = res.score >= 80 ? "var(--green)" : res.score >= 60 ? "var(--amber-text)" : "var(--red)";

  return `
    <div class="ai-grade-card">
      <div class="ai-score-banner">
        <div>
          <span class="tag ${res.mode === "ai" ? "tag-green" : "tag-blue"}">
            ${res.mode === "ai" ? `🤖 تقييم Gemini (${escapeHtml(res.modelUsed)})` : "📋 تقييم تلقائي محلي (بدون API Key)"}
          </span>
          ${res.apiError ? `<p style="font-size:0.78rem; color:var(--red); margin-top:4px;">تنبيه API: ${escapeHtml(res.apiError)} (تم استخدام الفاحص المحلي تلقائياً)</p>` : ""}
        </div>
        <div class="ai-score-num" style="color:${scoreColor};">${res.score}%</div>
      </div>

      <div class="ai-cols">
        <div class="ai-box-ok">
          <strong style="color:var(--green);">✓ ما أصبت فيه:</strong>
          <ul style="padding-right:16px; margin-top:6px;">
            ${(res.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
          </ul>
        </div>
        <div class="ai-box-gap">
          <strong style="color:var(--red);">⚠️ الفجوات وما يحتاج تثبيتاً:</strong>
          <ul style="padding-right:16px; margin-top:6px;">
            ${(res.gaps || []).map((g) => `<li>${escapeHtml(g)}</li>`).join("")}
          </ul>
        </div>
      </div>

      ${
        reqTerms.length
          ? `<strong style="font-size:0.83rem; color:var(--blue);">المصطلحات الإنجليزية المطلوبة في الاختبار:</strong>
             <div class="kw-chips">
               ${reqTerms
                 .map((t) => {
                   const hit = lowerDraft.includes(t.toLowerCase()) && !(res.missingEnglishTerms || []).includes(t);
                   return `<span class="kw-chip ${hit ? "hit" : "miss"}">${hit ? "✓" : "✗"} ${escapeHtml(t)}</span>`;
                 })
                 .join("")}
             </div>`
          : ""
      }

      ${
        res.followUpQuestion
          ? `<div class="illusion-alert"><strong>🎯 سؤال متابعة لإغلاق الفجوة:</strong> ${escapeHtml(res.followUpQuestion)}</div>`
          : ""
      }

      <div style="margin-top:14px;">
        <strong style="font-size:0.84rem; color:var(--green);">✓ الإجابة النموذجية بالإنجليزية (للمقارنة والحفظ):</strong>
        <div class="en-takeaway" style="line-height:1.65;">${escapeHtml(ar.referenceAnswer)}</div>
      </div>

      <div class="btn-row" style="margin-top:16px;">
        <button class="btn btn-primary" id="proceedStageCStrong">فهمت وتذكرت الأساسيات — انتقل لاختبار المجموعة (Stage C) ←</button>
        <button class="btn btn-outline" id="proceedStageCWeak">نسيت عدة نقاط — أضف البطاقات للمراجعة الفورية وانتقل</button>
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

// --- STAGE C: CLUSTER MASTERY QUIZ + CONFIDENCE CALIBRATION ---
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
      <div class="card" style="text-align:center; padding:36px 26px;">
        <div style="font-size:3rem; margin-bottom:10px;">🏆</div>
        <h3 style="color:var(--green); font-size:1.38rem;">أحسنت! أتقنت المجموعة ${cl.number}: ${escapeHtml(cl.title)}</h3>
        <p style="color:var(--text-muted); max-width:560px; margin:10px auto 20px;">
          أتممت الفهم التفاعلي + الاسترجاع النشط + اختبار المجموعة بالإنجليزية. أُضيفت ${(cl.flashcards || []).length} بطاقة لنظام التكرار المتباعد SM-2.
        </p>
        <div class="btn-row" style="justify-content:center;">
          <button class="btn btn-outline" id="downloadClusterIcsBtn">📅 أضف تذكيرات تقويم لهذه المجموعة (1-3-7-14 يوم)</button>
          ${
            nextCl
              ? `<button class="btn btn-primary btn-lg" id="goNextClusterBtn">المجموعة التالية: ${escapeHtml(nextCl.title)} ←</button>`
              : `<button class="btn btn-primary btn-lg" id="goInterleaveFinalBtn">🎉 أكملت كل المجموعات! ابدأ الاختبار المتداخل ←</button>`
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
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <span class="tag tag-blue">المرحلة C — اختبار إتقان المجموعة + معايرة الثقة</span>
        <span class="tag tag-amber">Question ${currentStudy.quizIndex + 1} / ${queue.length}</span>
      </div>

      <div class="en-question-box">${escapeHtml(q.question)}</div>

      <div class="option-list" id="quizOptions">
        ${q.options
          .map((opt, oi) => {
            let cls = "option-btn";
            if (!answered && currentStudy.selectedOption === oi) cls += " selected";
            if (answered) {
              if (oi === q.correctIndex) cls += " correct";
              else if (oi === currentStudy.selectedOption) cls += " wrong";
            }
            return `<button class="${cls}" data-oi="${oi}" ${answered ? "disabled" : ""}>${String.fromCharCode(65 + oi)}. ${escapeHtml(opt)}</button>`;
          })
          .join("")}
      </div>

      ${
        !answered
          ? `
          <div class="confidence-row">
            <span>🎯 ثقتك في الإجابة (لكشف أوهام الإتقان):</span>
            <button class="conf-btn ${currentStudy.selectedConfidence === "high" ? "active" : ""}" data-c="high">متأكد 100%</button>
            <button class="conf-btn ${currentStudy.selectedConfidence === "medium" ? "active" : ""}" data-c="medium">أظن ذلك</button>
            <button class="conf-btn ${currentStudy.selectedConfidence === "low" ? "active" : ""}" data-c="low">تخمين</button>
          </div>
          <button class="btn btn-primary" id="submitQuizBtn" ${currentStudy.selectedOption === null || !currentStudy.selectedConfidence ? "disabled" : ""}>
            تأكيد الإجابة
          </button>
        `
          : `
          <div class="feedback-box ${currentStudy.quizFeedback.isCorrect ? "ok" : "err"}">
            <strong>${currentStudy.quizFeedback.isCorrect ? "✓ Correct! إجابة صحيحة" : "✗ Incorrect — أُعيد السؤال لنهاية الاختبار لتثبيته"}</strong>
            ${q.enTakeaway ? `<div class="en-takeaway"><strong>📌 Exam Rule (EN):</strong> ${escapeHtml(q.enTakeaway)}</div>` : ""}
            <p style="margin-top:6px;">${escapeHtml(q.arExplanation || "")}</p>
            ${
              currentStudy.quizFeedback.isIllusion
                ? `<div class="illusion-alert"><strong>⚠️ تم رصد «وهم إتقان»!</strong> كنت متأكداً 100% لكن الإجابة خاطئة — سُجل في لوحة التشخيص وجُدولت البطاقات للمراجعة الآن.</div>`
                : ""
            }
            <button class="btn btn-primary" style="margin-top:12px;" id="nextQuizBtn">السؤال التالي ←</button>
          </div>
        `
      }
    </div>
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
    (c.flashcards || []).forEach((fc) => list.push({ ...fc, clusterTitle: `Cluster ${c.number}: ${c.enTitle || c.title}` }));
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
  document.getElementById("srsDueOnlyBtn").className = srsState.dueOnly ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm";
  document.getElementById("srsPracticeAllBtn").className = !srsState.dueOnly ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm";
  renderSrsCard();
}

function renderSrsCard() {
  const container = document.getElementById("srsContainer");
  const curr = getActiveCurriculum();
  if (!curr || !srsState.queue.length || srsState.index >= srsState.queue.length) {
    const allCount = getAllFlashcards(curr).length;
    container.innerHTML = `
      <div class="card srs-card">
        <div style="font-size:2.6rem; margin-bottom:10px;">✨</div>
        <h3>${srsState.dueOnly ? "لا توجد بطاقات مستحقة الآن!" : "أنهيت مراجعة كل بطاقات المنهج!"}</h3>
        <p style="color:var(--text-muted); margin:10px auto 18px; max-width:500px;">
          يمكنك التدرّب على كل بطاقات المنهج (${allCount}) الآن أو تصدير تذكيرات التقويم (.ics) حتى لا تنسى المراجعة في الأيام القادمة.
        </p>
        <div class="btn-row" style="justify-content:center;">
          ${allCount ? `<button class="btn btn-primary" id="srsAllNowBtn">مراجعة كل البطاقات (${allCount})</button>` : ""}
          <button class="btn btn-outline" id="srsBackDashBtn">العودة للخريطة</button>
        </div>
      </div>
    `;
    document.getElementById("srsAllNowBtn")?.addEventListener("click", () => renderSrsView(true));
    document.getElementById("srsBackDashBtn")?.addEventListener("click", () => switchView("dashboard"));
    return;
  }

  const card = srsState.queue[srsState.index];
  container.innerHTML = `
    <div class="card srs-card">
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
        <span class="tag tag-blue" dir="ltr">${escapeHtml(card.clusterTitle)}</span>
        <span class="tag tag-amber">Card ${srsState.index + 1} / ${srsState.queue.length}</span>
      </div>
      <div class="srs-front">${escapeHtml(card.front)}</div>
      ${
        !srsState.revealed
          ? `<p style="font-size:0.83rem; color:var(--text-muted); margin-bottom:14px;">🧠 استرجع الإجابة بالإنجليزية في ذهنك أولاً!</p>
             <button class="btn btn-primary btn-lg" id="revealSrsBtn">Show Answer</button>`
          : `<div class="srs-back">
              <strong style="color:var(--green); display:block; margin-bottom:6px;">✓ Answer (Memorize):</strong>
              <p style="white-space:pre-line; font-size:0.95rem;">${escapeHtml(card.back)}</p>
              ${card.arHint ? `<div class="srs-back-ar"><strong>💡 الفهم بالعربي:</strong> ${escapeHtml(card.arHint)}</div>` : ""}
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
  if (!curr) { container.innerHTML = `<div class="card">استورد منهجاً أولاً.</div>`; return; }
  if (!interleaveState.active) {
    const totalQ = curr.clusters.reduce((a, c) => a + (c.quiz?.length || 0), 0);
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:34px;">
        <div style="font-size:2.6rem; margin-bottom:10px;">🔀</div>
        <h3>Interleaved Comprehensive Mock Exam</h3>
        <p style="color:var(--text-muted); max-width:560px; margin:10px auto 20px;">
          يخلط ${totalQ} سؤالاً من جميع مجموعات المنهج بلا عناوين لتدريب دماغك على التمييز السريع مع معايرة الثقة.
        </p>
        <button class="btn btn-primary btn-lg" id="launchInt10Btn">ابدأ جلسة متداخلة (10 أسئلة) ←</button>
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
  curr.clusters.forEach((c) => (c.quiz || []).forEach((q) => pool.push({ ...q, clusterTitle: `Cluster ${c.number}: ${c.enTitle || c.title}` })));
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
      <div class="card">
        <div style="text-align:center; margin-bottom:18px;">
          <div style="font-size:2.6rem;">${pct >= 80 ? "🎯" : "💪"}</div>
          <h3>النتيجة: ${ok} / ${total} (${pct}%)</h3>
          <p style="color:var(--text-muted);">${ill ? `⚠️ رُصدت ${ill} حالة وهم إتقان` : "ممتاز! صفر أوهام إتقان."}</p>
        </div>
        ${interleaveState.results
          .filter((r) => !r.isCorrect)
          .map(
            (r) => `<div class="feedback-box err" style="margin-bottom:10px;">
              <span class="tag tag-blue" dir="ltr">${escapeHtml(r.clusterTitle)}</span>
              <div class="en-question-box" style="font-size:0.92rem;">${escapeHtml(r.question)}</div>
              <div class="en-takeaway"><strong>✓ Correct:</strong> ${escapeHtml(r.correctText)}</div>
              <p style="font-size:0.84rem;">${escapeHtml(r.arExplanation || "")}</p>
            </div>`
          )
          .join("")}
        <div class="btn-row" style="justify-content:center; margin-top:16px;">
          <button class="btn btn-primary" id="reIntBtn">جلسة جديدة ↻</button>
          <button class="btn btn-outline" id="goAnaBtn">لوحة التشخيص</button>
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
    <div class="card">
      <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
        <span class="tag tag-amber">🔀 Topic Hidden (Interleaving)</span>
        <span class="tag tag-blue">Question ${interleaveState.index + 1} / ${interleaveState.questions.length}</span>
      </div>
      <div class="en-question-box">${escapeHtml(q.question)}</div>
      <div class="option-list" id="intOpts">
        ${q.options
          .map((opt, oi) => {
            let cls = "option-btn";
            if (!ans && interleaveState.selectedOption === oi) cls += " selected";
            if (ans) {
              if (oi === q.correctIndex) cls += " correct";
              else if (oi === interleaveState.selectedOption) cls += " wrong";
            }
            return `<button class="${cls}" data-oi="${oi}" ${ans ? "disabled" : ""}>${String.fromCharCode(65 + oi)}. ${escapeHtml(opt)}</button>`;
          })
          .join("")}
      </div>
      ${
        !ans
          ? `<div class="confidence-row">
              <span>🎯 ثقتك:</span>
              <button class="conf-btn ${interleaveState.selectedConfidence === "high" ? "active" : ""}" data-c="high">متأكد 100%</button>
              <button class="conf-btn ${interleaveState.selectedConfidence === "medium" ? "active" : ""}" data-c="medium">أظن ذلك</button>
              <button class="conf-btn ${interleaveState.selectedConfidence === "low" ? "active" : ""}" data-c="low">تخمين</button>
            </div>
            <button class="btn btn-primary" id="subIntBtn" ${interleaveState.selectedOption === null || !interleaveState.selectedConfidence ? "disabled" : ""}>تحقق</button>`
          : `<div class="feedback-box ${interleaveState.selectedOption === q.correctIndex ? "ok" : "err"}">
              <span class="tag tag-blue" dir="ltr">${escapeHtml(q.clusterTitle)}</span>
              ${q.enTakeaway ? `<div class="en-takeaway"><strong>📌 Exam Rule:</strong> ${escapeHtml(q.enTakeaway)}</div>` : ""}
              <p>${escapeHtml(q.arExplanation || "")}</p>
              <button class="btn btn-primary" style="margin-top:10px;" id="nxtIntBtn">السؤال التالي ←</button>
            </div>`
      }
    </div>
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
      if (isIllusion) prog.illusions.push({ question: q.question, clusterTitle: q.clusterTitle, chosenText: q.options[interleaveState.selectedOption], correctText: q.options[q.correctIndex], explanation: q.arExplanation || "", timestamp: Date.now() });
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
  if (!curr || !prog) { container.innerHTML = `<div class="card">لا توجد بيانات بعد.</div>`; return; }

  const acc = prog.totalAnswered ? Math.round((prog.totalCorrect / prog.totalAnswered) * 100) : 0;
  const mastered = curr.clusters.filter((c) => getClusterProgress(c.id).mastered).length;
  const illusions = prog.illusions || [];

  container.innerHTML = `
    <div class="analytics-grid">
      <div class="kpi-card"><span>المجموعات المُتقَنة</span><strong>${mastered} / ${curr.clusters.length}</strong></div>
      <div class="kpi-card"><span>دقة الاختبارات (EN)</span><strong>${acc}%</strong></div>
      <div class="kpi-card"><span>بطاقات نشطة في SM-2</span><strong>${Object.keys(prog.srs || {}).length}</strong></div>
      <div class="kpi-card" style="border-color:var(--amber-border);"><span>أوهام الإتقان</span><strong style="color:var(--amber-text);">${illusions.length}</strong></div>
    </div>
    <div class="card">
      <h4 style="margin-bottom:12px;">⚠️ سجل أوهام الإتقان (ثقة 100% + إجابة خاطئة)</h4>
      ${
        illusions.length === 0
          ? `<p style="color:var(--text-muted); font-size:0.89rem;">لم تُرصد أوهام إتقان بعد.</p>`
          : illusions.slice().reverse().map((it) => `
              <div class="feedback-box err" style="margin-bottom:10px;">
                <span class="tag tag-blue">${escapeHtml(it.clusterTitle)}</span>
                <div class="en-question-box" style="font-size:0.93rem;">${escapeHtml(it.question)}</div>
                <div class="en-takeaway" style="color:var(--red);">✗ Your Confident Answer: ${escapeHtml(it.chosenText)}</div>
                <div class="en-takeaway" style="color:var(--green);">✓ Correct Answer: ${escapeHtml(it.correctText)}</div>
                <p style="font-size:0.84rem;">${escapeHtml(it.explanation)}</p>
              </div>`).join("")
      }
    </div>
  `;
}

// ============================================================================
// VIEW 6: SETTINGS (GEMINI AI + GOOGLE DRIVE + BACKUP/RESTORE)
// ============================================================================
function renderSettings() {
  const cfg = getSettings();
  const container = document.getElementById("settingsContainer");

  container.innerHTML = `
    <div class="card settings-card">
      <h4>🤖 1. تقييم الاسترجاع النشط بالذكاء الاصطناعي (Gemini API)</h4>
      <p>يُستخدم فقط في المرحلة B لتقييم كتابتك على الورقة البيضاء وإرجاع درجة الفهم والفجوات والمصطلحات الإنجليزية الناقصة.</p>
      <div class="field-group">
        <label>Gemini API Key (يُحفظ في متصفحك فقط)</label>
        <input type="password" id="cfgGeminiKey" class="text-input" dir="ltr" placeholder="AIza..." value="${escapeHtml(cfg.geminiApiKey)}" />
      </div>
      <div class="field-group">
        <label>النموذج (Current Gemini Models)</label>
        <select id="cfgGeminiModel" class="select-input" dir="ltr">
          <option value="gemini-4-hydrogen" ${cfg.geminiModel === "gemini-4-hydrogen" ? "selected" : ""}>gemini-4-hydrogen (Balanced &amp; Fast — Recommended)</option>
          <option value="gemini-3.5-flash-lite" ${cfg.geminiModel === "gemini-3.5-flash-lite" ? "selected" : ""}>gemini-3.5-flash-lite (Ultra-Fast &amp; Lowest Cost)</option>
          <option value="gemini-4-neon" ${cfg.geminiModel === "gemini-4-neon" ? "selected" : ""}>gemini-4-neon (Deepest Evaluation)</option>
        </select>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary btn-sm" id="saveGeminiBtn">حفظ إعدادات Gemini ✓</button>
        <span id="geminiSaveMsg" class="copy-msg" style="margin-top:0;"></span>
      </div>
      <div class="help-steps">
        <ol>
          <li>احصل على مفتاح API مجاني من <strong>Google AI Studio (aistudio.google.com)</strong>.</li>
          <li>الصقه هنا واضغط حفظ — سيتحول مؤشر الأعلى إلى <strong>AI مفعّل</strong> فوراً.</li>
        </ol>
      </div>
    </div>

    <div class="card settings-card">
      <h4>☁️ 2. المزامنة السحابية عبر Google Drive</h4>
      <p>احفظ كل مناهجك المستوردة وتقدمك وجدول SM-2 على Google Drive في ملف مخفي آمن <code>mutqin-cloud-sync.json</code> لتكمل من أي جوال أو لابتوب.</p>
      <div class="field-group">
        <label>Google OAuth 2.0 Web Client ID</label>
        <input type="text" id="cfgGoogleClient" class="text-input" dir="ltr" placeholder="1234567890-xxxx.apps.googleusercontent.com" value="${escapeHtml(cfg.googleClientId)}" />
      </div>
      <div class="btn-row">
        <button class="btn btn-primary btn-sm" id="saveDriveBtn">حفظ والربط مع Google Drive</button>
        <span id="driveSaveMsg" class="copy-msg" style="margin-top:0;"></span>
      </div>
      <div class="help-steps">
        <strong>خطوات الحصول على Client ID (مرة واحدة — مجاني):</strong>
        <ol>
          <li>افتح <strong>console.cloud.google.com</strong> ← أنشئ مشروعاً ← فعّل <strong>Google Drive API</strong>.</li>
          <li>من Credentials أنشئ <strong>OAuth Client ID (Web application)</strong>.</li>
          <li>في <em>Authorized JavaScript origins</em> أضف رابط موقعك (مثل <code>http://localhost:8080</code> ورابط <code>https://username.github.io</code>).</li>
          <li>انسخ الـ Client ID هنا واضغط الربط!</li>
        </ol>
      </div>
    </div>

    <div class="card settings-card">
      <h4>💾 3. النسخ الاحتياطي الكامل واستعادة التقدم</h4>
      <p>تصدير أو استيراد ملف واحد يضم كل المناهج والتقدم (بديل فوري يعمل حتى بدون Drive).</p>
      <div class="btn-row">
        <button class="btn btn-outline btn-sm" id="settingsExportBtn">⬇️ تصدير كل بياناتي (.json)</button>
        <label class="btn btn-outline btn-sm" style="cursor:pointer;">
          ⬆️ استعادة نسخة (.json)
          <input type="file" id="restoreBackupInput" accept=".json" style="display:none;" />
        </label>
        <button class="btn btn-ghost btn-sm danger-text" id="resetCurrBtn">مسح تقدم المنهج الحالي</button>
      </div>
      <span id="backupMsg" class="copy-msg"></span>
    </div>
  `;

  document.getElementById("saveGeminiBtn").addEventListener("click", () => {
    updateSettings({
      geminiApiKey: document.getElementById("cfgGeminiKey").value.trim(),
      geminiModel: document.getElementById("cfgGeminiModel").value
    });
    updateTopbar();
    document.getElementById("geminiSaveMsg").textContent = "✓ تم الحفظ!";
  });

  document.getElementById("saveDriveBtn").addEventListener("click", async () => {
    const cid = document.getElementById("cfgGoogleClient").value.trim();
    updateSettings({ googleClientId: cid });
    const msg = document.getElementById("driveSaveMsg");
    try {
      await handleDriveSignInFlow();
      msg.style.color = "var(--green)";
      msg.textContent = "✓ تم الربط والمزامنة مع Google Drive!";
    } catch (err) {
      msg.style.color = "var(--red)";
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
        document.getElementById("backupMsg").textContent = "✓ تمت استعادة المناهج والتقدم بنجاح!";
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
      document.getElementById("backupMsg").textContent = "تمت إعادة الضبط.";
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
  a.download = `mutqin-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; background:var(--surface-2); border:1px solid var(--border); border-radius:9px;">
          <div>
            <strong>${escapeHtml(c.title)}</strong>
            <div style="font-size:0.78rem; color:var(--text-muted);">${c.clusters.length} مجموعات • id: <code>${escapeHtml(c.id)}</code></div>
          </div>
          <div class="btn-row">
            <button class="btn btn-outline btn-xs" data-exp-c="${escapeHtml(c.id)}">تصدير JSON</button>
            <button class="btn btn-ghost btn-xs danger-text" data-del-c="${escapeHtml(c.id)}">حذف</button>
          </div>
        </div>
      `
        )
        .join("")
    : `<p style="color:var(--text-muted);">لا توجد مناهج محفوظة بعد.</p>`;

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
  document.getElementById("mobileMenuBtn").addEventListener("click", () => document.getElementById("sidebar").classList.toggle("open"));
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

  // Google Drive quick button in sidebar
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
  document.getElementById("openImportModalBtn").addEventListener("click", () => {
    document.getElementById("importErrorMsg").textContent = "";
    document.getElementById("importModal").classList.add("open");
  });
  document.getElementById("closeImportModalBtn").addEventListener("click", closeImport);
  document.getElementById("cancelImportBtn").addEventListener("click", closeImport);

  document.getElementById("copyMasterPromptBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(MASTER_AI_PROMPT);
      document.getElementById("copyConfirmMsg").textContent = "✓ تم نسخ Master AI Prompt! أرسله مع أي ملف PDF أو سلايدات.";
    } catch {
      document.getElementById("jsonPasteInput").value = MASTER_AI_PROMPT;
      document.getElementById("copyConfirmMsg").textContent = "تم وضع الأمر في الصندوق أدناه لنسخه.";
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
      errEl.textContent = `خطأ JSON: ${err.message}`;
    }
  });

  // Manage Curricula Modal
  document.getElementById("manageCurriculaBtn").addEventListener("click", openManageModal);
  document.getElementById("closeManageModalBtn").addEventListener("click", () => document.getElementById("manageModal").classList.remove("open"));
  document.getElementById("doneManageModalBtn").addEventListener("click", () => document.getElementById("manageModal").classList.remove("open"));
}

window.addEventListener("load", boot);
