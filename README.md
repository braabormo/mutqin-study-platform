# مُتقِن — Mutqin Active Study Studio

منصة تعلم نشط عالمية (Vite + ES Modules + KaTeX) مبنية على علم النفس المعرفي (الاسترجاع النشط، التكرار المتباعد SM-2، معايرة الثقة وكشف أوهام الإتقان، والاختبار المتداخل) وقابلة لتشغيل أي منهج بصيغة **Mutqin Schema v1.0**.

## التشغيل المحلي

```bash
npm install
npm run dev
```

سيفتح التطبيق على `http://localhost:8080` (أو عبر النقر المزدوج على `start-local.bat`).

## البناء للإنتاج والنشر التلقائي على GitHub Pages (Deploy from a branch)

```bash
npm run build
```

يبني Vite النسخة الجاهزة للإنتاج مباشرة داخل مجلد `docs/`.
لتفعيل النشر على GitHub Pages:
1. افتح **Settings → Pages** في مستودعك على GitHub.
2. تحت **Source** أبقِها **`Deploy from a branch`** ← الفرع **`main`** ← المجلد **`/docs`** ← اضغط **Save**.
3. عند كل `npm run build` ثم `git push`، يتحدث الموقع تلقائياً على `https://braabormo.github.io/mutqin-study-platform/`.

## المزايا الأساسية
- **أربعة مراحل متكاملة لكل مجموعة:** الفهم المنظم مع فحص فوري إنجليزي (Stage A) ← الاسترجاع النشط على ورقة بيضاء مع تقييم Gemini API (Stage B) ← اختبار المجموعة بمعايرة الثقة (Stage C) ← التكرار المتباعد SM-2 والاختبار المتداخل.
- **مزامنة Google Drive (`appDataFolder`):** لحفظ المناهج والتقدم وإكمال الدراسة من أي جهاز.
- **تصدير تذكيرات التقويم (`.ics`) وبطاقات Anki (`.tsv`).**
- **معادلات KaTeX مدمجة محلياً** مع 8 محاكيات تفاعلية عامة مدفوعة بالبيانات.
