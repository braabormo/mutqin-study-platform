// ============================================================================
// Generic Data-Driven Interactive Widgets for Mutqin Schema v1.0
// Clean, architectural styling — zero emojis, crisp SVG visuals.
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
    case "logLossSim":
      return mountLogLossSim(containerEl, config);
    case "regLambdaSim":
      return mountRegLambdaSim(containerEl, config);
    case "svmMarginSim":
      return mountSvmMarginSim(containerEl, config);
    case "giniSim":
      return mountGiniSim(containerEl, config);
    case "activationSim":
      return mountActivationSim(containerEl, config);
    case "paramCounterSim":
      return mountParamCounterSim(containerEl, config);
    case "optimizerSim":
      return mountOptimizerSim(containerEl, config);
    default:
      containerEl.innerHTML = `<p style="font-size:0.84rem; color:var(--ink-muted);">Widget "${esc(widgetType)}" is not supported.</p>`;
  }
}

// 1. GENERIC CLASSIFIER (100% JSON-driven)
function mountClassifier(el, cfg) {
  const choices = cfg.choices || ["Option A", "Option B"];
  const items = cfg.items || [];
  const solved = {};

  function render() {
    el.innerHTML = `
      ${cfg.instruction ? `<p style="font-size:0.84rem; color:var(--ink-secondary); margin-bottom:12px;">${esc(cfg.instruction)}</p>` : ""}
      <div class="mini-clf-grid">
        ${items
          .map((item, idx) => {
            const st = solved[idx];
            return `
              <div class="mini-clf-card ${st?.ok ? "solved" : ""}">
                <div style="font-size:0.86rem; font-weight:600; color:var(--ink-primary);">${esc(item.text)}</div>
                <div class="btn-row">
                  ${choices
                    .map(
                      (ch) => `<button class="btn btn-xs ${st?.picked === ch && st.ok ? "btn-success" : "btn-secondary"}" data-idx="${idx}" data-choice="${esc(ch)}">${esc(ch)}</button>`
                    )
                    .join("")}
                </div>
                ${
                  st
                    ? `<div style="font-size:0.78rem; font-weight:500; color:${st.ok ? "var(--ok-ink)" : "var(--err-ink)"};">
                        ${st.ok ? esc(item.why || "إجابة صحيحة.") : "ليست دقيقة — فكّر في الشرط الفاصل وأعد المحاولة."}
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

// 2. HYPOTHESIS + LOSS + GRADIENT DESCENT LINE FITTER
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
    <p style="font-size:0.84rem; color:var(--ink-secondary); margin-bottom:12px;">
      حرّك <code class="en-inline">Weight (w)</code> و <code class="en-inline">Bias (b)</code> لتصغير الخطوط الحمراء (<code class="en-inline">Loss</code>)، أو شغّل <code class="en-inline">Gradient Descent</code> لتحديث الأوزان تلقائياً.
    </p>
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="lf-svg" viewBox="0 0 400 220" width="100%" height="220"></svg></div>
      <div class="widget-controls">
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Hypothesis</span><strong class="lf-eq" dir="ltr"></strong></div>
          <div class="mini-kpi"><span>MSE Loss J(θ)</span><strong class="lf-mse"></strong></div>
        </div>
        <label>Weight (w): <strong class="lf-w-val tabular"></strong>
          <input type="range" class="lf-w" min="-0.5" max="2.2" step="0.02" value="0.2" />
        </label>
        <label>Bias (b): <strong class="lf-b-val tabular"></strong>
          <input type="range" class="lf-b" min="-1.0" max="4.0" step="0.05" value="0.5" />
        </label>
        <div class="btn-row">
          <button class="btn btn-primary btn-xs lf-step">خطوة Optimizer</button>
          <button class="btn btn-secondary btn-xs lf-auto">تدريب تلقائي</button>
          <button class="btn btn-ghost btn-xs lf-reset">إعادة</button>
        </div>
        <div class="lf-log lab-insight">جرّب تحريك المعاملات أو تشغيل المُحسّن لمراقبة انخفاض الخسارة.</div>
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
    mseEl.style.color = mse < 0.12 ? "var(--ok-ink)" : "var(--err-ink)";

    const toX = (x) => 42 + (x / 7) * 335;
    const toY = (y) => 195 - (y / 9) * 175;
    const x1 = 0.2, x2 = 6.6;

    let errs = "", dots = "";
    pts.forEach((p) => {
      const px = toX(p.x), py = toY(p.y), pyHat = toY(w * p.x + b);
      errs += `<line x1="${px}" y1="${py}" x2="${px}" y2="${pyHat}" stroke="#C53030" stroke-width="1.8" stroke-dasharray="3 2" />`;
      dots += `<circle cx="${px}" cy="${py}" r="4.5" fill="var(--bg-surface)" stroke="var(--accent)" stroke-width="2" />`;
    });

    svg.innerHTML = `
      <line x1="36" y1="195" x2="385" y2="195" stroke="var(--border-strong)" stroke-width="1.2" />
      <line x1="36" y1="15" x2="36" y2="195" stroke="var(--border-strong)" stroke-width="1.2" />
      <line x1="${toX(x1)}" y1="${toY(w * x1 + b)}" x2="${toX(x2)}" y2="${toY(w * x2 + b)}" stroke="var(--accent)" stroke-width="2.5" />
      ${errs}${dots}
      <text x="322" y="212" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">${esc(xLabel)}</text>
      <text x="8" y="22" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">${esc(yLabel)}</text>
    `;
  }

  function stepOnce() {
    const lr = 0.04;
    const { gw, gb } = calc(state.w, state.b);
    state.w -= lr * gw;
    state.b -= lr * gb;
    state.steps += 1;
    draw();
    logEl.innerHTML = `الخطوة ${state.steps}: التدرّج <code dir="ltr">∂J/∂w = ${gw.toFixed(2)}</code> — عُدّلت الأوزان عكس الميل فانخفضت الخسارة.`;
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
    logEl.textContent = "تمت إعادة الأوزان إلى القيم الابتدائية.";
  });

  draw();
}

// 3. LEARNING RATE (α) CONVERGENCE SIMULATOR
function mountLrSim(el) {
  el.innerHTML = `
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="lr-svg" viewBox="0 0 400 190" width="100%" height="190"></svg></div>
      <div class="widget-controls">
        <label>Learning Rate <strong class="en-inline">α</strong>: <strong class="lr-val tabular">0.25</strong>
          <input type="range" class="lr-sl" min="0.02" max="1.12" step="0.01" value="0.25" />
        </label>
        <div class="btn-row">
          <button class="btn btn-xs btn-secondary" data-v="0.03">Too Low (0.03)</button>
          <button class="btn btn-xs btn-secondary" data-v="0.25">Balanced (0.25)</button>
          <button class="btn btn-xs btn-secondary" data-v="1.08">Too High (1.08)</button>
        </div>
        <div class="lab-insight lr-msg"></div>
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
      if (i > 0) lines += `<line x1="${toX(pts[i - 1].t)}" y1="${toY(pts[i - 1].j)}" x2="${toX(p.t)}" y2="${toY(p.j)}" stroke="#B45309" stroke-width="1.8" stroke-dasharray="4 2" />`;
      dots += `<circle cx="${toX(p.t)}" cy="${toY(p.j)}" r="${i === 0 || i === pts.length - 1 ? 4.5 : 3}" fill="${i === 0 ? "var(--accent)" : i === pts.length - 1 ? "var(--ok-dot)" : "#D97706"}" />`;
    });
    svg.innerHTML = `
      <line x1="20" y1="170" x2="380" y2="170" stroke="var(--border-strong)" stroke-width="1.2" />
      <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.2" />
      ${lines}${dots}
      <circle cx="${toX(0)}" cy="${toY(0)}" r="3.5" fill="var(--err-dot)" />
      <text x="${toX(0) + 7}" y="${toY(0) + 4}" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">θ* Minimum</text>
    `;
    if (lr < 0.08) msg.innerHTML = `<code class="en-inline">Too Low → Slow</code>: خطوات صغيرة جداً تؤخر الوصول إلى القاع.`;
    else if (lr <= 0.85) msg.innerHTML = `<code class="en-inline">Balanced → Converges</code>: يهبط بسلاسة نحو القاع θ*.`;
    else msg.innerHTML = `<code class="en-inline">Too High → Diverges</code>: يتجاوز القاع وتتزايد الخسارة بعدم استقرار.`;
  }

  sl.addEventListener("input", draw);
  el.querySelectorAll("button[data-v]").forEach((b) => b.addEventListener("click", () => { sl.value = b.dataset.v; draw(); }));
  draw();
}

