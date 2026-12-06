# College Placement Portal ΓÇö Backend API Contract

**Backend Stack:** Node.js, Express 5, PostgreSQL, Prisma ORM 6, JWT Authentication, Zod Validation, Multer Uploads
**API Base URL:** `http://localhost:5001/api`
**Static / Upload Base URL:** `http://localhost:5001`

---

## Global Conventions

### Authentication Header
All authenticated `/api/*` endpoints and protected `/uploads/*` file routes require:

```http
Authorization: Bearer <accessToken>
```

JWT claims embedded in `accessToken`: `sub` (User UUID), `role` (`STUDENT` | `FPC` | `ADMIN`), `collegeId` (`string | null`), `studentId` (`string | null`), `iss` (`"college-placement-portal"`).

### Standard JSON Response Envelopes
All modular endpoints (`/api/health`, `/api/db-test`, `/api/auth/*`, `/api/students/*`, `/api/profile-requests/*`, `/api/identity-verification/*`) return consistent envelopes:

- **Success (`200 OK` / `201 Created`)**
  ```json
  {
    "success": true,
    "message": "Human-readable status message",
    "data": {},
    "meta": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "totalPages": 1
    }
  }
  ```
  *(Note: `meta` is only present on paginated list endpoints.)*

- **Error (`4xx` / `5xx`)**
  ```json
  {
    "success": false,
    "error": {
      "code": "MACHINE_READABLE_CODE",
      "message": "Human-readable error description",
      "details": {}
    }
  }
  ```
  *(Note: `details` is included only when validation issues, remaining OTP attempts, or rate-limit metadata apply. All `429 RATE_LIMIT_EXCEEDED` / `429 OTP_*` responses include the standard `Retry-After` HTTP response header when `details.retryAfterSeconds >= 1`.)*

### Common Auth / Validation / Error Codes
| HTTP Status | Error Code | When Returned |
|---|---|---|
| `400` | `INVALID_JSON` | Malformed JSON payload |
| `400` | `VALIDATION_ERROR` | Zod validation failed (`error.details` lists `{ field, message, code }`) |
| `400` | `LIMIT_FILE_SIZE` / `INVALID_FILE_TYPE` / `FILE_EXTENSION_MISMATCH` | Upload violates 5MB max size, MIME allowlist, or MIME/extension match |
| `401` | `MISSING_TOKEN` / `INVALID_TOKEN` / `TOKEN_EXPIRED` / `ACCOUNT_NOT_FOUND` | Missing, tampered, expired JWT, or deleted user |
| `403` | `ACCOUNT_INACTIVE` | User account has `isActive: false` |
| `403` | `INSUFFICIENT_ROLE` | Authenticated role lacks permission for the route |
| `403` | `COLLEGE_SCOPE_REQUIRED` | `FPC` account does not have an assigned `collegeId` |
| `403` | `CROSS_COLLEGE_ACCESS_DENIED` | `FPC` attempted to access/modify a student, request, or file from another college |
| `404` | `ROUTE_NOT_FOUND` | Unknown endpoint |
| `409` | `UNIQUE_CONSTRAINT_VIOLATION` | Duplicate DB unique value (`P2002`) not mapped to a more specific domain code |
| `429` | `RATE_LIMIT_EXCEEDED` | Endpoint rate limit exceeded (returns `Retry-After` header) |

---

## 1. Health & Database Check

### `GET /api/health`
- **Purpose:** Verify backend service availability.
- **Auth:** Public
- **Success (`200`):**
  ```json
  {
    "success": true,
    "message": "Placement Portal Backend is running",
    "data": {
      "status": "OK",
      "uptimeSeconds": 12,
      "timestamp": "2026-11-10T10:00:00.000Z"
    }
  }
  ```

### `GET /api/db-test`
- **Purpose:** Verify PostgreSQL connectivity and count student records.
- **Auth:** Public
- **Success (`200`):**
  ```json
  {
    "success": true,
    "message": "Database connection is healthy",
    "data": {
      "database": "Connected",
      "students": 2
    }
  }
  ```

---

## 2. Module 1 — Unified Authentication & Authorization

All roles (`STUDENT`, `FPC`, and `ADMIN`) authenticate via the unified login endpoint.
The platform uses a **single primary email architecture** (`User.email`). Students and staff sign in strictly with their registered primary email and password.

### `POST /api/auth/register`
- **Purpose:** Public self-registration for students.
- **Auth:** Public
- **Rate Limits:** Per-IP rate limiting (`AUTH_LOGIN_IP_RATE_LIMIT_MAX`, default `60` per `900s`).
- **Security & Scope Enforcement:**
  - The `role` is unconditionally assigned as `STUDENT` on the server (client-supplied roles are strictly ignored).
  - Transactionally creates `User`, `Student`, and 7 baseline `ProfileFieldStatus` records.
  - Automatically resolves to the default college with code `CITB_0` (`9edb7bf8-ed56-4b18-9bd0-9736013a9a26`), or verifies the client-provided `collegeId` exists.
  - Initial student profile is created with `batch = null` and `cgpa = null`.
  - Passwords are securely hashed with bcrypt (salt rounds: 12) before persistence.
  - Phone numbers are initially unverified (`isVerified: false`).
- **Request Body (`application/json`):**
  ```json
  {
    "email": "student01.dummy@example.com",
    "password": "Password123!",
    "usn": "1CR23IS101",
    "name": "Aarav Sharma",
    "phoneNumber": "9000010001",
    "branch": "Information Science and Engineering",
    "department": "Department of Engineering",
    "gender": "MALE",
    "dateOfBirth": "2003-01-02",
    "collegeId": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26"
  }
  ```
  - **Validation:**
    - `email`: Required, valid email format (trimmed & lowercased).
    - `password`: Required, 8–128 characters.
    - `usn`: Required, 3–30 characters (trimmed & uppercased).
    - `name`: Required, non-empty string.
    - `branch`: Optional string (defaults to `"ISE"`).
    - `department`: Optional string (defaults to branch or `"ISE"`).
    - `phoneNumber`: Optional valid phone string.
    - `gender`: Optional, one of `["MALE", "FEMALE", "OTHER"]`.
    - `dateOfBirth`: Optional strict `YYYY-MM-DD` date string.
    - `collegeId`: Optional UUID; must exist in database if provided.
- **Success (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "Student registered successfully",
    "data": {
      "token": "<jwt>",
      "user": {
        "id": "uuid",
        "email": "student01.dummy@example.com",
        "role": "STUDENT",
        "isActive": true,
        "collegeId": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26",
        "college": {
          "id": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26",
          "name": "CMR Institute of Technology",
          "code": "CITB_0"
        },
        "student": {
          "id": "uuid",
          "usn": "1CR23IS101",
          "name": "Aarav Sharma",
          "branch": "Information Science and Engineering",
          "department": "Department of Engineering",
          "batch": null,
          "cgpa": null,
          "phoneNumber": "9000010001",
          "profileImageUrl": null
        }
      }
    }
  }
  ```
- **Errors:**
  - `400 VALIDATION_ERROR` — Missing required fields or schema validation failed
  - `404 COLLEGE_NOT_FOUND` — Specified `collegeId` does not exist
  - `409 EMAIL_ALREADY_EXISTS` — An account with this primary email already exists
  - `409 USN_ALREADY_EXISTS` — A student with this USN already exists
  - `429 RATE_LIMIT_EXCEEDED` — Too many registration attempts from this IP

### `POST /api/auth/login`
- **Purpose:** Authenticate `STUDENT`, `FPC`, or `ADMIN` and issue a Bearer JWT.
- **Auth:** Public
- **Rate Limits:**
  - Per-IP limit: `AUTH_LOGIN_IP_RATE_LIMIT_MAX` (default `60`) per `AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS` (default `900s`)
  - Per-(IP + normalized email) limit: `AUTH_LOGIN_RATE_LIMIT_MAX` (default `15`) per `900s`
  - Emits `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers; excess requests return `429 RATE_LIMIT_EXCEEDED` with `Retry-After`.
- **Request Body (`application/json`):**
  ```json
  {
    "email": "student01.dummy@example.com",
    "password": "password123"
  }
  ```
  - **Validation:** `email` valid email (trimmed & lowercased), `password` non-empty string (`min: 1`, `max: 128`).
- **Success (`200`):** *(never exposes `password` or `passwordHash`)*
  ```json
  {
    "success": true,
    "message": "Login successful",
    "data": {
      "accessToken": "<jwt>",
      "user": {
        "id": "uuid",
        "email": "student01.dummy@example.com",
        "role": "STUDENT",
        "isActive": true,
        "collegeId": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26",
        "college": { "id": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26", "name": "CMR Institute of Technology", "code": "CITB_0" },
        "studentId": "uuid",
        "student": {
          "id": "uuid",
          "usn": "1CR23IS101",
          "name": "Aarav Sharma",
          "branch": "Information Science and Engineering",
          "department": "Department of Engineering",
          "batch": null,
          "cgpa": null,
          "phoneNumber": "9000010001",
          "profileImageUrl": null
        },
        "createdAt": "2026-11-23T00:00:00.000Z",
        "updatedAt": "2026-11-23T00:00:00.000Z"
      }
    }
  }
  ```
