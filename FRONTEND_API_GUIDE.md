# College Placement Portal — Frontend API Integration Guide

Welcome to the **College Placement Portal Frontend API Guide**. This document provides an exhaustive, production-grade reference for frontend developers integrating with the backend. It covers every active route, HTTP method, required header, request payload schema, response envelope, error code, and UI interaction rule across the entire application.

---

## 1. Quick Start & Global Rules

### 1.1 Base URLs & Environments
- **Local Development API:** `http://localhost:5001/api`
- **Local Static / File Storage Base:** `http://localhost:5001`
- **Production API:** `https://<your-domain>/api` (or through reverse proxy `/api`)

### 1.2 Authentication & Token Headers
Most endpoints require a valid JSON Web Token (JWT). Send the token in the standard HTTP `Authorization` header:

```http
Authorization: Bearer <accessToken>
```

#### JWT Claims & User Session Context
When a user logs in, the `accessToken` embeds the following claims:
- `sub`: User UUID (`User.id`)
- `role`: Role string (`"STUDENT"`, `"FPC"`, or `"ADMIN"`)
- `collegeId`: Assigned College UUID (`null` for global Admin)
- `studentId`: Student Profile UUID (`null` for FPC/Admin accounts)
- `iss`: `"college-placement-portal"`

#### Role Scoping Rules
1. **`STUDENT`:** Can only access and mutate their own profile (`req.user.studentId`). Accessing another student's data returns `403 FORBIDDEN`.
2. **`FPC` (Faculty Placement Coordinator):** Strictly isolated to their assigned `collegeId`. Queries and mutations automatically filter by `collegeId`. Attempting cross-college actions returns `403 CROSS_COLLEGE_ACCESS_DENIED`.
3. **`ADMIN`:** Has institution-wide access across colleges.

---

### 1.3 Standard API Response Envelopes

Every modern endpoint in the backend wraps payloads in standard JSON envelopes.

#### Standard Success Envelope (`200 OK` / `201 Created`)
```json
{
  "success": true,
  "message": "Human-readable status message",
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "totalPages": 3
  }
}
```
> **Frontend Tip (Axios):** When using Axios, the business data payload is at `response.data.data`. The `meta` object is included only on paginated list endpoints.