// 4. UNDERFIT / GOOD FIT / OVERFIT
function mountCurveCompare(el) {
  let mode = "overfit";
  let showRed = false;
  const trainPts = [[50, 78], [90, 114], [132, 144], [182, 134], [232, 140], [278, 104], [332, 60]];
  const unseenPts = [[70, 94], [156, 140], [254, 122]];

  function render() {
    let path = "", tr = "", te = "", desc = "";
    if (mode === "underfit") {
      path = "M 32 118 L 365 118"; tr = "0.20 (HIGH)"; te = "0.22 (HIGH)";
      desc = `<span class="chip chip-term">Underfitting — High Bias</span><p style="font-size:0.83rem; color:var(--ink-secondary);">نموذج أبسط من اللازم؛ يفشل في التدريب والاختبار معاً.</p>`;
    } else if (mode === "good") {
      path = "M 32 64 Q 188 212 355 52"; tr = "0.06 (LOW)"; te = "0.07 (LOW)";
      desc = `<span class="chip chip-ok">Good Fit — Generalizes</span><p style="font-size:0.83rem; color:var(--ink-secondary);">التقط النمط الحقيقي ويحافظ على دقة عالية على البيانات الجديدة.</p>`;
    } else {
      path = "M 50 78 C 65 38, 78 140, 90 114 C 106 88, 118 172, 132 144 C 152 110, 162 62, 182 134 C 202 166, 214 86, 232 140 C 248 174, 262 78, 278 104 C 296 130, 314 42, 332 60";
      tr = "0.00 (Memorized)"; te = "0.38 (HIGH)";
      desc = `<span class="chip chip-err">Overfitting — High Variance</span><p style="font-size:0.83rem; color:var(--ink-secondary);">حفظ نقاط التدريب بدقة 0.00؛ اكشف النقاط الجديدة لترى فشله في التعميم.</p>`;
    }

    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:12px;">
        <button class="btn btn-xs ${mode === "underfit" ? "btn-primary" : "btn-secondary"}" data-m="underfit">Underfit</button>
        <button class="btn btn-xs ${mode === "good" ? "btn-primary" : "btn-secondary"}" data-m="good">Good Fit</button>
        <button class="btn btn-xs ${mode === "overfit" ? "btn-primary" : "btn-secondary"}" data-m="overfit">Overfit</button>
        <button class="btn btn-xs ${showRed ? "btn-success" : "btn-ghost"}" data-red="1">${showRed ? "إخفاء Unseen Data" : "إظهار Unseen Data"}</button>
      </div>
      <div class="widget-split">
        <div class="svg-wrapper">
          <svg viewBox="0 0 395 190" width="100%" height="190">
            <line x1="25" y1="175" x2="375" y2="175" stroke="var(--border-strong)" stroke-width="1.2" />
            <line x1="25" y1="15" x2="25" y2="175" stroke="var(--border-strong)" stroke-width="1.2" />
            <path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.5" />
            ${trainPts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="var(--bg-surface)" stroke="var(--ink-primary)" stroke-width="2" />`).join("")}
            ${showRed ? unseenPts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="var(--err-dot)" stroke="var(--bg-surface)" stroke-width="1.8" />`).join("") : ""}
          </svg>
        </div>
        <div class="widget-controls">
          ${desc}
          <div class="widget-kpi-row">
            <div class="mini-kpi"><span>Train MSE</span><strong>${tr}</strong></div>
            <div class="mini-kpi"><span>Unseen MSE</span><strong>${showRed ? te : "مخفي"}</strong></div>
          </div>
        </div>
      </div>
    `;
    el.querySelectorAll("button[data-m]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.m; render(); }));
    el.querySelector("button[data-red]").addEventListener("click", () => { showRed = !showRed; render(); });
  }
  render();
}

// 5. ORDERED VS RANDOM VS STRATIFIED SPLITTER
function mountSplitSim(el) {
  let mode = "ordered";
  let seed = 1;
  const all = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, cls: i < 16 ? "blue" : "red" }));

  function render() {
    let train = [], test = [], msg = "";
    if (mode === "ordered") {
      train = all.slice(0, 16); test = all.slice(16);
      msg = `<span class="chip chip-err">Ordered Bias</span> مجموعة التدريب لم تشاهد أي عينة نادرة (0/4).`;
    } else if (mode === "random") {
      const sh = [...all].sort((a, b) => Math.sin(a.id * 97 + seed * 13) - Math.sin(b.id * 97 + seed * 13));
      train = sh.slice(0, 16); test = sh.slice(16);
      const rTest = test.filter((d) => d.cls === "red").length;
      msg = rTest === 0
        ? `<span class="chip chip-err">Unlucky Cut</span> صفر عينات نادرة في Test — يتعذر حساب Recall أو F1.`
        : `<span class="chip chip-term">Random Cut</span> يوجد ${rTest}/4 عينات نادرة في Test وتتغير النسبة مع كل خلط.`;
    } else {
      const blues = all.filter((d) => d.cls === "blue");
      const reds = all.filter((d) => d.cls === "red");
      train = [...blues.slice(0, 13), ...reds.slice(0, 3)];
      test = [...blues.slice(13), ...reds.slice(3)];
      msg = `<span class="chip chip-ok">Stratified Split</span> يحافظ على نسبة الفئة النادرة (~20%) في Train و Test بدقة.`;
    }

    const dots = (arr) => arr.map((d) => `<span class="data-dot ${d.cls}"></span>`).join("");
    const cnt = (arr) => arr.filter((d) => d.cls === "red").length;

    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:12px;">
        <button class="btn btn-xs ${mode === "ordered" ? "btn-primary" : "btn-secondary"}" data-m="ordered">1. Ordered</button>
        <button class="btn btn-xs ${mode === "random" ? "btn-primary" : "btn-secondary"}" data-m="random">2. Random</button>
        <button class="btn btn-xs ${mode === "stratified" ? "btn-primary" : "btn-secondary"}" data-m="stratified">3. Stratified</button>
        ${mode === "random" ? `<button class="btn btn-xs btn-ghost" data-reroll="1">إعادة الخلط</button>` : ""}
      </div>
      <div class="dots-arena">
        <div class="split-bucket">
          <div class="split-bucket-head"><span>Train (80%)</span><span class="tabular">Rare: ${cnt(train)} / ${train.length}</span></div>
          <div class="dots-row">${dots(train)}</div>
        </div>
        <div class="split-bucket">
          <div class="split-bucket-head"><span>Test (20%)</span><span class="tabular">Rare: ${cnt(test)} / ${test.length}</span></div>
          <div class="dots-row">${dots(test)}</div>
        </div>
      </div>
      <div class="lab-insight">${msg}</div>
    `;
    el.querySelectorAll("button[data-m]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.m; render(); }));
    const rr = el.querySelector("button[data-reroll]");
    if (rr) rr.addEventListener("click", () => { seed++; render(); });
  }
  render();
}

