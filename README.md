# مُتقِن — Mutqin Active Study Studio

منصة تعلم نشط عالمية (Vite + ES Modules + KaTeX) مبنية على علم النفس المعرفي (الاسترجاع النشط، التكرار المتباعد SM-2، معايرة الثقة وكشف أوهام الإتقان، والاختبار المتداخل) وقابلة لتشغيل أي منهج بصيغة **Mutqin Schema v1.0**.

## التشغيل المحلي

```bash
npm install
npm run dev
```

سيفتح التطبيق على `http://localhost:8080` (أو عبر النقر المزدوج على `start-local.bat`).

## البناء للإنتاج والنشر التلقائي على GitHub Pages

```bash
npm run build
```

يتضمن المستودع ملف [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) الذي يبني مشروع Vite تلقائياً عند كل `git push` إلى `main` وينشر مجلد `dist/` على GitHub Pages.

لتفعيل النشر على GitHub:
1. افتح **Settings → Pages** في مستودعك على GitHub.
2. تحت **Build and deployment → Source** اختر **GitHub Actions**.
3. بعد الدفع، سينشر الموقع تلقائياً على رابط `https://braabormo.github.io/mutqin-study-platform/`.

## المزايا الأساسية
- **أربعة مراحل متكاملة لكل مجموعة:** الفهم المنظم مع فحص فوري إنجليزي (Stage A) ← الاسترجاع النشط على ورقة بيضاء مع تقييم Gemini API (Stage B) ← اختبار المجموعة بمعايرة الثقة (Stage C) ← التكرار المتباعد SM-2 والاختبار المتداخل.
- **مزامنة Google Drive (`appDataFolder`):** لحفظ المناهج والتقدم وإكمال الدراسة من أي جهاز.
- **تصدير تذكيرات التقويم (`.ics`) وبطاقات Anki (`.tsv`).**
- **معادلات KaTeX مدمجة محلياً** مع 8 محاكيات تفاعلية عامة مدفوعة بالبيانات.
