// ============================================================================
// Mutqin Universal Curriculum Schema v1.0
// Course-agnostic validator + Master AI Prompt so ANY syllabus becomes a course
// ============================================================================

export const SCHEMA_VERSION = "1.0";

export const MASTER_AI_PROMPT = `أنت خبير تصميم تعليمي (Instructional Designer) ومختص بعلم النفس المعرفي.
مهمتك: تحويل المنهج أو ملف السلايدات المرفق إلى ملف JSON صالح 100% وفق معيار "Mutqin Schema v1.0" حتى أدرسه داخل منصة "مُتقِن".

القواعد الصارمة للمحتوى:
1. الشرح والأمثلة والتشبيهات من الصفر وتعليل الإجابات: باللغة العربية الواضحة والمريحة.
2. المصطلحات المطلوب حفظها، القواعد المختصرة، جميع أسئلة microCheck و quiz، وبطاقات flashcards: باللغة الإنجليزية الدقيقة المطابقة للاختبار.
3. قسّم المنهج إلى مجموعات مترابطة (clusters)، كل مجموعة تحتوي 2 إلى 4 مفاهيم (concepts) فقط لتقليل الحمل المعرفي.
4. لكل مفهوم (concept): ابدأ بـ story (تشبيه واقعي من الصفر)، ثم blocks منظمة (termCards / compareTable / flowSteps / mathCard مع LaTeX وشرح كل رمز / workedExample بمثال رقمي محلول خطوة بخطوة لكل مفهوم رياضي / codeBlock / widget)، ثم microCheck (سؤال MCQ إنجليزي واحد فوري). يمكنك استخدام صيغ LaTeX داخل النص مثل $z = w^T x + b$ أو $$...$$ للمعادلات المستقلة.
5. لكل مجموعة: أضف examTraps (فخاخ الاختبار)، activeRecall (أسئلة استرجاع مقسمة لكل مفهوم داخل مصفوفة questions: كل سؤال يختبر مفهوماً واحداً + requiredTerms بالإنجليزي + referenceAnswer بالإنجليزي)، quiz (4 إلى 6 أسئلة MCQ إنجليزية تطبيقية)، و flashcards (4 إلى 6 بطاقات إنجليزية مع arHint).
6. أخرج كود JSON صافي فقط بدون أي نص خارجه أو علامات markdown.

البنية القياسية (Mutqin Schema v1.0):
{
  "schemaVersion": "1.0",
  "id": "unique-course-slug",
  "title": "Full Course Title",
  "shortTitle": "Short Title",
  "examLanguage": "en",
  "explanationLanguage": "ar",
  "description": "وصف موجز لما تغطيه هذه الوحدة/المنهج",
  "alertNote": "ملاحظة هامة أو تصحيح لخطأ شائع في المنهج (اختياري)",
  "clusters": [
    {
      "id": "c1",
      "number": 1,
      "title": "عنوان المجموعة بالعربي",
      "enTitle": "Cluster Title in English",
      "bigPicture": "أين تقع هذه المجموعة في الصورة الكبرى ولماذا نحتاجها؟",
      "estimatedMinutes": 15,
      "concepts": [
        {
          "id": "c1-k1",
          "title": "عنوان المفهوم بالعربي",
          "enTerm": "Main English Term",
          "tag": "Slide 4",
          "story": "قصة أو تشبيه واقعي يشرح المفهوم من الصفر دون افتراض خلفية مسبقة",
          "blocks": [
            {
              "type": "termCards",
              "cards": [
                { "en": "English Term", "enSub": "Short English exam definition", "ar": "الشرح المبسط بالعربي" }
              ]
            },
            {
              "type": "compareTable",
              "headers": ["Term", "English Rule / Formula", "المعنى بالعربي"],
              "rows": [["Concept A", "Exact rule", "شرح مختصر"]]
            },
            {
              "type": "mathCard",
              "latex": "\\\\hat{y} = wx + b",
              "symbols": [
                { "sym": "\\\\hat{y}", "name": "Prediction", "ar": "القيمة المتوقعة" }
              ]
            },
            {
              "type": "flowSteps",
              "steps": [
                { "num": "Step 1", "en": "English Step", "ar": "شرح الخطوة بالعربي" }
              ]
            }
          ],
          "microCheck": {
            "question": "Focused English MCQ checking this concept?",
            "options": ["Option A", "Option B", "Option C", "Option D"],
            "correctIndex": 0,
            "enTakeaway": "One-line English exam rule to memorize",
            "arExplanation": "تعليل واضح بالعربي"
          }
        }
      ],
      "examTraps": [
        "فخ اختباري شائع يقع فيه الطلاب"
      ],
      "activeRecall": {
        "prompt": "أجب من ذاكرتك على الأسئلة التالية التي تغطي مفاهيم هذه المجموعة:",
        "questions": [
          {
            "id": "q1",
            "conceptTitle": "المفهوم 1 (Concept Name)",
            "question": "ماذا تعرف عن المفهوم 1 وكيف يعمل؟",
            "requiredTerms": ["Term1", "Term2"],
            "referenceAnswer": "Concise English model answer for concept 1"
          }
        ],
        "minWords": 15,
        "requiredTerms": ["Term1", "Term2", "Term3"],
        "referenceAnswer": "Concise English model answer covering all key points for AI grading"
      },
      "quiz": [
        {
          "id": "c1-q1",
          "question": "Applied English exam scenario question?",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correctIndex": 1,
          "enTakeaway": "Key English exam takeaway",
          "arExplanation": "شرح وتعليل بالعربي"
        }
      ],
      "flashcards": [
        {
          "id": "fc-c1-1",
          "front": "English question?",
          "back": "Concise English answer",
          "arHint": "توضيح سريع بالعربي"
        }
      ]
    }
  ]
}`;