// 6. CONFUSION MATRIX & ACCURACY PARADOX
function mountConfusionMatrix(el) {
  let v = { tp: 0, fp: 0, fn: 1, tn: 99 };

  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px;">
      <button class="btn btn-xs btn-secondary" data-p="0,0,1,99">99% Lazy Model Trap</button>
      <button class="btn btn-xs btn-secondary" data-p="18,2,12,68">Spam Filter (Precision)</button>
      <button class="btn btn-xs btn-secondary" data-p="29,20,1,50">Medical Screening (Recall)</button>
    </div>
    <div class="widget-split">
      <div class="widget-controls">
        <label><strong class="en-inline">TP</strong>: <strong class="cm-tp tabular">0</strong><input type="range" data-k="tp" min="0" max="100" value="0" /></label>
        <label><strong class="en-inline">FP</strong> (False Alarm): <strong class="cm-fp tabular">0</strong><input type="range" data-k="fp" min="0" max="100" value="0" /></label>
        <label><strong class="en-inline">FN</strong> (Missed Positive): <strong class="cm-fn tabular">1</strong><input type="range" data-k="fn" min="0" max="100" value="1" /></label>
        <label><strong class="en-inline">TN</strong>: <strong class="cm-tn tabular">99</strong><input type="range" data-k="tn" min="0" max="100" value="99" /></label>
      </div>
      <div class="widget-controls">
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Accuracy</span><strong class="o-acc"></strong></div>
          <div class="mini-kpi"><span>Precision</span><strong class="o-prec"></strong></div>
          <div class="mini-kpi"><span>Recall</span><strong class="o-rec"></strong></div>
          <div class="mini-kpi"><span>F1 Score</span><strong class="o-f1"></strong></div>
        </div>
        <div class="lab-insight cm-msg"></div>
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
    if (acc >= 90 && f1 < 30) msg.innerHTML = `<strong>Accuracy Paradox:</strong> الدقة ${acc.toFixed(1)}% مضللة بينما <code class="en-inline">F1 = ${f1.toFixed(1)}%</code> يكشف الفشل.`;
    else if (prec - rec > 20) msg.innerHTML = `<strong>High Precision:</strong> تقليل الإنذارات الكاذبة FP (مناسب لـ Spam Filter).`;
    else if (rec - prec > 20) msg.innerHTML = `<strong>High Recall:</strong> تقليل الحالات المفقودة FN (مناسب لـ Medical / Fraud).`;
    else msg.innerHTML = `توازن بين Precision و Recall بقيمة <code class="en-inline">F1 = ${f1.toFixed(1)}%</code>.`;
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

// 7. OUTLIER IMPACT: MAE VS RMSE
function mountOutlierLab(el) {
  let hasOutlier = false;
  function render() {
    const errs = hasOutlier ? [5000, 8000, 10000, 12000, 15000, 2000000] : [5000, 8000, 10000, 12000, 15000];
    const mae = errs.reduce((a, b) => a + b, 0) / errs.length;
    const rmse = Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length);
    el.innerHTML = `
      <button class="btn btn-xs ${hasOutlier ? "btn-secondary" : "btn-primary"}" data-t="1">
        ${hasOutlier ? "إزالة القيمة الشاذة" : "إضافة قيمة شاذة بخطأ $2,000,000"}
      </button>
      <div class="widget-kpi-row" style="margin-top:12px;">
        <div class="mini-kpi"><span>MAE (Robust)</span><strong>$${Math.round(mae).toLocaleString()}</strong></div>
        <div class="mini-kpi"><span>RMSE (Sensitive)</span><strong style="color:${hasOutlier ? "var(--err-ink)" : "var(--accent)"};">$${Math.round(rmse).toLocaleString()}</strong></div>
      </div>
      <div class="lab-insight">${hasOutlier ? "قيمة شاذة واحدة رفعت RMSE بشكل حاد لأن التربيع يضاعف عقوبة الأخطاء الكبيرة." : "بدون قيم شاذة يتقارب MAE و RMSE."}</div>
    `;
    el.querySelector("button[data-t]").addEventListener("click", () => { hasOutlier = !hasOutlier; render(); });
  }
  render();
}

// 8. STEP-BY-STEP DATA TABLE TRANSFORMER (100% JSON-driven)
function mountDataTableSteps(el, cfg) {
  const steps = cfg.steps || [];
  let idx = 0;

  function render() {
    const st = steps[idx];
    if (!st) return;
    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:12px;">
        ${steps
          .map(
            (s, i) => `<button class="btn btn-xs ${i === idx ? "btn-primary" : "btn-secondary"}" data-i="${i}">${esc(s.label)}</button>`
          )
          .join("")}
      </div>
      <div class="table-scroll">
        <table class="compare-table" dir="ltr" style="font-family:var(--font-mono); font-size:0.79rem;">
          <thead><tr>${(st.headers || []).map((h) => `<th style="text-align:left;">${esc(h)}</th>`).join("")}</tr></thead>
          <tbody>
            ${(st.rows || []).map((r) => `<tr>${r.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
      <div class="lab-insight ${st.isError ? "err" : ""}">${esc(st.caption || "")}</div>
    `;
    el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => { idx = Number(b.dataset.i); render(); }));
  }
  render();
}


