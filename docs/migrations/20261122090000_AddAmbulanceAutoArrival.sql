-- Migration 20261122090000_AddAmbulanceAutoArrival  -- FOR REVIEW. Do not run against production until approved.
--
-- Hand-derived from the migration's Up() so it can be read without the .NET tooling. The authoritative script is the one EF generates:
--   dotnet ef migrations script 20261115090000_AddAmbulanceManagementAndTracking 20261122090000_AddAmbulanceAutoArrival \
--     --project backend/HospitalManagement.Api --startup-project backend/HospitalManagement.Api -o ambulance-auto-arrival.sql
-- (Use --idempotent to produce a script that is safe to re-run.) Compare the two before applying anything.
--
-- ADDITIVE ONLY: nine NULLABLE columns, no default, no data rewrite, nothing dropped. Existing rows keep NULL in every new column.

START TRANSACTION;

ALTER TABLE "AmbulanceAssignments" ADD "ArrivalMethod" character varying(10) NULL;
ALTER TABLE "AmbulanceAssignments" ADD "ArrivedAccuracyMeters" double precision NULL;
ALTER TABLE "AmbulanceAssignments" ADD "ArrivedLatitude" double precision NULL;
ALTER TABLE "AmbulanceAssignments" ADD "ArrivedLongitude" double precision NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HospitalArrivalMethod" character varying(10) NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HospitalArrivedAccuracyMeters" double precision NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HospitalArrivedAt" timestamp with time zone NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HospitalArrivedLatitude" double precision NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HospitalArrivedLongitude" double precision NULL;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261122090000_AddAmbulanceAutoArrival', '8.0.10');

COMMIT;

-- ROLLBACK (only if ever needed; it discards the recorded arrival times and coordinates):
-- START TRANSACTION;
-- ALTER TABLE "AmbulanceAssignments" DROP COLUMN "ArrivalMethod", DROP COLUMN "ArrivedAccuracyMeters", DROP COLUMN "ArrivedLatitude",
--   DROP COLUMN "ArrivedLongitude", DROP COLUMN "HospitalArrivalMethod", DROP COLUMN "HospitalArrivedAccuracyMeters",
--   DROP COLUMN "HospitalArrivedAt", DROP COLUMN "HospitalArrivedLatitude", DROP COLUMN "HospitalArrivedLongitude";
-- DELETE FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261122090000_AddAmbulanceAutoArrival';
-- COMMIT;