- **Errors:**
  - `401 INVALID_CREDENTIALS` — Email not found or incorrect password
  - `403 ACCOUNT_INACTIVE` — User account is deactivated (`isActive: false`)
  - `429 RATE_LIMIT_EXCEEDED` — Too many login attempts

### `GET /api/auth/me`
- **Purpose:** Return the currently authenticated user's account context (`STUDENT`, `FPC`, or `ADMIN`).
- **Auth:** Bearer token (`STUDENT`, `FPC`, `ADMIN`)
- **Success (`200`):** Returns sanitized `user` object (same `user` shape as `/api/auth/login`).
- **Errors:** `401`, `403 ACCOUNT_INACTIVE`, `404 USER_NOT_FOUND`

### `POST /api/auth/change-password`
- **Purpose:** Change authenticated user's password after verifying `currentPassword`.
- **Auth:** Bearer token (`STUDENT`, `FPC`, `ADMIN`)
- **Rate Limit:** Per-user limit `AUTH_PASSWORD_CHANGE_RATE_LIMIT_MAX` (default `10`) per `AUTH_PASSWORD_CHANGE_RATE_LIMIT_WINDOW_SECONDS` (default `900s`).
- **Request Body (`application/json`):**
  ```json
  {
    "currentPassword": "demo_password_1",
    "newPassword": "NewStrongPassword123"
  }
  ```
  - **Validation:** `currentPassword` non-empty (`1..128`), `newPassword` (`8..128` characters).
- **Success (`200`):**
  ```json
  {
    "success": true,
    "message": "Password changed successfully",
    "data": { "passwordUpdated": true }
  }
  ```
- **Errors:**
  - `401 INVALID_CURRENT_PASSWORD` ΓÇö `currentPassword` does not match stored bcrypt hash
  - `400 SAME_PASSWORD` ΓÇö `newPassword` equals `currentPassword`
  - `403 ACCOUNT_INACTIVE`
  - `429 RATE_LIMIT_EXCEEDED`

---

## 3. Module 2 ΓÇö Basic Profile, Field Policies, Contact OTP, Education & Documents

Every basic profile field exposes independent state attributes distinguishing verification, locking, and provenance:
- `isVerified` (`boolean`): Whether the current value is verified.
- `isLocked` (`boolean`): Whether direct modification / change requests are locked. *(A field can be `isVerified: true` while `isLocked: false`, e.g., OTP-verified phone/personal email, FPC-approved change request fields, or policy-unlocked primary email.)*
- `verificationSource` (`VerificationSource`): `NONE` | `COLLEGE_POLICY` | `FPC_VERIFIED` | `EMAIL_OTP` | `PHONE_OTP` | `DOCUMENT_VERIFIED` | `EXTERNAL_SYNC` | `MOCK_PROVIDER`
- `allowChangeRequest` (`boolean`), `editableByStudent` (`boolean`), `requestRequired` (`boolean`), `canRequestChange` (`boolean`), `requiresSupportingDocument` (`boolean`), `displayIndicator` (`string | null`)

| `ProfileField` | DB Column (`type`) | Editable by Student Directly | Verification / Change Policy |
|---|---|---|---|
| `FULL_NAME` | `Student.name` (`VARCHAR`) | No (`403 RESTRICTED_FIELD_EDIT`) | Profile change request (requires `supportingDocument` upload) |
| `DATE_OF_BIRTH` | `Student.dateOfBirth` (`DATE`) | No (`403 RESTRICTED_FIELD_EDIT`) | Profile change request (`YYYY-MM-DD`, age 14–100) |
| `GENDER` | `Student.gender` (`VARCHAR`) | No (`403 RESTRICTED_FIELD_EDIT`) | Profile change request (`MALE`, `FEMALE`, `OTHER`, `PREFER_NOT_TO_SAY`) |
| `COLLEGE` | `Student.collegeId` (`FK`) | No (`403 RESTRICTED_FIELD_EDIT`) | Default `isVerified: true`, `isLocked: true`, `COLLEGE_POLICY`; editable only by `ADMIN` |
| `PHONE_NUMBER` | `Student.phoneNumber` (`VARCHAR`) | Yes (`^\+?[1-9]\d{9,14}$`) | Editing resets `isVerified: false`, revokes pending SMS OTP; OTP verification sets `isVerified: true, isLocked: false, PHONE_OTP` |
| `PRIMARY_EMAIL` | `User.email` (`VARCHAR`) | Policy-controlled | Default `isVerified: true`, `isLocked: true`, `COLLEGE_POLICY`; editable by student only if unlocked via FPC/Admin field policy |
| `PROFILE_PHOTO` | `Student.profileImageUrl` (`URL`) | Yes (HTTP/HTTPS URL or `/uploads/profile-photos/*`) | Direct URL or `POST /api/students/me/photo` |

> **Note on Nullable Fields:** `Student.batch` (`Int?`) and `Student.cgpa` (`Float?`) are strictly nullable. During public registration or initial import, they are initialized to `null` and are only populated upon academic verification.

### Student Endpoints (`role: STUDENT`)

#### `GET /api/students/me`
- **Purpose:** View own profile with per-field `isVerified`, `isLocked`, `verificationSource`, `allowedChangeRequestFields`, and `identityVerification` summary.
- **Auth:** Bearer token (`STUDENT`)
- **Success (`200`):**
  ```json
  {
    "success": true,
    "message": "Student profile fetched",
    "data": {
      "id": "uuid",
      "userId": "uuid",
      "usn": "1CR23IS101",
      "name": "Aarav Sharma",
      "dateOfBirth": "2003-01-02",
      "gender": "MALE",
      "branch": "Information Science and Engineering",
      "department": "Department of Engineering",
      "batch": null,
      "cgpa": null,
      "admissionYear": null,
      "currentSemester": 6,
      "primaryEmail": "student01.dummy@example.com",
      "phoneNumber": "9000010001",
      "profileImageUrl": null,
      "identityVerified": false,
      "identityVerification": {
        "isVerified": false,
        "verificationSource": "NONE",
        "isMock": false,
        "displayBadge": null,
        "displayShortBadge": null
      },
      "allowedChangeRequestFields": ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"],
      "collegeId": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26",
      "college": { "id": "9edb7bf8-ed56-4b18-9bd0-9736013a9a26", "name": "CMR Institute of Technology", "code": "CITB_0" },
      "fields": {
        "FULL_NAME": {
          "value": "Aarav Sharma",
          "fieldName": "FULL_NAME",
          "label": "Full name",
          "isVerified": false,
          "isLocked": false,
          "verificationSource": "NONE",
          "allowChangeRequest": true,
          "verifiedAt": null,
          "verifiedById": null,
          "editableByStudent": false,
          "requestRequired": true,
          "canRequestChange": true,
          "requiresSupportingDocument": true,
          "displayIndicator": null
        }
      },
      "createdAt": "2026-11-23T00:00:00.000Z",
      "updatedAt": "2026-11-23T00:00:00.000Z"
    }
  }
  ```

#### `PATCH /api/students/me/profile`
- **Purpose:** Edit student-permitted profile fields (`phoneNumber`, `profileImageUrl`, and `primaryEmail` only if `PRIMARY_EMAIL` field policy has `isLocked: false`).
- **Auth:** Bearer token (`STUDENT`)
- **Request Body (`application/json`):** Any subset of:
  ```json
  {
    "phoneNumber": "9000010001",
    "profileImageUrl": "https://cdn.example.com/photo.jpg"
  }
  ```
- **Authorization & Integrity Rules:**
  - Sending restricted keys (`name`, `dateOfBirth`, `gender`, `collegeId`, `usn`, `branch`, `department`, `batch`, `cgpa`, `admissionYear`, `currentSemester`, `identityVerified`, `isVerified`, `isLocked`, `verificationSource`, `allowChangeRequest`, `fieldStatuses`) returns `403 RESTRICTED_FIELD_EDIT`.
  - Sending `primaryEmail` while `PRIMARY_EMAIL.isLocked === true` returns `403 POLICY_CONTROLLED_FIELD`.
  - Modifying `phoneNumber` or unlocked `primaryEmail` atomically resets `isVerified: false`, `verificationSource: "NONE"`, `verifiedAt: null`, `verifiedById: null`, and revokes any active `PENDING` OTP challenge for that channel.
  - Duplicate `primaryEmail` returns `409 EMAIL_IN_USE`.
- **Success (`200`):** `"Student profile updated"` with formatted student profile object.