#### Standard Error Envelope (`4xx` / `5xx`)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      {
        "field": "company_name",
        "message": "Company name is required",
        "code": "custom"
      }
    ]
  }
}
```

#### HTTP Status Codes
| Code | Meaning | Typical Usage |
|---|---|---|
| `200` | OK | Successful GET, PUT, PATCH, or DELETE operation. |
| `201` | Created | Resource successfully created via POST. |
| `400` | Bad Request | Validation failure, malformed JSON, or missing required body parameters. |
| `401` | Unauthorized | Missing, expired, or invalid Bearer token. |
| `403` | Forbidden | Insufficient role, account deactivated, or cross-student / cross-college access attempt. |
| `404` | Not Found | Target entity or route does not exist. |
| `409` | Conflict | Duplicate entry (e.g. email already exists, duplicate pending change request). |
| `422` | Unprocessable | Third-party verification failure or semantic data mismatch. |
| `429` | Too Many Requests | Rate limit exceeded. Always check the `Retry-After` response header. |
| `500` | Internal Error | Unhandled backend exception. |

---

### 1.4 Global Formatting Conventions

1. **Dual Casing Support:**
   - **Request bodies:** The backend accepts both `camelCase` and `snake_case` properties (e.g., both `companyName` and `company_name`, `startDate` and `start_date` work seamlessly).
   - **Response bodies:** Responses return dual-cased fields (both `companyName` and `company_name`) to ensure frontend forms bind immediately without translation layers.
2. **Date Formats:**
   - Calendar dates: String in `YYYY-MM-DD` format (e.g., `"2025-01-15"`).
   - Timestamps: ISO 8601 string (e.g., `"2026-11-28T09:30:00.000Z"`).
3. **File Uploads:**
   - Use `multipart/form-data` with field names specified in each endpoint below (e.g., `file`, `photo`, or `supportingDocument`).
   - Allowed MIME types: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.
   - Max file size: **5 MB** (`5,242,880` bytes).

---

## 2. Master Quick-Reference Endpoint Summary Table

| Module | Method | Full Endpoint Path | Auth Required | Purpose |
|---|:---:|---|:---:|---|
| **Health** | `GET` | `/health` | Public | System status and database ping |
| **Health** | `GET` | `/api/health` | Public | Modular API uptime and status check |
| **Health** | `GET` | `/api/db-test` | Public | PostgreSQL connectivity and student count |
| **Auth** | `POST` | `/api/auth/login` | Public | Login for Student, FPC, or Admin (issues JWT) |
| **Auth** | `GET` | `/api/auth/me` | Bearer | Current user session context and profile |
| **Auth** | `POST` | `/api/auth/change-password` | Bearer | Change password with current password verification |
| **Student (Self)** | `GET` | `/api/students/me` | Student | Full own profile with per-field verification badges |
| **Student (Self)** | `PATCH` | `/api/students/me/profile` | Student | Update editable fields (`phoneNumber`, `personalEmail`) |
| **Student (Self)** | `POST` | `/api/students/me/photo` | Student | Upload profile photo (`multipart/form-data`) |
| **Student (Self)** | `GET` | `/api/students/me/verification/status` | Student | Check contact OTP verification status |
| **Student (Self)** | `POST` | `/api/students/me/verification/request` | Student | Request SMS or Email OTP challenge |
| **Student (Self)** | `POST` | `/api/students/me/verification/resend` | Student | Resend 6-digit contact OTP |
| **Student (Self)** | `POST` | `/api/students/me/verification/confirm` | Student | Confirm 6-digit contact OTP |
| **Student (Self)** | `GET` | `/api/students/me/education` | Student | Get own education records with documents |
| **Student (Self)** | `POST` | `/api/students/me/education/:educationId/documents` | Student | Upload education marksheets / certificates |
| **FPC / Admin** | `GET` | `/api/students` | FPC / Admin | Paginated list of students (scoped to college) |
| **FPC / Admin** | `POST` | `/api/students` | FPC / Admin | Create a new student account |
| **FPC / Admin** | `GET` | `/api/students/:id` | FPC / Admin | Get complete student profile by ID |
| **FPC / Admin** | `PATCH` | `/api/students/:id/restricted` | FPC / Admin | Audited edit of restricted student fields |
| **FPC / Admin** | `PATCH` | `/api/students/:id/field-policy` | FPC / Admin | Configure field verification & lock policies |
| **FPC / Admin** | `PATCH` | `/api/students/:id/education/:educationId/verify` | FPC / Admin | Verify or reject a student education record |
| **FPC / Admin** | `PATCH` | `/api/students/:id/documents/:documentId/verify` | FPC / Admin | Verify or reject an education document |
| **FPC / Admin** | `GET` | `/api/students/:id/audit-logs` | FPC / Admin | View chronological audit trail for a student |
| **Change Requests** | `POST` | `/api/profile-requests` | Student | Submit profile change request (Name, DOB, Gender) |
| **Change Requests** | `GET` | `/api/profile-requests/me` | Student | List own change requests |
| **Change Requests** | `GET` | `/api/profile-requests` | FPC / Admin | Review queue of change requests |
| **Change Requests** | `GET` | `/api/profile-requests/:id` | Bearer | View single change request by ID |
| **Change Requests** | `PATCH` | `/api/profile-requests/:id/review` | FPC / Admin | Approve or reject a pending change request |
| **Identity Verification** | `GET` | `/api/identity-verification/status` | Student | Current verification state & available actions |
| **Identity Verification** | `POST` | `/api/identity-verification/start` | Student | Initiate identity verification session |
| **Identity Verification** | `POST` | `/api/identity-verification/:sessionId/complete` | Student | Complete verification (Dev/Test mock only) |
| **Identity Verification** | `POST` | `/api/identity-verification/:sessionId/cancel` | Student / Admin | Cancel active verification session |
| **Education** | `POST` | `/api/education` | Student / Admin | Create an education profile record |
| **Education** | `GET` | `/api/education` | Bearer | List education records (optional query filters) |
| **Education** | `GET` | `/api/education/:id` | Bearer | Get single education record by ID |
| **Education** | `GET` | `/api/education/student/:studentId` | Bearer | Get all education records for a student |
| **Education** | `GET` | `/api/education/student/:studentId/gaps` | Bearer | Calculate educational gaps between qualifications |
| **Education** | `PUT` | `/api/education/:id` | Student / Admin | Partial update of education profile |
| **Education** | `DELETE` | `/api/education/:id` | Student / Admin | Delete education profile record |
| **Education** | `PATCH` | `/api/education/:id/verify` | FPC / Admin | Set verification status (`VERIFIED`, `REJECTED`) |
| **Education** | `PATCH` | `/api/education/:id/lock` | FPC / Admin | Lock or unlock education record |
| **Semester Results** | `POST` | `/api/semester-results` | Student / Admin | Create or upsert single semester result |
| **Semester Results** | `POST` | `/api/semester-results/bulk` | Student / Admin | Bulk upsert semester results atomically |
| **Semester Results** | `GET` | `/api/semester-results/education/:educationId` | Bearer | List all semester results for an education record |
| **Semester Results** | `GET` | `/api/semester-results/:id` | Bearer | Get single semester result by ID |
| **Semester Results** | `PUT` | `/api/semester-results/:id` | Student / Admin | Partial update of a semester result |
| **Semester Results** | `DELETE` | `/api/semester-results/:id` | Student / Admin | Delete semester result (syncs parent CGPA) |
| **Documents** | `POST` | `/api/documents` | Student / Admin | Save document metadata |
| **Documents** | `GET` | `/api/documents` | Bearer | List documents with query filters |
| **Documents** | `GET` | `/api/documents/student/:studentId` | Bearer | Get all documents for a student |
| **Documents** | `GET` | `/api/documents/education/:educationId` | Bearer | Get all documents attached to an education course |
| **Documents** | `GET` | `/api/documents/semester/:semesterResultId` | Bearer | Get documents attached to a semester result |
| **Documents** | `GET` | `/api/documents/:id` | Bearer | Get single document metadata by ID |
| **Documents** | `PUT` | `/api/documents/:id` | Student / Admin | Update document metadata |
| **Documents** | `DELETE` | `/api/documents/:id` | Student / Admin | Delete document metadata |
| **Work Experience** | `GET` | `/api/work-experience` | Student | List own experience records (`isCurrent` desc) |
| **Work Experience** | `POST` | `/api/work-experience` | Student | Create new internship / work experience entry |
| **Work Experience** | `GET` | `/api/work-experience/:id` | Student | Get single experience record by ID |
| **Work Experience** | `PUT` | `/api/work-experience/:id` | Student | Full / partial update of experience record |
| **Work Experience** | `PATCH` | `/api/work-experience/:id` | Student | Partial update of experience record |
| **Work Experience** | `DELETE` | `/api/work-experience/:id` | Student | Delete an experience record |
| **Companies** | `GET` | `/api/companies` | Bearer | List recruiting companies with attached drives |
| **Companies** | `GET` | `/api/companies/:id` | Bearer | Get company details and drives |
| **Placements** | `GET` | `/api/placements/stats` | Bearer | Get college placement percentage & statistics |
| **Upload Downloads** | `GET` | `/uploads/profile-photos/:filename` | Public | Public avatar image delivery |
| **Upload Downloads** | `GET` | `/uploads/documents/:filename` | Bearer | Protected marksheets & certificate download |
| **Upload Downloads** | `GET` | `/uploads/change-requests/:filename` | Bearer | Protected change request document download |

---

## 3. Detailed Module-by-Module Endpoint Specifications

---

### Module 1: Authentication (`/api/auth`)

#### `POST /api/auth/login`
- **Method & Path:** `POST /api/auth/login`
- **Auth:** Public
- **Headers:** `Content-Type: application/json`
- **Rate Limit:** 60 requests / 15 minutes per IP; 15 attempts / 15 minutes per account.

**Request Schema:**
| Field | Type | Required | Description |
|---|---|:---:|---|
| `email` | String | Yes | Institutional email (`User.email`) or verified personal email (`Student.personalEmail`). |
| `password` | String | Yes | Plaintext password (min 1, max 128 characters). |

**Sample Request Body:**
```json
{
  "email": "rahul.sharma@cmrit.ac.in",
  "password": "StrongPassword123"
}
```

**Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "e5d5e39b-007e-4c2a-8191-ee2aca54b044",
      "email": "rahul.sharma@cmrit.ac.in",
      "role": "STUDENT",
      "isActive": true,
      "collegeId": "11111111-1111-4111-8111-111111111111",
      "college": {
        "id": "11111111-1111-4111-8111-111111111111",
        "name": "CMR Institute of Technology",
        "code": "CMRIT"
      },
      "studentId": "44444444-4444-4444-8444-444444444444",
      "student": {
        "id": "44444444-4444-4444-8444-444444444444",
        "usn": "1CM24IS001",
        "name": "Rahul Sharma",
        "branch": "ISE",
        "department": "ISE",
        "batch": 2028,
        "cgpa": 8.75,
        "personalEmail": "rahul.personal@gmail.com",
        "phoneNumber": "+919876543210",
        "profileImageUrl": "/uploads/profile-photos/avatar-123.jpg"
      }
    }
  }
}
```

