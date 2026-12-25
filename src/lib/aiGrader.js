// ============================================================================
// AI Active Recall Grader (Gemini Interactions API — Current v1 Surface)
// Uses official @google/genai SDK (esm.sh) with fallback to v1/interactions REST
// Supported current models: gemini-4-hydrogen (default), gemini-3.5-flash-lite, gemini-4-neon
// ============================================================================

const ALLOWED_MODELS = new Set(["gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-4-neon"]);

const GRADE_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "integer", description: "Understanding score from 0 to 100" },
    passed: { type: "boolean", description: "True if score >= 70 and no major misconception" },
    strengths: {
      type: "array",
      items: { type: "string" },
      description: "2-3 concise Arabic bullets praising accurate concepts the student recalled"
    },
    gaps: {
      type: "array",
      items: { type: "string" },
      description: "Concise Arabic bullets identifying missing points or misconceptions"
    },
    missingEnglishTerms: {
      type: "array",
      items: { type: "string" },
      description: "Important English exam terms the student forgot to include"
    },
    followUpQuestion: {
      type: "string",
      description: "One short Arabic+English follow-up probe targeting the weakest gap (or empty string if score >= 90)"
    },
    questionEvaluations: {
      type: "array",
      description: "Per-question evaluation when multiple recall questions are provided (empty array for single-prompt recall)",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          score: { type: "integer", description: "0 to 100 score for this specific question" },
          status: { type: "string", enum: ["strong", "partial", "missing"] },
          feedback: { type: "string", description: "1-2 concise Arabic sentences evaluating this specific answer and noting any missing English terms" }
        },
        required: ["id", "score", "status", "feedback"]
      }
    }
  },
  required: ["score", "passed", "strengths", "gaps", "missingEnglishTerms", "followUpQuestion", "questionEvaluations"]
};

function extractTextFromInteraction(resp) {
  if (!resp) return "";
  if (typeof resp.output_text === "string" && resp.output_text.trim()) return resp.output_text;
  if (Array.isArray(resp.steps)) {
    for (let i = resp.steps.length - 1; i >= 0; i--) {
      const step = resp.steps[i];
      if (step?.outputs) {
        for (const out of step.outputs) {
          if (out?.text) return out.text;
        }
      }
      if (step?.content) {
        if (typeof step.content === "string") return step.content;
        if (Array.isArray(step.content)) {
          const t = step.content.map((p) => p.text || "").join("");
          if (t.trim()) return t;
        }
      }
    }
  }
  if (Array.isArray(resp.outputs)) {
    const t = resp.outputs.map((o) => o.text || "").join("");
    if (t.trim()) return t;
  }
  return "";
}

export function gradeOfflineFallback({ userText, requiredTerms = [], checkpoints = [], qaPairs = null }) {
  const combined = qaPairs?.length
    ? qaPairs.map((p) => p.answer || "").join(" ")
    : userText || "";
  const lower = combined.toLowerCase();
  const hitTerms = [];
  const missTerms = [];
  requiredTerms.forEach((t) => {
    if (lower.includes(t.toLowerCase())) hitTerms.push(t);
    else missTerms.push(t);
  });

  const termRatio = requiredTerms.length ? hitTerms.length / requiredTerms.length : 0.7;
  const wordCount = combined.trim().split(/\s+/).filter(Boolean).length;
  const lengthBonus = Math.min(20, Math.round((wordCount / 30) * 20));
  const score = Math.min(100, Math.round(termRatio * 80 + lengthBonus));

  const questionEvaluations = Array.isArray(qaPairs)
    ? qaPairs.map((p) => {
        const ans = (p.answer || "").trim();
        const ansLower = ans.toLowerCase();
        const req = p.requiredTerms || [];
        const hits = req.filter((t) => ansLower.includes(t.toLowerCase()));
        const miss = req.filter((t) => !ansLower.includes(t.toLowerCase()));
        const wc = ans.split(/\s+/).filter(Boolean).length;
        const qScore = wc === 0 ? 0 : Math.min(100, Math.round((req.length ? (hits.length / req.length) * 80 : 60) + Math.min(20, wc * 2)));
        return {
          id: p.id,
          score: qScore,
          status: qScore >= 75 ? "strong" : qScore >= 35 ? "partial" : "missing",
          feedback:
            wc === 0
              ? "لم تكتب إجابة لهذا السؤال بعد."
              : miss.length
              ? `ذكرت ${hits.length}/${req.length} مصطلحات. المصطلحات الناقصة: ${miss.join(", ")}.`
              : "تضمنت المصطلحات المطلوبة — قارن تفاصيلك بالإجابة المرجعية."
        };
      })
    : [];

  return {
    mode: "offline",
    score,
    passed: score >= 60,
    strengths: hitTerms.length
      ? [`استحضرت بنجاح ${hitTerms.length} من أصل ${requiredTerms.length} مصطلح إنجليزي مطلوب.`]
      : ["أحسنت ببذل جهد الاسترجاع الكتابي من ذاكرتك."],
    gaps: missTerms.length
      ? [`لم تذكر المصطلحات الإنجليزية التالية: ${missTerms.join(", ")}. راجعها وقارنها بالإجابة النموذجية.`]
      : ["قارن تفاصيلك بالإجابة المرجعية أدناه للتأكد من دقة الفهم (أو فعّل Gemini API للتقييم الدقيق للمعنى)."],
    missingEnglishTerms: missTerms,
    followUpQuestion: missTerms.length
      ? `اشرح لنفسك في سطر واحد ما معنى ${missTerms[0]} ومتى نستخدمه؟`
      : "",
    questionEvaluations,
    checkpoints
  };
}

