// ============================================================================
// Generic Data-Driven Interactive Widgets for Mutqin Schema v1.0
// Any curriculum JSON can declare: { type: "widget", widgetType: "...", config: {...} }
// Supported types:
//   1. "classifier"      (100% JSON-configured interactive categorization cards)
//   2. "lineFitter"      (Hypothesis + MSE Loss + Gradient Descent Optimizer)
//   3. "curveCompare"    (Underfit vs Good Fit vs Overfit + Unseen Test Points)
//   4. "splitSim"        (Ordered vs Random vs Stratified Data Splitter)
//   5. "confusionMatrix" (Interactive TP/FP/FN/TN + Accuracy Paradox + F1)
//   6. "outlierLab"      (MAE vs RMSE Outlier Sensitivity Simulator)
//   7. "lrSim"           (Gradient Descent Learning Rate α Convergence Simulator)
//   8. "dataTableSteps"  (100% JSON-configured step-by-step table transformer)
// ============================================================================

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mountWidget(containerEl, widgetType, config = {}) {
  if (!containerEl) return;
  switch (widgetType) {
    case "classifier":
      return mountClassifier(containerEl, config);
    case "lineFitter":
      return mountLineFitter(containerEl, config);
    case "curveCompare":
      return mountCurveCompare(containerEl, config);
    case "splitSim":
      return mountSplitSim(containerEl, config);
    case "confusionMatrix":
      return mountConfusionMatrix(containerEl, config);
    case "outlierLab":
      return mountOutlierLab(containerEl, config);
    case "lrSim":
      return mountLrSim(containerEl, config);
    case "dataTableSteps":
      return mountDataTableSteps(containerEl, config);
    default:
      containerEl.innerHTML = `<p style="font-size:0.84rem; color:var(--text-muted);">Widget type "${esc(widgetType)}" is not supported yet.</p>`;
  }
}

