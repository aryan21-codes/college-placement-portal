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

Create `backend/prisma/.env` and add:

```env
DATABASE_URL="postgresql://YOUR_POSTGRES_USERNAME@localhost:5432/placement_portal"
```

Replace `YOUR_POSTGRES_USERNAME` with your PostgreSQL username.

### 6. Run database migrations

```bash
npx prisma migrate dev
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

## API Documentation

Refer to [`API_CONTRACT.md`](./API_CONTRACT.md) for available endpoints and request examples.

## Important

- Each developer must configure their own PostgreSQL database.
- Do not commit `.env` files, credentials, or real student data.
- Demo data is for development only.
- Authentication and authorization are not implemented yet.