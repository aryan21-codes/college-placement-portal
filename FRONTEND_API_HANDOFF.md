# Frontend API Handoff: Student Profile — Technical Skills, Languages & Subjects

**Base URL:** `http://localhost:5001/api`  
**Required Header on All Endpoints:**
```http
Authorization: Bearer <accessToken>
Content-Type: application/json
```
*(Access restricted to authenticated users with role `STUDENT`. `studentId` is derived strictly from the JWT session—do **not** send `studentId` in the request body.)*

---

## Quick Reference — All 12 Endpoints

| Section | Method | Endpoint | Purpose |
|---|---|---|---|
| **Technical Skills** | `GET` | `/api/students/me/skills` | List student's saved skills |
| | `POST` | `/api/students/me/skills` | Add a new skill |
| | `PATCH` | `/api/students/me/skills/:id` | Edit an existing skill |
| | `DELETE` | `/api/students/me/skills/:id` | Delete a skill |
| **Languages** | `GET` | `/api/students/me/languages` | List student's saved languages |
| | `POST` | `/api/students/me/languages` | Add a new language |
| | `PATCH` | `/api/students/me/languages/:id` | Edit an existing language |
| | `DELETE` | `/api/students/me/languages/:id` | Delete a language |
| **Subjects** | `GET` | `/api/students/me/subjects` | List student's saved subjects |
| | `POST` | `/api/students/me/subjects` | Add a new subject |
| | `PATCH` | `/api/students/me/subjects/:id` | Edit an existing subject |
| | `DELETE` | `/api/students/me/subjects/:id` | Delete a subject |

---

## 1. Technical Skills

### Fields & Types
| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `string` (UUID) | Server-generated | Returned on create/get/update |
| `studentId` | `string` (UUID) | Server-derived | Never send in request body |
| `skillName` | `string` | Required on `POST`, optional on `PATCH`; `1..100` chars trimmed | Original capitalization preserved; case-insensitive unique per student |
| `proficiency` | `string` | Required on `POST`, optional on `PATCH`; `1..50` chars trimmed | Accepts any non-empty dropdown label from the UI |
| `createdAt` | `string` (ISO 8601) | Server-generated | Read-only |
| `updatedAt` | `string` (ISO 8601) | Server-generated | Read-only |

### Examples
- **`GET /api/students/me/skills`** -> `200 OK`
  ```json
  {
    "success": true,
    "message": "Skills fetched successfully",
    "data": [
      {
        "id": "7d1a6f3d-98bc-4f22-a110-1b2c3d4e5f6a",
        "studentId": "44444444-4444-4444-8444-444444444444",
        "skillName": "Node.js",
        "proficiency": "Intermediate",
        "createdAt": "2026-11-28T03:30:00.000Z",
        "updatedAt": "2026-11-28T03:30:00.000Z"
      }
    ]
  }
  ```
- **`POST /api/students/me/skills`**
  - Request: `{ "skillName": "Node.js", "proficiency": "Intermediate" }`
  - Response (`201 Created`): `{ "success": true, "message": "Skill added successfully", "data": { ... } }`
- **`PATCH /api/students/me/skills/:id`**
  - Request (at least one field required): `{ "proficiency": "Advanced" }`
  - Response (`200 OK`): `{ "success": true, "message": "Skill updated successfully", "data": { ... } }`
- **`DELETE /api/students/me/skills/:id`**
  - Response (`200 OK`): `{ "success": true, "message": "Skill deleted successfully", "data": { "id": "7d1a6f3d-98bc-4f22-a110-1b2c3d4e5f6a" } }`

---

## 2. Languages

### Fields & Types
| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `string` (UUID) | Server-generated | Returned on create/get/update |
| `studentId` | `string` (UUID) | Server-derived | Never send in request body |
| `languageName` | `string` | Required on `POST`, optional on `PATCH`; `1..80` chars trimmed | Original capitalization preserved; case-insensitive unique per student |
| `proficiency` | `string` | Required on `POST`, optional on `PATCH`; `1..50` chars trimmed | Accepts any non-empty dropdown label from the UI |
| `createdAt` | `string` (ISO 8601) | Server-generated | Read-only |
| `updatedAt` | `string` (ISO 8601) | Server-generated | Read-only |

### Examples
- **`POST /api/students/me/languages`**
  - Request: `{ "languageName": "English", "proficiency": "Fluent" }`
  - Response (`201 Created`): `{ "success": true, "message": "Language added successfully", "data": { "id": "...", "studentId": "...", "languageName": "English", "proficiency": "Fluent", "createdAt": "...", "updatedAt": "..." } }`
- **`GET /api/students/me/languages`** -> `200 OK` (`"Languages fetched successfully"`, array in `data`)
- **`PATCH /api/students/me/languages/:id`** -> `200 OK` (`{ "proficiency": "Native" }`)
- **`DELETE /api/students/me/languages/:id`** -> `200 OK` (`{ "id": "..." }`)

---

## 3. Subjects

> **Important:** Subjects take **only** `subjectName`. Do not send `associatedWith`, semester, or course fields; unknown fields are rejected with `400 VALIDATION_ERROR`.

### Fields & Types
| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `string` (UUID) | Server-generated | Returned on create/get/update |
| `studentId` | `string` (UUID) | Server-derived | Never send in request body |
| `subjectName` | `string` | Required on both `POST` and `PATCH`; `1..150` chars trimmed | Original capitalization preserved; case-insensitive unique per student |
| `createdAt` | `string` (ISO 8601) | Server-generated | Read-only |
| `updatedAt` | `string` (ISO 8601) | Server-generated | Read-only |

### Examples
- **`POST /api/students/me/subjects`**
  - Request: `{ "subjectName": "Database Management Systems" }`
  - Response (`201 Created`): `{ "success": true, "message": "Subject added successfully", "data": { "id": "...", "studentId": "...", "subjectName": "Database Management Systems", "createdAt": "...", "updatedAt": "..." } }`
- **`GET /api/students/me/subjects`** -> `200 OK` (`"Subjects fetched successfully"`, array in `data`)
- **`PATCH /api/students/me/subjects/:id`** -> `200 OK` (`{ "subjectName": "Operating Systems" }`)
- **`DELETE /api/students/me/subjects/:id`** -> `200 OK` (`{ "id": "..." }`)

---

## 4. Standard Error Responses

```json
{
  "success": false,
  "message": "Skill already exists for this student",
  "errors": [],
  "error": {
    "code": "DUPLICATE_SKILL",
    "message": "Skill already exists for this student"
  }
}
```

| HTTP Status | Error Code | Trigger |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Missing/empty string, non-string type, excessive length, invalid `:id` UUID, empty `PATCH`, or disallowed fields (`studentId`, `associatedWith`) |
| `401` | `MISSING_TOKEN` / `UNAUTHORIZED` | Missing or invalid Bearer JWT |
| `403` | `INSUFFICIENT_ROLE` | Caller is not a `STUDENT` (e.g. `FPC`, `ADMIN`) |
| `404` | `SKILL_NOT_FOUND` / `LANGUAGE_NOT_FOUND` / `SUBJECT_NOT_FOUND` | Record does not exist or belongs to another student |
| `409` | `DUPLICATE_SKILL` / `DUPLICATE_LANGUAGE` / `DUPLICATE_SUBJECT` | Duplicate entry for the same student (case-insensitive) |