// ----------------------------------------------------------------------------
// 1. GENERIC CLASSIFIER (100% JSON-driven!)
// config: { instruction, choices: ["A","B"], items: [{ text, answer, why }] }
// ----------------------------------------------------------------------------
function mountClassifier(el, cfg) {
  const choices = cfg.choices || ["Option A", "Option B"];
  const items = cfg.items || [];
  const solved = {};

  function render() {
    el.innerHTML = `
      ${cfg.instruction ? `<p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:10px;">${esc(cfg.instruction)}</p>` : ""}
      <div class="mini-clf-grid">
        ${items
          .map((item, idx) => {
            const st = solved[idx];
            return `
              <div class="mini-clf-card ${st?.ok ? "solved" : ""}">
                <div style="font-size:0.87rem; font-weight:600;">${esc(item.text)}</div>
                <div class="btn-row">
                  ${choices
                    .map(
                      (ch) => `<button class="btn btn-xs ${st?.picked === ch && st.ok ? "btn-success" : "btn-outline"}" data-idx="${idx}" data-choice="${esc(ch)}">${esc(ch)}</button>`
                    )
                    .join("")}
                </div>
                ${
                  st
                    ? `<div style="font-size:0.79rem; font-weight:600; color:${st.ok ? "var(--green)" : "var(--red)"};">
                        ${st.ok ? "✓ " + esc(item.why || "صحيح!") : "✗ ليست دقيقة — فكّر في الشرط الفاصل وحاول مجدداً."}
                      </div>`
                    : ""
                }
              </div>
            `;
          })
          .join("")}
      </div>
    `;
    el.querySelectorAll("button[data-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        const picked = btn.dataset.choice;
        solved[idx] = { picked, ok: picked === items[idx].answer };
        render();
      });
    });
  }
  render();
}

// ----------------------------------------------------------------------------
// 2. INTERACTIVE HYPOTHESIS + LOSS + GRADIENT DESCENT LINE FITTER
// ----------------------------------------------------------------------------
function mountLineFitter(el, cfg) {
  const pts = cfg.points || [
    { x: 1, y: 2.1 },
    { x: 2, y: 3.3 },
    { x: 3, y: 4.0 },
    { x: 4, y: 5.5 },
    { x: 5, y: 6.2 },
    { x: 6, y: 7.4 }
  ];
  const xLabel = cfg.xLabel || "Size (x)";
  const yLabel = cfg.yLabel || "Price (y)";

  let state = { w: 0.2, b: 0.5, steps: 0 };
  let autoTimer = null;

  function calc(w, b) {
    const n = pts.length;
    let sumSq = 0, gw = 0, gb = 0;
    pts.forEach((p) => {
      const err = w * p.x + b - p.y;
      sumSq += err * err;
      gw += (2 / n) * err * p.x;
      gb += (2 / n) * err;
    });
    return { mse: sumSq / n, gw, gb };
  }

  el.innerHTML = `
    <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:10px;">
      حرّك <code class="en-inline">Weight (w)</code> و <code class="en-inline">Bias (b)</code> بيدك لتصغير الخطوط الحمراء (<code class="en-inline">Loss</code>)، أو شغّل <code class="en-inline">Gradient Descent Optimizer</code> ليضبطها تلقائياً!
    </p>
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="lf-svg" viewBox="0 0 400 220" width="100%" height="220"></svg></div>
      <div class="widget-controls">
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Hypothesis</span><strong class="lf-eq" dir="ltr"></strong></div>
          <div class="mini-kpi"><span>MSE Loss J(θ)</span><strong class="lf-mse"></strong></div>
        </div>
        <label>Weight (w): <strong class="lf-w-val"></strong>
          <input type="range" class="lf-w" min="-0.5" max="2.2" step="0.02" value="0.2" />
        </label>
        <label>Bias (b): <strong class="lf-b-val"></strong>
          <input type="range" class="lf-b" min="-1.0" max="4.0" step="0.05" value="0.5" />
        </label>
        <div class="btn-row">
          <button class="btn btn-primary btn-xs lf-step">▶ خطوة Optimizer</button>
          <button class="btn btn-success btn-xs lf-auto">⚡ درّب تلقائياً</button>
          <button class="btn btn-outline btn-xs lf-reset">إعادة ↻</button>
        </div>
        <div class="lf-log" style="font-size:0.78rem; color:var(--text-muted);">جرّب تحريك السلايدر أو تشغيل المُحسّن!</div>
      </div>
    </div>
  `;

  const svg = el.querySelector(".lf-svg");
  const wSl = el.querySelector(".lf-w");
  const bSl = el.querySelector(".lf-b");
  const logEl = el.querySelector(".lf-log");

  function draw() {
    const { w, b } = state;
    const { mse } = calc(w, b);
    el.querySelector(".lf-w-val").textContent = w.toFixed(2);
    el.querySelector(".lf-b-val").textContent = b.toFixed(2);
    wSl.value = w;
    bSl.value = b;
    el.querySelector(".lf-eq").textContent = `ŷ = ${w.toFixed(2)}x + ${b.toFixed(2)}`;
    const mseEl = el.querySelector(".lf-mse");
    mseEl.textContent = mse.toFixed(3);
    mseEl.style.color = mse < 0.12 ? "var(--green)" : "var(--red)";

    const toX = (x) => 42 + (x / 7) * 335;
    const toY = (y) => 195 - (y / 9) * 175;
    const x1 = 0.2, x2 = 6.6;

    let errs = "", dots = "";
    pts.forEach((p) => {
      const px = toX(p.x), py = toY(p.y), pyHat = toY(w * p.x + b);
      errs += `<line x1="${px}" y1="${py}" x2="${px}" y2="${pyHat}" stroke="#ef4444" stroke-width="2.5" stroke-dasharray="3 2" />`;
      dots += `<circle cx="${px}" cy="${py}" r="5.5" fill="#f8fafc" stroke="#38bdf8" stroke-width="2" />`;
    });

    svg.innerHTML = `
      <line x1="36" y1="195" x2="385" y2="195" stroke="#475569" stroke-width="1.5" />
      <line x1="36" y1="15" x2="36" y2="195" stroke="#475569" stroke-width="1.5" />
      <line x1="${toX(x1)}" y1="${toY(w * x1 + b)}" x2="${toX(x2)}" y2="${toY(w * x2 + b)}" stroke="#38bdf8" stroke-width="3" />
      ${errs}${dots}
      <text x="315" y="212" fill="#94a3b8" font-size="10">${esc(xLabel)} →</text>
      <text x="6" y="22" fill="#94a3b8" font-size="10">${esc(yLabel)}</text>
    `;
  }

  function stepOnce() {
    const lr = 0.04;
    const { gw, gb } = calc(state.w, state.b);
    state.w -= lr * gw;
    state.b -= lr * gb;
    state.steps += 1;
    draw();
    logEl.innerHTML = `<strong>الخطوة #${state.steps}:</strong> حسب الـ Optimizer التدرج <code dir="ltr">∂J/∂w=${gw.toFixed(2)}</code> وعدّل الأوزان عكس الميل فانخفضت الخسارة!`;
  }

  wSl.addEventListener("input", () => { state.w = Number(wSl.value); draw(); });
  bSl.addEventListener("input", () => { state.b = Number(bSl.value); draw(); });
  el.querySelector(".lf-step").addEventListener("click", stepOnce);
  el.querySelector(".lf-auto").addEventListener("click", () => {
    clearInterval(autoTimer);
    let left = 18;
    autoTimer = setInterval(() => {
      if (left-- <= 0 || !document.body.contains(el)) { clearInterval(autoTimer); return; }
      stepOnce();
    }, 80);
  });
  el.querySelector(".lf-reset").addEventListener("click", () => {
    clearInterval(autoTimer);
    state = { w: 0.2, b: 0.5, steps: 0 };
    draw();
    logEl.textContent = "تمت إعادة الأوزان للقيم العشوائية.";
  });

  draw();
}