// 9. BINARY CROSS-ENTROPY (LOG LOSS) VS MSE SIMULATOR
function mountLogLossSim(el) {
  let yTrue = 1;
  let yHat = 0.85;

  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px;">
      <button class="btn btn-xs btn-primary ll-y" data-y="1">True Label y = 1</button>
      <button class="btn btn-xs btn-secondary ll-y" data-y="0">True Label y = 0</button>
      <button class="btn btn-xs btn-ghost ll-preset" data-p="0.99">ŷ = 0.99</button>
      <button class="btn btn-xs btn-ghost ll-preset" data-p="0.50">ŷ = 0.50</button>
      <button class="btn btn-xs btn-ghost ll-preset" data-p="0.01">ŷ = 0.01</button>
    </div>
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="ll-svg" viewBox="0 0 400 190" width="100%" height="190"></svg></div>
      <div class="widget-controls">
        <label>Predicted Probability <strong class="en-inline">ŷ</strong>: <strong class="ll-p-val tabular">0.85</strong>
          <input type="range" class="ll-sl" min="0.01" max="0.99" step="0.01" value="0.85" />
        </label>
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Log Loss (BCE)</span><strong class="ll-bce tabular"></strong></div>
          <div class="mini-kpi"><span>MSE (y - ŷ)²</span><strong class="ll-mse tabular"></strong></div>
        </div>
        <div class="lab-insight ll-msg"></div>
      </div>
    </div>
  `;

  const svg = el.querySelector(".ll-svg");
  const sl = el.querySelector(".ll-sl");
  const bceEl = el.querySelector(".ll-bce");
  const mseEl = el.querySelector(".ll-mse");
  const msgEl = el.querySelector(".ll-msg");

  function draw() {
    el.querySelector(".ll-p-val").textContent = yHat.toFixed(2);
    sl.value = yHat;
    el.querySelectorAll(".ll-y").forEach((b) => {
      const active = Number(b.dataset.y) === yTrue;
      b.classList.toggle("btn-primary", active);
      b.classList.toggle("btn-secondary", !active);
    });

    const pCorrect = yTrue === 1 ? yHat : 1 - yHat;
    const bce = -Math.log(pCorrect);
    const mse = Math.pow(yTrue - yHat, 2);
    bceEl.textContent = bce.toFixed(3);
    bceEl.style.color = bce > 1.5 ? "var(--err-ink)" : bce < 0.25 ? "var(--ok-ink)" : "var(--accent)";
    mseEl.textContent = mse.toFixed(3);

    const toX = (p) => 42 + p * 330;
    const toY = (l) => 168 - Math.min(l, 4.8) * 31;

    let dBce = "", dMse = "";
    for (let p = 0.01; p <= 0.991; p += 0.02) {
      const pc = yTrue === 1 ? p : 1 - p;
      const lb = -Math.log(pc);
      const lm = Math.pow(yTrue - p, 2);
      dBce += (dBce ? " L " : "M ") + `${toX(p).toFixed(1)} ${toY(lb).toFixed(1)}`;
      dMse += (dMse ? " L " : "M ") + `${toX(p).toFixed(1)} ${toY(lm).toFixed(1)}`;
    }

    svg.innerHTML = `
      <line x1="42" y1="168" x2="378" y2="168" stroke="var(--border-strong)" stroke-width="1.2" />
      <line x1="42" y1="14" x2="42" y2="168" stroke="var(--border-strong)" stroke-width="1.2" />
      <path d="${dMse}" fill="none" stroke="var(--ink-muted)" stroke-width="1.8" stroke-dasharray="4 3" />
      <path d="${dBce}" fill="none" stroke="var(--err-dot)" stroke-width="2.4" />
      <circle cx="${toX(yHat)}" cy="${toY(bce)}" r="5" fill="var(--err-dot)" stroke="var(--bg-surface)" stroke-width="1.8" />
      <circle cx="${toX(yHat)}" cy="${toY(mse)}" r="4" fill="var(--ink-muted)" stroke="var(--bg-surface)" stroke-width="1.5" />
      <text x="42" y="184" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">0.0</text>
      <text x="198" y="184" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">0.5</text>
      <text x="358" y="184" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">1.0</text>
      <text x="278" y="26" fill="var(--err-ink)" font-size="10" font-family="IBM Plex Mono, monospace">Log Loss</text>
      <text x="278" y="42" fill="var(--ink-muted)" font-size="10" font-family="IBM Plex Mono, monospace">--- MSE</text>
    `;

    if (pCorrect >= 0.85) {
      msgEl.innerHTML = `<strong>توقع صحيح وواثق:</strong> العقوبة شبه معدومة (<code class="en-inline">${bce.toFixed(2)}</code>).`;
    } else if (pCorrect >= 0.4) {
      msgEl.innerHTML = `<strong>توقع متردد (${Math.round(pCorrect * 100)}% للفئة الصحيحة):</strong> عقوبة متوسطة (<code class="en-inline">${bce.toFixed(2)}</code>) تحفّز النموذج على زيادة الثقة.`;
    } else {
      msgEl.innerHTML = `<strong>كارثة ثقة خاطئة!</strong> لاحظ كيف تنفجر <code class="en-inline">Log Loss = ${bce.toFixed(2)}</code> بينما <code class="en-inline">MSE = ${mse.toFixed(2)}</code> لا تتجاوز 1 أبداً.`;
    }
  }

  sl.addEventListener("input", () => { yHat = Number(sl.value); draw(); });
  el.querySelectorAll(".ll-y").forEach((b) => b.addEventListener("click", () => { yTrue = Number(b.dataset.y); draw(); }));
  el.querySelectorAll(".ll-preset").forEach((b) => b.addEventListener("click", () => { yHat = Number(b.dataset.p); draw(); }));
  draw();
}

// 10. REGULARIZATION LAMBDA: RIDGE (L2) VS LASSO (L1)
function mountRegLambdaSim(el) {
  let type = "l2";
  let lam = 1.5;

  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px;">
      <button class="btn btn-xs btn-primary reg-t" data-t="l2">Ridge (L2 — Weight Decay)</button>
      <button class="btn btn-xs btn-secondary reg-t" data-t="l1">Lasso (L1 — Sparsity)</button>
    </div>
    <div class="widget-controls">
      <label>Regularization Strength <strong class="en-inline">λ</strong>: <strong class="reg-lam-val tabular">1.5</strong>
        <input type="range" class="reg-sl" min="0" max="8" step="0.2" value="1.5" />
      </label>
      <div class="reg-bars"></div>
      <div class="lab-insight reg-msg"></div>
    </div>
  `;

  const sl = el.querySelector(".reg-sl");
  const barsEl = el.querySelector(".reg-bars");
  const msgEl = el.querySelector(".reg-msg");
  const baseWeights = [
    { name: "w₁ (Area — Strong)", w0: 8.5 },
    { name: "w₂ (Location — Medium)", w0: 4.2 },
    { name: "w₃ (Wall Color — Noise)", w0: 1.6 },
    { name: "w₄ (House ID — Noise)", w0: 0.9 }
  ];

  function draw() {
    el.querySelector(".reg-lam-val").textContent = lam.toFixed(1);
    el.querySelectorAll(".reg-t").forEach((b) => {
      const active = b.dataset.t === type;
      b.classList.toggle("btn-primary", active);
      b.classList.toggle("btn-secondary", !active);
    });

    const computed = baseWeights.map((item) => {
      let w;
      if (type === "l2") {
        w = item.w0 / (1 + 0.45 * lam);
      } else {
        w = Math.max(0, item.w0 - 0.65 * lam);
      }
      return { ...item, w };
    });

    const zeros = computed.filter((c) => c.w === 0).length;
    barsEl.innerHTML = computed
      .map((c) => {
        const pct = Math.min(100, (c.w / 9) * 100);
        const isZero = c.w === 0;
        return `
          <div style="margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:3px;">
              <span dir="ltr" style="font-family:var(--font-mono); color:${isZero ? "var(--ink-muted)" : "var(--ink-primary)"};">${esc(c.name)}</span>
              <strong class="tabular" dir="ltr" style="color:${isZero ? "var(--err-ink)" : "var(--accent)"};">${isZero ? "0.00 (DROPPED)" : c.w.toFixed(2)}</strong>
            </div>
            <div style="height:8px; background:var(--bg-subtle); border-radius:4px; overflow:hidden; border:1px solid var(--border-subtle);">
              <div style="width:${pct.toFixed(1)}%; height:100%; background:${isZero ? "transparent" : "var(--accent)"}; transition:width 0.15s;"></div>
            </div>
          </div>
        `;
      })
      .join("");

    if (lam === 0) {
      msgEl.innerHTML = `<code class="en-inline">λ = 0</code>: انحدار خطي عادي بدون عقوبة — الأوزان الضوضائية تبقى كبيرة (خطر Overfitting).`;
    } else if (lam >= 6.5) {
      msgEl.innerHTML = `<code class="en-inline">High λ (${lam.toFixed(1)})</code>: عقوبة قاسية جداً تقلّص حتى الميزات القوية ← خطر <strong>Underfitting</strong>!`;
    } else if (type === "l2") {
      msgEl.innerHTML = `<strong>Ridge (L2):</strong> تقلصت كل الأوزان بنعومة نحو الصفر لكن ولا وزن وصل لصفر تام (${zeros}/4 أصفار). ممتاز عند وجود ميزات مترابطة.`;
    } else {
      msgEl.innerHTML = `<strong>Lasso (L1):</strong> تم تصفير <strong>${zeros} من 4</strong> ميزات بالضبط (<code class="en-inline">Sparsity / Feature Selection</code>) مع الإبقاء على الميزات الأهم فقط.`;
    }
  }

  sl.addEventListener("input", () => { lam = Number(sl.value); draw(); });
  el.querySelectorAll(".reg-t").forEach((b) => b.addEventListener("click", () => { type = b.dataset.t; draw(); }));
  draw();
}

