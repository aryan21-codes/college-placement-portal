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

## Notes

- Replace `:id` with the actual student or company ID.
- The backend currently runs locally on port `5001`.
- Each developer needs their own local PostgreSQL database unless a shared backend is deployed.
- Demo credentials and data are for development only.
- Authentication and role-based authorization are not implemented yet.