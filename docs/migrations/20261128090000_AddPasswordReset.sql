-- Migration 20261128090000_AddPasswordReset  -- FOR REVIEW. Do not run against production until approved.
-- Apply AFTER 20261123090000_AddAmbulanceTripConfirmation (and the earlier ambulance migrations).
--
-- Hand-derived from the migration's Up(). The authoritative script is the one EF generates:
--   dotnet ef migrations script 20261123090000_AddAmbulanceTripConfirmation 20261128090000_AddPasswordReset \
--     --project backend/HospitalManagement.Api --startup-project backend/HospitalManagement.Api -o password-reset.sql
--
-- ADDITIVE ONLY: two NULLABLE columns and one index on "Users". Existing rows keep NULL in both columns; no data is rewritten or dropped.
-- The unique index covers only rows that have a token (a filtered/partial index), so the many rows with NULL never collide.

START TRANSACTION;

ALTER TABLE "Users" ADD "PasswordResetExpiresAt" timestamp with time zone NULL;
ALTER TABLE "Users" ADD "PasswordResetTokenHash" character varying(64) NULL;

CREATE UNIQUE INDEX "IX_Users_PasswordResetTokenHash" ON "Users" ("PasswordResetTokenHash") WHERE "PasswordResetTokenHash" IS NOT NULL;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261128090000_AddPasswordReset', '8.0.10');

COMMIT;

-- ROLLBACK (only if ever needed; it discards any pending reset links, which only means those links stop working):
-- START TRANSACTION;
-- DROP INDEX "IX_Users_PasswordResetTokenHash";
-- ALTER TABLE "Users" DROP COLUMN "PasswordResetExpiresAt", DROP COLUMN "PasswordResetTokenHash";
-- DELETE FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddPasswordReset';
-- COMMIT;
