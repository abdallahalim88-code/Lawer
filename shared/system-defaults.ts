export interface SystemCoreDefaults {
  productName: string;
  productShortTitle: string;
  productSubtitle: string;
  productVersion: string;
  developerName: string;
  developerPhone: string;
  defaultThemeId: string;
  defaultOfficeName: string;
  defaultCounselorName: string;
  defaultOfficeSubtitle: string;
  defaultOfficeAddress: string;
  trialLimits: {
    cases: number;
    clients: number;
    poas: number;
    adminWorks: number;
    users: number;
  };
  caseTypes: string[];
  personalStatusCaseTypes: string[];
  litigationDegrees: string[];
  appealDefaultDays: Record<string, number>;
  poaTypes: string[];
  adminWorkTypes: string[];
  docCategories: string[];
  paymentMethods: string[];
}

export const SYSTEM_DEFAULTS: SystemCoreDefaults = /* SANAD_DEFAULTS_START */ {
  "productName": "سند سيستم (Sanad System)",
  "productShortTitle": "سند سيستم | Sanad System",
  "productSubtitle": "لإدارة مكاتب المحاماة والأرشفة الإلكترونية",
  "productVersion": "v1.0 Commercial",
  "developerName": "م. عبدالله علي محمد",
  "developerPhone": "01030318154",
  "defaultThemeId": "slate-modern",
  "defaultOfficeName": "مكتب المحاماة والاستشارات القانونية",
  "defaultCounselorName": "المستشار القانوني للمكتب",
  "defaultOfficeSubtitle": "للمحاماة والتحكيم والاستشارات القانونية",
  "defaultOfficeAddress": "جمهورية مصر العربية",
  "trialLimits": {
    "cases": 10,
    "clients": 10,
    "poas": 10,
    "adminWorks": 10,
    "users": 1
  },
  "caseTypes": [
    "تجاري",
    "اقتصادي",
    "مدني",
    "تعويضات",
    "عمالي",
    "عقاري",
    "جنح",
    "جنح جزئي",
    "جنح مستأنف",
    "جنايات",
    "جزئي",
    "إداري"
  ],
  "personalStatusCaseTypes": [
    "أحوال شخصية - أسرة",
    "أحوال شخصية - حبس"
  ],
  "litigationDegrees": [
    "جزئي",
    "كلي",
    "ابتدائي",
    "استئناف",
    "مستأنف عادي",
    "مستأنف مستعجل",
    "نقض",
    "إداري"
  ],
  "appealDefaultDays": {
    "جزئي": 40,
    "كلي": 40,
    "ابتدائي": 40,
    "استئناف": 60,
    "مستأنف عادي": 60,
    "مستأنف مستعجل": 15,
    "نقض": 0,
    "إداري": 60
  },
  "poaTypes": [
    "توكيل رسمي عام قضايا",
    "توكيل خاص",
    "توكيل تحكيم وتمثيل",
    "توكيل شركات وتأسيس",
    "توكيل إداري وجهات حكومية"
  ],
  "adminWorkTypes": [
    "مأمورية محكمة",
    "شهر عقاري وتوثيق",
    "إعلانات ومحضرين",
    "سجل تجاري وهيئات",
    "ضرائب وتأمينات",
    "تصاريح ومراسلات",
    "شؤون إدارية"
  ],
  "docCategories": [
    "عقد واتفاقية",
    "وكالة قانونية",
    "لائحة دعوى",
    "مذكرة دفاع",
    "حكم قضائي",
    "محضر جلسة",
    "مستند هوية وإثبات",
    "مراسلة رسمية"
  ],
  "paymentMethods": [
    "نقدي",
    "تحويل بنكي",
    "شيك",
    "دفع إلكتروني"
  ]
} /* SANAD_DEFAULTS_END */;