#### `POST /api/students/me/photo`
- **Purpose:** Upload a student profile photo image.
- **Auth:** Bearer token (`STUDENT`)
- **Content-Type:** `multipart/form-data`
- **Form Field:** `photo` (allowed MIME types: `image/jpeg`, `image/png`, `image/webp`; extension must match MIME type; max 5MB / `MAX_FILE_SIZE_BYTES`).
- **Success (`200`):** `"Profile photo updated"` with formatted student profile containing updated `profileImageUrl` (`/uploads/profile-photos/<uuid>.<ext>`).
- **Errors:** `400 FILE_REQUIRED`, `400 INVALID_FILE_TYPE`, `400 FILE_EXTENSION_MISMATCH`, `400 LIMIT_FILE_SIZE`

#### `GET /api/students/me/verification/status`
- **Purpose:** Retrieve contact OTP verification state, masked target, active challenge expiry/attempts remaining, resend cooldown, and gateway acceptance status for phone number.
- **Auth:** Bearer token (`STUDENT`)
- **Query Params:** `fieldName` (optional: `PHONE_NUMBER`)
- **Success (`200`):** `"Contact verification status fetched"`

#### `POST /api/students/me/verification/request`
- **Purpose:** Issue a 6-digit contact OTP challenge sent out-of-band via SMS. Never returns plaintext OTP (`otp` / `devOtp`) in responses.
- **Auth:** Bearer token (`STUDENT`)
- **Request Body (`application/json`, strict):**
  ```json
  { "fieldName": "PHONE_NUMBER" }
  ```
  - Allowed `fieldName`: `"PHONE_NUMBER"`.
- **Success (`200`):** `"Verification challenge issued"` with sanitized metadata (`challengeId`, `fieldName`, `channel`, `maskedTarget`, `expiresAt`, `resendAvailableAt`, `remainingAttempts`, `resendsRemaining`, `providerAccepted`, `acceptanceStatus`, `recipientDeliveryConfirmed`).
- **Errors:** `400`, `403 CONTACT_OWNERSHIP_VIOLATION`, `429 OTP_RESEND_COOLDOWN` / `429 OTP_RESEND_LIMIT_EXCEEDED` / `429 OTP_IP_RATE_LIMITED` (all include `Retry-After`), `503 OTP_DELIVERY_PROVIDER_DISABLED` / `503 SMS_DELIVERY_FAILED`

#### `POST /api/students/me/verification/resend`
- **Purpose:** Reissue a phone contact OTP challenge (subject to 60s cooldown & hourly max 5 sends per user+purpose / target, superseding active prior pending challenges).
- **Auth:** Bearer token (`STUDENT`)
- **Request Body (`application/json`, strict):**
  ```json
  { "fieldName": "PHONE_NUMBER" }
  ```
- **Success (`200`):** `"Verification challenge reissued"` with updated sanitized challenge metadata.

#### `POST /api/students/me/verification/confirm`
- **Purpose:** Confirm 6-digit contact OTP inside a PostgreSQL row-locked transaction (`SELECT ... FOR UPDATE`), consume single-use challenge, and set `isVerified: true`, `isLocked: false`, `verificationSource: "PHONE_OTP"`.
- **Auth:** Bearer token (`STUDENT`)
- **Request Body (`application/json`, strict):**
  ```json
  {
    "fieldName": "PHONE_NUMBER",
    "otp": "123456"
  }
  ```
  - **Validation:** `otp` must be a trimmed string matching `/^\d{6}$/` (`OTP_LENGTH=6` fixed policy).
- **Success (`200`):** `"Contact field verified"` with refreshed student profile (`fields.<FIELD>.isVerified === true`, `fields.<FIELD>.isLocked === false`).
- **Errors:**
  - `400 INVALID_OTP` (`error.details.remainingAttempts`)
  - `400 OTP_EXPIRED`
  - `400 OTP_NOT_FOUND` (no active/provider-accepted challenge)
  - `429 OTP_MAX_ATTEMPTS_EXCEEDED`

#### `GET /api/students/me/education`
- **Purpose:** View own education records, semester results (ordered by `semesterNumber` asc), uploaded documents (ordered desc), and verifier summary.
- **Auth:** Bearer token (`STUDENT`)
- **Success (`200`):** `"Education records fetched"` with array of education records (`CLASS_10`, `CLASS_12`, `UNDERGRADUATE`, `POSTGRADUATE`, `DIPLOMA`).

#### `POST /api/students/me/education/:educationId/documents`
- **Purpose:** Upload a permitted education document for one of the student's own education records.
- **Auth:** Bearer token (`STUDENT`)
- **Path Params:** `educationId` (UUID)
- **Content-Type:** `multipart/form-data`
- **Form Fields:**
  - `file` (required): `application/pdf`, `image/jpeg`, `image/png`, `image/webp` (max 5MB; extension must match MIME type)
  - `type` (required): `CLASS_10_MARKSHEET` | `CLASS_12_MARKSHEET` | `SEMESTER_MARKSHEET` | `DEGREE_CERTIFICATE` | `OTHER`
  - `semesterResultId` (optional UUID): must belong to `:educationId`
- **Success (`201`):** `"Education document uploaded"` with created `EducationDocument` (`verificationStatus: "PENDING"`, protected `fileUrl: "/uploads/documents/<uuid>.<ext>"`).
- **Errors:** `400 FILE_REQUIRED` / `400 INVALID_SEMESTER_RESULT`, `403 FORBIDDEN` (other student's education record), `404 EDUCATION_NOT_FOUND`

#### Student Profile Sections — Technical Skills, Languages & Subjects (`role: STUDENT`)

All 12 endpoints below require `Authorization: Bearer <accessToken>` (`STUDENT` role only). `studentId` is derived strictly from `req.user.studentId` (supplying `studentId` or unknown keys returns `400 VALIDATION_ERROR`). Original capitalization is preserved for display while case-insensitive duplicates per student return `409 Conflict`. Attempting to update or delete another student's record or a nonexistent ID returns `404`.

##### Technical Skills (`/api/students/me/skills`)
- **`GET /api/students/me/skills`** — List authenticated student's technical skills ordered chronologically (`200 OK`: `"Skills fetched successfully"`).
- **`POST /api/students/me/skills`** — Add a skill.
  - **Body (`strict`):** `{ "skillName": string (1–100 chars), "proficiency": string (1–50 chars) }`
  - **Success (`201`):** `"Skill added successfully"` with `{ id, studentId, skillName, proficiency, createdAt, updatedAt }`.
  - **Errors:** `400 VALIDATION_ERROR`, `401`, `403 INSUFFICIENT_ROLE`, `409 DUPLICATE_SKILL`
- **`PATCH /api/students/me/skills/:id`** — Update own skill (`id`: UUID).
  - **Body (`strict`, at least one field):** `{ "skillName"?: string (1–100), "proficiency"?: string (1–50) }`
  - **Success (`200`):** `"Skill updated successfully"`
  - **Errors:** `400 VALIDATION_ERROR`, `404 SKILL_NOT_FOUND`, `409 DUPLICATE_SKILL`
- **`DELETE /api/students/me/skills/:id`** — Delete own skill (`id`: UUID).
  - **Success (`200`):** `"Skill deleted successfully"` with `{ "id": "<uuid>" }`.
  - **Errors:** `400 VALIDATION_ERROR`, `404 SKILL_NOT_FOUND`

##### Languages (`/api/students/me/languages`)
- **`GET /api/students/me/languages`** — List authenticated student's languages (`200 OK`: `"Languages fetched successfully"`).
- **`POST /api/students/me/languages`** — Add a language.
  - **Body (`strict`):** `{ "languageName": string (1–80 chars), "proficiency": string (1–50 chars) }`
  - **Success (`201`):** `"Language added successfully"` with `{ id, studentId, languageName, proficiency, createdAt, updatedAt }`.
  - **Errors:** `400 VALIDATION_ERROR`, `401`, `403 INSUFFICIENT_ROLE`, `409 DUPLICATE_LANGUAGE`
- **`PATCH /api/students/me/languages/:id`** — Update own language (`id`: UUID).
  - **Body (`strict`, at least one field):** `{ "languageName"?: string (1–80), "proficiency"?: string (1–50) }`
  - **Success (`200`):** `"Language updated successfully"`
  - **Errors:** `400 VALIDATION_ERROR`, `404 LANGUAGE_NOT_FOUND`, `409 DUPLICATE_LANGUAGE`
- **`DELETE /api/students/me/languages/:id`** — Delete own language (`id`: UUID).
  - **Success (`200`):** `"Language deleted successfully"` with `{ "id": "<uuid>" }`.
  - **Errors:** `400 VALIDATION_ERROR`, `404 LANGUAGE_NOT_FOUND`

##### Subjects (`/api/students/me/subjects`)
- **`GET /api/students/me/subjects`** — List authenticated student's subjects (`200 OK`: `"Subjects fetched successfully"`).
- **`POST /api/students/me/subjects`** — Add a subject (`subjectName` only; no dropdown/association fields).
  - **Body (`strict`):** `{ "subjectName": string (1–150 chars) }`
  - **Success (`201`):** `"Subject added successfully"` with `{ id, studentId, subjectName, createdAt, updatedAt }`.
  - **Errors:** `400 VALIDATION_ERROR`, `401`, `403 INSUFFICIENT_ROLE`, `409 DUPLICATE_SUBJECT`
- **`PATCH /api/students/me/subjects/:id`** — Update own subject (`id`: UUID).
  - **Body (`strict`):** `{ "subjectName": string (1–150 chars) }`
  - **Success (`200`):** `"Subject updated successfully"`
  - **Errors:** `400 VALIDATION_ERROR`, `404 SUBJECT_NOT_FOUND`, `409 DUPLICATE_SUBJECT`
- **`DELETE /api/students/me/subjects/:id`** — Delete own subject (`id`: UUID).
  - **Success (`200`):** `"Subject deleted successfully"` with `{ "id": "<uuid>" }`.
  - **Errors:** `400 VALIDATION_ERROR`, `404 SUBJECT_NOT_FOUND`

---

### FPC & Admin Endpoints (`role: FPC, ADMIN`)

All `FPC` routes strictly scope queries and mutations to `req.user.collegeId`; cross-college record access returns `403 CROSS_COLLEGE_ACCESS_DENIED`.

#### `GET /api/students`
- **Purpose:** List students belonging to FPC's college (or filterable by `collegeId` for `ADMIN`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Query Params:**
  - `page` (int >= 1, default `1`)
  - `limit` (int 1..100, default `20`)
  - `branch` (string, case-insensitive exact match)
  - `department` (string, case-insensitive exact match)
  - `batch` (int `2000..2100`)
  - `search` (string ΓÇö matches `name`, `usn`, or `user.email`)
  - `collegeId` (UUID ΓÇö respected for `ADMIN`; ignored/overridden to `actor.collegeId` for `FPC`)
- **Success (`200`):** `"Students fetched"`, `data`: array of formatted student profiles, `meta`: `{ page, limit, total, totalPages }`.

#### `POST /api/students`
- **Purpose:** Create a new student account (`User` + `Student` + initialized `ProfileFieldStatus` defaults) in one transaction.
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Request Body (`application/json`):**
  ```json
  {
    "email": "student@cmrit.ac.in",
    "password": "TempPassword123",
    "usn": "1CM24CS010",
    "name": "Priya Nair",
    "branch": "CSE",
    "department": "CSE",
    "batch": 2028,
    "cgpa": 8.9,
    "collegeId": "uuid-optional-for-fpc",
    "dateOfBirth": "2005-02-14",
    "gender": "FEMALE",
    "phoneNumber": "+919876543211",
    "admissionYear": 2024,
    "currentSemester": 5
  }
  ```
- **Success (`201`):** `"Student created successfully"` with formatted student profile.
- **Errors:** `400 COLLEGE_REQUIRED`, `403 CROSS_COLLEGE_ACCESS_DENIED`, `404 COLLEGE_NOT_FOUND`, `409 UNIQUE_CONSTRAINT_VIOLATION`

#### `GET /api/students/:id`
- **Purpose:** View full student profile, field statuses, `educationRecords` (with `semesterResults` & `documents`), and up to 20 recent `profileChangeRequests`.
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Student UUID)
- **Success (`200`):** `"Student profile fetched"`
- **Errors:** `403 CROSS_COLLEGE_ACCESS_DENIED`, `404 STUDENT_NOT_FOUND`

