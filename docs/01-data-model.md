# 01 — Data Model

## Principles

- One `Person` table for every human in the aid flow. The same row can be an applicant on one
  case and the patient on another. This is what makes "has this person come before?" answerable.
- `Donor` is separate from `Person` — donors are a different population with different fields,
  and merging them would leak aid history into the donation module.
- Money: `BigInt` paise everywhere. Field names end in `Paise` to make mistakes obvious.
- Soft delete everywhere: `deletedAt DateTime?`. All queries filter `deletedAt: null` via a
  Prisma extension in `src/lib/db/index.ts`.
- `identityHash` on `Person` = sha256(normalised mobile + normalised name) for duplicate detection.
- Government ID numbers (Aadhaar etc.) are stored **encrypted at rest** (AES-256-GCM, key from
  `ID_ENCRYPTION_KEY`) and only the last 4 digits are ever rendered.

---

## Prisma schema

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "postgresql"; url = env("DATABASE_URL") }

// ─────────────────────────── auth & audit ───────────────────────────

enum Role {
  SUPER_ADMIN
  GENERAL_SECRETARY
  COMMITTEE_MEMBER
  OPERATOR
  ACCOUNTANT
  VIEWER
}

model User {
  id            String   @id @default(cuid())
  name          String
  email         String   @unique
  passwordHash  String
  role          Role     @default(OPERATOR)
  isActive      Boolean  @default(true)
  lastLoginAt   DateTime?
  forceMeetingMode Boolean @default(false) // per-user override, see docs/03
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  deletedAt     DateTime?

  auditLogs     AuditLog[]
  createdApps   Application[] @relation("createdBy")
  decidedApps   Application[] @relation("decidedBy")
}

enum AuditAction {
  CREATE UPDATE DELETE RESTORE LOGIN LOGOUT
  APPROVE REJECT PAY CANCEL_PAYMENT
  REVEAL_IDENTITY FILE_VIEW FILE_DOWNLOAD EXPORT
  SETTING_CHANGE MEETING_MODE_TOGGLE
}

model AuditLog {
  id         String      @id @default(cuid())
  actorId    String?
  actor      User?       @relation(fields: [actorId], references: [id])
  action     AuditAction
  entity     String      // "Application", "Payment", ...
  entityId   String
  summary    String      // human sentence, never contains PII — use case numbers
  before     Json?
  after      Json?
  reason     String?     // mandatory for REVEAL_IDENTITY
  ipAddress  String?
  userAgent  String?
  createdAt  DateTime    @default(now())

  @@index([entity, entityId])
  @@index([actorId, createdAt])
}

// ─────────────────────────── people ───────────────────────────

enum Gender { MALE FEMALE OTHER }
enum MaritalStatus { MARRIED UNMARRIED WIDOW WIDOWER DIVORCED UNKNOWN }
enum IdType { AADHAAR VOTER_ID PAN RATION_CARD PASSPORT DRIVING_LICENCE OTHER NONE }

model Person {
  id             String        @id @default(cuid())
  personCode     String        @unique          // P-05 / A-05: their latest application's number; N-01 before the first one. Meeting Mode alias
  fullName       String
  fatherName     String?
  husbandName    String?
  gender         Gender?
  dateOfBirth    DateTime?
  ageYears       Int?                            // used when DOB unknown (the common case)
  ageRecordedAt  DateTime?                       // so age can be aged forward in reports
  maritalStatus  MaritalStatus @default(UNKNOWN)
  religion       String?                         // sensitive: never a report dimension
  mobile         String?
  altMobile      String?
  addressLine    String?
  areaId         String?
  area           Area?         @relation(fields: [areaId], references: [id])
  city           String?       @default("Bhatkal")
  pincode        String?
  idType         IdType        @default(NONE)
  idNumberEnc    String?                         // AES-256-GCM ciphertext
  idNumberLast4  String?
  isDeceased     Boolean       @default(false)
  deceasedAt     DateTime?
  watchFlag      Boolean       @default(false)   // committee attention: repeat/disputed claims
  watchNote      String?
  identityHash   String?       @index
  notes          String?
  createdAt      DateTime      @default(now())
  updatedAt      DateTime      @updatedAt
  deletedAt      DateTime?

  applicationsAsApplicant Application[] @relation("applicant")
  applicationsAsPatient   Application[] @relation("patient")
  attachments             Attachment[]

  @@index([fullName])
  @@index([mobile])
}

