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
    }
  },
  required: ["score", "passed", "strengths", "gaps", "missingEnglishTerms", "followUpQuestion"]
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

export function gradeOfflineFallback({ userText, requiredTerms = [], checkpoints = [] }) {
  const lower = (userText || "").toLowerCase();
  const hitTerms = [];
  const missTerms = [];
  requiredTerms.forEach((t) => {
    if (lower.includes(t.toLowerCase())) hitTerms.push(t);
    else missTerms.push(t);
  });

  const termRatio = requiredTerms.length ? hitTerms.length / requiredTerms.length : 0.7;
  const wordCount = (userText || "").trim().split(/\s+/).filter(Boolean).length;
  const lengthBonus = Math.min(20, Math.round((wordCount / 30) * 20));
  const score = Math.min(100, Math.round(termRatio * 80 + lengthBonus));

  return {
    mode: "offline",
    score,
    passed: score >= 60,
    strengths: hitTerms.length
      ? [`استحضرت بنجاح ${hitTerms.length} من أصل ${requiredTerms.length} مصطلح إنجليزي مطلوب.`]
      : ["أحسنت ببذل جهد الاسترجاع الكتابي من ذاكرتك."],
    gaps: missTerms.length
      ? [`لم تذكر المصطلحات الإنجليزية التالية: ${missTerms.join(", ")}. راجعها وقارنها بالإجابة النموذجية.`]
      : ["قارن تفاصيلك بنقاط التحقق أدناه للتأكد من دقة الفهم (أو فعّل Gemini API للتقييم الدقيق للمعنى)."],
    missingEnglishTerms: missTerms,
    followUpQuestion: missTerms.length
      ? `اشرح لنفسك في سطر واحد ما معنى ${missTerms[0]} ومتى نستخدمه؟`
      : "",
    checkpoints
  };
}

export async function gradeActiveRecallWithAI({
  apiKey,
  model = "gemini-4-hydrogen",
  clusterTitle,
  prompt,
  referenceAnswer,
  requiredTerms = [],
  userAnswer
}) {
  if (!apiKey || !apiKey.trim()) {
    return gradeOfflineFallback({ userText: userAnswer, requiredTerms });
  }

  const chosenModel = ALLOWED_MODELS.has(model) ? model : "gemini-4-hydrogen";

  const systemInstruction =
    "You are a strict yet encouraging cognitive-science tutor evaluating a student's blank-page Active Recall (Feynman) explanation. " +
    "The student may write in Arabic, English, or a mix. Evaluate conceptual accuracy against the Reference Answer and check whether the student recalled the key English exam terms. " +
    "Respond ONLY with valid JSON matching the requested schema. Write strengths, gaps, and followUpQuestion in clear, concise Arabic while keeping technical terms in English.";

  const inputPrompt = [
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
    const fallback = gradeOfflineFallback({ userText: userAnswer, requiredTerms });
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
      followUpQuestion: parsed.followUpQuestion || ""
    };
  } catch {
    const fallback = gradeOfflineFallback({ userText: userAnswer, requiredTerms });
    return {
      ...fallback,
      mode: "fallback_error",
      apiError: "تعذّر قراءة استجابة الذكاء الاصطناعي كـ JSON."
    };
  }
}
