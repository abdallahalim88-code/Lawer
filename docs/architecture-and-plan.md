# المخطط المعماري ونموذج البيانات — نظام إدارة وأرشفة مكتب محاماة (نموذج أولي محلي)

> **تنبيه أمني وقانوني مهم:**  
> هذا التطبيق **نموذج أولي تجريبي يعمل محليًا ببيانات افتراضية غير حقيقية فقط**.  
> **لا يُعد النظام مناسبًا للاستخدام الفعلي أو آمنًا قانونيًا** قبل إعداد: المصادقة الفعلية، إدارة الصلاحيات على مستوى الخادم، تشفير الملفات وحمايتها، النسخ الاحتياطي الموثوق، سجل التدقيق الأمني، ومراجعة أمنية متخصصة.

---

## 1. البنية التقنية المختارة (Architecture Overview)

لتحقيق فصل واضح بين **واجهة المستخدم** و**طبقة البيانات** مع تشغيل محلي سلس دون تعقيدات تجميع أصلية على Windows:

1. **طبقة العرض والواجهة (`client/`)**:
   - **React 19 + TypeScript + Vite**.
   - اتجاه **RTL كامل (`dir="rtl"`, `lang="ar"`)** مع خصائص CSS منطقية (`margin-inline`, `padding-inline`, `inset-inline`) لضمان تناسق العرض على الجوال والكمبيوتر.
   - تصميم مؤسسي هادئ يلائم مكاتب المحاماة (كحلي داكن، ذهبي معتق، خلفيات عاجية هادئة) باستخدام متغيرات CSS منظمة وأيقونات `lucide-react`.
   - التواصل مع البيانات يتم حصريًا عبر طبقة خدمات (`client/src/services/api.ts`) دون ربط الواجهة مباشرة بتفاصيل قاعدة البيانات.

2. **طبقة العقود المشتركة والتحقق (`shared/`)**:
   - نماذج TypeScript الموحدة (`shared/types.ts`).
   - دوال التحقق من الحقول المطلوبة وصيغ البريد والهاتف والتواريخ (`shared/validation.ts`) بحيث تُستخدم في كل من نماذج الواجهة ونقاط نهاية الخادم.

3. **طبقة البيانات والخادم المحلي (`server/`)**:
   - خادم **Node.js HTTP REST API** خفيف ومباشر (دون مفاتيح سرية أو بيانات اعتماد).
   - قاعدة بيانات محلية علائقية عبر **`node:sqlite` (`DatabaseSync`)** المدمجة في Node.js 24، مخزّنة محليًا في `data/law_office_demo.sqlite`.
   - فصل داخلي واضح إلى:
     - `server/src/db/`: إنشاء الجداول، العلاقات المرجعية (Foreign Keys)، والبيانات التجريبية الأولية (Demo Seed).
     - `server/src/repositories/`: عمليات القراءة والكتابة والبحث والتصفية المعزولة لكل كيان.
     - `server/src/routes/`: نقاط نهاية REST (`/api/dashboard`, `/api/clients`, `/api/cases`, `/api/hearings`, `/api/tasks`, `/api/archive`, `/api/documents`, `/api/search`, `/api/users`).

4. **الاختبارات والتحقق (`tests/`)**:
   - اختبارات الخادم وطبقة البيانات والـ API باستخدام `node:test`.
   - اختبارات الواجهة والتحقق والمنطق الأمامي باستخدام `vitest` و `@testing-library/react`.

---

## 2. تخطيط الصفحات والوحدات (10 وحدات أساسية)

1. **لوحة التحكم (`/`)**:
   - مؤشرات: القضايا المفتوحة، القضايا المغلقة، المهام المتأخرة، إجمالي المستندات والعملاء.
   - قوائم فورية: الجلسات القادمة، المهام المتأخرة، آخر الملفات المضافة، وإجراءات سريعة.
2. **إدارة العملاء (`/clients`)**:
   - الحقول: الاسم، رقم الملف، الهاتف، البريد، العنوان، ملاحظات، تاريخ الإنشاء.
   - بحث، إضافة، تعديل، حذف (مع تنبيه تأكيد وحماية من حذف عميل مرتبط بقضايا نشطة أو إشعار واضح).
