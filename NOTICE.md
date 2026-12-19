# NOTICE

> الملف ده **متولّد** من `docs/third-party/sources.json` بسكربت `scripts/make-notice.mjs`.
> متعدّلوش بإيد. آخر توليد: 2026-12-19 لبناء android.

## كود التطبيق
MIT — Ahmed Elkhatib.
All three repos carry an MIT LICENSE file. Any NOTICE text saying the code is private or the repo is not public is wrong and must be removed.

## مكوّنات موثّقة (الترخيص مقروء من المصدر)

### نص القرآن العثماني — Tanzil Uthmani text v1.1 (Feb 2021)
- الاستخدام: نص البحث وعرض الآية آية ومطابقة التفسير؛ في الديسكتوب كمان data/quran/tanzil-uthmani.txt
- الترخيص: CC BY 3.0
- نص الترخيص: https://tanzil.net/docs/text_license
- المصدر: https://tanzil.net/download/
- الإسناد المطلوب: نص القرآن: مشروع تنزيل (Tanzil Project) — https://tanzil.net — النسخة 1.1 (فبراير 2021)، رخصة CC BY 3.0، من غير أي تعديل.
- إشعار التغيير: NOT ALLOWED — the licence permits verbatim copies only; changing the text is not allowed. State 'من غير أي تعديل'.
  - التوزيع في android: bundled

### بيانات الصفحات والأجزاء والأحزاب — Tanzil quran-data.xml
- الاستخدام: حدود الصفحات والأجزاء وأسماء السور وقت البناء (scripts/build-quran.mjs)
- الترخيص: CC BY (كما هو مكتوب في رأس الملف نفسه)
- نص الترخيص: https://tanzil.net/res/text/metadata/quran-data.xml
- المصدر: https://tanzil.net/res/text/metadata/quran-data.xml
- الإسناد المطلوب: بيانات الصفحات والأجزاء والأحزاب: quran-data.xml من مشروع تنزيل — https://tanzil.net — حقوق (C) 2008-2009 Tanzil.info، رخصة CC BY.
- إشعار التغيير: لا حاجة — البيانات بتتقرا زي ما هي.
  - التوزيع في android: build-time

### بيانات صفحات مصحف المدينة QCF4 — pages/, index.json, verses.json, font-map.json, qbsml.json
- الاستخدام: رسم الـ604 صفحة، خريطة الخطوط، فهرس السور/الأجزاء، وربط كل كلمة بآيتها
- الترخيص: MIT
- نص الترخيص: https://github.com/MohamadHajjRabee/quran-qcf4/blob/main/LICENSE.md
- المصدر: https://github.com/MohamadHajjRabee/quran-qcf4
- الإسناد المطلوب: بيانات صفحات المصحف QCF4 (مصحف المدينة، طبعة ١٤٤١هـ): مستودع quran-qcf4 — https://github.com/MohamadHajjRabee/quran-qcf4 — رخصة MIT، حقوق (c) 2026 Mohamad Hajj Rabee.
- إشعار التغيير: مش مطلوب. لو حصل أي تحويل للبيانات (مثلاً دمج أو إعادة تنسيق) يُذكر في سطر «اللي اتغيّر».
  - التوزيع في android: bundled

### قصص الأنبياء لابن كثير
- الاستخدام: كتاب نصّي كامل داخل المكتبة، بفصول وأرقام وبحث
- الترخيص: CC BY-SA 4.0
- نص الترخيص: https://creativecommons.org/licenses/by-sa/4.0/
- المصدر: https://ar.wikisource.org/wiki/قصص_الأنبياء_لابن_كثير/الجزء_الأول
- الإسناد المطلوب: قصص الأنبياء لابن كثير (ت 774هـ): النص من ويكي مصدر العربي — https://ar.wikisource.org — رخصة CC BY-SA 4.0. اللي اتغيّر: إعادة تنسيق الفقرات، وفصول بمفاتيح أرقام لأن العناوين مكررة. النص غير مشكول ومنقول كما هو.
- إشعار التغيير: مطلوب: إعادة تنسيق الفقرات + مفاتيح الفصول الرقمية (موجود في النص الحالي).
- الترخيص ShareAlike: أي تعديل بيتوزّع بنفس الترخيص.
  - التوزيع في android: bundled