export function validateCurriculum(data) {
  const errors = [];
  if (!data || typeof data !== "object") {
    return { valid: false, errors: ["المحتوى ليس كائن JSON صالحاً."] };
  }
  if (!data.id || typeof data.id !== "string") errors.push("الحقل 'id' مطلوب (نص فريد).");
  if (!data.title || typeof data.title !== "string") errors.push("الحقل 'title' مطلوب.");
  if (!Array.isArray(data.clusters) || data.clusters.length === 0) {
    errors.push("المصفوفة 'clusters' مطلوبة ويجب أن تحتوي مجموعة واحدة على الأقل.");
    return { valid: false, errors };
  }

  data.clusters.forEach((c, ci) => {
    const label = `المجموعة #${ci + 1}`;
    if (!c.id) c.id = `${data.id}-c${ci + 1}`;
    if (!c.number) c.number = ci + 1;
    if (!c.title) errors.push(`${label}: الحقل 'title' مفقود.`);
    if (!Array.isArray(c.concepts) || c.concepts.length === 0) {
      errors.push(`${label}: يجب أن تحتوي على مفهوم واحد على الأقل داخل 'concepts'.`);
    } else {
      c.concepts.forEach((k, ki) => {
        if (!k.id) k.id = `${c.id}-k${ki + 1}`;
        if (k.microCheck) {
          const mc = k.microCheck;
          if (!mc.question || !Array.isArray(mc.options) || mc.options.length < 2) {
            errors.push(`${label} ← المفهوم #${ki + 1}: microCheck غير مكتمل.`);
          } else if (typeof mc.correctIndex !== "number" || mc.correctIndex < 0 || mc.correctIndex >= mc.options.length) {
            errors.push(`${label} ← المفهوم #${ki + 1}: correctIndex خارج النطاق.`);
          }
        }
      });
    }
    if (!c.activeRecall) {
      errors.push(`${label}: قسم 'activeRecall' مطلوب.`);
    } else {
      const hasQuestions = Array.isArray(c.activeRecall.questions) && c.activeRecall.questions.length > 0;
      if (hasQuestions) {
        c.activeRecall.questions.forEach((rq, rqi) => {
          if (!rq.id) rq.id = `${c.id}-rq${rqi + 1}`;
          if (!rq.question) errors.push(`${label} ← سؤال الاسترجاع #${rqi + 1}: النص مفقود.`);
        });
        if (!c.activeRecall.prompt) c.activeRecall.prompt = "أجب من ذاكرتك على الأسئلة التالية لكل مفهوم في المجموعة:";
        if (!c.activeRecall.requiredTerms || !c.activeRecall.requiredTerms.length) {
          c.activeRecall.requiredTerms = [...new Set(c.activeRecall.questions.flatMap((q) => q.requiredTerms || []))];
        }
        if (!c.activeRecall.referenceAnswer) {
          c.activeRecall.referenceAnswer = c.activeRecall.questions
            .map((q, i) => `Q${i + 1} (${q.conceptTitle || q.id}): ${q.referenceAnswer || ""}`)
            .join("\n");
        }
      } else if (!c.activeRecall.prompt || !c.activeRecall.referenceAnswer) {
        errors.push(`${label}: قسم 'activeRecall' يجب أن يحتوي (questions) أو (prompt + referenceAnswer).`);
      }
    }
    if (!Array.isArray(c.quiz) || c.quiz.length === 0) {
      errors.push(`${label}: قسم 'quiz' يجب أن يحتوي سؤالاً واحداً على الأقل.`);
    } else {
      c.quiz.forEach((q, qi) => {
        if (!q.id) q.id = `${c.id}-q${qi + 1}`;
        if (!q.question || !Array.isArray(q.options) || q.correctIndex < 0 || q.correctIndex >= q.options.length) {
          errors.push(`${label} ← السؤال #${qi + 1}: صيغة السؤال أو correctIndex غير صالحة.`);
        }
      });
    }
    if (!Array.isArray(c.flashcards)) c.flashcards = [];
  });

  if (!data.schemaVersion) data.schemaVersion = SCHEMA_VERSION;
  return { valid: errors.length === 0, errors, normalized: data };
}
