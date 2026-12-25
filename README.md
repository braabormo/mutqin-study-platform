# مُتقِن (Mutqin) — Universal Evidence-Based Active Learning Platform

منصة ويب مفتوحة وعامة لأي منهج دراسي (غير مقيدة بمادة واحدة)، مبنية بالكامل على أبحاث علم النفس المعرفي (**Cognitive Load Theory, Dual Coding, Active Recall, Spaced Repetition SM-2, Interleaving, Transfer-Appropriate Processing, Positive Polarity**).

## المميزات الأساسية
- **صيغة JSON قياسية لأي منهج (`Mutqin Schema v1.0`):** أعطِ أي ذكاء اصطناعي ملف أي مادة + الـ Master Prompt الموجود داخل المنصة، واستورد ملف `.json` لتدرس فوراً.
- **مسار إتقان إجباري من 4 مراحل لكل مجموعة (Cluster):**
  - **Stage A:** فهم من الصفر (قصة وتشبيه) + معادلات KaTeX مع تفكيك الرموز + جداول مقارنة + محاكيات تفاعلية + **فحص فهم فوري (Micro-Check MCQ)** داخل كل مفهوم.
  - **Stage B:** **الورقة البيضاء (Active Recall)** مع **تقييم فوري بالذكاء الاصطناعي (Gemini API)** يعيد لك نسبة الإتقان، نقاط القوة، الفجوات، المصطلحات الإنجليزية الناقصة، وسؤال متابعة.
  - **Stage C:** اختبار المجموعة بالإنجليزية + **معايرة الثقة** لكشف «أوهام الإتقان» وإعادة الأسئلة الخاطئة تلقائياً.
  - **Stage D:** جدولة **SM-2** + **تصدير تذكيرات التقويم `.ics`** (+1، +3، +7، +14 يوم) + **تصدير Anki `.tsv`**.
- **مزامنة سحابية عبر Google Drive:** احفظ مناهجك وتقدمك على حسابك في Google Drive (`appDataFolder`) وأكمل مذاكرتك من أي جهاز.

## التشغيل المحلي
لأن التطبيق يستخدم ES Modules ويدعم Google Drive OAuth، شغّل الملف **`start-local.bat`** (سيفتح مباشرة على `http://localhost:8080`).

## النشر المجاني على GitHub Pages
1. ارفع هذا المستودع إلى GitHub.
2. من إعدادات المستودع: **Settings → Pages → Source: Deploy from a branch (`main` / `root`)**.
3. سيصبح موقعك متاحاً فوراً على `https://<username>.github.io/<repo-name>/` ويمكنك فتحه من الجوال واللابتوب!