#### `PATCH /api/students/:id/restricted`
- **Purpose:** Edit restricted student details atomically inside a row-locked PostgreSQL transaction with mandatory `AuditLog` entries (`action: "FPC_RESTRICTED_EDIT"`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Student UUID)
- **Request Body (`application/json`):** At least one editable field + mandatory `reason`:
  ```json
  {
    "name": "Rahul K Sharma",
    "dateOfBirth": "2004-06-16",
    "gender": "MALE",
    "primaryEmail": "rahul.k@cmrit.ac.in",
    "usn": "1CM24IS002",
    "branch": "ISE",
    "department": "ISE",
    "batch": 2028,
    "cgpa": 9.1,
    "admissionYear": 2024,
    "currentSemester": 6,
    "reason": "Verified against official registrar records"
  }
  ```
  - **Notes:** `collegeId` transfer is permitted only for `ADMIN` (`403 ADMIN_ONLY_FIELD` for `FPC`). Editing `name`, `dateOfBirth`, `gender`, `primaryEmail`, or `collegeId` also upserts the corresponding `ProfileFieldStatus` (`isVerified: true, verificationSource: "FPC_VERIFIED"`). `reason` must be 5ΓÇô500 characters.
- **Success (`200`):** `"Restricted student information updated with audit log"` with updated student profile.
- **Errors:** `400 NO_CHANGES_DETECTED`, `403 CROSS_COLLEGE_ACCESS_DENIED` / `403 ADMIN_ONLY_FIELD`, `404 STUDENT_NOT_FOUND` / `404 COLLEGE_NOT_FOUND`, `409 EMAIL_IN_USE`

#### `PATCH /api/students/:id/field-policy`
- **Purpose:** Configure independent `isVerified`, `isLocked`, `verificationSource`, or `allowChangeRequest` policy flags for a specific `ProfileField` with `AuditLog` (`FIELD_POLICY_UPDATED`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Student UUID)
- **Request Body (`application/json`):**
  ```json
  {
    "fieldName": "PRIMARY_EMAIL",
    "isVerified": true,
    "isLocked": false,
    "verificationSource": "COLLEGE_POLICY",
    "allowChangeRequest": false,
    "reason": "Allow student to update college email alias while keeping policy verification"
  }
  ```
  - **Validation:** `fieldName` valid `ProfileField`, at least one policy flag provided, `reason` (3ΓÇô500 chars).
- **Success (`200`):** `"Profile field policy updated"` with updated student profile.

#### `PATCH /api/students/:id/education/:educationId/verify`
- **Purpose:** Verify or reject a student's education record inside a transaction with `AuditLog` (`EDUCATION_VERIFIED` or `EDUCATION_REJECTED`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Student UUID), `educationId` (Education UUID)
- **Request Body (`application/json`):**
  ```json
  {
    "status": "VERIFIED",
    "remarks": "Transcript matches university portal",
    "verifyDocuments": true
  }
  ```
  - **Validation:** `status` (`VERIFIED` | `REJECTED`), `remarks` required (min 3 chars, max 500) when `status === "REJECTED"`, `verifyDocuments` (boolean, default `false` ΓÇö when `true`, updates all `PENDING` documents attached to that `educationId`).
- **Success (`200`):** `"Education verification status updated"` with updated education record (`semesterResults`, `documents`, `verifiedBy`).

#### `PATCH /api/students/:id/documents/:documentId/verify`
- **Purpose:** Verify or reject an individual education document with `AuditLog` (`DOCUMENT_VERIFIED` or `DOCUMENT_REJECTED`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Student UUID), `documentId` (EducationDocument UUID)
- **Request Body (`application/json`):**
  ```json
  {
    "status": "REJECTED",
    "remarks": "Scan is cropped at the bottom"
  }
  ```
  - **Validation:** `remarks` required (min 3 chars, max 500) when `REJECTED`.
- **Success (`200`):** `"Document verification status updated"`

#### `GET /api/students/:id/audit-logs`
- **Purpose:** Fetch chronological (newest first) audit trail for a student.
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Student UUID)
- **Success (`200`):** `"Student audit logs fetched"` with array of `AuditLog` entries (`actor`, `action`, `fieldName`, `oldValue`, `newValue`, `reason`, `ipAddress`, `metadata`, `createdAt`).

---

## 4. Module 3 ΓÇö Profile Change Requests & FPC Review Workflow

Only identity fields (`FULL_NAME`, `DATE_OF_BIRTH`, `GENDER`) are requestable (`allowedChangeRequestFields` on `GET /api/students/me`).
Once identity verification locks those fields (or if locked by policy), `isLocked: true`, `allowChangeRequest: false`, `allowedChangeRequestFields` becomes `[]`, and submissions fail with `403`.