### صحيح البخاري وصحيح مسلم
- الاستخدام: كتب الحديث الكاملة داخل المكتبة
- الترخيص: Unlicense (ملك عام)
- نص الترخيص: https://unlicense.org
- المصدر: https://github.com/fawazahmed0/hadith-api (editions/ara-bukhari.min.json, editions/ara-muslim.min.json)
- الإسناد المطلوب: صحيح البخاري وصحيح مسلم: نصوص من fawazahmed0/hadith-api — https://github.com/fawazahmed0/hadith-api — رخصة Unlicense (ملك عام). المتن ورقم الحديث ورقم الكتاب زي ما هم. أسماء الكتب والأبواب غير موجودة في المصدر، فبتظهر بأرقامها.
- إشعار التغيير: لا تغيير على النص. اللي مش في المصدر (أسماء الأبواب العربية) مش مكتوب عندنا.
  - التوزيع في android: bundled (gzip assets)

### Amiri Quran
- الاستخدام: الخط البديل لصفحة المصحف وعرض الآيات لما صفحة QCF مش متاحة
- الترخيص: SIL Open Font License 1.1
- نص الترخيص: https://openfontlicense.org
- المصدر: https://github.com/aliftype/amiri
- الإسناد المطلوب: Amiri Quran — Copyright 2010-2022 The Amiri Quran Project Authors (https://github.com/aliftype/amiri) — SIL Open Font License 1.1، نص الرخصة كامل في assets/fonts/AmiriQuran-OFL.txt.
- إشعار التغيير: الخط مشحون زي ما هو، من غير تعديل ولا تجزئة.
  - التوزيع في android: bundled

### Cairo
- الاستخدام: خط الواجهة الأساسي
- الترخيص: SIL Open Font License 1.1
- نص الترخيص: https://openfontlicense.org
- المصدر: https://github.com/Gue3bara/Cairo (Google Fonts: https://github.com/google/fonts/tree/main/ofl/cairo)
- الإسناد المطلوب: Cairo — Copyright 2009 The Cairo Project Authors (https://github.com/Gue3bara/Cairo) — SIL Open Font License 1.1.
- إشعار التغيير: مشحون زي ما هو.
  - التوزيع في android: bundled

### Aref Ruqaa
- الاستخدام: خط العناوين
- الترخيص: SIL Open Font License 1.1
- نص الترخيص: https://openfontlicense.org
- المصدر: https://github.com/aliftype/aref-ruqaa
- الإسناد المطلوب: Aref Ruqaa — Copyright 2015-2022 The Aref Ruqaa Project Authors (https://github.com/aliftype/aref-ruqaa)، مع Reserved Font Name EURM10 — SIL Open Font License 1.1.
- إشعار التغيير: مشحون زي ما هو، والاسم المحجوز مش مستخدم في خط مشتق.
  - التوزيع في android: bundled

### أيقونات التطبيق وإطار شريط السورة
- الاستخدام: أيقونة التطبيق في التلات نسخ، وإطار شريط اسم السورة في صفحة QCF
- الترخيص: عمل أصلي للمشروع (MIT مع كود التطبيق)
- نص الترخيص: https://github.com/ahmed-el5hatib/sabil-app/blob/main/LICENSE
- الإسناد المطلوب: أيقونات التطبيق وإطار شريط السورة: عمل أصلي للمشروع، مرسوم بالسفج مش مقصوص من صورة المرجع.
  - التوزيع في android: bundled

### yt-dlp.exe
- الاستخدام: تنزيل الدروس والتلاوات على الديسكتوب
- الترخيص: Unlicense (ملك عام)
- نص الترخيص: https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE
- المصدر: https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe
- الإسناد المطلوب: yt-dlp — رخصة Unlicense (ملك عام) — https://github.com/yt-dlp/yt-dlp — بيتحمّل وقت البناء مع التحقق من بصمة SHA-256 المعلنة من الناشر.
- إشعار التغيير: البرنامج مشحون زي ما هو.
  - التوزيع في android: not used

### ffmpeg (بناء gyan.dev essentials)
- الاستخدام: دمج الصوت والصورة في تنزيلات الدروس على ويندوز
- الترخيص: GPL-family (حسب بناء gyan.dev) — مش مشحون مع التطبيق
- نص الترخيص: https://www.gyan.dev/ffmpeg/builds/
- المصدر: https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip
- الإسناد المطلوب: ffmpeg: بيتحمّل وقت التشغيل من gyan.dev على جهاز المستخدم، مش جزء من الحزمة، مع التحقق من بصمة SHA-256. رخصة البناء GPL.
  - التوزيع في android: not used

### تقويم أم القرى — بيانات مستمدة من hijridate
- الاستخدام: التاريخ الهجري في الواجهة والورد
- الترخيص: MIT
- نص الترخيص: https://github.com/dralshehri/hijridate/blob/main/LICENSE
- المصدر: https://github.com/dralshehri/hijridate
- الإسناد المطلوب: التاريخ الهجري: تقويم أم القرى (KACST) — البيانات مستمدة من مكتبة hijridate برخصة MIT — https://github.com/dralshehri/hijridate.
- إشعار التغيير: البيانات اتحوّلت لجدول ثابت داخل الكود.
  - التوزيع في android: bundled

### دروس المشايخ وقنواتهم (يوتيوب)
- الاستخدام: كتالوج الدروس والتشغيل والتنزيل الشخصي
- الترخيص: محتوى أصحابه — بيتعرض من عندهم، مش بيتنشر
- نص الترخيص: https://www.youtube.com/t/terms
- المصدر: https://www.youtube.com (channels, playlists, RSS feeds)
- الإسناد المطلوب: الدروس والبودكاستات: المحتوى ملك أصحابه وبيتعرض من قنواتهم الرسمية. التطبيق مش بيستضيف ولا بيعيد نشر أي مادة، والتنزيل للاستخدام الشخصي. الصور المصغّرة مش موجودة في المستودع.
  - التوزيع في android: runtime; thumbnails cached

### حزم التطوير — Electron، React، Vite، electron-updater وغيرها
- الاستخدام: بناء التطبيقات التلاتة
- الترخيص: MIT / Apache-2.0 / BSD حسب الحزمة
- نص الترخيص: per package
- المصدر: package.json in each repo
- الإسناد المطلوب: مكتبات البناء والتشغيل: Electron وReact وVite وغيرها برخص MIT/Apache-2.0/BSD، ونصوص تراخيص Chromium بتيجي جوّه مثبّت الديسكتوب في LICENSES.chromium.html.
  - التوزيع في android: bundled into the WebView bundle

## مكوّنات **مش موثّقة** — مفيش ترخيص مكتوب أو الشروط مش متاحة

العناصر دي مش بنوصفها بأنها مفتوحة، وبنذكرها بصراحة عشان تعرف بالظبط إيه اللي
واقف. أي واحد منها بيوقف النشر التجاري لحد ما يتوثّق أو يتشال.

### خطوط QCF4 — ٤٧ خط حفص + QCF4_QBSML
- الاستخدام: رسم صفحة المصحف وأشرطة السور
- الترخيص: **غير مفتوحة — «للرسم القرآني فقط»، وإعادة التوزيع أو التعديل أو الاستخدام التجاري بدون إذن صريح من أصحاب الحقوق ممنوعة**
- نص الترخيص: https://github.com/MohamadHajjRabee/quran-qcf4/blob/main/LICENSE.md
- المصدر: https://cdn.jsdelivr.net/gh/MohamadHajjRabee/quran-qcf4@5130511027e769f0a8f4eeb7f00f46bde3788d60/fonts-woff2 (desktop + android, pinned); web fetches @main with a raw.githubusercontent mirror
- الإسناد المطلوب: خطوط QCF4: الخط بخطاطة عثمان طه، إنتاج مجمع الملك فهد لطباعة المصحف الشريف بالمدينة المنورة، ونسخة WOFF2 من إعداد أحمد الغريب. الخطوط مش مفتوحة المصدر ومش مشمولة برخصة MIT، وبتتحمّل من مصدر الموزّع وقت التشغيل. مفيش عندنا إذن مكتوب من المجمع.
- إشعار التغيير: الخطوط ما بتتغيّرش وما بتتعدّلش (ولا تجزئة).
  - التوزيع في android: fetched at runtime, cached in WebView storage

### رياض الصالحين، بلوغ المرام، الأدب المفرد، الأربعون النووية
- الاستخدام: كتب الحديث الأربعة الباقية في المكتبة
- الترخيص: **UNVERIFIED — مفيش ملف ترخيص في المستودع**
- المصدر: https://github.com/AhmedBaset/hadith-json
- الإسناد المطلوب: رياض الصالحين وبلوغ المرام والأدب المفرد والأربعون النووية: نصوص من AhmedBaset/hadith-json — https://github.com/AhmedBaset/hadith-json — المصدر مش بينص على ترخيص.
- إشعار التغيير: غير معروف.
  - التوزيع في android: bundled (gzip assets)

### التفسير الميسّر، تفسير السعدي، تفسير ابن كثير
- الاستخدام: تفسير الآية داخل المصحف وصفحة المكتبة
- الترخيص: **المستودع MIT؛ نصوص التفاسير نفسها UNVERIFIED**
- نص الترخيص: https://github.com/spa5k/tafsir_api/blob/main/LICENSE
- المصدر: https://github.com/spa5k/tafsir_api/tree/main/tafsir/ar-tafsir-muyassar | .../ar-tafseer-al-saddi | .../ar-tafsir-ibn-kathir
- الإسناد المطلوب: التفاسير الثلاثة: التجميع من spa5k/tafsir_api — https://github.com/spa5k/tafsir_api — رخصة المستودع MIT. النصوص نفسها مصدرها Quranic Universal Library وquran.com حسب جدول الطبعات في المستودع، ولكل نص شروطه اللي لسه مش متحققة.
- إشعار التغيير: لا تغيير على النصوص.
  - التوزيع في android: bundled (gzip assets)

### أصوات الأذان — بصراوي، خوج، رائس، زبيدي
- الاستخدام: أصوات الأذان في صلاتي وفي المنبّه
- الترخيص: **UNVERIFIED — صفحة شروط IslamHouse مش موجودة**
- المصدر: https://islamhouse.com/ar/audios/808260/ (الأذان بأصوات متعددة، ٤١ مقطع، ٢٠١٥)
- الإسناد المطلوب: أصوات الأذان: مجموعة «الأذان بأصوات متعددة» من IslamHouse — https://islamhouse.com/ar/audios/808260/ — بأسماء المؤذنين كما نشرها الموقع.
- إشعار التغيير: لا تغيير على الملفات.
  - التوزيع في android: bundled

### تكبيرة قصيرة — takbir.mp3
- الاستخدام: نغمة/تكبير داخل الأذان
- الترخيص: **UNVERIFIED — مفيش مصدر ولا صاحب معروف**
- الإسناد المطلوب: تكبيرة قصيرة: ملف محلي قديم، مش منسوب لصاحبه.
  - التوزيع في android: bundled

### تلاوات mp3quran.net (٣٠٠+ قارئ)
- الاستخدام: بث وتنزيل التلاوات وقت التشغيل
- الترخيص: **بيان سماح على الموقع، مش رخصة**
- نص الترخيص: https://www.mp3quran.net/eng/contact-us
- المصدر: https://mp3quran.net/api (API v4) / https://cdn.mp3quran.net
- الإسناد المطلوب: التلاوات: mp3quran.net — https://mp3quran.net — بتتبث وتتنزّل من عندهم وقت التشغيل، مفيش صوت مشحون مع التطبيق. الموقع بيقول إنه بيسمح باستخدام أي رابط من موقعه.
  - التوزيع في android: runtime stream + user download

### إذاعات القرآن (radiojar / qurango)
- الاستخدام: بث مباشر داخل شاشة الإذاعات
- الترخيص: **UNVERIFIED لكل بث**
- المصدر: https://stream.radiojar.com … / https://backup.qurango.net …
- الإسناد المطلوب: الإذاعات: بث من جهات خارجية وقت التشغيل، مش متضمّن في التطبيق.
  - التوزيع في android: runtime stream

### الابتهالات — ٦٦ تسجيل من archive.org وتسجيلات يوتيوب
- الاستخدام: شاشة الابتهالات
- الترخيص: **UNVERIFIED لكل تسجيل**
- المصدر: https://archive.org (per item)
- الإسناد المطلوب: الابتهالات: تسجيلات من archive.org وقنوات يوتيوب، بتتقرا وقت التشغيل.
  - التوزيع في android: runtime stream

### الأذكار والأدعية — حصن المسلم
- الاستخدام: شاشة الأذكار والسبحة والأدعية
- الترخيص: **UNVERIFIED — حقوق التجميع مش موثّقة**
- المصدر: https://www.hisnmuslim.com
- الإسناد المطلوب: الأذكار والأدعية: من «حصن المسلم» للإمام سعيد بن علي بن وهف القحطاني، وكل نص معاه مرجعه.
- إشعار التغيير: الاختيار والترتيب من الكتاب ومنسوب له.
  - التوزيع في android: bundled

## مخاطر مفتوحة
- QCF4 fonts: no permission from the King Fahd Complex. Blocks any paid or commercial release, and blocks bundling the fonts.
- AhmedBaset/hadith-json: four books with no licence at all. Either get one, replace the source, or drop the books.
- Tafsir texts: the aggregator is MIT but the texts come from QUL/quran.com with per-resource terms that are not verified, and the build stamps them with an invented label 'Public / Educational' that is not a licence.
- IslamHouse adhan voices: no terms page reachable, so no redistribution permission is documented.
- takbir.mp3: no owner, no source. Remove it.
- Web build fetches QCF fonts from @main while desktop and Android pin a commit: the same page can render from different font bytes on different builds, and the source can change under the user.
- Cairo and Aref Ruqaa OFL text files are missing from every build, which OFL 1.1 §1 requires alongside the font.
- None of the three NOTICE files is generated from a single source, which is how they drifted apart.

## ملفات الترخيص الكاملة
- Amiri Quran: `src/renderer/src/assets/fonts/AmiriQuran-OFL.txt`
- Cairo: `src/renderer/src/assets/fonts/Cairo-OFL.txt`
- Aref Ruqaa: `src/renderer/src/assets/fonts/ArefRuqaa-OFL.txt`
