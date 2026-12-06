# College Placement Portal

A college placement portal backend built with Node.js, Express, PostgreSQL, and Prisma.

## Project Structure

```text
college-placement-portal/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   ├── schema.prisma
│   │   └── seed.js
│   ├── scripts/
│   │   ├── cleanup-otp.js
│   │   ├── create-backup.js
│   │   └── import-dummy-students.js
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── applications/
│   │   │   ├── auth/
│   │   │   ├── contact-verification/
│   │   │   ├── documents/
│   │   │   ├── education/
│   │   │   ├── health/
│   │   │   ├── identity-verification/
│   │   │   ├── profile-requests/
│   │   │   ├── profile-sections/
│   │   │   ├── semester-results/
│   │   │   └── students/
│   │   ├── providers/
│   │   ├── routes/
│   │   ├── utils/
│   │   └── app.js
│   └── tests/
│       ├── applications/
│       ├── auth/
│       ├── contact-verification/
│       ├── education/
│       ├── identity-verification/
│       ├── import/
│       ├── middleware/
│       ├── modules/
│       ├── profile-requests/
│       ├── profile-sections/
│       ├── semester-results/
│       └── students/
├── API_CONTRACT.md
├── FRONTEND_API_HANDOFF.md
└── README.md
```

## Tech Stack

- Node.js
- Express.js
- PostgreSQL
- Prisma ORM
- JavaScript

## Prerequisites

Install the following before running the project:

- Node.js (v18+) and npm
- PostgreSQL (v14+)
- Git

## Setup Instructions

### 1. Clone the repository

```bash
git clone https://github.com/avni2513/college-placement-portal.git
cd college-placement-portal
```

### 2. Enter the backend folder

```bash
cd backend
```

### 3. Install dependencies

```bash
npm install
```

### 4. Create the PostgreSQL database

```bash
createdb placement_portal
```

If the database already exists, skip this step.

### 5. Configure environment variables

Copy `backend/.env.example` to `backend/.env` and configure values:

```env
NODE_ENV=development
TRUST_PROXY=false
DATABASE_URL="postgresql://YOUR_POSTGRES_USERNAME@localhost:5432/placement_portal"
DIRECT_URL="postgresql://YOUR_POSTGRES_USERNAME@localhost:5432/placement_portal"
JWT_SECRET="replace-with-a-strong-random-jwt-secret-at-least-32-chars"
OTP_HASH_SECRET="replace-with-a-different-strong-random-otp-secret-at-least-32-chars"
OTP_LENGTH=6
IDENTITY_VERIFICATION_PROVIDER=DISABLED
EMAIL_PROVIDER=DISABLED
SMS_PROVIDER=DISABLED
```

- `OTP_HASH_SECRET` is mandatory in all non-`test` environments (`>= 32` characters and distinct from `JWT_SECRET`).
- `OTP_LENGTH` is locked to `6` digits (`^\d{6}$`) so OTP generation and confirmation validation always agree while preserving leading zeroes.
- `TRUST_PROXY` defaults to `false` (safe local direct connections; spoofed `X-Forwarded-For` headers are ignored). Behind a reverse proxy such as **Render** (single TLS/reverse proxy hop), set `TRUST_PROXY=1` (or explicit trusted proxy IP/CIDR); setting `TRUST_PROXY=true` or `*` is rejected at startup.
- `EMAIL_PROVIDER` and `SMS_PROVIDER` fail closed (`DISABLED`) unless explicitly configured (`MOCK_EMAIL_PROVIDER` / `MOCK_SMS_PROVIDER` strictly in `development`/`test`, or generic `HTTP_EMAIL_PROVIDER` / `HTTP_SMS_PROVIDER` adapters with HTTPS gateway URL in non-dev/test, bearer API key, sender/from details, and bounded timeout `100..30000` ms).
- Replace `YOUR_POSTGRES_USERNAME` with your PostgreSQL username.

### 6. Run database migrations

```bash
npx prisma migrate deploy
```

### 7. Generate Prisma Client

```bash
npx prisma generate
```

### 8. Add baseline seed data

```bash
npx prisma db seed
```

This seeds the default college (`CITB_0`, CMR Institute of Technology), administrative accounts (`ADMIN`, `FPC`), test companies (`Google`, `Microsoft`), placement drives, and baseline sample students.

### 9. Start the backend

```bash
npm run dev
```

The backend runs at: `http://localhost:5001`

---

## Core Workflows

### 1. Student Registration & Authentication Workflow

