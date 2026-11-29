# Deployment and local setup

This project is a full-stack ASP.NET Core API and React/Vite frontend. The backend and frontend are intentionally separated, and the API must be running before the app loads data.

## 1. Prerequisites

- .NET 8 SDK
- Node.js 20+
- PostgreSQL 14+
- Git
- Optional: `dotnet-ef` for migrations

## 2. Configure the backend

Use user-secrets for local development:

```powershell
cd backend\HospitalManagement.Api

dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=hms_db;Username=postgres;Password=YOUR_PASSWORD"
dotnet user-secrets set "Jwt:Key" "GENERATE_A_RANDOM_SECRET_OF_AT_LEAST_32_BYTES"
dotnet user-secrets set "Jwt:Issuer" "HospitalManagement.Api"
dotnet user-secrets set "Jwt:Audience" "HospitalManagement.Client"
```

The API validates the JWT config at startup and will refuse to run if the key is too short or the issuer/audience values are empty.

### Optional bootstrap administrator

A first-run Super Admin can be created automatically by setting these values before startup:

```powershell
dotnet user-secrets set "BootstrapAdmin:Email" "admin@hms.local"
dotnet user-secrets set "BootstrapAdmin:Password" "A_Very_Strong_Password_123"
dotnet user-secrets set "BootstrapAdmin:FirstName" "System"
dotnet user-secrets set "BootstrapAdmin:LastName" "Administrator"
```

The password must be at least 16 characters and the role is assigned as `Super Admin` when the database is seeded.

## 3. Create the database

```powershell
psql -U postgres -h localhost -c "CREATE DATABASE hms_db;"
```

Then apply migrations:

```powershell
cd backend\HospitalManagement.Api
dotnet ef database update
```

## 4. Run the backend

```powershell
cd backend\HospitalManagement.Api
dotnet run --urls "http://localhost:5080"
```

Swagger is available at:

- http://localhost:5080/swagger

## 5. Configure the frontend

Copy the example env file and adjust the API URL if needed:

```powershell
cd frontend
copy .env.example .env.local
```

The default value is:

```env
VITE_API_URL=http://localhost:5080/api
VITE_APP_NAME=Hospital Management System
```

## 6. Run the frontend

```powershell
cd frontend
npm install
npm run dev
```

The app usually runs at:

- http://localhost:5173

## 7. Troubleshooting

### Refresh loops or automatic login redirect

- Verify the API is reachable at http://localhost:5080/api/health
- Confirm the browser has a valid session token from the login flow
- Check the browser console for 401/403 responses from `/api/auth/*`
- Ensure the access token is not expired or rejected by the API

### The app shows “Something went wrong”

This usually means a request failed somewhere in the protected API flow. The app surfaces the server message, but the underlying cause is usually one of the following:

- missing/expired access token
- invalid refresh cookie
- permission mismatch for the current role
- database connection issue
- API startup config missing or invalid

### Bootstrap admin not created

If the first-run admin is not created, check all of the following:

- `BootstrapAdmin:Email` is set
- `BootstrapAdmin:Password` is at least 16 characters
- the API process started after the configuration was set
- the database is reachable and the seed step runs during startup

## 8. Production notes

- Store secrets in environment variables or a secret manager, never in source control.
- Keep CORS origins limited to the real frontend domain.
- Use HTTPS only in production.
- Keep the JWT signing key long, random and stable across deployments.