// 11. SVM SOFT MARGIN & HYPERPARAMETER C SIMULATOR
function mountSvmMarginSim(el) {
  let mode = "small";

  const reds = [[75, 48], [105, 36], [118, 66], [150, 52]];
  const blues = [[255, 138], [285, 165], [315, 148], [340, 126]];
  const outlier = [242, 118]; // noisy red point sitting near blues!

  function render() {
    let boundary, m1, m2, svCoords, msg;
    if (mode === "small") {
      // Wide margin, ignores the single noisy red outlier (slack xi)
      boundary = [45, 175, 355, 25];
      m1 = [20, 140, 315, 0];
      m2 = [85, 195, 385, 50];
      svCoords = [[150, 52], [255, 138]];
      msg = `<span class="chip chip-ok">Small C (Soft & Wide)</span> يسمح بانتهاك واحد <code class="en-inline">ξᵢ</code> للنقطة الشاذة ويحافظ على <strong>هامش أمان واسع</strong> ← تعميم أفضل!`;
    } else {
      // Large C: strict, twists hyperplane to classify outlier -> narrow margin, overfit!
      boundary = [125, 190, 310, 10];
      m1 = [110, 190, 295, 10];
      m2 = [140, 190, 325, 10];
      svCoords = [outlier, [255, 138]];
      msg = `<span class="chip chip-err">Large C (Strict & Narrow)</span> يرفض أي خطأ فيضيق الهامش ويميل الخط لاحتواء النقطة الشاذة ← <strong>خطر Overfitting</strong>!`;
    }

    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:12px;">
        <button class="btn btn-xs ${mode === "small" ? "btn-primary" : "btn-secondary"}" data-m="small">Small C (Wider Margin)</button>
        <button class="btn btn-xs ${mode === "large" ? "btn-primary" : "btn-secondary"}" data-m="large">Large C (Strict / Narrow)</button>
      </div>
      <div class="widget-split">
        <div class="svg-wrapper">
          <svg viewBox="0 0 400 200" width="100%" height="200">
            <line x1="${m1[0]}" y1="${m1[1]}" x2="${m1[2]}" y2="${m1[3]}" stroke="var(--ink-muted)" stroke-width="1.4" stroke-dasharray="5 4" />
            <line x1="${m2[0]}" y1="${m2[1]}" x2="${m2[2]}" y2="${m2[3]}" stroke="var(--ink-muted)" stroke-width="1.4" stroke-dasharray="5 4" />
            <line x1="${boundary[0]}" y1="${boundary[1]}" x2="${boundary[2]}" y2="${boundary[3]}" stroke="var(--ink-primary)" stroke-width="2.6" />
            ${svCoords.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="var(--accent)" stroke-width="2" />`).join("")}
            ${reds.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#DC2626" />`).join("")}
            ${blues.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#2563EB" />`).join("")}
            <circle cx="${outlier[0]}" cy="${outlier[1]}" r="5.5" fill="#DC2626" stroke="#F59E0B" stroke-width="2" />
            <text x="${outlier[0] + 10}" y="${outlier[1] - 6}" fill="var(--err-ink)" font-size="10" font-family="IBM Plex Mono, monospace">${mode === "small" ? "ξᵢ (Violation)" : "Outlier forces tilt"}</text>
          </svg>
        </div>
        <div class="widget-controls">
          <div class="widget-kpi-row">
            <div class="mini-kpi"><span>Margin Width</span><strong>${mode === "small" ? "Wide (Robust)" : "Narrow (Fragile)"}</strong></div>
            <div class="mini-kpi"><span>Errors Allowed</span><strong>${mode === "small" ? "1 (ξᵢ > 0)" : "0 (Strict)"}</strong></div>
          </div>
          <div class="lab-insight">${msg}</div>
        </div>
      </div>
    `;
    el.querySelectorAll("button[data-m]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.m; render(); }));
  }
  render();
}

// 12. DECISION TREE IMPURITY (GINI & ENTROPY) SIMULATOR
function mountGiniSim(el) {
  let blueCount = 5;
  const total = 10;

  function render() {
    const redCount = total - blueCount;
    const pB = blueCount / total;
    const pR = redCount / total;
    const gini = 1 - (pB * pB + pR * pR);
    const ent =
      (pB > 0 ? -pB * Math.log2(pB) : 0) +
      (pR > 0 ? -pR * Math.log2(pR) : 0);

    const dots = [
      ...Array.from({ length: blueCount }, () => `<span class="data-dot blue"></span>`),
      ...Array.from({ length: redCount }, () => `<span class="data-dot red"></span>`)
    ].join("");

    let status;
    if (gini === 0) status = `<span class="chip chip-ok">Pure Node (G = 0.00)</span> العقدة نقية 100% (فئة واحدة فقط) ← تتوقف الشجرة هنا وتُصدر القرار!`;
    else if (gini >= 0.48) status = `<span class="chip chip-err">Max Chaos (50/50)</span> أعلى فوضى ممكنة (<code class="en-inline">Gini = 0.50, Entropy = 1.00</code>) ← يجب تقسيم هذه العقدة!`;
    else status = `<span class="chip chip-term">Partially Mixed</span> الشجرة تبحث عن سؤال يخفض الـ Impurity أكثر ليقترب من 0.00.`;

    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:12px;">
        <button class="btn btn-xs btn-secondary gn-p" data-b="5">50 / 50 (Max Chaos)</button>
        <button class="btn btn-xs btn-secondary gn-p" data-b="8">80 / 20 (Mostly Pure)</button>
        <button class="btn btn-xs btn-secondary gn-p" data-b="10">100 / 0 (Pure Leaf)</button>
      </div>
      <div class="widget-controls">
        <label>Blue Samples: <strong class="tabular">${blueCount}</strong> / Red Samples: <strong class="tabular">${redCount}</strong>
          <input type="range" class="gn-sl" min="0" max="10" step="1" value="${blueCount}" />
        </label>
        <div class="split-bucket">
          <div class="split-bucket-head"><span>Node Contents (${total} samples)</span><span class="tabular">p_blue = ${pB.toFixed(1)} | p_red = ${pR.toFixed(1)}</span></div>
          <div class="dots-row">${dots}</div>
        </div>
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Gini = 1 − Σpᵢ²</span><strong class="tabular" style="color:${gini === 0 ? "var(--ok-ink)" : gini >= 0.48 ? "var(--err-ink)" : "var(--accent)"};">${gini.toFixed(3)}</strong></div>
          <div class="mini-kpi"><span>Entropy = −Σpᵢ log₂(pᵢ)</span><strong class="tabular">${ent.toFixed(3)}</strong></div>
        </div>
        <div class="lab-insight">${status}</div>
      </div>
    `;

    el.querySelector(".gn-sl").addEventListener("input", (e) => { blueCount = Number(e.target.value); render(); });
    el.querySelectorAll(".gn-p").forEach((b) => b.addEventListener("click", () => { blueCount = Number(b.dataset.b); render(); }));
  }
  render();
}