- **Public Registration:** `POST /api/auth/register`
  - Accepts `email`, `password`, `name`, `usn`, and optional fields (`dateOfBirth`, `gender`, `phoneNumber`, `collegeId`).
  - Server strictly assigns the `STUDENT` role (client-supplied roles are rejected).
  - Resolves default college code `CITB_0` if `collegeId` is omitted.
  - Initializes `batch` and `cgpa` to `null` on the `Student` record.
  - In a single database transaction, creates:
    1. `User` record with hashed password (bcrypt).
    2. `Student` record linked to the user and resolved college.
    3. 7 baseline `ProfileFieldStatus` rows (`FULL_NAME`, `DATE_OF_BIRTH`, `GENDER`, `PRIMARY_EMAIL`, `PHONE_NUMBER`, `USN`, `COLLEGE_ID`).
  - Returns `201 Created` with a JWT access token and user/student profiles.
- **Login:** `POST /api/auth/login` (returns JWT access token, user role, and linked profile).
- **Password Management:** `POST /api/auth/change-password` (requires authentication).

### 2. Placement Drives & Applications Workflow

- **Browse Drives:** `GET /api/applications/drives`
  - Available to all authenticated roles (`STUDENT`, `FPC`, `ADMIN`).
  - When called by a student, dynamically annotates each drive with `hasApplied`, `applicationId`, and `applicationStatus`.
  - Ordered by `deadline` ascending.
- **Submit Application:** `POST /api/applications` (`{ driveId }`)
  - Restricted to authenticated students (`STUDENT` role).
  - Derives `studentId` exclusively from the JWT session.
  - Enforces validations:
    - Drive existence and open deadline (`DEADLINE_PASSED`).
    - CGPA eligibility when `drive.minCGPA > 0` (`CGPA_REQUIRED`, `INELIGIBLE_CGPA`).
    - Duplicate application prevention (`DUPLICATE_APPLICATION`), enforced by service check and database unique constraint `@@unique([studentId, driveId])`.
  - Creates an `Application` record with status `APPLIED` and stage `0`.
- **View My Applications:** `GET /api/applications/me`
  - Returns all applications for the authenticated student sorted by `appliedAt` descending.

### 3. Student Profile — Technical Skills, Languages & Subjects

- **Technical Skills:** `GET`, `POST`, `PATCH /:id`, `DELETE /:id` at `/api/students/me/skills` (`skillName`, `proficiency`).
- **Languages:** `GET`, `POST`, `PATCH /:id`, `DELETE /:id` at `/api/students/me/languages` (`languageName`, `proficiency`).
- **Subjects:** `GET`, `POST`, `PATCH /:id`, `DELETE /:id` at `/api/students/me/subjects` (`subjectName` only).
- **Rules:** `STUDENT` role only; `studentId` derived from JWT session; original capitalization preserved with case-insensitive duplicate protection (`409 Conflict`); cross-student or missing record access returns `404`.

---

## Dummy Student Import Script

The backend includes a dedicated script to import student records from the standardized Excel workbook into the PostgreSQL database.

```bash
# Dry run mode (validates Excel workbook, college/drive prerequisites, and logs actions without writing to DB):
node scripts/import-dummy-students.js --dry-run

# Real execution (runs transactional per-student imports with duplicate skipping):
node scripts/import-dummy-students.js
```

### Key Import Characteristics:
- **Per-Student Transactions:** Each student import runs in an isolated database transaction. If one student fails, previously committed students remain intact, and no partial records are left behind.
- **Safe Idempotency & Resumability:** The script checks for existing `User.email` or `Student.usn`. Already imported students are cleanly skipped without throwing errors, making reruns safe.
- **No Destructive Operations:** The script does not support `--force`, `--rollback`, or automatic deletions. Existing legitimate records are never overwritten.
- **Entity Creation per Student:**
  - `User` with hashed default password (`Student@123`).
  - `Student` linked to college `CITB_0` (with `batch: null`, `cgpa: null`).
  - 2 `Education` records: Class 10 and Class 12 with percentage, board, passing year, and nullable institution names without truncation.
  - 7 baseline `ProfileFieldStatus` records initialized to `isVerified: false`.
  - 1 `Application` assigned to Google (first 15 students) or Microsoft (next 15 students).

---

## Database State Snapshot

> **Point-in-Time Snapshot Note:** These counts represent the verified state of the local PostgreSQL database (`placement_portal` on port 5432) following the completion of Stage 4 dummy student import. They are a snapshot and not static constants.