// ----------------------------------------------------------------------------
// 3. LEARNING RATE (α) CONVERGENCE SIMULATOR
// ----------------------------------------------------------------------------
function mountLrSim(el) {
  el.innerHTML = `
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="lr-svg" viewBox="0 0 400 190" width="100%" height="190"></svg></div>
      <div class="widget-controls">
        <label>Learning Rate <strong class="en-inline">α</strong>: <strong class="lr-val">0.25</strong>
          <input type="range" class="lr-sl" min="0.02" max="1.12" step="0.01" value="0.25" />
        </label>
        <div class="btn-row">
          <button class="btn btn-xs btn-outline" data-v="0.03">Too Low (0.03)</button>
          <button class="btn btn-xs btn-outline" data-v="0.25">Just Right (0.25)</button>
          <button class="btn btn-xs btn-outline" data-v="1.08">Too High (1.08)</button>
        </div>
        <div class="lab-insight lr-msg" style="margin-top:0;"></div>
      </div>
    </div>
  `;
  const svg = el.querySelector(".lr-svg");
  const sl = el.querySelector(".lr-sl");
  const msg = el.querySelector(".lr-msg");

  function draw() {
    const lr = Number(sl.value);
    el.querySelector(".lr-val").textContent = lr.toFixed(2);
    const toX = (t) => 200 + t * 80;
    const toY = (j) => 170 - Math.min(j, 3.1) * 48;
    let d = "";
    for (let t = -2.1; t <= 2.11; t += 0.1) d += (d ? " L " : "M ") + `${toX(t).toFixed(1)} ${toY(t * t).toFixed(1)}`;
    let theta = 1.5;
    const pts = [{ t: theta, j: theta * theta }];
    for (let i = 0; i < 8; i++) {
      theta = theta - lr * (2 * theta);
      if (Math.abs(theta) > 2.3) { pts.push({ t: Math.sign(theta) * 2.1, j: 3.0 }); break; }
      pts.push({ t: theta, j: theta * theta });
    }
    let lines = "", dots = "";
    pts.forEach((p, i) => {
      if (i > 0) lines += `<line x1="${toX(pts[i - 1].t)}" y1="${toY(pts[i - 1].j)}" x2="${toX(p.t)}" y2="${toY(p.j)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 2" />`;
      dots += `<circle cx="${toX(p.t)}" cy="${toY(p.j)}" r="${i === 0 || i === pts.length - 1 ? 5 : 3.5}" fill="${i === 0 ? "#38bdf8" : i === pts.length - 1 ? "#34d399" : "#fbbf24"}" />`;
    });
    svg.innerHTML = `
      <line x1="20" y1="170" x2="380" y2="170" stroke="#475569" stroke-width="1.5" />
      <path d="${d}" fill="none" stroke="#60a5fa" stroke-width="2.5" />
      ${lines}${dots}
      <circle cx="${toX(0)}" cy="${toY(0)}" r="4" fill="#ef4444" />
      <text x="${toX(0) + 7}" y="${toY(0) + 4}" fill="#fca5a5" font-size="10">θ* Minimum</text>
    `;
    if (lr < 0.08) msg.innerHTML = `🐢 <code class="en-inline">Too Low → Slow/Stuck</code>: بطيء جداً ولا يصل للقاع.`;
    else if (lr <= 0.85) msg.innerHTML = `✅ <code class="en-inline">Just Right → Converges</code>: يهبط بسلاسة نحو القاع θ*.`;
    else msg.innerHTML = `💥 <code class="en-inline">Too High → Unstable/Diverges</code>: يقفز فوق القاع وتنفجر الخسارة!`;
  }

  sl.addEventListener("input", draw);
  el.querySelectorAll("button[data-v]").forEach((b) => b.addEventListener("click", () => { sl.value = b.dataset.v; draw(); }));
  draw();
}