### `POST /api/profile-requests`
- **Purpose:** Submit a `PENDING` profile change request with server-captured `oldValue` and optional/required supporting proof document.
- **Auth:** Bearer token (`STUDENT`)
- **Content-Type:** `application/json` OR `multipart/form-data`
- **Fields / Body (`strict`):**
  - `fieldName` (required): `"FULL_NAME"` | `"DATE_OF_BIRTH"` | `"GENDER"`
  - `requestedValue` (required, string 1ΓÇô200 chars): validated per field (`FULL_NAME` 2ΓÇô120 chars; `DATE_OF_BIRTH` `YYYY-MM-DD`, age 14ΓÇô100; `GENDER` `MALE` | `FEMALE` | `OTHER` | `PREFER_NOT_TO_SAY`)
  - `reason` (required, string 5ΓÇô500 chars)
  - `supportingDocument` (`multipart/form-data` file, PDF/JPEG/PNG/WEBP max 5MB): **mandatory** when `fieldName === "FULL_NAME"`, optional for `DATE_OF_BIRTH` and `GENDER`.
- **Concurrency & Uniqueness Guarantee:** Enforces at most one `PENDING` request per `(studentId, fieldName)` at both the service layer and PostgreSQL partial unique index level (`"ProfileChangeRequest_one_pending_per_student_field_idx"`). Concurrent duplicate submissions yield `409 DUPLICATE_PENDING_REQUEST` (and clean up any rejected uploaded temp file).
- **Success (`201`):** `"Profile change request submitted"`
  ```json
  {
    "success": true,
    "message": "Profile change request submitted",
    "data": {
      "id": "uuid",
      "studentId": "uuid",
      "fieldName": "FULL_NAME",
      "oldValue": "Rahul Sharma",
      "requestedValue": "Rahul K Sharma",
      "reason": "Official gazette name update",
      "supportingDocumentName": "gazette.pdf",
      "supportingDocumentKey": "change-requests/<uuid>.pdf",
      "supportingDocumentUrl": "/uploads/change-requests/<uuid>.pdf",
      "supportingDocumentMimeType": "application/pdf",
      "supportingDocumentSizeBytes": 12345,
      "status": "PENDING",
      "reviewedById": null,
      "reviewRemarks": null,
      "reviewedAt": null,
      "student": { "id": "uuid", "usn": "1CM24IS001", "name": "Rahul Sharma", "collegeId": "uuid" },
      "reviewedBy": null,
      "createdAt": "2026-11-10T10:00:00.000Z",
      "updatedAt": "2026-11-10T10:00:00.000Z"
    }
  }
  ```
- **Errors:**
  - `400 SUPPORTING_DOCUMENT_REQUIRED` ΓÇö `FULL_NAME` request missing `supportingDocument`
  - `400 NO_CHANGE_REQUESTED` ΓÇö `requestedValue` equals current DB value
  - `400 INVALID_FULL_NAME` / `INVALID_DATE_OF_BIRTH` / `INVALID_GENDER`
  - `403 IDENTITY_LOCKED_BY_VERIFICATION` / `EXTERNAL_SYNC_LOCKED` / `FIELD_LOCKED`
  - `409 DUPLICATE_PENDING_REQUEST` ΓÇö Active `PENDING` request already exists for this `(studentId, fieldName)`

### `GET /api/profile-requests/me`
- **Purpose:** List authenticated student's own change requests.
- **Auth:** Bearer token (`STUDENT`)
- **Query Params:** `status` (`PENDING` | `APPROVED` | `REJECTED`), `fieldName` (`FULL_NAME` | `DATE_OF_BIRTH` | `GENDER`), `page` (default `1`), `limit` (1..100, default `20`).
- **Success (`200`):** `"Profile change requests fetched"` (`data`: array, `meta`: pagination)

### `GET /api/profile-requests`
- **Purpose:** List change requests scoped to FPC's college (or all colleges for `ADMIN`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Query Params:** `status`, `fieldName`, `studentId` (UUID), `page`, `limit`.
- **Success (`200`):** `"Profile change requests fetched"` (`data`: array, `meta`: pagination)