| Entity | Record Count | Notes |
|---|---|---|
| **Users** | 34 | 1 Admin, 1 FPC, 2 Seed Students, 30 Dummy Students |
| **Students** | 32 | 2 Seed Students, 30 Dummy Students |
| **Colleges** | 1 | `CITB_0` (CMR Institute of Technology) |
| **Companies** | 2 | Google, Microsoft |
| **Placement Drives** | 2 | Google SDE Drive, Microsoft SE Drive |
| **Applications** | 32 | 2 Seed Applications, 30 Dummy Applications (15 Google, 15 Microsoft) |
| **Education Records** | 66 | 6 Seed Records, 60 Dummy Records (Class 10 & 12) |
| **ProfileFieldStatuses** | 210 | 30 Dummy Students × 7 baseline fields |
| **SemesterResults** | 8 | Baseline academic records |

---

## Running Tests

### 1. Non-Destructive Unit & Module Tests
Safe to run in development at any time (does not require or alter test database state):

```bash
cd backend

# Run auth, middleware, student, profile-request, and verification unit tests
npm test

# Run education, semester results, documents, companies, and applications tests
npm run test:modules
```

### 2. Isolated PostgreSQL Integration Tests
Integration tests run exclusively against a disposable, isolated test database to protect development and production databases from test teardowns:

```powershell
# In PowerShell using the verified isolated runner:
cd backend
.\scratch\run-pg-integration.ps1
```

Or manually with explicit test environment variables:

```bash
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/placement_test"
export DIRECT_URL="$DATABASE_URL"
export RUN_DB_INTEGRATION_TESTS="1"
npx prisma migrate deploy
npx prisma db seed
npm run test:integration
```

> **Safety Notice:** If `RUN_DB_INTEGRATION_TESTS !== "1"`, integration test suites are safely skipped to prevent accidental execution against `placement_portal`.

---

## Security, Cleanup & Provider Notes

- **OTP Storage & Rate Limiting:** Persistent PostgreSQL tables (`ContactVerificationChallenge`, `OtpRateLimitBucket`) with HMAC-SHA256 hashing, row-level locking (`FOR UPDATE`), and partial unique constraints enforce single-use 6-digit OTPs and distributed throttling across multiple instances without requiring Redis.
- **Bounded Cleanup CLI & Scheduler Operation:** Run `npm run otp:cleanup` (`scripts/cleanup-otp.js`) from a scheduled deployment job (such as a Render Cron Job), **never** on every API request or automatically during server startup:
  ```bash
  # Example Render Cron Job command (Root Directory: backend, e.g. schedule "0 * * * *"):
  npm run otp:cleanup
  ```
  Cleanup is bounded (`OTP_CLEANUP_BATCH_SIZE`, max `5000`), concurrency-safe (`FOR UPDATE SKIP LOCKED`), removes expired `OtpRateLimitBucket` rows and retention-expired non-pending challenges (`OTP_CHALLENGE_RETENTION_HOURS`, default `168`), prints counts/timestamps without secrets or PII, disconnects Prisma on exit, and never deletes `AuditLog`, active buckets, or `PENDING` challenges.
- **Proxy IP Handling:** `app.set("trust proxy", env.trustProxy)` defaults to `false` locally and supports `TRUST_PROXY=1` behind Render so client IPs for rate limiting cannot be bypassed via spoofed `X-Forwarded-For` headers.
- **Generic HTTP Adapters vs Confirmed Delivery:** `HttpEmailDeliveryProvider` and `HttpSmsDeliveryProvider` are generic authenticated HTTPS JSON gateway adapters. A valid `2xx` JSON response returns `{ accepted: true, acceptanceStatus: "GATEWAY_ACCEPTED", provider, messageId }`.
- **Mock vs Real Providers:** Mock Email/SMS (`MOCK_EMAIL_PROVIDER` / `MOCK_SMS_PROVIDER`) and Mock Identity providers are restricted solely to `NODE_ENV=development` or `NODE_ENV=test` and must never be enabled implicitly.
- **Secrets & Packaging Exclusions:** Repository-level [`.gitignore`](./.gitignore) excludes `.env`, `*.dump`, `*.backup`, `*.sql.gz`, `node_modules/`, `coverage/`, backup artifacts, keys/certificates, archives, and uploaded files so backups and secrets are excluded from commits and review archives.

## API Documentation

Refer to [`API_CONTRACT.md`](./API_CONTRACT.md) for full endpoint specifications, schemas, request/response examples, and error codes, and [`FRONTEND_API_HANDOFF.md`](./FRONTEND_API_HANDOFF.md) for the Skills, Languages, and Subjects frontend integration guide.