// 13. ACTIVATION FUNCTIONS & DERIVATIVES SIMULATOR (ReLU, Leaky ReLU, Sigmoid, Tanh)
function mountActivationSim(el) {
  let fn = "relu";
  let z = -2.0;

  const funcs = {
    relu: {
      name: "ReLU",
      formula: "max(0, z)",
      yRange: [-1.2, 5.2],
      f: (x) => Math.max(0, x),
      df: (x) => (x > 0 ? 1 : 0)
    },
    leaky: {
      name: "Leaky ReLU (α=0.1)",
      formula: "max(0.1z, z)",
      yRange: [-1.2, 5.2],
      f: (x) => (x >= 0 ? x : 0.1 * x),
      df: (x) => (x >= 0 ? 1 : 0.1)
    },
    sigmoid: {
      name: "Sigmoid σ(z)",
      formula: "1 / (1 + e⁻ᶻ)",
      yRange: [-0.2, 1.2],
      f: (x) => 1 / (1 + Math.exp(-x)),
      df: (x) => {
        const s = 1 / (1 + Math.exp(-x));
        return s * (1 - s);
      }
    },
    tanh: {
      name: "Tanh(z)",
      formula: "(eᶻ − e⁻ᶻ) / (eᶻ + e⁻ᶻ)",
      yRange: [-1.25, 1.25],
      f: (x) => Math.tanh(x),
      df: (x) => {
        const t = Math.tanh(x);
        return 1 - t * t;
      }
    }
  };

  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px;">
      <button class="btn btn-xs btn-primary act-fn" data-fn="relu">ReLU</button>
      <button class="btn btn-xs btn-secondary act-fn" data-fn="leaky">Leaky ReLU</button>
      <button class="btn btn-xs btn-secondary act-fn" data-fn="sigmoid">Sigmoid</button>
      <button class="btn btn-xs btn-secondary act-fn" data-fn="tanh">Tanh</button>
      <button class="btn btn-xs btn-ghost act-z" data-z="-4">z = -4</button>
      <button class="btn btn-xs btn-ghost act-z" data-z="0">z = 0</button>
      <button class="btn btn-xs btn-ghost act-z" data-z="4">z = +4</button>
    </div>
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="act-svg" viewBox="0 0 400 200" width="100%" height="200"></svg></div>
      <div class="widget-controls">
        <label>Input <strong class="en-inline">z</strong>: <strong class="act-z-val tabular" dir="ltr">-2.0</strong>
          <input type="range" class="act-sl" min="-5" max="5" step="0.1" value="-2" />
        </label>
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Output f(z)</span><strong class="act-fz tabular" dir="ltr"></strong></div>
          <div class="mini-kpi"><span>Derivative f'(z)</span><strong class="act-dfz tabular" dir="ltr"></strong></div>
        </div>
        <div class="lab-insight act-msg"></div>
      </div>
    </div>
  `;

  const svg = el.querySelector(".act-svg");
  const sl = el.querySelector(".act-sl");
  const fzEl = el.querySelector(".act-fz");
  const dfzEl = el.querySelector(".act-dfz");
  const msgEl = el.querySelector(".act-msg");

  function draw() {
    const spec = funcs[fn];
    el.querySelector(".act-z-val").textContent = z >= 0 ? `+${z.toFixed(1)}` : z.toFixed(1);
    sl.value = z;
    el.querySelectorAll(".act-fn").forEach((b) => {
      const active = b.dataset.fn === fn;
      b.classList.toggle("btn-primary", active);
      b.classList.toggle("btn-secondary", !active);
    });

    const val = spec.f(z);
    const der = spec.df(z);
    fzEl.textContent = val.toFixed(3);
    dfzEl.textContent = der.toFixed(4);
    dfzEl.style.color = der < 0.05 ? "var(--err-ink)" : "var(--ok-ink)";

    const [yMin, yMax] = spec.yRange;
    const toX = (x) => 36 + ((x + 5) / 10) * 336;
    const toY = (y) => 176 - ((y - yMin) / (yMax - yMin)) * 156;

    let dF = "", dD = "";
    for (let x = -5; x <= 5.01; x += 0.12) {
      dF += (dF ? " L " : "M ") + `${toX(x).toFixed(1)} ${toY(spec.f(x)).toFixed(1)}`;
      dD += (dD ? " L " : "M ") + `${toX(x).toFixed(1)} ${toY(spec.df(x)).toFixed(1)}`;
    }

    const xAxisY = toY(0);
    const yAxisX = toX(0);

    svg.innerHTML = `
      <line x1="30" y1="${xAxisY}" x2="378" y2="${xAxisY}" stroke="var(--border-strong)" stroke-width="1.1" />
      <line x1="${yAxisX}" y1="14" x2="${yAxisX}" y2="184" stroke="var(--border-strong)" stroke-width="1.1" />
      <path d="${dD}" fill="none" stroke="#D97706" stroke-width="1.7" stroke-dasharray="4 3" />
      <path d="${dF}" fill="none" stroke="var(--accent)" stroke-width="2.5" />
      <line x1="${toX(z)}" y1="14" x2="${toX(z)}" y2="184" stroke="var(--border-default)" stroke-width="1" stroke-dasharray="2 2" />
      <circle cx="${toX(z)}" cy="${toY(val)}" r="5" fill="var(--accent)" stroke="var(--bg-surface)" stroke-width="1.8" />
      <circle cx="${toX(z)}" cy="${toY(der)}" r="4" fill="#D97706" stroke="var(--bg-surface)" stroke-width="1.6" />
      <text x="36" y="194" fill="var(--ink-muted)" font-size="9.5" font-family="IBM Plex Mono, monospace">-5</text>
      <text x="${yAxisX - 3}" y="194" fill="var(--ink-muted)" font-size="9.5" font-family="IBM Plex Mono, monospace">0</text>
      <text x="362" y="194" fill="var(--ink-muted)" font-size="9.5" font-family="IBM Plex Mono, monospace">+5</text>
      <text x="276" y="24" fill="var(--accent)" font-size="9.5" font-family="IBM Plex Mono, monospace">━━ f(z)</text>
      <text x="276" y="38" fill="#B45309" font-size="9.5" font-family="IBM Plex Mono, monospace">--- f'(z)</text>
    `;

    if (fn === "relu" && z <= 0) {
      msgEl.innerHTML = `<span class="chip chip-err">Dying ReLU</span> عند <code class="en-inline">z ≤ 0</code> تكون المشتقة صفراً تماماً (<code class="en-inline">f'(z) = 0</code>) فيتوقف تحديث الوزن!`;
    } else if (fn === "leaky" && z < 0) {
      msgEl.innerHTML = `<span class="chip chip-ok">Alive! (Leaky ReLU)</span> رغم أن <code class="en-inline">z < 0</code>، بقيت المشتقة <code class="en-inline">α = 0.1</code> غير صفرية فلا يموت العصبون.`;
    } else if ((fn === "sigmoid" || fn === "tanh") && Math.abs(z) >= 3) {
      msgEl.innerHTML = `<span class="chip chip-err">Vanishing Gradient</span> في الأطراف (<code class="en-inline">|z| ≥ 3</code>) يتسطّح المنحنى وتصبح المشتقة شبه صفر (<code class="en-inline">${der.toFixed(4)}</code>) فيبطؤ التعلّم بشدة.`;
    } else {
      msgEl.innerHTML = `<strong>${esc(spec.name)}</strong> (<code class="en-inline">${esc(spec.formula)}</code>): المشتقة <code class="en-inline">${der.toFixed(3)}</code> نشطة وتسمح بتحديث الأوزان في الـ Backpropagation.`;
    }
  }

  sl.addEventListener("input", () => { z = Number(sl.value); draw(); });
  el.querySelectorAll(".act-fn").forEach((b) => b.addEventListener("click", () => { fn = b.dataset.fn; draw(); }));
  el.querySelectorAll(".act-z").forEach((b) => b.addEventListener("click", () => { z = Number(b.dataset.z); draw(); }));
  draw();
}