**Common Error Codes:**
- `401 INVALID_CREDENTIALS`: Email not found or incorrect password.
- `403 ACCOUNT_INACTIVE`: Account is disabled by college administrator.
- `403 PERSONAL_EMAIL_UNVERIFIED`: Matched personal email, but student has not verified it with OTP yet.
- `429 RATE_LIMIT_EXCEEDED`: Exceeded 15 attempts. Response includes `Retry-After: <seconds>`.

---

#### `GET /api/auth/me`
- **Method & Path:** `GET /api/auth/me`
- **Auth:** Bearer Token (`STUDENT`, `FPC`, `ADMIN`)
- **Headers:** `Authorization: Bearer <token>`
- **Sample Success (`200 OK`):** Returns the current user object in `{ success: true, data: { user } }`.

---

#### `POST /api/auth/change-password`
- **Method & Path:** `POST /api/auth/change-password`
- **Auth:** Bearer Token (`STUDENT`, `FPC`, `ADMIN`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Request Schema:**
| Field | Type | Required | Description |
|---|---|:---:|---|
| `currentPassword` | String | Yes | Existing password. |
| `newPassword` | String | Yes | New password (8 to 128 characters; cannot be identical to current). |

**Sample Request Body:**
```json
{
  "currentPassword": "StrongPassword123",
  "newPassword": "BrandNewPassword456"
}
```

**Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Password changed successfully",
  "data": {
    "passwordUpdated": true
  }
}
```

**Common Error Codes:**
- `400 SAME_PASSWORD`: `newPassword` matches `currentPassword`.
- `401 INVALID_CURRENT_PASSWORD`: Current password provided does not match database hash.

---

### Module 2: Student Self-Service Profile (`/api/students`)

#### `GET /api/students/me`
- **Method & Path:** `GET /api/students/me`
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`
- **Description:** Returns student profile with complete field metadata (`isVerified`, `isLocked`, `verificationSource`), contact verification flags, and list of fields currently eligible for change requests.

**Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Student profile fetched",
  "data": {
    "id": "44444444-4444-4444-8444-444444444444",
    "userId": "e5d5e39b-007e-4c2a-8191-ee2aca54b044",
    "usn": "1CM24IS001",
    "name": "Rahul Sharma",
    "dateOfBirth": "2004-06-15",
    "gender": "MALE",
    "branch": "ISE",
    "department": "ISE",
    "batch": 2028,
    "cgpa": 8.75,
    "admissionYear": 2024,
    "currentSemester": 5,
    "primaryEmail": "rahul.sharma@cmrit.ac.in",
    "personalEmail": "rahul.personal@gmail.com",
    "phoneNumber": "+919876543210",
    "profileImageUrl": "/uploads/profile-photos/avatar.jpg",
    "identityVerified": true,
    "allowedChangeRequestFields": ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"],
    "fields": {
      "PHONE_NUMBER": {
        "value": "+919876543210",
        "isVerified": true,
        "isLocked": false,
        "verificationSource": "PHONE_OTP",
        "allowChangeRequest": false,
        "editableByStudent": true
      },
      "PERSONAL_EMAIL": {
        "value": "rahul.personal@gmail.com",
        "isVerified": true,
        "isLocked": false,
        "verificationSource": "EMAIL_OTP",
        "allowChangeRequest": false,
        "editableByStudent": true
      },
      "FULL_NAME": {
        "value": "Rahul Sharma",
        "isVerified": false,
        "isLocked": false,
        "verificationSource": "NONE",
        "allowChangeRequest": true,
        "editableByStudent": false,
        "requiresSupportingDocument": true
      }
    }
  }
}
```

---

#### `PATCH /api/students/me/profile`
- **Method & Path:** `PATCH /api/students/me/profile`
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
- **Description:** Update directly editable student fields.

**Request Schema:**
| Field | Type | Required | Description |
|---|---|:---:|---|
| `phoneNumber` | String | Optional | International phone number format (`+919876543210`). Editing resets `isVerified` to `false`. |
| `personalEmail` | String | Optional | Valid email address. Editing resets `isVerified` to `false`. |
| `profileImageUrl` | String | Optional | Static upload path or valid HTTP URL. |
| `primaryEmail` | String | Optional | Only editable if FPC has explicitly unlocked `PRIMARY_EMAIL` field policy. |

> **Security Note:** Passing restricted keys like `name`, `cgpa`, `dateOfBirth`, `branch`, or `usn` will trigger `403 RESTRICTED_FIELD_EDIT`. Use `/api/profile-requests` to request changes to identity fields.

---

#### `POST /api/students/me/photo`
- **Method & Path:** `POST /api/students/me/photo`
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: multipart/form-data`
- **Form Field:** `photo` (file, max 5MB, JPEG/PNG/WEBP).
- **Sample Success (`200 OK`):** Returns updated student profile with new `profileImageUrl` (e.g., `"/uploads/profile-photos/abc-123.jpg"`).

---

#### Contact Verification Flow (Phone & Personal Email OTP)

1. **`GET /api/students/me/verification/status?fieldName=PHONE_NUMBER`**
   - Returns challenge status, masked target (e.g. `"+91******3210"`), remaining attempts, and cooldown seconds.

2. **`POST /api/students/me/verification/request`**
   - **Body:** `{ "fieldName": "PHONE_NUMBER" }` or `{ "fieldName": "PERSONAL_EMAIL" }`
   - Emits 6-digit OTP to user's device/inbox. Plaintext OTP is **never** sent in response.
   - **Response (`200 OK`):**
     ```json
     {
       "success": true,
       "message": "Verification challenge issued",
       "data": {
         "fieldName": "PHONE_NUMBER",
         "channel": "SMS",
         "maskedTarget": "+91******3210",
         "expiresAt": "2026-11-28T09:35:00.000Z",
         "resendAvailableAt": "2026-11-28T09:31:00.000Z",
         "remainingAttempts": 5
       }
     }
     ```

3. **`POST /api/students/me/verification/resend`**
   - **Body:** `{ "fieldName": "PHONE_NUMBER" }`
   - Subject to 60-second cooldown and 5 resends/hour.

4. **`POST /api/students/me/verification/confirm`**
   - **Body:**
     ```json
     {
       "fieldName": "PHONE_NUMBER",
       "otp": "492817"
     }
     ```
   - Sets `isVerified: true, isLocked: false, verificationSource: "PHONE_OTP"`.

---

### Module 3: Profile Change Requests (`/api/profile-requests`)

Students cannot edit identity fields (`FULL_NAME`, `DATE_OF_BIRTH`, `GENDER`) directly; they submit audited change requests that are reviewed by FPC coordinators.