### `GET /api/profile-requests/:id`
- **Purpose:** Fetch single change request (`STUDENT` if owner, `FPC` if same college, `ADMIN` any).
- **Auth:** Bearer token (`STUDENT`, `FPC`, `ADMIN`)
- **Path Params:** `id` (Change request UUID)
- **Success (`200`):** `"Profile change request fetched"`
- **Errors:** `403 FORBIDDEN` (student viewing another student's request), `403 CROSS_COLLEGE_ACCESS_DENIED`, `404 CHANGE_REQUEST_NOT_FOUND`

### `PATCH /api/profile-requests/:id/review`
- **Purpose:** Approve or reject a `PENDING` change request atomically inside a single PostgreSQL transaction with row-level locks (`SELECT ... FOR UPDATE` on parent `Student` and `ProfileChangeRequest`).
- **Auth:** Bearer token (`FPC`, `ADMIN`)
- **Path Params:** `id` (Change request UUID)
- **Request Body (`application/json`, strict):**
  ```json
  {
    "status": "APPROVED",
    "reviewRemarks": "Verified supporting gazette PDF"
  }
  ```
  - **Validation:** `status` (`"APPROVED"` | `"REJECTED"`), `reviewRemarks` optional on `APPROVED` (max 500), **mandatory (>= 3 chars)** on `REJECTED`.
- **Transactional Behavior:**
  - `APPROVED`: verifies college access (`403 CROSS_COLLEGE_ACCESS_DENIED`), atomically claims `PENDING` row (`409 REQUEST_ALREADY_REVIEWED` on race/replay), verifies DB value still equals `oldValue` (`409 STALE_CHANGE_REQUEST`), verifies field is still unlocked (`409 FIELD_LOCKED_CONFLICT`), updates `Student`/`User`, upserts `ProfileFieldStatus` (`isVerified: true, isLocked: false, verificationSource: "FPC_VERIFIED"`), and creates `AuditLog` (`CHANGE_REQUEST_APPROVED`). If any step fails, PostgreSQL rolls back the entire transaction cleanly.
  - `REJECTED`: marks request `REJECTED`, keeps existing `Student` data untouched, and creates `AuditLog` (`CHANGE_REQUEST_REJECTED`).
- **Success (`200`):** `"Profile change request approved"` or `"Profile change request rejected"` with updated request object.

---

## 5. File Upload Serving Routes (`/uploads/*`)

| Endpoint | Auth | Scope / Rules |
|---|---|---|
| `GET /uploads/profile-photos/:filename` | Public | Serves static profile photo images |
| `GET /uploads/documents/:filename` | Bearer token (`STUDENT`, `FPC`, `ADMIN`) | Student: owner only (`403 FORBIDDEN`); FPC: same college (`403 CROSS_COLLEGE_ACCESS_DENIED`); prevents path traversal via `path.basename` |
| `GET /uploads/change-requests/:filename` | Bearer token (`STUDENT`, `FPC`, `ADMIN`) | Student: owner only (`403 FORBIDDEN`); FPC: same college (`403 CROSS_COLLEGE_ACCESS_DENIED`); prevents path traversal via `path.basename` |

---

## 6. Identity Verification (Provider-Independent Architecture)

Configured via `IDENTITY_VERIFICATION_PROVIDER` (`MOCK_PROVIDER` permitted only when `NODE_ENV` is explicitly `development` or `test`; rejected in `production`, `staging`, `qa`, unset, and unknown environments). `DISABLED` is valid in all environments.

### `GET /api/identity-verification/status`
- **Auth:** Bearer token (`STUDENT`)
- **Purpose:** Returns current status (`UNVERIFIED`, `PENDING`, `VERIFIED`, `FAILED`, `EXPIRED`, `CANCELLED`), `canStartVerification`, `hasRequiredProfileFields`, `allowedChangeRequestFields`, per-field `identityFields` (`FULL_NAME`, `DATE_OF_BIRTH`, `GENDER`), `displayBadge`, `displayShortBadge`, `activeSession`, and `latestSession`.

### `POST /api/identity-verification/start`
- **Auth:** Bearer token (`STUDENT`)
- **Purpose:** Starts a persistent `PENDING` session (DB partial unique index permits at most one `PENDING` session per student). Returns `201 Created` with `{ session, isMock, notice }`.
- **Errors:** `400 INCOMPLETE_IDENTITY_PROFILE`, `409 ALREADY_IDENTITY_VERIFIED` / `409 PENDING_VERIFICATION_SESSION_EXISTS`, `503` (provider disabled/unavailable)

### `POST /api/identity-verification/:sessionId/complete`
- **Auth:** Bearer token (`STUDENT`)
- **Availability:** Omitted when `IDENTITY_VERIFICATION_PROVIDER=MOCK_PROVIDER` outside `development`/`test`.
- **Request Body (`application/json`, strict):** `{}` (must not override verified fields or status).
- **Success (`200`):** Locks & verifies `FULL_NAME`, `DATE_OF_BIRTH`, and `GENDER` atomically with `Student.identityVerified = true`, `isLocked = true`, `allowChangeRequest = false`, and `AuditLog`.
- **Errors:** `409 SESSION_ALREADY_COMPLETED` / `SESSION_ALREADY_PROCESSED`, `410 SESSION_EXPIRED`, `422` (`MOCK_IDENTITY_MISMATCH` / `IDENTITY_VERIFICATION_FAILED` ΓÇö persists `FAILED` status + `AuditLog`)

### `POST /api/identity-verification/:sessionId/cancel`
- **Auth:** Bearer token (`STUDENT` owner, `ADMIN`)
- **Request Body (`application/json`, strict):** `{ "reason": "Optional reason (3-300 chars)" }`
- **Success (`200`):** Marks `PENDING` session `CANCELLED` and writes `IDENTITY_VERIFICATION_CANCELLED` `AuditLog`.

---

## 7. Contact OTP Security & Operations Notes

- **Fixed 6-digit OTP generation & storage:** Cryptographically random 6-digit codes preserving leading zeroes (`OTP_LENGTH=6` fixed policy across configuration, `crypto.randomInt`, and `/confirm` validation), stored exclusively as keyed HMAC-SHA256 digests (`OTP_HASH_SECRET`, strictly separate from `JWT_SECRET`) bound to `(userId, purpose, normalizedTarget)` and compared in constant time (`crypto.timingSafeEqual`). Plaintext OTPs are never returned by HTTP APIs, logged, or persisted.
- **Expiration & attempt limits:** Default 5-minute TTL (`OTP_EXPIRY_SECONDS=300`) and max 5 verification attempts (`OTP_MAX_ATTEMPTS=5`) enforced inside row-locked PostgreSQL transactions (`SELECT ... FOR UPDATE`).
- **Resend cooldown, distributed limits & proxy IP handling:** Default 60s cooldown (`OTP_RESEND_COOLDOWN_SECONDS=60`) and 5 sends/hour (`OTP_MAX_RESENDS=5`) per user+purpose and per target, plus per-IP throttling (`OTP_IP_RATE_LIMIT_MAX=30` per `OTP_IP_RATE_LIMIT_WINDOW_SECONDS=900`). Express derives `req.ip` safely using `TRUST_PROXY` (`false` default; `TRUST_PROXY=1` behind a single trusted reverse proxy; `true` and `*` rejected).
- **Generic HTTP delivery adapters vs confirmed delivery:** `EMAIL_PROVIDER` / `SMS_PROVIDER` (`DISABLED`, `MOCK_EMAIL_PROVIDER` / `MOCK_SMS_PROVIDER` dev+test only, or `HTTP_EMAIL_PROVIDER` / `HTTP_SMS_PROVIDER` generic HTTPS JSON adapters) record gateway acceptance (`providerAcceptedAt`, `providerAcceptanceStatus: "GATEWAY_ACCEPTED"`, `providerMessageId`, `recipientDeliveryConfirmed: false`) distinct from `deliveredAt`. `/confirm` requires prior provider acceptance.
- **Bounded cleanup:** Run `npm run otp:cleanup` (`backend/scripts/cleanup-otp.js`) via scheduled cron (never on server startup/per request).

---

## 8. Companies & Placement Statistics

*(Legacy summary routes returning raw JSON without `{ success, data }` envelope.)*

- **`GET /api/companies`** (`Public`) ΓÇö Returns JSON array of companies with nested `drives`.
- **`GET /api/companies/:id`** (`Public`) ΓÇö Returns single company object with nested `drives`, or `404` `{ "message": "Company not found" }`.
- **`GET /api/placements/stats`** (`Public`) ΓÇö Returns JSON `{ totalStudents, placedStudents, placementPercentage, totalCompanies, highestPackage, averagePackage }`.

---

## 9. Recommended Frontend Request Sequences

### A. Student Login, Profile & Change Request Flow
1. `POST /api/auth/login` -> store `accessToken`; inspect `data.user.role` and route Student vs FPC view.
2. `GET /api/students/me` -> render basic profile values along with per-field badges (`fields.<FIELD>.isVerified`, `isLocked`, `verificationSource`, `displayIndicator`) and build editable vs locked UI controls (`editableByStudent`, `canRequestChange`, `allowedChangeRequestFields`).
3. `GET /api/identity-verification/status` -> render "Start Verification" button if `canStartVerification === true` or verified/locked badge if `isVerified === true`.
4. **Contact Edit & Verification:**
   - `PATCH /api/students/me/profile` (`{ phoneNumber }`) -> refreshes profile showing `isVerified: false`.
   - `POST /api/students/me/verification/request` (`{ fieldName: "PHONE_NUMBER" }`) -> display countdown from `resendAvailableAt` & `expiresAt`.
   - Prompt user for 6-digit OTP -> `POST /api/students/me/verification/confirm` (`{ fieldName: "PHONE_NUMBER", otp }`) -> updates field to `isVerified: true, isLocked: false`.
5. **Profile Photo:** `POST /api/students/me/photo` (`multipart/form-data`, `photo`).
6. **Profile Change Request:** Check `allowedChangeRequestFields` (`FULL_NAME`, `DATE_OF_BIRTH`, `GENDER`); for `FULL_NAME` require file attachment (`supportingDocument`) -> `POST /api/profile-requests` -> poll/list via `GET /api/profile-requests/me`.
7. **Education & Documents:** `GET /api/students/me/education` -> upload marksheets via `POST /api/students/me/education/:educationId/documents` -> fetch protected PDFs with `Authorization: Bearer <token>` against `fileUrl`.
8. **Placement Drives & Applications:** Browse active drives via `GET /api/applications/drives` -> apply via `POST /api/applications` (`{ driveId }`) -> track status via `GET /api/applications/me`.

### B. FPC Coordinator Review & Verification Flow
1. `POST /api/auth/login` (same endpoint, FPC credentials) -> inspect `data.user.role === "FPC"` & `collegeId`.
2. `GET /api/students?page=1&limit=20` -> browse students within FPC's college.
3. `GET /api/students/:id` -> inspect complete student profile, education records, documents, and recent change requests.
4. `GET /api/profile-requests?status=PENDING` -> review queue scoped to FPC's college; fetch attached `supportingDocumentUrl` with Bearer token if present.
5. `PATCH /api/profile-requests/:id/review` (`{ status: "APPROVED" | "REJECTED", reviewRemarks }`) -> handle `409 STALE_CHANGE_REQUEST` or `409 REQUEST_ALREADY_REVIEWED` gracefully by refreshing queue/profile.
6. `PATCH /api/students/:id/education/:educationId/verify` or `PATCH /api/students/:id/documents/:documentId/verify` -> verify/reject education or documents.
7. `PATCH /api/students/:id/restricted` or `PATCH /api/students/:id/field-policy` -> make audited restricted edits or adjust field policy flags, then inspect `GET /api/students/:id/audit-logs`.

---

# Existing Education, Semester Results and Document API Contract

## 6. Education Profile (Module 4)

### Base URL: `/api/education`

Supports qualifications such as `CURRENT`, `CLASS_12`, `CLASS_10`, `DIPLOMA`, `POST_GRADUATION`, and `OTHER`.

### POST `/education`
Creates an education profile record.

> **Security & Creation Validation Policy**:
> - All newly created education records unconditionally start with `verificationStatus: "PENDING"` and `isLocked: false` (`lockStatus: "UNLOCKED"`).
> - For frontend form compatibility, explicit default values (`verificationStatus: "PENDING"`, `isLocked: false`, `lockStatus: "UNLOCKED"`) are permitted for all callers (both `STUDENT` and `ADMIN`).
> - Setting non-default status values on ordinary creation is strictly rejected:
>   - Non-pending verification (`VERIFIED`, `REJECTED`): HTTP `403 FORBIDDEN` (STUDENT) / HTTP `400 DIRECT_VERIFICATION_DISALLOWED` (ADMIN/FPC).
>   - Locked state (`isLocked: true`, `lockStatus: "LOCKED"`): HTTP `403 FORBIDDEN` (STUDENT) / HTTP `400 DIRECT_LOCK_DISALLOWED` (ADMIN/FPC).
>   - Administrative metadata (`verifiedById`, `verifiedAt`, `verificationRemarks`): HTTP `403 FORBIDDEN` (STUDENT) / HTTP `400 ADMINISTRATIVE_METADATA_DISALLOWED` (ADMIN/FPC).
> - Status and lock transitions are exclusively performed via dedicated administrative endpoints: `PATCH /api/education/:id/verify` and `PATCH /api/education/:id/lock`.

Request body:
```json
{
  "studentId": "student-uuid",
  "institutionName": "CMR Institute of Technology, Bangalore",
  "boardOrUniversity": "VTU",
  "degreeOrProgram": "B.E.",
  "department": "Department of Engineering",
  "branch": "Information Science and Engineering",
  "educationType": "CURRENT",
  "studyMode": "Full Time",
  "startYear": 2023,
  "endYear": 2027,
  "cgpa": 8.83,
  "percentage": 88.3,
  "verificationStatus": "PENDING",
  "lockStatus": "UNLOCKED",
  "institutionalRollNo": "1CR23IS058",
  "currentSemester": "7th",
  "passoutBatch": 2027
}
```

### GET `/education`
Returns all education records. Optional query parameters: `studentId`, `educationType`, `verificationStatus`, `lockStatus`.

### GET `/education/:id`
Returns single education record with nested semester results and attached documents.

### GET `/education/student/:studentId`
Returns all education records for a student sorted chronologically.

### GET `/education/student/:studentId/gaps`
Calculates and returns system-calculated education gaps between qualifications (e.g. gap between Class 12 and B.E.).

Example response:
```json
{
  "studentId": "student-uuid",
  "totalGaps": 1,
  "gaps": [
    {
      "gapYears": "1 Years Gap",
      "gapYearsCount": 1,
      "gapBetween": "12th at NARAYANA PU COLLEGE and B.E. (Information Science and Engineering at CMR Institute of Technology, Bangalore)",
      "reason": "Calculated by System",
      "verificationStatus": "VERIFIED",
      "lockStatus": "LOCKED"
    }
  ]
}
```

### PUT `/education/:id`
Updates education profile fields partially.
- **Partial Update Behavior:** Only normalizes fields explicitly supplied in the request. Omitted fields (e.g. `verificationStatus`, `lockStatus`, `studyMode`) are preserved and not reset to defaults.
- **Access Control:** Blocked (`403 Forbidden`) if record is currently `LOCKED` (unless unlocking). Blocked (`403 Forbidden`) if actor is a `STUDENT` attempting to update `verificationStatus` or `lockStatus`.
- **Validation:** Returns `400 Bad Request` if invalid `verificationStatus` (must be `PENDING`, `VERIFIED`, `REJECTED`) or invalid `lockStatus` (must be `LOCKED`, `UNLOCKED`) is provided.
- **Errors:** `400 Validation Error`, `403 Forbidden`, `404 Not Found`.

### DELETE `/education/:id`
Deletes education record.
- **Errors:** `403 Forbidden` if record is `LOCKED`, `404 Not Found` if record does not exist.

### PATCH `/education/:id/verify`
Updates verification status (`VERIFIED`, `PENDING`, `REJECTED`).
- **Authorization:** Restricted to `ADMIN` and `FPC` roles. Returns `403 Forbidden` if invoked by a `STUDENT`.
- **Validation:** Requires valid status (`VERIFIED`, `PENDING`, `REJECTED`). Returns `400 Bad Request` for invalid statuses (never silently defaulted).

### PATCH `/education/:id/lock`
Locks or unlocks the record (`LOCKED`, `UNLOCKED`).
- **Authorization:** Restricted to `ADMIN` and `FPC` roles. Returns `403 Forbidden` if invoked by a `STUDENT`.
- **Validation:** Requires valid status (`LOCKED`, `UNLOCKED`). Returns `400 Bad Request` for invalid statuses (never silently defaulted).

---

## 7. Semester Results (Module 5)

### Base URL: `/api/semester-results`

Stores semester-wise performance for degree courses without altering the database schema for new semesters.
Automatically synchronizes the parent education record's CGPA and percentage (`percentage = Number((cgpa * 10).toFixed(2))`) based on the latest semester result. If all semester results are deleted, resets parent CGPA and percentage to `null`.

### POST `/semester-results`
Creates or upserts a single semester score.
- **Defaults:** Automatically defaults `ongoingBacklogs` to `0` and `totalBacklogs` to `0` when omitted.
- **Parent Sync:** Automatically recomputes parent education record's CGPA and percentage.

Request body:
```json
{
  "educationId": "education-uuid",
  "semester": 1,
  "cgpa": 8.55,
  "sgpa": 8.55,
  "ongoingBacklogs": 0,
  "totalBacklogs": 0
}
```

### POST `/semester-results/bulk`
Bulk upserts multiple semester results at once atomically in a database transaction (`$transaction`).
- **Validation Rules:**
  - Conflicting `educationId` within rows or differing from top-level `educationId` is rejected with `400 Bad Request`.
  - Duplicate semester numbers within the same bulk request are rejected with `400 Bad Request`.
  - Semester numbers must be integers between 1 and 12.
  - SGPA and CGPA must be numbers between 0.0 and 10.0.
  - Parent education record must exist; returns `404 Not Found` if missing.
  - Returns `403 Forbidden` if parent education record is `LOCKED`.
- **Parent Sync:** Synchronizes parent education CGPA to the latest semester result atomically inside the transaction.

Request body:
```json
{
  "educationId": "education-uuid",
  "results": [
    { "semester": 1, "cgpa": 8.55, "sgpa": 8.55, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 2, "cgpa": 8.68, "sgpa": 8.80, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 3, "cgpa": 8.84, "sgpa": 9.14, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 4, "cgpa": 8.83, "sgpa": 8.84, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 5, "cgpa": 8.83, "sgpa": 8.82, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 6, "cgpa": 8.83, "sgpa": 8.83, "ongoingBacklogs": 0, "totalBacklogs": 0 }
  ]
}
```

### GET `/semester-results/education/:educationId`
Returns all semester records for a given course sorted by semester ascending, including attached documents.

### GET `/semester-results/:id`
Returns a single semester result.

### PUT `/semester-results/:id`
Partially updates a semester result.
- **Partial Update Semantics:** Only updates fields provided in the request body. Does NOT reset omitted `ongoingBacklogs` or `totalBacklogs` to 0.
- **Parent Sync:** Automatically recalculates parent education CGPA and percentage (`cgpa * 10`).
- **Errors:** `400 Bad Request`, `403 Forbidden` (if parent education is locked), `404 Not Found`.

### DELETE `/semester-results/:id`
Deletes a semester result.
- **Parent Sync:** Automatically recalculates parent education CGPA to latest remaining semester. If all semesters are deleted, safely resets parent education CGPA and percentage to `null`.
- **Errors:** `403 Forbidden` (if parent education is locked), `404 Not Found`.

---

## 8. Document Management (Module 6)

### Base URL: `/api/documents`

Stores document metadata in PostgreSQL; binary files reside in file storage (direct binary payloads or large base64 data URLs in PostgreSQL are rejected).

Supported document types:
- `CLASS_10_MARKSHEET`
- `CLASS_12_MARKSHEET`
- `CURRENT_DEGREE_MARKSHEET`
- `SEMESTER_MARKSHEET`
- `CERTIFICATE`
- `OTHER`

### POST `/documents`
Creates metadata for an uploaded document.

Request body:
```json
{
  "education_id": "education-uuid",
  "semester_result_id": "semester-uuid",
  "document_type": "CLASS_10_MARKSHEET",
  "file_name": "10TH MARKS CARD_co....pdf",
  "file_url": "https://storage.example.com/documents/10th_marks.pdf",
  "uploaded_by": "Rahul Sharma",
  "file_size": 312000,
  "mime_type": "application/pdf"
}
```

### GET `/documents`
Returns all documents. Query parameters: `educationId`, `semesterResultId`, `studentId`, `documentType`.

### GET `/documents/student/:studentId`
Returns all documents attached to a specific student (registered before `/:id` route to prevent route parameter shadowing).
- **Validation:** Verifies student exists in DB; returns `404 Not Found` if student does not exist.
- Returns empty array `[]` if student exists but has uploaded no documents.

### GET `/documents/:id`
Returns document metadata by ID.

### GET `/documents/education/:educationId`
Returns all documents attached to an education record.

### GET `/documents/semester/:semesterResultId`
Returns all documents attached to a semester result.

### PUT `/documents/:id`
Partially updates document metadata with relationship validation.
- **Association Validation:**
  - If `educationId` provided, validates education exists (`404 Not Found`).
  - If `semesterResultId` provided, validates semester result exists (`404 Not Found`).
  - If `studentId` provided, validates student exists (`404 Not Found`).
  - Validates `semesterResultId` belongs to `educationId` (`400 Bad Request` on mismatch).
  - Validates `educationId` and `semesterResultId` belong to `studentId` (`400 Bad Request` on mismatch).
  - Preserves existing associations when omitted.
- **Errors:** `400 Bad Request`, `404 Not Found`.

### DELETE `/documents/:id`
Deletes document metadata record from PostgreSQL database.
- **Physical File Protection:** Only removes database metadata record. Does NOT delete the physical binary file from disk/object storage.
- **Errors:** `404 Not Found`.

---

## 9. Internship & Work Experience (Student Profile)

### Base URLs
- Primary: `/api/work-experience`
- Aliases: `/api/internships`, `/api/experience`, `/api/students/me/experience`, `/api/students/me/work-experience`

### Authentication & Ownership
- All endpoints require: `Authorization: Bearer <token>` (`role: STUDENT`).
- All operations are strictly scoped to the authenticated student (`req.user.studentId`). Accessing, modifying, or deleting records belonging to other students returns `403 Forbidden`.

### Data Fields & UI Mapping
| API Field (snake_case) | API Field (camelCase) | Type | Required | UI Label & Description |
|---|---|---|---|---|
| `company_name` | `companyName` | String | Yes | Search Company Name * |
| `company_sector` | `companySector` | String | Yes | Select Company Sector * |
| `job_title` | `jobTitle` | String | Yes | Enter Job Title * |
| `job_location` | `jobLocation` | String | Yes | Enter Job Location * |
| `position_type` | `positionType` | String | Yes | Select Position Type * (e.g., Internship, Full-Time, Part-Time, Contract) |
| `job_function` | `jobFunction` | String | Yes | Select Job Function * |
| `tags` | `tags` | Array of Strings | No | Select a tag multi-select dropdown (defaults to `[]`) |
| `start_date` | `startDate` | Date (YYYY-MM-DD) | Yes | Select Start Date * |
| `end_date` | `endDate` | Date (YYYY-MM-DD) | Conditional | Select End Date *. Required ONLY when `is_current: false`; must be `null` when `is_current: true`. Must be `>= start_date`. |
| `is_current` | `isCurrent` | Boolean | No | "I currently work here" checkbox (default: `false`) |
| `salary_stipend_range` | `salaryStipendRange` | String | Yes | Select Salary/Stipend Range * |
| `description` | `description` | String / Text | No | Rich text editor for role description / responsibilities |
| `id` | `id` | UUID | System | Primary Key |
| `student_id` | `studentId` | UUID | System | Foreign Key referencing Student |
| `created_at` | `createdAt` | ISO DateTime | System | Record creation timestamp |
| `updated_at` | `updatedAt` | ISO DateTime | System | Record last update timestamp |

*Note: All request payloads accept both camelCase and snake_case properties. All API responses include both camelCase and snake_case keys so the frontend can bind form values immediately.*

### 1. `GET /api/work-experience`
Fetches all internship & work experience records for the logged-in student, ordered by `is_current DESC, start_date DESC`.
- **Auth:** `STUDENT`
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Work experience records fetched",
  "data": [
    {
      "id": "76629ec6-24e0-47b2-bdcf-fcfa0e214da8",
      "student_id": "906fa104-cd5b-42be-b1e0-c3d395a1ee35",
      "studentId": "906fa104-cd5b-42be-b1e0-c3d395a1ee35",
      "company_name": "Google India",
      "companyName": "Google India",
      "company_sector": "Technology",
      "companySector": "Technology",
      "job_title": "Software Engineering Intern",
      "jobTitle": "Software Engineering Intern",
      "job_location": "Bangalore",
      "jobLocation": "Bangalore",
      "position_type": "Internship",
      "positionType": "Internship",
      "job_function": "Software Engineering",
      "jobFunction": "Software Engineering",
      "tags": ["Node.js", "Distributed Systems", "TypeScript"],
      "start_date": "2025-01-15",
      "startDate": "2025-01-15",
      "end_date": null,
      "endDate": null,
      "is_current": true,
      "isCurrent": true,
      "salary_stipend_range": "80,000 - 1,00,000 / month",
      "salaryStipendRange": "80,000 - 1,00,000 / month",
      "description": "<p>Designing high-throughput backend services</p>",
      "created_at": "2025-01-15T10:00:00.000Z",
      "createdAt": "2025-01-15T10:00:00.000Z",
      "updated_at": "2025-01-15T10:00:00.000Z",
      "updatedAt": "2025-01-15T10:00:00.000Z"
    }
  ]
}
```
*(Returns `"data": []` when student has no experience records).*

### 2. `GET /api/work-experience/:id`
Fetches a single experience record by its UUID.
- **Auth:** `STUDENT` (must own record)
- **Errors:** `403 FORBIDDEN` (another student's record), `404 EXPERIENCE_NOT_FOUND`

### 3. `POST /api/work-experience`
Creates a new internship or work experience entry.
- **Auth:** `STUDENT`
- **Request Body (`application/json`):**
```json
{
  "company_name": "Amazon",
  "company_sector": "E-Commerce / Cloud",
  "job_title": "SDE Intern",
  "job_location": "Hyderabad",
  "position_type": "Internship",
  "job_function": "Backend Development",
  "tags": ["AWS", "Java", "DynamoDB"],
  "start_date": "2024-05-01",
  "end_date": "2024-07-31",
  "is_current": false,
  "salary_stipend_range": "80,000 / month",
  "description": "<p>Built event-driven microservices</p>"
}
```
- **Success (`201 Created`):**
```json
{
  "success": true,
  "message": "Work experience record created",
  "data": {
    "id": "uuid",
    "company_name": "Amazon",
    "companyName": "Amazon",
    ...
  }
}
```
- **Errors:** `400 VALIDATION_ERROR` (missing required fields, missing `end_date` when `is_current: false`, or `end_date < start_date`).

### 4. `PUT /api/work-experience/:id` (and `PATCH /api/work-experience/:id`)
Updates an existing experience record.
- **Auth:** `STUDENT` (must own record)
- **Partial Update:** Any subset of fields can be supplied.
- **Conditional End Date Logic:**
  - When `is_current: true` is passed, `end_date` is automatically cleared to `null`.
  - When `is_current: false` is passed, `end_date` must be present (or previously set) and `>= start_date`.
- **Success (`200 OK`):**
```json
{
  "success": true,
  "message": "Work experience record updated",
  "data": { ... }
}
```
- **Errors:** `400 VALIDATION_ERROR`, `403 FORBIDDEN`, `404 EXPERIENCE_NOT_FOUND`.

### 5. `DELETE /api/work-experience/:id`
Deletes an experience record.
- **Auth:** `STUDENT` (must own record)
- **Success (`200 OK`):**
```json
{
  "success": true,
  "message": "Work experience record deleted",
  "data": {
    "id": "uuid"
  }
}
```
- **Errors:** `403 FORBIDDEN`, `404 EXPERIENCE_NOT_FOUND`.

---

## 9. Placement Drives & Company Recruiter Management (Module 9 & 10)

### Base URL: `/api/companies` and `/api/placements`

### GET `/api/companies`
- **Auth:** Bearer token (`STUDENT`, `FPC`, `ADMIN`)
- **Response (`200`):**
```json
{
  "success": true,
  "message": "Companies retrieved successfully",
  "data": [
    {
      "id": "company-uuid",
      "name": "Acme Corp",
      "website": "https://acme.example.com",
      "location": "Bengaluru",
      "drives": [
        {
          "id": "drive-uuid",
          "title": "Software Engineer 2026",
          "packageLPA": 14.5,
          "minCGPA": 7.5,
          "deadline": "2026-12-31T23:59:59.000Z"
        }
      ]
    }
  ]
}
```

### GET `/api/companies/:id`
- **Auth:** Bearer token (`STUDENT`, `FPC`, `ADMIN`)
- **Response (`200`):** Company details with attached drives.

### GET `/api/placements/stats`
- **Auth:** Bearer token (`STUDENT`, `FPC`, `ADMIN`)
- **Response (`200`):**
```json
{
  "success": true,
  "message": "Placement statistics retrieved successfully",
  "data": {
    "totalStudents": 120,
    "placedStudents": 85,
    "placementPercentage": 70.83,
    "totalCompanies": 24,
    "highestPackage": 28.5,
    "averagePackage": 9.42
  }
}
```

---

## 10. Health & Diagnostic Endpoints

### GET `/health`
- **Auth:** None (Public)
- **Response (`200`):** `{ "success": true, "message": "College Placement Portal backend is running", "database": "connected" }`

### GET `/api/health`
- **Auth:** None (Public)
- **Response (`200`):** `{ "success": true, "message": "Placement Portal Backend is running", "data": { "status": "OK", "uptimeSeconds": 1420 } }`

---

## 11. Security, Response Envelopes & Error Handling

All backend responses conform to the standard API response envelopes:

### Standard Success Envelope
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```
*When using Axios, access `response.data.data` to read the business payload.*

### Standard Error Envelope
```json
{
  "success": false,
  "message": "Meaningful error message",
  "errors": [],
  "error": {
    "code": "ERROR_CODE",
    "message": "Meaningful error message",
    "details": null
  }
}
```

### HTTP Status Codes:
- `200 OK`: Successful read or update.
- `201 Created`: Resource successfully created or upserted.
- `400 Bad Request`: Payload validation error or invalid request format.
- `401 Unauthorized`: Missing or invalid Bearer token.
- `403 Forbidden`: Authenticated user lacks permission or tried accessing cross-student data.
- `404 Not Found`: Target resource does not exist.
- `409 Conflict`: Unique constraint violation or duplicate pending request.
- `429 Too Many Requests`: Rate limit exceeded (includes `Retry-After` header).
- `500 Internal Server Error`: Unhandled internal server error. Stack traces are suppressed in production.