3. **إدارة القضايا (`/cases`)**:
   - الحقول: رقم القضية، العنوان، العميل، نوع القضية، المحكمة، الخصم، المحامي المسؤول، الحالة (مفتوحة / معلقة / مغلقة)، تاريخ الفتح، الموعد القادم، ملاحظات.
   - تصفية حسب الحالة، النوع، المحامي، والعميل + بحث نصي + CRUD كامل.
4. **تفاصيل القضية (`/cases/:id`)**:
   - بطاقة البيانات الكاملة للقضية + تعديل سريع.
   - تبويبات/أقسام: السجل الزمني للتحديثات (مع إضافة تحديث)، الجلسات المرتبطة، المهام المرتبطة، والمستندات المرتبطة.
5. **أرشيف المستندات (`/archive`)**:
   - تصنيف وبحث وتصفية حسب: القضية، العميل، نوع المستند، وتاريخ الإضافة (من/إلى).
   - رفع ملفات تجريبيًا (من الجهاز محليًا لاستخراج اسم الملف ونوعه وحجمه وتاريخ رفعه فقط، أو إنشاء سجل ملف تجريبي) مع ربطه بالخزانة/الدرج/الملف والقضية والعميل.
6. **تنظيم الأرشيف — خزائن / أدراج / ملفات (`/cabinets`)**:
   - شجرة/بطاقات تفاعلية ثلاثية المستويات: **خزانة ← درج ← ملف ← مستندات**.
   - إدارة الخزائن والأدراج والملفات (إضافة، تعديل، حذف) مع ربط كل ملف بقضية أو عميل.
7. **سجل الجلسات (`/hearings`)**:
   - الحقول: القضية، المحكمة، تاريخ ووقت الجلسة، النتيجة، الجلسة القادمة، ملاحظات.
   - تصفية بين الجلسات القادمة والسابقة، وتحديث تلقائي للموعد القادم عند الطلب.
8. **المهام والتذكيرات (`/tasks`)**:
   - الحقول: عنوان المهمة، المسؤول، تاريخ الاستحقاق، الأولوية، الحالة، القضية المرتبطة.
   - إبراز تلقائي للمهام المتأخرة، وتبديل سريع لإنجاز المهمة، وتصفية شاملة.
9. **البحث العام السريع (الشريط العلوي + `Ctrl+K`)**:
   - بحث فوري عن العملاء والقضايا والمستندات مع انتقال مباشر إلى السجل أو صفحة التفاصيل.
10. **إعدادات المستخدمين والأدوار (`/settings`)**:
    - إدارة مستخدمين تجريبيين بأدوار: `مدير`، `محامٍ`، `موظف أرشيف`.
    - مصفوفة صلاحيات توضيحية + مبدّل معاينة الدور في الواجهة + زر إعادة تعيين البيانات التجريبية.

---

## 3. نموذج البيانات العلائقي (SQLite Schema)

- **`users`**: `id, fullName, email, phone, role ('admin'|'lawyer'|'archivist'), specialty, isActive, createdAt`
- **`clients`**: `id, name, fileNumber (UNIQUE), phone, email, address, notes, createdAt`
- **`cases`**: `id, caseNumber (UNIQUE), title, clientId -> clients, caseType, court, opponent, assignedLawyerId -> users, assignedLawyerName, status ('open'|'pending'|'closed'), openedAt, nextHearingDate, notes, updatedAt`
- **`case_timeline`**: `id, caseId -> cases, eventType, title, description, authorName, eventDate`
- **`hearings`**: `id, caseId -> cases, court, sessionDateTime, outcome, nextSessionDate, notes, createdAt`
- **`tasks`**: `id, title, assigneeId -> users, assigneeName, dueDate, priority ('high'|'medium'|'low'), status ('todo'|'in_progress'|'done'), caseId -> cases, notes, createdAt`
- **`archive_cabinets`**: `id, code (UNIQUE), name, location, description, createdAt`
- **`archive_drawers`**: `id, cabinetId -> archive_cabinets, code, name, capacity, description, createdAt`
- **`archive_folders`**: `id, drawerId -> archive_drawers, folderCode (UNIQUE), title, clientId -> clients, caseId -> cases, notes, createdAt`
- **`documents`**: `id, title, fileName, fileType, fileSizeBytes, docCategory, caseId -> cases, clientId -> clients, folderId -> archive_folders, drawerId -> archive_drawers, addedAt, uploadedBy, demoSummary, isDemoOnly`
