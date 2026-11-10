# College Placement Portal

A college placement portal backend built with Node.js, Express, PostgreSQL, and Prisma.

## Project Structure

```text
college-placement-portal/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.js
│   └── src/
│       ├── config/
│       ├── controllers/
│       ├── middleware/
│       ├── routes/
│       └── app.js
├── API_CONTRACT.md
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

- Node.js and npm
- PostgreSQL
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

### 8. Add demo data

```bash
npx prisma db seed
```

### 9. Start the backend

```bash
npm run dev
```

The backend runs at:

http://localhost:5001

### 10. Running Tests Locally

```bash
cd backend
npm test
```

For PostgreSQL integration tests (use a disposable local database only — never shared Neon):

```powershell
$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/placement_test"
$env:DIRECT_URL=$env:DATABASE_URL
$env:RUN_DB_INTEGRATION_TESTS="1"
npx prisma migrate deploy
npx prisma db seed
npm run test:integration
```

## Security, Cleanup & Provider Notes

- **OTP Storage & Rate Limiting:** Persistent PostgreSQL tables (`ContactVerificationChallenge`, `OtpRateLimitBucket`) with HMAC-SHA256 hashing, row-level locking (`FOR UPDATE`), and partial unique constraints enforce single-use 6-digit OTPs and distributed throttling across multiple instances without requiring Redis.
- **Bounded Cleanup CLI & Scheduler Operation:** Run `npm run otp:cleanup` (`scripts/cleanup-otp.js`) from a scheduled deployment job (such as a Render Cron Job), **never** on every API request or automatically during server startup:
  ```bash
  # Example Render Cron Job command (Root Directory: backend, e.g. schedule "0 * * * *"):
  npm run otp:cleanup
  ```
  Cleanup is bounded (`OTP_CLEANUP_BATCH_SIZE`, max `5000`), concurrency-safe (`FOR UPDATE SKIP LOCKED`), removes expired `OtpRateLimitBucket` rows and retention-expired non-pending challenges (`OTP_CHALLENGE_RETENTION_HOURS`, default `168`), prints counts/timestamps without secrets or PII, disconnects Prisma on exit, and never deletes `AuditLog`, active buckets, or `PENDING` challenges.
- **Proxy IP Handling:** `app.set("trust proxy", env.trustProxy)` defaults to `false` locally and supports `TRUST_PROXY=1` behind Render so client IPs for rate limiting cannot be bypassed via spoofed `X-Forwarded-For` headers.
- **Generic HTTP Adapters vs Confirmed Delivery:** `HttpEmailDeliveryProvider` (`POST { from, to, subject, text, metadata }`) and `HttpSmsDeliveryProvider` (`POST { senderId, to, message, metadata }`) are **generic authenticated HTTPS JSON gateway adapters** (not vendor-specific SDKs). A valid `2xx` JSON response containing `id`, `messageId`, or `requestId` returns `{ accepted: true, acceptanceStatus: "GATEWAY_ACCEPTED", provider, messageId }` (no `delivered: true`), records `providerAcceptedAt` / `providerAcceptanceStatus` / `providerMessageId` with `deliveredAt: null`, logs `OTP_PROVIDER_ACCEPTED`, and exposes `providerAccepted: true`, `acceptanceStatus: "GATEWAY_ACCEPTED"`, and `recipientDeliveryConfirmed: false` in API summaries. Live third-party SMTP/SMS delivery has not been executed or verified against external provider credentials.
- **Mock vs Real Providers:** Mock Email/SMS (`MOCK_EMAIL_PROVIDER` / `MOCK_SMS_PROVIDER` returning simulated delivery `acceptanceStatus: "MOCK_SIMULATED_DELIVERY"`) and Mock Identity providers are restricted solely to `NODE_ENV=development` or `NODE_ENV=test` and must never be enabled implicitly.
- **Secrets & Packaging Exclusions:** Repository-level [`.gitignore`](./.gitignore) excludes `.env`, `*.dump`, `*.backup`, `*.sql.gz`, `node_modules/`, `coverage/`, backup artifacts, keys/certificates, archives, and uploaded files so backups and secrets are excluded from commits and review archives.

## API Documentation

Refer to [`API_CONTRACT.md`](./API_CONTRACT.md) for available endpoints and request examples.

## Important

- Each developer must configure their own PostgreSQL database.
- Do not commit `.env` files, credentials, or real student data.
- Demo data is for development only.
- JWT authentication, role-based authorization (`STUDENT`, `FPC`, `ADMIN`), basic profile field verification/lock policies, transactional profile change requests, provider-independent mock identity verification (Phase 1), and persistent contact OTP verification (Phase 2) are implemented.