model Area {                                     // mohalla / ward / village
  id       String   @id @default(cuid())
  name     String   @unique
  taluk    String?  @default("Bhatkal")
  district String?  @default("Uttara Kannada")
  persons  Person[]
  deletedAt DateTime?
}

// ─────────────────────────── masters ───────────────────────────

enum HospitalType { GOVERNMENT PRIVATE TRUST CLINIC DIAGNOSTIC PHARMACY OTHER }

model Hospital {
  id            String       @id @default(cuid())
  name          String
  type          HospitalType @default(PRIVATE)
  addressLine   String?
  city          String?
  state         String?      @default("Karnataka")
  phone         String?
  contactPerson String?
  contactPhone  String?
  email         String?
  isEmpanelled  Boolean      @default(false)     // has an arrangement with MHF
  discountNote  String?
  bankName      String?
  bankAccountLast4 String?
  isActive      Boolean      @default(true)
  notes         String?
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt
  deletedAt     DateTime?

  applications  Application[]
  payments      Payment[]

  @@index([name])
}

model DiseaseCategory {
  id        String    @id @default(cuid())
  name      String    @unique                    // Cardiac, Renal, Oncology, Maternity, Trauma...
  colorToken String?                             // maps to a chart colour token
  sortOrder Int       @default(0)
  diseases  Disease[]
  deletedAt DateTime?
}

model Disease {
  id         String          @id @default(cuid())
  name       String
  categoryId String
  category   DiseaseCategory @relation(fields: [categoryId], references: [id])
  isChronic  Boolean         @default(false)     // dialysis, cancer → recurring support likely
  notes      String?
  deletedAt  DateTime?

  applications Application[]

  @@unique([categoryId, name])
}

model Bank {
  id        String    @id @default(cuid())
  name      String    @unique
  branch    String?
  accountLast4 String?
  isOwnAccount Boolean @default(false)           // MHF's own account, used as cheque source
  payments  Payment[]
  donations Donation[]
  expenses  Expense[]
  transfersOut BankTransfer[] @relation("from")
  transfersIn  BankTransfer[] @relation("to")
  deletedAt DateTime?
}

// ─────────────────────────── funds ───────────────────────────

enum FundType { ZAKAT SADAQAH GENERAL OTHER }

// The client has confirmed that all aid disbursed is Zakat. Seed ONE active fund of type
// ZAKAT. Keep the table and the enum so a non-Zakat pool can be switched on later without a
// migration. While exactly one fund is active, hide every fund selector in the UI and apply
// the fund automatically.

enum ZakatCategory {
  FAQIR          // destitute
  MISKEEN        // needy
  GHARIM         // burdened by debt
  IBN_SABIL      // stranded traveller
  OTHER
}

model Fund {
  id             String   @id @default(cuid())
  name           String   @unique
  type           FundType
  isRestricted   Boolean  @default(false)        // ZAKAT → true
  allowsExpenses Boolean  @default(true)         // ZAKAT → false
  openingBalancePaise BigInt @default(0)
  isActive       Boolean  @default(true)
  deletedAt      DateTime?

  donations Donation[]
  payments  Payment[]
  expenses  Expense[]
}

// ─────────────────────────── applications ───────────────────────────

enum ApplicationStatus {
  DRAFT SUBMITTED UNDER_VERIFICATION ON_HOLD COMMITTEE_REVIEW
  APPROVED PARTIALLY_APPROVED REJECTED DEFERRED
  PAYMENT_PENDING PAID CLOSED
}
enum Priority { ROUTINE URGENT EMERGENCY }
enum PatientRelation {
  SELF SPOUSE SON DAUGHTER FATHER MOTHER BROTHER SISTER
  GRANDPARENT GRANDCHILD RELATIVE NEIGHBOUR OTHER
}