#### `POST /api/profile-requests`
- **Method & Path:** `POST /api/profile-requests`
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: multipart/form-data` (or `application/json` if no file attached)

**Request Schema:**
| Field | Type | Required | Description |
|---|---|:---:|---|
| `fieldName` | String | Yes | `"FULL_NAME"`, `"DATE_OF_BIRTH"`, or `"GENDER"`. |
| `requestedValue` | String | Yes | New requested value (e.g., `"2004-06-16"` for DOB, `"FEMALE"` for Gender). |
| `reason` | String | Yes | 5 to 500 characters justifying the request. |
| `supportingDocument` | File | Conditional | **Mandatory** when `fieldName === "FULL_NAME"` (e.g. government gazette / Aadhar card PDF). Max 5MB. |

**Sample Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Profile change request submitted",
  "data": {
    "id": "req-uuid-123",
    "fieldName": "FULL_NAME",
    "oldValue": "Rahul Sharma",
    "requestedValue": "Rahul K Sharma",
    "reason": "Updated per official passport gazette notification",
    "supportingDocumentUrl": "/uploads/change-requests/gazette-uuid.pdf",
    "status": "PENDING",
    "createdAt": "2026-11-28T09:30:00.000Z"
  }
}
```

**Common Error Codes:**
- `400 SUPPORTING_DOCUMENT_REQUIRED`: `FULL_NAME` request missing document file.
- `400 NO_CHANGE_REQUESTED`: `requestedValue` identical to current database value.
- `409 DUPLICATE_PENDING_REQUEST`: An active `PENDING` request already exists for this field.

---

