-- Migration 20261123090000_AddAmbulanceTripConfirmation  -- FOR REVIEW. Do not run against production until approved.
-- Apply AFTER 20261122090000_AddAmbulanceAutoArrival.
--
-- Hand-derived from the migration's Up(). The authoritative script is the one EF generates:
--   dotnet ef migrations script 20261122090000_AddAmbulanceAutoArrival 20261123090000_AddAmbulanceTripConfirmation \
--     --project backend/HospitalManagement.Api --startup-project backend/HospitalManagement.Api -o ambulance-trip-confirmation.sql
--
-- ADDITIVE ONLY: six NULLABLE columns, no default, no data rewrite, nothing dropped. Existing rows keep NULL in every new column.
-- (The user-id columns deliberately have no foreign key: the name is stored as it was at the time, like an audit entry, and the
--  status history keeps its own foreign-keyed record of the same user.)

START TRANSACTION;

ALTER TABLE "AmbulanceAssignments" ADD "HandoverConfirmedByName" character varying(150) NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HandoverConfirmedByUserId" uuid NULL;
ALTER TABLE "AmbulanceAssignments" ADD "HandoverConfirmedSource" character varying(12) NULL;
ALTER TABLE "AmbulanceAssignments" ADD "PickupConfirmedByName" character varying(150) NULL;
ALTER TABLE "AmbulanceAssignments" ADD "PickupConfirmedByUserId" uuid NULL;
ALTER TABLE "AmbulanceAssignments" ADD "PickupConfirmedSource" character varying(12) NULL;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261123090000_AddAmbulanceTripConfirmation', '8.0.10');

COMMIT;

-- ROLLBACK (only if ever needed; it discards the recorded confirmers):
-- START TRANSACTION;
-- ALTER TABLE "AmbulanceAssignments" DROP COLUMN "HandoverConfirmedByName", DROP COLUMN "HandoverConfirmedByUserId", DROP COLUMN "HandoverConfirmedSource",
--   DROP COLUMN "PickupConfirmedByName", DROP COLUMN "PickupConfirmedByUserId", DROP COLUMN "PickupConfirmedSource";
-- DELETE FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123090000_AddAmbulanceTripConfirmation';
-- COMMIT;