model Application {
  id              String            @id @default(cuid())
  caseNo          String            @unique       // MHF/2026-27/05
  fiscalYear      String                          // "2026-27"
  serial          Int                             // 1, 2, 3… never restarts; 0 on a draft
  applicationDate DateTime          @default(now())

  // Block A + B
  applicantId     String
  applicant       Person            @relation("applicant", fields: [applicantId], references: [id])
  patientId       String
  patient         Person            @relation("patient",  fields: [patientId],  references: [id])
  patientIsApplicant Boolean        @default(false)
  relation        PatientRelation   @default(SELF)
  dependentCount  Int?                            // "Dependent" on the paper form

  // Block C
  introducedByName String?                        // "Introduce by" — free text, often a trustee
  introducedByPhone String?
  attendingDoctor String?
  hospitalId      String?
  hospital        Hospital?         @relation(fields: [hospitalId], references: [id])
  diseaseId       String?
  disease         Disease?          @relation(fields: [diseaseId], references: [id])
  majorProblem    String?                         // free text, clinical summary
  approxExpensePaise BigInt?                      // "Approx Hospital Expenses"
  requestedAmountPaise BigInt?
  admissionDate   DateTime?
  dischargeDate   DateTime?

  // Zakat eligibility — ALL aid is Zakat, so this block is mandatory before APPROVED.
  // Confirm the exact field list with the client (open question 4) before finalising.
  zakatCategory        ZakatCategory?
  monthlyIncomePaise   BigInt?
  dependentsSupported  Int?
  ownsHouse            Boolean?
  ownsAgriLand         Boolean?
  savingsOrGoldNote    String?
  existingDebtPaise    BigInt?
  eligibilityNote      String?
  eligibilityVerifiedById String?
  eligibilityVerifiedAt   DateTime?
  // applicant authorises MHF to pay the hospital on the patient's behalf (open question 3)
  authorisationReceived Boolean @default(false)

  // Decision
  status          ApplicationStatus @default(DRAFT)
  priority        Priority          @default(ROUTINE)
  approvedAmountPaise BigInt?
  decisionNote    String?
  rejectionReason String?
  decidedById     String?
  decidedBy       User?             @relation("decidedBy", fields: [decidedById], references: [id])
  decidedAt       DateTime?
  meetingId       String?
  meeting         CommitteeMeeting? @relation(fields: [meetingId], references: [id])

  createdById     String
  createdBy       User              @relation("createdBy", fields: [createdById], references: [id])
  createdAt       DateTime          @default(now())
  updatedAt       DateTime          @updatedAt
  deletedAt       DateTime?

  payments        Payment[]
  attachments     Attachment[]
  statusHistory   ApplicationStatusHistory[]

  @@index([status, applicationDate])
  @@index([fiscalYear])
  @@index([hospitalId])
  @@index([diseaseId])
}

model ApplicationStatusHistory {
  id            String            @id @default(cuid())
  applicationId String
  application   Application       @relation(fields: [applicationId], references: [id])
  fromStatus    ApplicationStatus?
  toStatus      ApplicationStatus
  note          String?
  changedById   String
  changedAt     DateTime          @default(now())

  @@index([applicationId, changedAt])
}

model CommitteeMeeting {
  id          String   @id @default(cuid())
  title       String                              // "Committee Meeting — 12 Oct 2026"
  meetingDate DateTime
  venue       String?
  attendees   String?                             // free text list for v1
  minutes     String?
  isLocked    Boolean  @default(false)            // locked → decisions immutable
  createdAt   DateTime @default(now())
  deletedAt   DateTime?

  applications Application[]
}

// ─────────────────────────── money out ───────────────────────────

enum PaymentMode { CHEQUE NEFT RTGS IMPS UPI CASH DD }
enum PaymentTowards { HOSPITAL_BILL MEDICINES INVESTIGATION SURGERY IMPLANT TRAVEL APPLICANT_DIRECT OTHER }
enum PaymentStatus { PENDING ISSUED CLEARED BOUNCED CANCELLED }