#### `PATCH /api/profile-requests/:id/review` (FPC / Admin)
- **Method & Path:** `PATCH /api/profile-requests/:id/review`
- **Auth:** Bearer Token (`FPC`, `ADMIN`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Request Body:**
```json
{
  "status": "APPROVED",
  "reviewRemarks": "Verified against official VTU gazette documentation"
}
```
*(When `status === "REJECTED"`, `reviewRemarks` is mandatory with at least 3 characters).*

---

### Module 4: Education Profile (`/api/education`)

#### `POST /api/education`
- **Method & Path:** `POST /api/education`
- **Auth:** Bearer Token (`STUDENT`, `ADMIN`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Request Schema:**
| Field | Type | Required | Description |
|---|---|:---:|---|
| `institutionName` / `institution_name` | String | Yes | Name of school, college, or university. |
| `boardOrUniversity` / `board_or_university` | String | Yes | e.g. `"CBSE"`, `"ICSE"`, `"State Board"`, `"VTU"`. |
| `degreeOrProgram` / `degree_or_program` | String | Yes | e.g. `"10th"`, `"12th"`, `"B.E."`, `"B.Tech"`, `"Diploma"`. |
| `educationType` / `education_type` | String | Yes | `"CURRENT"`, `"CLASS_12"`, `"CLASS_10"`, `"DIPLOMA"`, `"POST_GRADUATION"`, `"OTHER"`. |
| `studyMode` / `study_mode` | String | Yes | `"Full Time"`, `"Part Time"`, `"Distance"`. |
| `startYear` / `start_year` | Integer | Yes | e.g. `2023`. |
| `endYear` / `end_year` | Integer | Yes | Must be `>= startYear`. |
| `cgpa` | Float | Optional | Range: `0.0` to `10.0`. |
| `percentage` | Float | Optional | Range: `0.0` to `100.0`. |
| `currentSemester` / `current_semester` | String | Optional | e.g. `"5th"`, `"7th"` (typical for `CURRENT` course). |
| `passoutBatch` / `passout_batch` | Integer | Optional | e.g. `2027`. |

> **Security Rule:** Newly created records unconditionally initialize with `verificationStatus: "PENDING"` and `isLocked: false`. Attempting to submit `verificationStatus: "VERIFIED"` as a student returns `403 FORBIDDEN`.

**Sample Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Education profile created",
  "data": {
    "id": "edu-uuid-999",
    "studentId": "44444444-4444-4444-8444-444444444444",
    "institutionName": "CMR Institute of Technology",
    "degreeOrProgram": "B.E.",
    "branch": "Information Science and Engineering",
    "educationType": "CURRENT",
    "startYear": 2023,
    "endYear": 2027,
    "cgpa": 8.83,
    "percentage": 88.3,
    "verificationStatus": "PENDING",
    "lockStatus": "UNLOCKED",
    "isLocked": false
  }
}
```

---

#### `GET /api/education/student/:studentId/gaps`
- **Method & Path:** `GET /api/education/student/:studentId/gaps`
- **Auth:** Bearer Token (`STUDENT`, `FPC`, `ADMIN`)
- **Description:** System-calculated gaps between academic milestones (e.g., gap year between Class 12 and College).

**Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "studentId": "44444444-4444-4444-8444-444444444444",
    "totalGaps": 1,
    "gaps": [
      {
        "gapYears": "1 Year Gap",
        "gapYearsCount": 1,
        "gapBetween": "12th at National Public School and B.E. at CMRIT",
        "reason": "Calculated by System",
        "verificationStatus": "VERIFIED"
      }
    ]
  }
}
```

---

### Module 5: Semester Results (`/api/semester-results`)

#### `POST /api/semester-results/bulk`
- **Method & Path:** `POST /api/semester-results/bulk`
- **Auth:** Bearer Token (`STUDENT`, `ADMIN`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
- **Description:** Atomically upsert multiple semester marks in a single transaction. Automatically updates parent `Education.cgpa` and `Education.percentage` based on the latest semester.

**Request Schema:**
```json
{
  "educationId": "edu-uuid-999",
  "results": [
    { "semester": 1, "sgpa": 8.55, "cgpa": 8.55, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 2, "sgpa": 8.80, "cgpa": 8.68, "ongoingBacklogs": 0, "totalBacklogs": 0 },
    { "semester": 3, "sgpa": 9.14, "cgpa": 8.83, "ongoingBacklogs": 0, "totalBacklogs": 0 }
  ]
}
```

**Sample Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Semester results updated successfully",
  "data": [
    { "id": "sem-1", "semesterNumber": 1, "sgpa": 8.55, "cgpa": 8.55, "ongoingBacklogs": 0 },
    { "id": "sem-2", "semesterNumber": 2, "sgpa": 8.80, "cgpa": 8.68, "ongoingBacklogs": 0 },
    { "id": "sem-3", "semesterNumber": 3, "sgpa": 9.14, "cgpa": 8.83, "ongoingBacklogs": 0 }
  ]
}
```

---

### Module 6: Document Management (`/api/documents`)

Stores document metadata in PostgreSQL; binary files reside on disk or object storage.

#### `POST /api/documents`
- **Method & Path:** `POST /api/documents`
- **Auth:** Bearer Token (`STUDENT`, `ADMIN`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Request Schema:**
| Field | Type | Required | Description |
|---|---|:---:|---|
| `education_id` / `educationId` | UUID | Yes | Associated education record UUID. |
| `semester_result_id` / `semesterResultId` | UUID | Optional | Associated semester result UUID. |
| `document_type` / `documentType` | String | Yes | `"CLASS_10_MARKSHEET"`, `"CLASS_12_MARKSHEET"`, `"SEMESTER_MARKSHEET"`, `"DEGREE_CERTIFICATE"`, `"OTHER"`. |
| `file_name` / `fileName` | String | Yes | Original file name (e.g., `"10th_marks.pdf"`). |
| `file_url` / `fileUrl` | String | Yes | Relative path (e.g. `"/uploads/documents/<uuid>.pdf"`) or secure storage URL. |
| `file_size` / `fileSize` | Integer | Yes | File size in bytes (max `5242880`). |
| `mime_type` / `mimeType` | String | Yes | Allowed: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`. |

> **Binary Protection:** Direct base64 strings or binary blobs in `file_url` or payload bodies are strictly rejected with `400 DIRECT_BINARY_STORAGE_PROHIBITED`.

---

### Module 7: Internship & Work Experience (`/api/work-experience`)

Dedicated profile module tracking internships, full-time jobs, and contract roles.

#### Aliased Route Paths
The frontend can call any of these identical aliases:
- `/api/work-experience` *(Primary)*
- `/api/internships`
- `/api/experience`
- `/api/students/me/experience`
- `/api/students/me/work-experience`

---

#### 1. `GET /api/work-experience`
- **Method & Path:** `GET /api/work-experience`
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`
- **Description:** Returns all work experience records for the logged-in student, ordered automatically with current jobs first (`is_current: true`), then newest start date (`start_date: desc`).

**Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Work experience records fetched",
  "data": [
    {
      "id": "exp-uuid-1",
      "student_id": "44444444-4444-4444-8444-444444444444",
      "studentId": "44444444-4444-4444-8444-444444444444",
      "company_name": "Microsoft",
      "companyName": "Microsoft",
      "company_sector": "Cloud Computing",
      "companySector": "Cloud Computing",
      "job_title": "Research Intern",
      "jobTitle": "Research Intern",
      "job_location": "Hyderabad",
      "jobLocation": "Hyderabad",
      "position_type": "Internship",
      "positionType": "Internship",
      "job_function": "AI & Systems",
      "jobFunction": "AI & Systems",
      "tags": ["Python", "PyTorch", "Azure"],
      "start_date": "2025-01-01",
      "startDate": "2025-01-01",
      "end_date": null,
      "endDate": null,
      "is_current": true,
      "isCurrent": true,
      "salary_stipend_range": "1,00,000 / month",
      "salaryStipendRange": "1,00,000 / month",
      "description": "<p>Optimizing distributed LLM training pipelines.</p>",
      "created_at": "2026-11-28T08:00:00.000Z",
      "createdAt": "2026-11-28T08:00:00.000Z"
    },
    {
      "id": "exp-uuid-2",
      "student_id": "44444444-4444-4444-8444-444444444444",
      "studentId": "44444444-4444-4444-8444-444444444444",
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
      "job_function": "Backend Engineering",
      "jobFunction": "Backend Engineering",
      "tags": ["Node.js", "PostgreSQL", "Docker"],
      "start_date": "2024-01-15",
      "startDate": "2024-01-15",
      "end_date": "2024-07-15",
      "endDate": "2024-07-15",
      "is_current": false,
      "isCurrent": false,
      "salary_stipend_range": "75,000 / month",
      "salaryStipendRange": "75,000 / month",
      "description": "<p>Designed high-throughput payment microservices.</p>",
      "created_at": "2024-01-15T10:00:00.000Z",
      "createdAt": "2024-01-15T10:00:00.000Z"
    }
  ]
}
```

---

#### 2. `POST /api/work-experience`
- **Method & Path:** `POST /api/work-experience`
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Form Field Mapping & Validation Rules:**
| Field (snake_case) | Field (camelCase) | Type | Required? | UI Label / Dropdown Options |
|---|---|:---:|:---:|---|
| `company_name` | `companyName` | String | **Yes** | *Search Company Name \** |
| `company_sector` | `companySector` | String | **Yes** | *Select Company Sector \** (e.g. IT, Fintech, Healthcare) |
| `job_title` | `jobTitle` | String | **Yes** | *Enter Job Title \** |
| `job_location` | `jobLocation` | String | **Yes** | *Enter Job Location \** (e.g. Bangalore, Remote, Hybrid) |
| `position_type` | `positionType` | String | **Yes** | *Select Position Type \** (`Internship`, `Full-Time`, `Part-Time`, `Contract`) |
| `job_function` | `jobFunction` | String | **Yes** | *Select Job Function \** (e.g. Engineering, Product, Design) |
| `tags` | `tags` | Array of Strings | No | *Select a tag multi-select* (defaults to `[]` if omitted) |
| `start_date` | `startDate` | Date (`YYYY-MM-DD`) | **Yes** | *Select Start Date \** |
| `end_date` | `endDate` | Date (`YYYY-MM-DD`) | **Conditional** | *Select End Date \**. **Mandatory** when `is_current === false`; must be `>= start_date`. When `is_current === true`, automatically saved as `null`. |
| `is_current` | `isCurrent` | Boolean | No | *"I currently work here"* checkbox (defaults to `false`). |
| `salary_stipend_range`| `salaryStipendRange`| String | **Yes** | *Select Salary/Stipend Range \** (e.g. `"50,000 / month"`, `"12-15 LPA"`). |
| `description` | `description` | String / HTML | No | *Rich Text Description* (responsibilities, projects). |

**Sample Request Body (Completed Internship):**
```json
{
  "company_name": "Razorpay",
  "company_sector": "Fintech",
  "job_title": "Backend Engineering Intern",
  "job_location": "Bangalore",
  "position_type": "Internship",
  "job_function": "Backend Engineering",
  "tags": ["Go", "Kafka", "PostgreSQL"],
  "start_date": "2024-06-01",
  "end_date": "2024-12-31",
  "is_current": false,
  "salary_stipend_range": "65,000 / month",
  "description": "<p>Contributed to core payment gateway settlement services.</p>"
}
```

**Sample Request Body (Current Role):**
```json
{
  "companyName": "Atlassian",
  "companySector": "Enterprise Software",
  "jobTitle": "Product Specialist Intern",
  "jobLocation": "Remote",
  "positionType": "Internship",
  "jobFunction": "Engineering",
  "tags": ["React", "TypeScript"],
  "startDate": "2025-01-10",
  "isCurrent": true,
  "salaryStipendRange": "80,000 / month"
}
```

**Sample Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Work experience record created",
  "data": {
    "id": "exp-uuid-3",
    "student_id": "44444444-4444-4444-8444-444444444444",
    "studentId": "44444444-4444-4444-8444-444444444444",
    "company_name": "Razorpay",
    "companyName": "Razorpay",
    "job_title": "Backend Engineering Intern",
    "jobTitle": "Backend Engineering Intern",
    "start_date": "2024-06-01",
    "startDate": "2024-06-01",
    "end_date": "2024-12-31",
    "endDate": "2024-12-31",
    "is_current": false,
    "isCurrent": false,
    "tags": ["Go", "Kafka", "PostgreSQL"]
  }
}
```

---

#### 3. `GET /api/work-experience/:id`
- **Method & Path:** `GET /api/work-experience/:id`
- **Auth:** Bearer Token (`STUDENT`)
- **Returns:** Single record by UUID. Returns `403 FORBIDDEN` if another student's record is requested; returns `404 EXPERIENCE_NOT_FOUND` if record does not exist.

---

#### 4. `PUT /api/work-experience/:id` and `PATCH /api/work-experience/:id`
- **Method & Path:** `PUT /api/work-experience/:id` (or `PATCH`)
- **Auth:** Bearer Token (`STUDENT`)
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`
- **Partial Update Supported:** You only need to send the fields you are updating.
- **Conditional End Date Handling:**
  - If you change `is_current: false` to `is_current: true`, `end_date` is automatically cleared to `null`.
  - If you toggle `is_current: true` to `is_current: false`, `end_date` must be provided and must be `>= start_date`.