// 14. NEURAL NETWORK PARAMETER COUNTER SIMULATOR
function mountParamCounterSim(el) {
  let arch = [8, 20, 5, 3, 2]; // Instructor Whiteboard Ex 1 (= 311)

  function render() {
    let total = 0;
    const rows = [];
    for (let i = 1; i < arch.length; i++) {
      const nIn = arch[i - 1];
      const nOut = arch[i];
      const weights = nOut * nIn;
      const biases = nOut;
      const layerParams = weights + biases;
      total += layerParams;
      const label = i === arch.length - 1 ? `Output Layer (L${i})` : `Hidden Layer ${i}`;
      rows.push({ label, nIn, nOut, weights, biases, layerParams });
    }

    el.innerHTML = `
      <div class="btn-row" style="margin-bottom:12px;">
        <button class="btn btn-xs ${arch.join(",") === "8,20,5,3,2" ? "btn-primary" : "btn-secondary"} pc-preset" data-a="8,20,5,3,2">مثال الدكتور 1 (8→20→5→3→2)</button>
        <button class="btn btn-xs ${arch.join(",") === "8,4,3,4,1" ? "btn-primary" : "btn-secondary"} pc-preset" data-a="8,4,3,4,1">مثال الدكتور 2 (8→4→3→4→1)</button>
        <button class="btn btn-xs ${arch.join(",") === "4,6,3" ? "btn-primary" : "btn-secondary"} pc-preset" data-a="4,6,3">شبكة صغيرة (4→6→3)</button>
      </div>
      <div class="widget-controls">
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Architecture</span><strong class="tabular" dir="ltr">${arch.join(" → ")}</strong></div>
          <div class="mini-kpi"><span>Total Parameters</span><strong class="tabular" dir="ltr" style="color:var(--accent);">${total.toLocaleString()}</strong></div>
        </div>
        <div class="table-scroll" style="margin:6px 0;">
          <table class="compare-table" dir="ltr" style="font-family:var(--font-mono); font-size:0.78rem;">
            <thead>
              <tr>
                <th class="cell-ltr">Layer</th>
                <th class="cell-ltr">W Shape (nₗ × nₗ₋₁)</th>
                <th class="cell-ltr">b Shape</th>
                <th class="cell-ltr">Calculation</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `<tr>
                    <td class="cell-ltr">${esc(r.label)}</td>
                    <td class="cell-ltr">(${r.nOut} × ${r.nIn}) = ${r.weights}</td>
                    <td class="cell-ltr">(${r.nOut} × 1) = ${r.biases}</td>
                    <td class="cell-ltr"><strong>${r.weights} + ${r.biases} = ${r.layerParams}</strong></td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
        <div class="lab-insight">
          القاعدة الذهبية لكل طبقة: <code class="en-inline">Params(l) = n_l × n_(l-1) + n_l</code> (أوزان الوصلات + انحياز واحد لكل عصبون في الطبقة الحالية). المجموع = <strong dir="ltr">${rows.map((r) => r.layerParams).join(" + ")} = ${total}</strong>.
        </div>
      </div>
    `;

    el.querySelectorAll(".pc-preset").forEach((b) => {
      b.addEventListener("click", () => {
        arch = b.dataset.a.split(",").map(Number);
        render();
      });
    });
  }
  render();
}

// 15. OPTIMIZER RAVINE SIMULATOR (SGD vs Momentum vs RMSProp vs Adam)
function mountOptimizerSim(el) {
  let opt = "sgd";
  let lr = 0.45;

  // Elongated ravine: J(x, y) = 0.08 x^2 + 1.8 y^2 (gentle along x, steep along y)
  function simulate(method, eta) {
    let x = -4.2, y = 1.15;
    let vx = 0, vy = 0; // momentum / first moment
    let sx = 0, sy = 0; // RMSProp / second moment
    const eps = 1e-8;
    const pts = [{ x, y }];

    for (let t = 1; t <= 22; t++) {
      const gx = 0.16 * x;
      const gy = 3.6 * y;
      if (method === "sgd") {
        x -= eta * gx;
        y -= eta * gy;
      } else if (method === "momentum") {
        const b = 0.85;
        vx = b * vx + (1 - b) * gx;
        vy = b * vy + (1 - b) * gy;
        x -= eta * 2.2 * vx;
        y -= eta * 2.2 * vy;
      } else if (method === "rmsprop") {
        const a = 0.9;
        sx = a * sx + (1 - a) * gx * gx;
        sy = a * sy + (1 - a) * gy * gy;
        x -= (eta * 0.45 / (Math.sqrt(sx) + eps)) * gx;
        y -= (eta * 0.45 / (Math.sqrt(sy) + eps)) * gy;
      } else {
        // Adam
        const b1 = 0.85, b2 = 0.99;
        vx = b1 * vx + (1 - b1) * gx;
        vy = b1 * vy + (1 - b1) * gy;
        sx = b2 * sx + (1 - b2) * gx * gx;
        sy = b2 * sy + (1 - b2) * gy * gy;
        const mhx = vx / (1 - Math.pow(b1, t));
        const mhy = vy / (1 - Math.pow(b1, t));
        const vhx = sx / (1 - Math.pow(b2, t));
        const vhy = sy / (1 - Math.pow(b2, t));
        x -= (eta * 0.55 / (Math.sqrt(vhx) + eps)) * mhx;
        y -= (eta * 0.55 / (Math.sqrt(vhy) + eps)) * mhy;
      }
      x = Math.max(-4.8, Math.min(4.8, x));
      y = Math.max(-1.6, Math.min(1.6, y));
      pts.push({ x, y });
    }
    const last = pts[pts.length - 1];
    const finalLoss = 0.08 * last.x * last.x + 1.8 * last.y * last.y;
    return { pts, finalLoss };
  }

  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px;">
      <button class="btn btn-xs btn-primary opt-m" data-m="sgd">SGD (Ravine Bounce)</button>
      <button class="btn btn-xs btn-secondary opt-m" data-m="momentum">Momentum</button>
      <button class="btn btn-xs btn-secondary opt-m" data-m="rmsprop">RMSProp</button>
      <button class="btn btn-xs btn-secondary opt-m" data-m="adam">Adam</button>
    </div>
    <div class="widget-split">
      <div class="svg-wrapper"><svg class="opt-svg" viewBox="0 0 400 190" width="100%" height="190"></svg></div>
      <div class="widget-controls">
        <label>Step Scale <strong class="en-inline">η</strong>: <strong class="opt-lr-val tabular" dir="ltr">0.45</strong>
          <input type="range" class="opt-sl" min="0.15" max="0.55" step="0.05" value="0.45" />
        </label>
        <div class="widget-kpi-row">
          <div class="mini-kpi"><span>Steps Simulated</span><strong class="tabular">22</strong></div>
          <div class="mini-kpi"><span>Final Loss J(w)</span><strong class="opt-loss tabular" dir="ltr"></strong></div>
        </div>
        <div class="lab-insight opt-msg"></div>
      </div>
    </div>
  `;

  const svg = el.querySelector(".opt-svg");
  const sl = el.querySelector(".opt-sl");
  const lossEl = el.querySelector(".opt-loss");
  const msgEl = el.querySelector(".opt-msg");

  function draw() {
    el.querySelector(".opt-lr-val").textContent = lr.toFixed(2);
    el.querySelectorAll(".opt-m").forEach((b) => {
      const active = b.dataset.m === opt;
      b.classList.toggle("btn-primary", active);
      b.classList.toggle("btn-secondary", !active);
    });

    const { pts, finalLoss } = simulate(opt, lr);
    lossEl.textContent = finalLoss.toFixed(4);
    lossEl.style.color = finalLoss < 0.08 ? "var(--ok-ink)" : finalLoss < 0.6 ? "var(--accent)" : "var(--err-ink)";

    const toX = (x) => 200 + x * 38;
    const toY = (y) => 95 - y * 48;

    const ellipses = [0.2, 0.6, 1.4, 2.6]
      .map((c) => {
        const rx = Math.sqrt(c / 0.08) * 38;
        const ry = Math.sqrt(c / 1.8) * 48;
        return `<ellipse cx="200" cy="95" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="var(--border-default)" stroke-width="1" />`;
      })
      .join("");

    let pathD = "";
    pts.forEach((p, i) => {
      pathD += (i === 0 ? "M " : " L ") + `${toX(p.x).toFixed(1)} ${toY(p.y).toFixed(1)}`;
    });

    const last = pts[pts.length - 1];
    svg.innerHTML = `
      ${ellipses}
      <circle cx="200" cy="95" r="4.5" fill="var(--ok-dot)" />
      <text x="208" y="99" fill="var(--ok-ink)" font-size="9.5" font-family="IBM Plex Mono, monospace">Min</text>
      <path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2" />
      <circle cx="${toX(pts[0].x)}" cy="${toY(pts[0].y)}" r="4.5" fill="var(--err-dot)" />
      <circle cx="${toX(last.x)}" cy="${toY(last.y)}" r="4.5" fill="var(--accent)" stroke="var(--bg-surface)" stroke-width="1.6" />
    `;

    if (opt === "sgd") {
      msgEl.innerHTML = `<strong>مشكلة الوادي الضيق (Ravine Problem):</strong> يرتد <code class="en-inline">SGD</code> ذهاباً وإياباً على الجدران الحادة بينما يتقدم ببطء شديد نحو القاع.`;
    } else if (opt === "momentum") {
      msgEl.innerHTML = `<strong>Momentum (β ≈ 0.9):</strong> التذبذبات المتعاكسة تُلغي بعضها بينما الاتجاه الثابت نحو القاع يتسارع ككرة ثقيلة متدحرجة.`;
    } else if (opt === "rmsprop") {
      msgEl.innerHTML = `<strong>RMSProp:</strong> يخفض خطوة المحور الحاد (ذو التدرجات الكبيرة) ويكبّر خطوة المحور الهادئ دون أن يموت معدل التعلّم مثل AdaGrad.`;
    } else {
      msgEl.innerHTML = `<strong>Adam (Momentum + RMSProp + Bias Correction):</strong> يجمع التوجيه بالزخم مع التكيّف لكل معامل فيصل للقاع بسلاسة وسرعة.`;
    }
  }

  sl.addEventListener("input", () => { lr = Number(sl.value); draw(); });
  el.querySelectorAll(".opt-m").forEach((b) => b.addEventListener("click", () => { opt = b.dataset.m; draw(); }));
  draw();
}