model Payment {
  id            String         @id @default(cuid())
  voucherNo     String         @unique            // V/2026-27/00456
  applicationId String
  application   Application    @relation(fields: [applicationId], references: [id])
  fundId        String
  fund          Fund           @relation(fields: [fundId], references: [id])

  amountPaise   BigInt
  mode          PaymentMode    @default(CHEQUE)
  chequeNo      String?
  bankId        String?
  bank          Bank?          @relation(fields: [bankId], references: [id])
  referenceNo   String?                           // UTR / transaction ref
  paymentDate   DateTime
  towards       PaymentTowards @default(HOSPITAL_BILL)

  payeeType     String         @default("HOSPITAL") // HOSPITAL | APPLICANT | PATIENT | OTHER
  hospitalId    String?
  hospital      Hospital?      @relation(fields: [hospitalId], references: [id])
  payeeName     String?                           // when payee is not a known hospital

  status        PaymentStatus  @default(PENDING)
  clearedAt     DateTime?
  bouncedReason String?
  reversalOfId  String?        @unique             // counter-entry pointer
  remark        String?

  createdById   String
  createdAt     DateTime       @default(now())
  updatedAt     DateTime       @updatedAt
  deletedAt     DateTime?

  attachments   Attachment[]

  @@index([paymentDate])
  @@index([status])
  @@index([hospitalId])
}

enum ExpenseCategory { RENT SALARY UTILITIES STATIONERY TRANSPORT EVENT MAINTENANCE BANK_CHARGES MISC }

model Expense {
  id          String          @id @default(cuid())
  voucherNo   String          @unique             // E/2026-27/01
  category    ExpenseCategory
  description String
  amountPaise BigInt
  expenseDate DateTime
  fundId      String
  fund        Fund            @relation(fields: [fundId], references: [id])
  paidTo      String?
  mode        PaymentMode     @default(CASH)
  bankId      String?                             // the account it was paid from; null = cash
  bank        Bank?           @relation(fields: [bankId], references: [id])
  referenceNo String?
  createdById String
  createdAt   DateTime        @default(now())
  updatedAt   DateTime        @updatedAt
  deletedAt   DateTime?

  attachments Attachment[]

  @@index([expenseDate])
  @@index([category])
}

/// Money moved between two of the trust's accounts, or between one and cash in hand (null). The fund's balance is unchanged.
model BankTransfer {
  id           String   @id @default(cuid())
  fromBankId   String?
  toBankId     String?
  fundId       String
  amountPaise  BigInt                             // > 0; from ≠ to (database checks)
  transferDate DateTime
  note         String?
  createdById  String
  createdAt    DateTime @default(now())
  deletedAt    DateTime?
}

// ─────────────────────────── money in ───────────────────────────

enum DonorType { INDIVIDUAL BUSINESS TRUST GOVERNMENT ANONYMOUS }

model Donor {
  id          String    @id @default(cuid())
  donorCode   String    @unique                   // D-00231
  name        String
  type        DonorType @default(INDIVIDUAL)
  phone       String?
  email       String?
  addressLine String?
  city        String?
  country     String?   @default("India")
  panLast4    String?                             // for 80G receipts
  isAnonymous Boolean   @default(false)           // hide name on all reports and receipts
  notes       String?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  deletedAt   DateTime?

  donations   Donation[]

  @@index([name])
  @@index([phone])
}

model Donation {
  id          String      @id @default(cuid())
  receiptNo   String      @unique                 // R/2026-27/01234
  donorId     String
  donor       Donor       @relation(fields: [donorId], references: [id])
  fundId      String
  fund        Fund        @relation(fields: [fundId], references: [id])
  amountPaise BigInt
  donationDate DateTime
  mode        PaymentMode @default(CASH)
  bankId      String?
  bank        Bank?       @relation(fields: [bankId], references: [id])
  referenceNo String?
  chequeNo    String?
  purposeNote String?                             // "for dialysis cases", earmarking
  earmarkApplicationId String?                    // donor gave for a specific case
  bookNo      String?                             // printed receipt book, when entered from one
  bookPage    Int?                                // page (receipt) number in that book
  isReceiptIssued Boolean @default(false)
  createdById String
  createdAt   DateTime    @default(now())
  updatedAt   DateTime    @updatedAt
  deletedAt   DateTime?

  attachments Attachment[]

  @@index([donationDate])
  @@index([donorId])
}