**Sample Update Body (Ending a current job):**
```json
{
  "is_current": false,
  "end_date": "2025-06-30",
  "salary_stipend_range": "90,000 / month"
}
```

---

#### 5. `DELETE /api/work-experience/:id`
- **Method & Path:** `DELETE /api/work-experience/:id`
- **Auth:** Bearer Token (`STUDENT`)
- **Returns:** `200 OK` with `{ "success": true, "message": "Work experience record deleted", "data": { "id": "exp-uuid-3" } }`.

---

### Module 8: Companies & Placement Drives (`/api/companies`, `/api/placements`)

#### `GET /api/companies`
- **Method & Path:** `GET /api/companies`
- **Auth:** Bearer Token (`STUDENT`, `FPC`, `ADMIN`)
- **Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Companies retrieved successfully",
  "data": [
    {
      "id": "comp-1",
      "name": "Google",
      "website": "https://careers.google.com",
      "location": "Bangalore",
      "drives": [
        {
          "id": "drive-1",
          "title": "Software Engineer 2026",
          "packageLPA": 24.5,
          "minCGPA": 8.0,
          "deadline": "2026-12-31T23:59:59.000Z"
        }
      ]
    }
  ]
}
```

---

#### `GET /api/placements/stats`
- **Method & Path:** `GET /api/placements/stats`
- **Auth:** Bearer Token (`STUDENT`, `FPC`, `ADMIN`)
- **Sample Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Placement statistics retrieved successfully",
  "data": {
    "totalStudents": 150,
    "placedStudents": 112,
    "placementPercentage": 74.67,
    "totalCompanies": 28,
    "highestPackage": 32.0,
    "averagePackage": 10.45
  }
}
```

