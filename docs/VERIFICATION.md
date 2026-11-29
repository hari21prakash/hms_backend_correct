# Verification guide (PowerShell, Windows)

Run from the project root, e.g. `C:\...\hospital-management-system`.

## 1. Backend build and tests (in-memory + skipped PostgreSQL tests)

```powershell
cd backend
dotnet restore
dotnet build .\HospitalManagement.Api\HospitalManagement.Api.csproj
dotnet test .\HospitalManagement.Tests\HospitalManagement.Tests.csproj
```

`[PostgresFact]` tests are reported as **Skipped** (not passed) while `HMS_TEST_POSTGRES` is unset.

## 2. Run the PostgreSQL-dependent tests

They need an **admin** connection (a role that may `CREATE DATABASE`). Each test creates its own throw-away database
(`hms_test_xxxxxxxxxxxx`) and drops it afterwards, so this is safe next to your real `hms_db`.
Use a PostgreSQL server you control (local install or Docker); do not point it at production.

```powershell
# Option A: your local PostgreSQL
$env:HMS_TEST_POSTGRES = "Host=localhost;Port=5432;Username=postgres;Password=YOUR_PASSWORD"

# Option B: throw-away Docker container
docker run --name hms-test-pg -e POSTGRES_PASSWORD=postgres -p 55432:5432 -d postgres:16
$env:HMS_TEST_POSTGRES = "Host=localhost;Port=55432;Username=postgres;Password=postgres"

dotnet test .\HospitalManagement.Tests\HospitalManagement.Tests.csproj --logger "console;verbosity=normal"
Remove-Item Env:\HMS_TEST_POSTGRES          # back to in-memory mode
# docker rm -f hms-test-pg                  # Option B clean-up
```

Expected: the 23 previously skipped tests now execute (skipped count drops to 0).
The env var only lasts for that PowerShell window.

## 3. Back up, then migrate your real database

```powershell
# 1. Backup (custom format, restorable with pg_restore). Adjust the path to your PostgreSQL bin folder.
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
& "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -h localhost -U postgres -d hms_db -F c -f "hms_db-$stamp.backup"

# 2. Preview the SQL the migration will run (optional but recommended)
cd backend\HospitalManagement.Api
dotnet ef migrations list
dotnet ef migrations script 20261112120000_EmergencyPatientRegistration 20261115090000_AddAmbulanceManagementAndTracking -o ..\ambulance-migration.sql

# 3. Apply
dotnet ef database update

# 4. Restart the API: RbacSeeder adds the new ambulance permissions and the two ambulance roles
#    (existing role grants are not reset).

# Roll back the migration only (keeps all other data)
dotnet ef database update 20261112120000_EmergencyPatientRegistration
# Full restore from backup
& "C:\Program Files\PostgreSQL\16\bin\pg_restore.exe" -h localhost -U postgres -d hms_db --clean --if-exists "hms_db-<stamp>.backup"
```

The ambulance migration only **creates** new tables, indexes and one sequence; it does not alter or delete rows in
existing tables.

## 4. Frontend

```powershell
cd frontend
npm install
npm run typecheck
npm test
npm run build
```