// ----------------------------------------------------------------------------
// 4. UNDERFIT / GOOD FIT / OVERFIT + UNSEEN RED POINTS
// ----------------------------------------------------------------------------
function mountCurveCompare(el) {
  let mode = "overfit";
  let showRed = false;
  const trainPts = [[50, 78], [90, 114], [132, 144], [182, 134], [232, 140], [278, 104], [332, 60]];
  const unseenPts = [[70, 94], [156, 140], [254, 122]];

  function render() {
    let path = "", tr = "", te = "", desc = "";
    if (mode === "underfit") {
      path = "M 32 118 L 365 118"; tr = "0.20 (HIGH)"; te = "0.22 (HIGH)";
      desc = `<span class="tag tag-amber">Underfitting — High Bias</span><p style="font-size:0.84rem;">بسيط جداً (Line) فيفشل في التدريب والاختبار معاً.</p>`;
    } else if (mode === "good") {
      path = "M 32 64 Q 188 212 355 52"; tr = "0.06 (LOW)"; te = "0.07 (LOW)";
      desc = `<span class="tag tag-green">Good Fit — Generalizes!</span><p style="font-size:0.84rem;">التقط النمط الحقيقي ويظل دقيقاً على النقاط الحمراء الجديدة.</p>`;
    } else {
      path = "M 50 78 C 65 38, 78 140, 90 114 C 106 88, 118 172, 132 144 C 152 110, 162 62, 182 134 C 202 166, 214 86, 232 140 C 248 174, 262 78, 278 104 C 296 130, 314 42, 332 60";
      tr = "0.00 (Memorized!)"; te = "0.38 (HIGH!)";
      desc = `<span class="tag tag-red">Overfitting — High Variance</span><p style="font-size:0.84rem;">حفظ النقاط السوداء بخطأ 0.00، اكشف النقاط الحمراء لترى انهياره!</p>`;
    }

    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:10px;">
        <button class="btn btn-xs ${mode === "underfit" ? "btn-primary" : "btn-outline"}" data-m="underfit">Model A: Underfit</button>
        <button class="btn btn-xs ${mode === "good" ? "btn-primary" : "btn-outline"}" data-m="good">Model B: Good Fit</button>
        <button class="btn btn-xs ${mode === "overfit" ? "btn-primary" : "btn-outline"}" data-m="overfit">Model C: Overfit</button>
        <button class="btn btn-xs ${showRed ? "btn-success" : "btn-outline"}" data-red="1">${showRed ? "🔴 النقاط الجديدة ظاهرة" : "👁️ اكشف Unseen Data"}</button>
      </div>
      <div class="widget-split">
        <div class="svg-wrapper">
          <svg viewBox="0 0 395 190" width="100%" height="190">
            <line x1="25" y1="175" x2="375" y2="175" stroke="#475569" stroke-width="1.5" />
            <line x1="25" y1="15" x2="25" y2="175" stroke="#475569" stroke-width="1.5" />
            <path d="${path}" fill="none" stroke="#38bdf8" stroke-width="3" />
            ${trainPts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#f8fafc" stroke="#1e293b" stroke-width="2" />`).join("")}
            ${showRed ? unseenPts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#ef4444" stroke="#fff" stroke-width="2" />`).join("") : ""}
          </svg>
        </div>
        <div class="widget-controls">
          ${desc}
          <div class="widget-kpi-row">
            <div class="mini-kpi"><span>Train MSE</span><strong>${tr}</strong></div>
            <div class="mini-kpi"><span>Unseen MSE</span><strong>${showRed ? te : "اكشف النقاط!"}</strong></div>
          </div>
        </div>
      </div>
    `;
    el.querySelectorAll("button[data-m]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.m; render(); }));
    el.querySelector("button[data-red]").addEventListener("click", () => { showRed = !showRed; render(); });
  }
  render();
}

// ----------------------------------------------------------------------------
// 5. ORDERED VS RANDOM VS STRATIFIED SPLITTER
// ----------------------------------------------------------------------------
function mountSplitSim(el) {
  let mode = "ordered";
  let seed = 1;
  const all = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, cls: i < 16 ? "blue" : "red" }));

  function render() {
    let train = [], test = [], msg = "";
    if (mode === "ordered") {
      train = all.slice(0, 16); test = all.slice(16);
      msg = `<span class="tag tag-red">❌ Ordered Bias</span> Train لم ترَ أي عينة حمراء (0/4)!`;
    } else if (mode === "random") {
      const sh = [...all].sort((a, b) => Math.sin(a.id * 97 + seed * 13) - Math.sin(b.id * 97 + seed * 13));
      train = sh.slice(0, 16); test = sh.slice(16);
      const rTest = test.filter((d) => d.cls === "red").length;
      msg = rTest === 0
        ? `<span class="tag tag-red">⚠️ Unlucky Random Cut</span> صفر حالات حمراء في Test! لا يمكن حساب Recall أو F1.`
        : `<span class="tag tag-amber">🎲 Random Cut</span> يوجد ${rTest}/4 حالات حمراء في Test (يتغير بالحظ عند إعادة الخلط).`;
    } else {
      const blues = all.filter((d) => d.cls === "blue");
      const reds = all.filter((d) => d.cls === "red");
      train = [...blues.slice(0, 13), ...reds.slice(0, 3)];
      test = [...blues.slice(13), ...reds.slice(3)];
      msg = `<span class="tag tag-green">✅ Stratified Split</span> يحفظ نفس النسبة (~20% نادر) في Train و Test دائماً!`;
    }

    const dots = (arr) => arr.map((d) => `<span class="data-dot ${d.cls}">${d.cls === "red" ? "!" : ""}</span>`).join("");
    const cnt = (arr) => arr.filter((d) => d.cls === "red").length;

    el.innerHTML = `
      <div class="btn-row">
        <button class="btn btn-xs ${mode === "ordered" ? "btn-primary" : "btn-outline"}" data-m="ordered">1. Ordered</button>
        <button class="btn btn-xs ${mode === "random" ? "btn-primary" : "btn-outline"}" data-m="random">2. Random</button>
        <button class="btn btn-xs ${mode === "stratified" ? "btn-primary" : "btn-outline"}" data-m="stratified">3. Stratified</button>
        ${mode === "random" ? `<button class="btn btn-xs btn-outline" data-reroll="1">🎲 أعد الخلط</button>` : ""}
      </div>
      <div class="dots-arena">
        <div class="split-bucket"><h6><span>Train (80%)</span><span>🔴 ${cnt(train)} / ${train.length}</span></h6><div class="dots-row">${dots(train)}</div></div>
        <div class="split-bucket"><h6><span>Test (20%)</span><span>🔴 ${cnt(test)} / ${test.length}</span></h6><div class="dots-row">${dots(test)}</div></div>
      </div>
      <div class="lab-insight">${msg}</div>
    `;
    el.querySelectorAll("button[data-m]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.m; render(); }));
    const rr = el.querySelector("button[data-reroll]");
    if (rr) rr.addEventListener("click", () => { seed++; render(); });
  }
  render();
}

// ----------------------------------------------------------------------------
// 6. CONFUSION MATRIX & ACCURACY PARADOX
// ----------------------------------------------------------------------------
function mountConfusionMatrix(el) {
  let v = { tp: 0, fp: 0, fn: 1, tn: 99 };

  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:10px;">
      <button class="btn btn-xs btn-outline" data-p="0,0,1,99">99% Lazy Model Trap</button>
      <button class="btn btn-xs btn-outline" data-p="18,2,12,68">Spam Filter (High Precision)</button>
      <button class="btn btn-xs btn-outline" data-p="29,20,1,50">Cancer Test (High Recall)</button>
    </div>
    <div class="widget-split">
      <div class="widget-controls">
        <label><strong class="en-inline">TP</strong>: <strong class="cm-tp">0</strong><input type="range" data-k="tp" min="0" max="100" value="0" /></label>
        <label><strong class="en-inline">FP</strong> (False Alarm): <strong class="cm-fp">0</strong><input type="range" data-k="fp" min="0" max="100" value="0" /></label>
        <label><strong class="en-inline">FN</strong> (Missed Positive): <strong class="cm-fn">1</strong><input type="range" data-k="fn" min="0" max="100" value="1" /></label>
        <label><strong class="en-inline">TN</strong>: <strong class="cm-tn">99</strong><input type="range" data-k="tn" min="0" max="100" value="99" /></label>
      </div>
      <div class="widget-controls">
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Accuracy</span><strong class="o-acc"></strong></div>
          <div class="mini-kpi"><span>Precision</span><strong class="o-prec"></strong></div>
          <div class="mini-kpi"><span>Recall</span><strong class="o-rec"></strong></div>
          <div class="mini-kpi"><span>F1 (Harmonic)</span><strong class="o-f1"></strong></div>
        </div>
        <div class="lab-insight cm-msg" style="margin-top:0;"></div>
      </div>
    </div>
  `;

  function update() {
    const { tp, fp, fn, tn } = v;
    const tot = tp + fp + fn + tn || 1;
    const acc = ((tp + tn) / tot) * 100;
    const prec = tp + fp === 0 ? 0 : (tp / (tp + fp)) * 100;
    const rec = tp + fn === 0 ? 0 : (tp / (tp + fn)) * 100;
    const f1 = prec + rec === 0 ? 0 : (2 * prec * rec) / (prec + rec);
    ["tp", "fp", "fn", "tn"].forEach((k) => {
      el.querySelector(`.cm-${k}`).textContent = v[k];
      el.querySelector(`input[data-k="${k}"]`).value = v[k];
    });
    el.querySelector(".o-acc").textContent = `${acc.toFixed(1)}%`;
    el.querySelector(".o-prec").textContent = `${prec.toFixed(1)}%`;
    el.querySelector(".o-rec").textContent = `${rec.toFixed(1)}%`;
    el.querySelector(".o-f1").textContent = `${f1.toFixed(1)}%`;

    const msg = el.querySelector(".cm-msg");
    if (acc >= 90 && f1 < 30) msg.innerHTML = `🚨 <strong>Accuracy Paradox!</strong> الدقة ${acc.toFixed(1)}% خادعة، لكن <code class="en-inline">F1 = ${f1.toFixed(1)}%</code> فضح الفشل!`;
    else if (prec - rec > 20) msg.innerHTML = `📧 <strong>High Precision:</strong> يقلل الإنذار الكاذب FP (مثالي لـ Spam Filter).`;
    else if (rec - prec > 20) msg.innerHTML = `🩺 <strong>High Recall:</strong> يقلل التفويت FN (مثالي لـ Cancer / Fraud).`;
    else msg.innerHTML = `⚖️ توازن بين Precision و Recall → <code class="en-inline">F1 = ${f1.toFixed(1)}%</code>.`;
  }

  el.querySelectorAll("input[data-k]").forEach((inp) => {
    inp.addEventListener("input", () => { v[inp.dataset.k] = Number(inp.value); update(); });
  });
  el.querySelectorAll("button[data-p]").forEach((b) => {
    b.addEventListener("click", () => {
      const [tp, fp, fn, tn] = b.dataset.p.split(",").map(Number);
      v = { tp, fp, fn, tn };
      update();
    });
  });
  update();
}

// ----------------------------------------------------------------------------
// 7. OUTLIER IMPACT: MAE VS RMSE
// ----------------------------------------------------------------------------
function mountOutlierLab(el) {
  let hasOutlier = false;
  function render() {
    const errs = hasOutlier ? [5000, 8000, 10000, 12000, 15000, 2000000] : [5000, 8000, 10000, 12000, 15000];
    const mae = errs.reduce((a, b) => a + b, 0) / errs.length;
    const rmse = Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length);
    el.innerHTML = `
      <button class="btn btn-xs ${hasOutlier ? "btn-outline" : "btn-primary"}" data-t="1">
        ${hasOutlier ? "🧹 أزل القيمة الشاذة" : "🏰 أضف منزلاً شاذاً واحداً بخطأ $2,000,000"}
      </button>
      <div class="widget-kpi-row" style="margin-top:10px;">
        <div class="mini-kpi"><span>MAE (Robust)</span><strong>$${Math.round(mae).toLocaleString()}</strong></div>
        <div class="mini-kpi"><span>RMSE (Sensitive!)</span><strong style="color:${hasOutlier ? "var(--red)" : "var(--blue)"};">$${Math.round(rmse).toLocaleString()}</strong></div>
      </div>
      <div class="lab-insight">${hasOutlier ? "💥 قيمة شاذة واحدة فجّرت RMSE لأن التربيع يعاقب الأخطاء الضخمة بقسوة!" : "✅ بدون Outliers يتقارب MAE و RMSE."}</div>
    `;
    el.querySelector("button[data-t]").addEventListener("click", () => { hasOutlier = !hasOutlier; render(); });
  }
  render();
}

// ----------------------------------------------------------------------------
// 8. GENERIC STEP-BY-STEP DATA TABLE TRANSFORMER (100% JSON-driven!)
// config: { steps: [{ label, headers, rows: [[...]], caption, isError? }] }
// ----------------------------------------------------------------------------
function mountDataTableSteps(el, cfg) {
  const steps = cfg.steps || [];
  let idx = 0;

  function render() {
    const st = steps[idx];
    if (!st) return;
    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:10px;">
        ${steps
          .map(
            (s, i) => `<button class="btn btn-xs ${i === idx ? (s.isError ? "btn-outline danger-text" : "btn-primary") : "btn-outline"}" data-i="${i}">${esc(s.label)}</button>`
          )
          .join("")}
      </div>
      <div class="compare-table-wrap">
        <table class="compare-table" dir="ltr" style="font-family:'JetBrains Mono',monospace; font-size:0.8rem;">
          <thead><tr>${(st.headers || []).map((h) => `<th style="text-align:left;">${esc(h)}</th>`).join("")}</tr></thead>
          <tbody>
            ${(st.rows || []).map((r) => `<tr>${r.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
      <div class="lab-insight" style="${st.isError ? "background:var(--red-soft); border-color:var(--red); color:var(--red);" : ""}">${esc(st.caption || "")}</div>
    `;
    el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => { idx = Number(b.dataset.i); render(); }));
  }
  render();
}