---

### Module 9: File Downloads (`/uploads/*`)

| File Route | Access Level | Description |
|---|---|---|
| `GET /uploads/profile-photos/:filename` | **Public** | Direct image delivery for avatars. Embed directly in `<img src="http://localhost:5001/uploads/profile-photos/..." />`. |
| `GET /uploads/documents/:filename` | **Protected** | Marksheets, transcripts, certificates. Requires `Authorization: Bearer <token>`. Students can only download their own files; FPC can download files belonging to students in their college. |
| `GET /uploads/change-requests/:filename` | **Protected** | Supporting proofs (e.g. Gazette PDFs). Requires `Authorization: Bearer <token>`. Same ownership rules apply. |

> **Frontend Implementation Tip for Protected Files:**
> Because protected files require the `Authorization` header, you cannot simply put the URL in `<a href="...">` or `<iframe src="...">`. Use Axios to fetch as `blob`:
> ```javascript
> const res = await axios.get("http://localhost:5001/uploads/documents/marksheet.pdf", {
>   headers: { Authorization: `Bearer ${token}` },
>   responseType: "blob"
> });
> const blobUrl = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
> window.open(blobUrl);
> ```

---

## 4. Frontend Integration Checklist & Special Implementation Notes

### 4.1 Axios Interceptor Setup
Set up a global Axios instance to automatically attach Bearer tokens and unwrap payloads:

```javascript
import axios from "axios";

export const api = axios.create({
  baseURL: process.env.REACT_APP_API_BASE_URL || "http://localhost:5001/api",
  headers: { "Content-Type": "application/json" }
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response.data, // Unwraps outer Axios response: access { success, data, message }
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("accessToken");
      window.location.href = "/login";
    }
    return Promise.reject(error.response?.data || error.message);
  }
);
```

---

### 4.2 Work Experience UI Logic Checklist
When building the **Add / Edit Experience Modal**:
1. **"I currently work here" Checkbox (`is_current`):**
   - When checked (`is_current: true`): Disable and clear the **End Date** input picker.
   - When unchecked (`is_current: false`): Mark **End Date** as required (`*`) and validate that `endDate >= startDate`.
2. **Tags Multi-Select:**
   - Submit as an array of strings (e.g., `["React", "Node.js"]`). The backend also safely parses comma-delimited strings (`"React, Node.js"`), but arrays are preferred.
3. **Dual Casing:**
   - Both `snake_case` (`company_name`) and `camelCase` (`companyName`) are returned in every response object. Form libraries (React Hook Form, Formik) can bind to either convention.
4. **Ordering:**
   - The backend automatically returns experiences ordered by `is_current: true` first, then by `start_date` descending. No frontend array sorting is required.

---

### 4.3 OTP Verification UI Timer & Resend Cooldown
1. When requesting or resending an OTP, read `resendAvailableAt` from the response.
2. Initialize a 60-second countdown timer. Disable the **Resend OTP** button until the timer reaches `0`.
3. Read `expiresAt` (typically 5 minutes) to display remaining challenge validity.
4. If the user exceeds 5 incorrect attempts, the backend returns `429 OTP_MAX_ATTEMPTS_EXCEEDED`; disable the OTP modal and prompt the user to request a fresh challenge.

---

### 4.4 Profile Change Requests UI Checklist
1. Inspect `allowedChangeRequestFields` from `GET /api/students/me`.
   - If the array contains `FULL_NAME`, allow name change requests, but make the **Supporting Document** file upload input **mandatory**.
   - If `allowedChangeRequestFields` is empty `[]`, it means the student's identity is verified and locked (`isLocked: true`). Show an info badge: *"Identity is verified and locked. Contact administrator to request modifications."*
2. Check for active requests via `GET /api/profile-requests/me`. If a `PENDING` request already exists for a field, display the pending status and disable submitting a second request for that same field.
