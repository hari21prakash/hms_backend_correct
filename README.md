# Hospital Management System (HMS)

A full-stack hospital management application built as a portfolio project.

> **Current status: Phase 16 — documentation and production readiness.**
> The core hospital modules, dashboards, reports, RBAC flows, and automated test coverage are in place.
> This final pass focuses on deployment documentation, environment configuration, bootstrap admin setup,
> and operational troubleshooting guidance.
> Nothing in this repository is claimed as working until it has been built and run (see *Verification log* below).

## Tech stack

| Layer    | Technology |
|----------|------------|
| Frontend | React 18, TypeScript, Vite, React Router, Axios, Material UI, Lucide |
| Backend  | ASP.NET Core Web API (.NET 8), Entity Framework Core 8, Npgsql |
| Database | PostgreSQL |

Planned for later phases: JWT auth + RBAC, React Hook Form + Zod, Recharts, FluentValidation, PDF generation, xUnit tests.

## Architecture

```
React (Vite)  ->  REST API  ->  Controllers  ->  Services  ->  EF Core (AppDbContext)  ->  PostgreSQL
```

* Controllers stay thin; business logic lives in `Services/` behind interfaces in `Interfaces/`.
* Every response uses one envelope: `{ success, message, data?, errors[], traceId? }`.
* `ExceptionHandlingMiddleware` maps `AppException` subclasses to HTTP errors and hides internal details from clients.

## Folder structure

```
hospital-management-system/
├── backend/
│   └── HospitalManagement.Api/      # Web API project (Controllers, Services, Data, DTOs, ...)
│       (HospitalManagement.Tests/ is added in Phase 15 as a separate project)
└── frontend/
    └── src/ (components, pages, layouts, routes, services, hooks, contexts, types, utils, validation, constants, theme)
```

## Prerequisites (Windows)

* .NET 8 SDK
* Node.js 20+ (LTS) and npm
* PostgreSQL 14+ (with `psql` on PATH, or use pgAdmin)
* Git
* EF Core CLI: `dotnet tool install --global dotnet-ef --version 8.0.10`

## Configuration

### Backend (no secrets in source control)

Use user-secrets in development:

```powershell
cd backend\HospitalManagement.Api
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=hms_db;Username=postgres;Password=YOUR_PASSWORD"
dotnet user-secrets set "Jwt:Key" "GENERATE_A_RANDOM_SECRET_OF_AT_LEAST_32_BYTES"
```

`Jwt:Issuer` and `Jwt:Audience` have development defaults in `appsettings.json`; production should set them explicitly.
The API rejects JWT keys shorter than 32 bytes. Never use the example value as a real secret.

The first-run Super Admin is optional. For local development, the API includes a default bootstrap admin:

- Email: `admin@hms.local`
- Password: `AdminPassword123!`

If you prefer to override it, set `BootstrapAdmin:Email` and `BootstrapAdmin:Password` in user-secrets or environment
variables; the password must be at least 16 characters. The seed roles and permission catalog are created automatically,
and permission changes are reflected in newly issued or refreshed access tokens.

In production use environment variables (`ConnectionStrings__DefaultConnection`, `Cors__AllowedOrigins__0`, ...).
See `backend/HospitalManagement.Api/.env.example` for the full key list.

### Frontend

```powershell
cd frontend
copy .env.example .env.local
```

`VITE_API_URL` must point to the API base, e.g. `http://localhost:5080/api`.

## Running locally

```powershell
# 1. Database (once)
psql -U postgres -h localhost -c "CREATE DATABASE hms_db;"

# 2. Backend  -> http://localhost:5080  (Swagger at /swagger)
cd backend\HospitalManagement.Api
dotnet ef database update
dotnet run

# 3. Frontend -> http://localhost:5173  (new terminal)
cd frontend
npm install
npm run dev
```

## Migrations

```powershell
cd backend\HospitalManagement.Api
dotnet ef migrations add <Name> --output-dir Migrations
dotnet ef database update
dotnet ef migrations remove        # undo the last, un-applied migration
```

## API

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/health` | API + database status. `200` when healthy, `503` when the database is unreachable. |
| GET | `/api/diagnostics/not-found` | Development only. Verifies the 404 error envelope. |
| GET | `/api/diagnostics/unhandled` | Development only. Verifies that 500 errors hide internals. |
| POST | `/api/auth/register` | Create a patient account and issue access/refresh tokens. |
| POST | `/api/auth/login` | Verify credentials and issue access/refresh tokens. |
| POST | `/api/auth/refresh` | Rotate the HttpOnly refresh cookie and issue a new access token. |
| POST | `/api/auth/logout` | Revoke the refresh token and clear its cookie. |
| GET | `/api/auth/me` | Return the authenticated user. Requires a bearer access token. |
| GET | `/api/roles` | List roles and assigned permission codes. Requires `roles.read`. |
| GET | `/api/roles/permissions` | List the permission catalog. Requires `roles.read`. |
| PUT | `/api/roles/{id}/permissions` | Replace a role's permission assignments. Requires `roles.manage`. |
| GET | `/api/patients?search=&page=1&pageSize=10` | Search and page through registered patients. |
| GET | `/api/patients/{id}` | Get a patient by ID. |
| POST | `/api/patients` | Register a patient; the patient number is allocated from a PostgreSQL sequence. |

## Database

38 tables, PostgreSQL, EF Core code-first. See [DATABASE.md](DATABASE.md) for the entity map, constraints and design decisions.

## Ambulance management and live tracking

Public emergency booking (`/ambulance/request`), hospital and external-provider fleets, a dispatch desk, a driver mobile website and live
browser-GPS tracking over SignalR. Setup, API, roles, migration and rollback commands, configuration and security notes:
**[docs/AMBULANCE.md](docs/AMBULANCE.md)**. Apply migration `AddAmbulanceManagementAndTracking` (`dotnet ef database update`) and restart the API.

## Roadmap

Phases 2-17: entities, auth/RBAC, patients and staff, appointments, consultations, prescriptions and pharmacy,
laboratory, admissions and beds, nursing, billing, notifications and audit, reports, dashboards, tests, docs, production prep.

For local deployment and environment setup, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Verification log

Updated only with results that were actually run on a real machine.

| Phase | Backend build | Migration | Frontend build | Runtime check |
|-------|---------------|-----------|----------------|---------------|
| 1 | `dotnet restore` and `dotnet build` passed | InitialCreate applied | `npm install` and `npm run build` passed | `/api/health`: Healthy; PostgreSQL connected |
| 2 | `dotnet build` passed | InitialCreate and Phase2_DomainModel applied; 0 pending | n/a (database phase) | `/api/health`: Healthy; PostgreSQL connected |
| 3 | `dotnet build` passed | No schema change required | `npm run build` passed | Register, `/me`, refresh rotation, login/logout, revoked token and anonymous 401 checks passed |
| 4 | `dotnet build` passed | No schema change required | `npm run build` passed | Seeded 9 roles/33 permissions; Super Admin management allowed; Patient and anonymous access denied as expected |
