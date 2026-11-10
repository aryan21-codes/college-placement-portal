# College Placement Portal — API Contract

**Backend:** Node.js, Express, PostgreSQL, Prisma  
**Base URL:** `http://localhost:5001/api`

## 1. Health Check

### GET `/health`

Checks whether the backend is running.

Example response:

```json
{
  "status": "OK",
  "message": "Placement Portal Backend is running"
}
```

## 2. Students

### GET `/students`

Returns all students, including their email.

### GET `/students/:id`

Returns one student by ID.

### POST `/students`

Creates a student.

Request body:

```json
{
  "email": "student@example.com",
  "password": "demo123",
  "usn": "1CM24CS099",
  "name": "Demo Student",
  "branch": "CSE",
  "batch": 2028,
  "cgpa": 8.0
}
```

### PUT `/students/:id`

Updates student information.

Example request body:

```json
{
  "name": "Updated Student",
  "cgpa": 8.5
}
```

### DELETE `/students/:id`

Deletes a student by ID.

## 3. Companies

### GET `/companies`

Returns companies along with their placement drives.

### GET `/companies/:id`

Returns one company and its placement drives.

## 4. Placement Statistics

### GET `/placements/stats`

Returns basic placement statistics.

Example response:

```json
{
  "totalStudents": 3,
  "placedStudents": 1,
  "placementPercentage": 33.33,
  "totalCompanies": 2,
  "highestPackage": 25,
  "averagePackage": 25
}
```

Values depend on the database contents.

## 5. Database Test

### GET `/db-test`

Checks the database connection.

## 6. Education Profile (Module 4)

### Base URL: `/api/education`

Supports qualifications such as `CURRENT`, `CLASS_12`, `CLASS_10`, `DIPLOMA`, `POST_GRADUATION`, and `OTHER`.

### POST `/education`
Creates an education profile record.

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
  "verificationStatus": "VERIFIED",
  "lockStatus": "LOCKED",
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
Updates education profile fields (blocked if record is locked).

### DELETE `/education/:id`
Deletes education record (blocked if record is locked).

### PATCH `/education/:id/verify`
Updates verification status (`VERIFIED`, `PENDING`, `REJECTED`).

### PATCH `/education/:id/lock`
Locks or unlocks the record (`LOCKED`, `UNLOCKED`).

---

## 7. Semester Results (Module 5)

### Base URL: `/api/semester-results`

Stores semester-wise performance for degree courses without altering the database schema for new semesters.

### POST `/semester-results`
Creates or upserts a single semester score.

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
Bulk upserts multiple semester results at once.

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
Updates a semester result.

### DELETE `/semester-results/:id`
Deletes a semester result.

---

## 8. Document Management (Module 6)

### Base URL: `/api/documents`

Stores document metadata in PostgreSQL; binary files reside in file storage (no PDFs/images directly inside PostgreSQL).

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

### GET `/documents/:id`
Returns document metadata by ID.

### GET `/documents/education/:educationId`
Returns all documents attached to an education record.

### GET `/documents/semester/:semesterResultId`
Returns all documents attached to a semester result.

### PUT `/documents/:id`
Updates document metadata.

### DELETE `/documents/:id`
Deletes document metadata.

---

## Notes

- Replace `:id` with the actual student or company ID.
- The backend currently runs locally on port `5001`.
- Each developer needs their own local PostgreSQL database unless a shared backend is deployed.
- Demo credentials and data are for development only.
- Authentication and role-based authorization are not implemented yet.