// ─────────────────────────── files ───────────────────────────

enum AttachmentType {
  GOVT_ID                // Aadhaar / ration card / voter ID
  HOSPITAL_BILL
  HOSPITAL_LETTER        // official letter / estimate from the hospital
  MHF_APPLICATION_FORM   // scan of the signed paper form
  AUTHORISATION_FORM     // applicant authorises MHF to pay the hospital on their behalf
  DISCHARGE_SUMMARY
  PRESCRIPTION
  LAB_REPORT
  CHEQUE_COPY
  RECEIPT
  DONATION_PROOF
  EXPENSE_BILL
  PHOTO
  SIGNATURE              // photo of the applicant's signature, printed on the application and payment receipt
  OTHER
}

model Attachment {
  id            String         @id @default(cuid())
  type          AttachmentType
  label         String?
  storageKey    String         @unique            // object-store key, never exposed to client
  originalName  String
  mimeType      String
  sizeBytes     Int
  checksumSha256 String?
  pageCount     Int?
  containsIdentity Boolean     @default(true)     // false only for anonymous bills — see docs/03

  applicationId String?
  application   Application?   @relation(fields: [applicationId], references: [id])
  personId      String?
  person        Person?        @relation(fields: [personId], references: [id])
  paymentId     String?
  payment       Payment?       @relation(fields: [paymentId], references: [id])
  donationId    String?
  donation      Donation?      @relation(fields: [donationId], references: [id])
  expenseId     String?
  expense       Expense?       @relation(fields: [expenseId], references: [id])

  uploadedById  String
  createdAt     DateTime       @default(now())
  deletedAt     DateTime?

  @@index([applicationId, type])
}

// ─────────────────────────── settings ───────────────────────────

model Setting {
  key       String   @id                          // "org.name", "meetingMode.global", ...
  value     Json
  updatedById String?
  updatedAt DateTime @updatedAt
}

model Counter {                                   // serial generation, row-locked
  id     String @id                               // "case", "donor", "person", "voucher:2026-27", "receipt:2026-27", "expense:2026-27"
  value  Int    @default(0)
}
```

---

## Derived values (compute, never store)

| Value | Formula |
|---|---|
| Fund balance | `openingBalance + Σ donations − Σ payments(status ≠ CANCELLED) − Σ expenses` |
| Bank holding, per fund | `Σ donations in − Σ live payments − Σ expenses ± transfers` for that bank. Cash, entries with no bank, and fund opening balances are "Cash in hand". All accounts together equal the fund balance |
| Person lifetime aid | `Σ payments.amount` over applications where `patientId = person.id`, status `PAID` |
| Hospital total paid | `Σ payments.amount` where `hospitalId = h.id` and status ∈ {ISSUED, CLEARED} |
| Hospital patient count | `count(distinct application.patientId)` for that hospital |
| Disease patient count | `count(distinct application.patientId)` for that disease |
| Case paid amount | `Σ payments.amount` where status ≠ CANCELLED |
| Pending cheques | payments with status `ISSUED` and `clearedAt` null and `paymentDate` older than 30 days |

## Counter / serial generation

```ts
// inside a transaction, SELECT ... FOR UPDATE on Counter
const fy = getFiscalYear(new Date());          // "2026-27"
const n  = await nextCounter(tx, "case");      // runs on across years
const caseNo = `MHF/${fy}/${String(n).padStart(2, '0')}`;
```
Numbers start at 01. The application number never restarts; vouchers, receipts and expenses restart each
year. On application 05 the patient is P-05 and the applicant A-05 (`src/lib/person-no.ts`). Number columns
use the `numeric_text` collation, so 100 sorts after 99.

Never generate serials with `count() + 1`.

## Seed data required

One active `ZAKAT` fund (plus an inactive admin fund, pending open question 2) ·
12 disease categories with ~60 diseases ·
Bhatkal areas (from client) · local hospitals (Bhatkal, Mangalore, Manipal, Hubli) ·
one user per role · 40 demo applications spread across statuses so every screen is demonstrable.