export async function gradeActiveRecallWithAI({
  apiKey,
  model = "gemini-3.5-flash-lite",
  clusterTitle,
  prompt,
  referenceAnswer,
  requiredTerms = [],
  userAnswer,
  qaPairs = null
}) {
  if (!apiKey || !apiKey.trim()) {
    return gradeOfflineFallback({ userText: userAnswer, requiredTerms, qaPairs });
  }

  const chosenModel = ALLOWED_MODELS.has(model) ? model : "gemini-3.5-flash-lite";

  const systemInstruction =
    "You are a strict yet encouraging cognitive-science tutor evaluating a student's blank-page Active Recall (Feynman) answers. " +
    "The student may write in Arabic, English, or a mix. Evaluate conceptual accuracy against each Reference Answer and check whether the student recalled the key English exam terms. " +
    "When multiple numbered questions (qaPairs) are provided, populate questionEvaluations with one entry per question ID in order, and compute the overall score as their weighted average. " +
    "Respond ONLY with valid JSON matching the requested schema. Write strengths, gaps, feedback, and followUpQuestion in clear, concise Arabic while keeping technical terms in English.";

  const inputPrompt = qaPairs?.length
    ? [
        `Topic: ${clusterTitle}`,
        `Overall Required English Exam Terms: ${requiredTerms.join(", ")}`,
        `Evaluate each of the student's ${qaPairs.length} Active Recall answers below:`,
        ...qaPairs.map(
          (p, i) =>
            `--- Question ${i + 1} [id="${p.id}"] (${p.conceptTitle || ""}) ---\n` +
            `Question: ${p.question}\n` +
            `Required Terms: ${(p.requiredTerms || []).join(", ")}\n` +
            `Reference Answer: ${p.referenceAnswer || ""}\n` +
            `Student Answer:\n${p.answer || "(empty)"}`
        )
      ].join("\n\n")
    : [
        `Topic: ${clusterTitle}`,
        `Recall Prompt: ${prompt}`,
        `Required English Exam Terms: ${requiredTerms.join(", ")}`,
        `Reference Answer: ${referenceAnswer}`,
        `---`,
        `Student's Blank-Page Answer:\n${userAnswer}`
      ].join("\n\n");

  const fallbackOrder = [
    chosenModel,
    ...["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-4-neon"].filter((m) => m !== chosenModel)
  ];

  let rawText = "";
  let actualModelUsed = chosenModel;
  let lastError = null;

  // Call Gemini Interactions API v1 with automatic fallback on transient 503/429 overload
  for (const candidateModel of fallbackOrder) {
    const payload = {
      model: candidateModel,
      input: inputPrompt,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: GRADE_SCHEMA
      }
    };

    try {
      const res = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim()
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errBody = await res.text();
        lastError = new Error(`Gemini API (${res.status}): ${errBody.slice(0, 180)}`);
        // Retry next model only on transient overload / rate limit
        if (res.status === 503 || res.status === 429) continue;
        break;
      }

      const data = await res.json();
      rawText = extractTextFromInteraction(data);
      actualModelUsed = candidateModel;
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      break;
    }
  }

  if (lastError || !rawText) {
    const fallback = gradeOfflineFallback({ userText: userAnswer, requiredTerms, qaPairs });
    return {
      ...fallback,
      mode: "fallback_error",
      apiError: lastError ? lastError.message : "لم يُرجع الذكاء الاصطناعي نصاً."
    };
  }

  try {
    const cleanJson = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
    const parsed = JSON.parse(cleanJson);
    return {
      mode: "ai",
      modelUsed: actualModelUsed,
      score: Math.max(0, Math.min(100, Number(parsed.score) || 0)),
      passed: Boolean(parsed.passed),
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
      gaps: Array.isArray(parsed.gaps) ? parsed.gaps : [],
      missingEnglishTerms: Array.isArray(parsed.missingEnglishTerms) ? parsed.missingEnglishTerms : [],
      followUpQuestion: parsed.followUpQuestion || "",
      questionEvaluations: Array.isArray(parsed.questionEvaluations) ? parsed.questionEvaluations : []
    };
  } catch {
    const fallback = gradeOfflineFallback({ userText: userAnswer, requiredTerms, qaPairs });
    return {
      ...fallback,
      mode: "fallback_error",
      apiError: "تعذّر قراءة استجابة الذكاء الاصطناعي كـ JSON."
    };
  }
}
