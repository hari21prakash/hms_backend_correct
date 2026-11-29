CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001153728_InitialCreate') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261001153728_InitialCreate', '8.0.10');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE admission_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE appointment_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE invoice_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE lab_order_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE patient_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE payment_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE SEQUENCE prescription_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Departments" (
        "Id" uuid NOT NULL,
        "Name" character varying(100) NOT NULL,
        "Code" character varying(20) NOT NULL,
        "Description" character varying(500),
        "IsActive" boolean NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Departments" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "LabTests" (
        "Id" uuid NOT NULL,
        "Code" character varying(30) NOT NULL,
        "Name" character varying(150) NOT NULL,
        "Category" character varying(100) NOT NULL,
        "Description" character varying(1000),
        "Price" numeric(12,2) NOT NULL,
        "NormalRange" character varying(200),
        "Unit" character varying(50),
        "IsActive" boolean NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_LabTests" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_LabTests_Price" CHECK ("Price" >= 0)
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Medicines" (
        "Id" uuid NOT NULL,
        "Name" character varying(150) NOT NULL,
        "GenericName" character varying(150),
        "Category" character varying(100) NOT NULL,
        "Manufacturer" character varying(150),
        "Strength" character varying(50) NOT NULL,
        "Form" character varying(30) NOT NULL,
        "ReorderLevel" integer NOT NULL,
        "Status" character varying(30) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Medicines" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Medicines_ReorderLevel" CHECK ("ReorderLevel" >= 0)
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Permissions" (
        "Id" uuid NOT NULL,
        "Code" character varying(100) NOT NULL,
        "Module" character varying(50) NOT NULL,
        "Description" character varying(250) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Permissions" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Roles" (
        "Id" uuid NOT NULL,
        "Name" character varying(50) NOT NULL,
        "Description" character varying(250) NOT NULL,
        "IsSystemRole" boolean NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Roles" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Suppliers" (
        "Id" uuid NOT NULL,
        "Name" character varying(150) NOT NULL,
        "ContactPerson" character varying(100),
        "Phone" character varying(30),
        "Email" character varying(256),
        "Address" character varying(500),
        "IsActive" boolean NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Suppliers" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Wards" (
        "Id" uuid NOT NULL,
        "Name" character varying(100) NOT NULL,
        "Code" character varying(20) NOT NULL,
        "Type" character varying(30) NOT NULL,
        "Description" character varying(500),
        "IsActive" boolean NOT NULL,
        "DepartmentId" uuid,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Wards" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Wards_Departments_DepartmentId" FOREIGN KEY ("DepartmentId") REFERENCES "Departments" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "RolePermissions" (
        "RoleId" uuid NOT NULL,
        "PermissionId" uuid NOT NULL,
        CONSTRAINT "PK_RolePermissions" PRIMARY KEY ("RoleId", "PermissionId"),
        CONSTRAINT "FK_RolePermissions_Permissions_PermissionId" FOREIGN KEY ("PermissionId") REFERENCES "Permissions" ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_RolePermissions_Roles_RoleId" FOREIGN KEY ("RoleId") REFERENCES "Roles" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Users" (
        "Id" uuid NOT NULL,
        "Email" character varying(256) NOT NULL,
        "PasswordHash" character varying(200) NOT NULL,
        "FirstName" character varying(100) NOT NULL,
        "LastName" character varying(100) NOT NULL,
        "PhoneNumber" character varying(30),
        "RoleId" uuid NOT NULL,
        "IsActive" boolean NOT NULL,
        "LastLoginAt" timestamp with time zone,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Users" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Users_EmailLowercase" CHECK ("Email" = lower("Email")),
        CONSTRAINT "FK_Users_Roles_RoleId" FOREIGN KEY ("RoleId") REFERENCES "Roles" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "MedicineBatches" (
        "Id" uuid NOT NULL,
        "MedicineId" uuid NOT NULL,
        "SupplierId" uuid,
        "BatchNumber" character varying(50) NOT NULL,
        "ExpiryDate" date NOT NULL,
        "ReceivedDate" date NOT NULL,
        "PurchasePrice" numeric(12,2) NOT NULL,
        "SellingPrice" numeric(12,2) NOT NULL,
        "QuantityReceived" integer NOT NULL,
        "QuantityOnHand" integer NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_MedicineBatches" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_MedicineBatches_Stock" CHECK ("QuantityOnHand" >= 0 AND "QuantityReceived" >= 0 AND "PurchasePrice" >= 0 AND "SellingPrice" >= 0),
        CONSTRAINT "FK_MedicineBatches_Medicines_MedicineId" FOREIGN KEY ("MedicineId") REFERENCES "Medicines" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_MedicineBatches_Suppliers_SupplierId" FOREIGN KEY ("SupplierId") REFERENCES "Suppliers" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Rooms" (
        "Id" uuid NOT NULL,
        "WardId" uuid NOT NULL,
        "RoomNumber" character varying(20) NOT NULL,
        "Floor" integer,
        "DailyRate" numeric(12,2) NOT NULL,
        "IsActive" boolean NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Rooms" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Rooms_DailyRate" CHECK ("DailyRate" >= 0),
        CONSTRAINT "FK_Rooms_Wards_WardId" FOREIGN KEY ("WardId") REFERENCES "Wards" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "AuditLogs" (
        "Id" uuid NOT NULL,
        "Timestamp" timestamp with time zone NOT NULL,
        "UserId" uuid,
        "UserEmail" character varying(256),
        "UserRole" character varying(50),
        "Action" character varying(100) NOT NULL,
        "EntityName" character varying(100) NOT NULL,
        "EntityId" character varying(100),
        "Description" character varying(1000) NOT NULL,
        "IpAddress" character varying(64),
        CONSTRAINT "PK_AuditLogs" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_AuditLogs_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE SET NULL
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Doctors" (
        "Id" uuid NOT NULL,
        "UserId" uuid NOT NULL,
        "EmployeeId" character varying(30) NOT NULL,
        "Specialization" character varying(100) NOT NULL,
        "Qualification" character varying(200) NOT NULL,
        "YearsOfExperience" integer NOT NULL,
        "ConsultationFee" numeric(12,2) NOT NULL,
        "JoiningDate" date NOT NULL,
        "Status" character varying(30) NOT NULL,
        "ProfilePhotoPath" character varying(500),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Doctors" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Doctors_NonNegative" CHECK ("ConsultationFee" >= 0 AND "YearsOfExperience" >= 0),
        CONSTRAINT "FK_Doctors_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Notifications" (
        "Id" uuid NOT NULL,
        "UserId" uuid NOT NULL,
        "Type" character varying(40) NOT NULL,
        "Title" character varying(200) NOT NULL,
        "Message" character varying(1000) NOT NULL,
        "IsRead" boolean NOT NULL,
        "ReadAt" timestamp with time zone,
        "RelatedEntityName" character varying(100),
        "RelatedEntityId" uuid,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Notifications" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Notifications_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Nurses" (
        "Id" uuid NOT NULL,
        "UserId" uuid NOT NULL,
        "EmployeeId" character varying(30) NOT NULL,
        "Qualification" character varying(200) NOT NULL,
        "Shift" character varying(30) NOT NULL,
        "JoiningDate" date NOT NULL,
        "Status" character varying(30) NOT NULL,
        "DepartmentId" uuid,
        "WardId" uuid,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Nurses" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Nurses_Departments_DepartmentId" FOREIGN KEY ("DepartmentId") REFERENCES "Departments" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Nurses_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Nurses_Wards_WardId" FOREIGN KEY ("WardId") REFERENCES "Wards" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Patients" (
        "Id" uuid NOT NULL,
        "PatientNumber" character varying(20) NOT NULL,
        "UserId" uuid,
        "FirstName" character varying(100) NOT NULL,
        "LastName" character varying(100) NOT NULL,
        "DateOfBirth" date NOT NULL,
        "Gender" character varying(30) NOT NULL,
        "BloodGroup" character varying(30) NOT NULL,
        "Phone" character varying(30) NOT NULL,
        "Email" character varying(256),
        "Address" character varying(300) NOT NULL,
        "City" character varying(100) NOT NULL,
        "State" character varying(100) NOT NULL,
        "PostalCode" character varying(20),
        "EmergencyContactName" character varying(150) NOT NULL,
        "EmergencyContactPhone" character varying(30) NOT NULL,
        "InsuranceProvider" character varying(150),
        "InsuranceNumber" character varying(100),
        "RegisteredAt" timestamp with time zone NOT NULL,
        "ProfilePhotoPath" character varying(500),
        "Status" character varying(30) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Patients" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Patients_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "RefreshTokens" (
        "Id" uuid NOT NULL,
        "UserId" uuid NOT NULL,
        "TokenHash" character varying(128) NOT NULL,
        "ExpiresAt" timestamp with time zone NOT NULL,
        "RevokedAt" timestamp with time zone,
        "ReplacedByTokenHash" character varying(128),
        "CreatedByIp" character varying(64),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_RefreshTokens" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_RefreshTokens_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Beds" (
        "Id" uuid NOT NULL,
        "RoomId" uuid NOT NULL,
        "BedNumber" character varying(30) NOT NULL,
        "Status" character varying(30) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Beds" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Beds_Rooms_RoomId" FOREIGN KEY ("RoomId") REFERENCES "Rooms" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "DoctorAvailabilities" (
        "Id" uuid NOT NULL,
        "DoctorId" uuid NOT NULL,
        "DayOfWeek" integer NOT NULL,
        "StartTime" time without time zone NOT NULL,
        "EndTime" time without time zone NOT NULL,
        "SlotDurationMinutes" integer NOT NULL,
        "IsActive" boolean NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_DoctorAvailabilities" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_DoctorAvailabilities_Window" CHECK ("EndTime" > "StartTime" AND "SlotDurationMinutes" > 0),
        CONSTRAINT "FK_DoctorAvailabilities_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "DoctorDepartments" (
        "DoctorId" uuid NOT NULL,
        "DepartmentId" uuid NOT NULL,
        "IsPrimary" boolean NOT NULL,
        CONSTRAINT "PK_DoctorDepartments" PRIMARY KEY ("DoctorId", "DepartmentId"),
        CONSTRAINT "FK_DoctorDepartments_Departments_DepartmentId" FOREIGN KEY ("DepartmentId") REFERENCES "Departments" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_DoctorDepartments_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Admissions" (
        "Id" uuid NOT NULL,
        "AdmissionNumber" character varying(20) NOT NULL,
        "PatientId" uuid NOT NULL,
        "DoctorId" uuid NOT NULL,
        "DepartmentId" uuid NOT NULL,
        "AdmittedAt" timestamp with time zone NOT NULL,
        "Reason" character varying(1000) NOT NULL,
        "Status" character varying(30) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Admissions" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Admissions_Departments_DepartmentId" FOREIGN KEY ("DepartmentId") REFERENCES "Departments" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Admissions_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Admissions_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Appointments" (
        "Id" uuid NOT NULL,
        "AppointmentNumber" character varying(20) NOT NULL,
        "PatientId" uuid NOT NULL,
        "DoctorId" uuid NOT NULL,
        "DepartmentId" uuid NOT NULL,
        "AppointmentDate" date NOT NULL,
        "StartTime" time without time zone NOT NULL,
        "EndTime" time without time zone NOT NULL,
        "Type" character varying(30) NOT NULL,
        "Status" character varying(30) NOT NULL,
        "Reason" character varying(500),
        "Notes" character varying(2000),
        "CheckedInAt" timestamp with time zone,
        "CancelledAt" timestamp with time zone,
        "CancellationReason" character varying(500),
        "CreatedByUserId" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Appointments" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Appointments_TimeRange" CHECK ("EndTime" > "StartTime"),
        CONSTRAINT "FK_Appointments_Departments_DepartmentId" FOREIGN KEY ("DepartmentId") REFERENCES "Departments" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Appointments_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Appointments_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Appointments_Users_CreatedByUserId" FOREIGN KEY ("CreatedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "PatientAllergies" (
        "Id" uuid NOT NULL,
        "PatientId" uuid NOT NULL,
        "Allergen" character varying(150) NOT NULL,
        "Reaction" character varying(300),
        "Severity" character varying(30) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_PatientAllergies" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_PatientAllergies_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "BedAssignments" (
        "Id" uuid NOT NULL,
        "AdmissionId" uuid NOT NULL,
        "BedId" uuid NOT NULL,
        "AssignedAt" timestamp with time zone NOT NULL,
        "ReleasedAt" timestamp with time zone,
        "DailyRateSnapshot" numeric(12,2) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_BedAssignments" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_BedAssignments_Rate" CHECK ("DailyRateSnapshot" >= 0),
        CONSTRAINT "FK_BedAssignments_Admissions_AdmissionId" FOREIGN KEY ("AdmissionId") REFERENCES "Admissions" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_BedAssignments_Beds_BedId" FOREIGN KEY ("BedId") REFERENCES "Beds" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Discharges" (
        "Id" uuid NOT NULL,
        "AdmissionId" uuid NOT NULL,
        "DischargedAt" timestamp with time zone NOT NULL,
        "Type" character varying(30) NOT NULL,
        "Summary" character varying(4000) NOT NULL,
        "ConditionAtDischarge" character varying(1000),
        "FollowUpInstructions" character varying(2000),
        "DischargedByDoctorId" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Discharges" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Discharges_Admissions_AdmissionId" FOREIGN KEY ("AdmissionId") REFERENCES "Admissions" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Discharges_Doctors_DischargedByDoctorId" FOREIGN KEY ("DischargedByDoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "NursingNotes" (
        "Id" uuid NOT NULL,
        "PatientId" uuid NOT NULL,
        "AdmissionId" uuid,
        "NurseUserId" uuid NOT NULL,
        "Note" character varying(4000) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_NursingNotes" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_NursingNotes_Admissions_AdmissionId" FOREIGN KEY ("AdmissionId") REFERENCES "Admissions" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_NursingNotes_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_NursingNotes_Users_NurseUserId" FOREIGN KEY ("NurseUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "VitalSigns" (
        "Id" uuid NOT NULL,
        "PatientId" uuid NOT NULL,
        "AdmissionId" uuid,
        "RecordedByUserId" uuid NOT NULL,
        "RecordedAt" timestamp with time zone NOT NULL,
        "TemperatureCelsius" numeric(4,1),
        "SystolicBp" integer,
        "DiastolicBp" integer,
        "HeartRate" integer,
        "RespiratoryRate" integer,
        "OxygenSaturation" integer,
        "WeightKg" numeric(6,2),
        "HeightCm" numeric(5,1),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_VitalSigns" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_VitalSigns_Admissions_AdmissionId" FOREIGN KEY ("AdmissionId") REFERENCES "Admissions" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_VitalSigns_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_VitalSigns_Users_RecordedByUserId" FOREIGN KEY ("RecordedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Consultations" (
        "Id" uuid NOT NULL,
        "AppointmentId" uuid NOT NULL,
        "ChiefComplaint" character varying(1000),
        "Symptoms" character varying(4000),
        "Examination" character varying(4000),
        "Diagnosis" character varying(2000),
        "TreatmentPlan" character varying(4000),
        "DoctorNotes" character varying(4000),
        "FollowUpDate" date,
        "StartedAt" timestamp with time zone NOT NULL,
        "CompletedAt" timestamp with time zone,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Consultations" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Consultations_Appointments_AppointmentId" FOREIGN KEY ("AppointmentId") REFERENCES "Appointments" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Invoices" (
        "Id" uuid NOT NULL,
        "InvoiceNumber" character varying(20) NOT NULL,
        "PatientId" uuid NOT NULL,
        "AppointmentId" uuid,
        "AdmissionId" uuid,
        "InvoiceDate" timestamp with time zone NOT NULL,
        "DueDate" date,
        "Status" character varying(30) NOT NULL,
        "SubtotalAmount" numeric(12,2) NOT NULL,
        "DiscountAmount" numeric(12,2) NOT NULL,
        "TaxAmount" numeric(12,2) NOT NULL,
        "TotalAmount" numeric(12,2) NOT NULL,
        "PaidAmount" numeric(12,2) NOT NULL,
        "BalanceAmount" numeric(12,2) NOT NULL,
        "Notes" character varying(1000),
        "CreatedByUserId" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Invoices" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Invoices_Balance" CHECK ("BalanceAmount" = "TotalAmount" - "PaidAmount"),
        CONSTRAINT "CK_Invoices_NonNegative" CHECK ("SubtotalAmount" >= 0 AND "DiscountAmount" >= 0 AND "TaxAmount" >= 0 AND "PaidAmount" >= 0 AND "TotalAmount" >= 0),
        CONSTRAINT "CK_Invoices_Total" CHECK ("TotalAmount" = "SubtotalAmount" - "DiscountAmount" + "TaxAmount"),
        CONSTRAINT "FK_Invoices_Admissions_AdmissionId" FOREIGN KEY ("AdmissionId") REFERENCES "Admissions" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Invoices_Appointments_AppointmentId" FOREIGN KEY ("AppointmentId") REFERENCES "Appointments" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Invoices_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Invoices_Users_CreatedByUserId" FOREIGN KEY ("CreatedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "LabOrders" (
        "Id" uuid NOT NULL,
        "OrderNumber" character varying(20) NOT NULL,
        "PatientId" uuid NOT NULL,
        "DoctorId" uuid NOT NULL,
        "ConsultationId" uuid,
        "LabTestId" uuid NOT NULL,
        "OrderedAt" timestamp with time zone NOT NULL,
        "Priority" character varying(30) NOT NULL,
        "Status" character varying(30) NOT NULL,
        "ClinicalNotes" character varying(1000),
        "SampleCollectedAt" timestamp with time zone,
        "SampleCollectedByUserId" uuid,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_LabOrders" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_LabOrders_Consultations_ConsultationId" FOREIGN KEY ("ConsultationId") REFERENCES "Consultations" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_LabOrders_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_LabOrders_LabTests_LabTestId" FOREIGN KEY ("LabTestId") REFERENCES "LabTests" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_LabOrders_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_LabOrders_Users_SampleCollectedByUserId" FOREIGN KEY ("SampleCollectedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "MedicalRecords" (
        "Id" uuid NOT NULL,
        "PatientId" uuid NOT NULL,
        "DoctorId" uuid NOT NULL,
        "ConsultationId" uuid,
        "VisitDate" timestamp with time zone NOT NULL,
        "Symptoms" character varying(4000),
        "Diagnosis" character varying(2000) NOT NULL,
        "Treatment" character varying(4000),
        "Notes" character varying(4000),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_MedicalRecords" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_MedicalRecords_Consultations_ConsultationId" FOREIGN KEY ("ConsultationId") REFERENCES "Consultations" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_MedicalRecords_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_MedicalRecords_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Prescriptions" (
        "Id" uuid NOT NULL,
        "PrescriptionNumber" character varying(20) NOT NULL,
        "PatientId" uuid NOT NULL,
        "DoctorId" uuid NOT NULL,
        "ConsultationId" uuid,
        "PrescribedAt" timestamp with time zone NOT NULL,
        "Status" character varying(30) NOT NULL,
        "Instructions" character varying(2000),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Prescriptions" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_Prescriptions_Consultations_ConsultationId" FOREIGN KEY ("ConsultationId") REFERENCES "Consultations" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Prescriptions_Doctors_DoctorId" FOREIGN KEY ("DoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Prescriptions_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "Payments" (
        "Id" uuid NOT NULL,
        "PaymentNumber" character varying(20) NOT NULL,
        "InvoiceId" uuid NOT NULL,
        "Amount" numeric(12,2) NOT NULL,
        "Method" character varying(30) NOT NULL,
        "Status" character varying(30) NOT NULL,
        "TransactionReference" character varying(100),
        "PaymentDate" timestamp with time zone NOT NULL,
        "Notes" character varying(500),
        "ReceivedByUserId" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_Payments" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Payments_Amount" CHECK ("Amount" > 0),
        CONSTRAINT "FK_Payments_Invoices_InvoiceId" FOREIGN KEY ("InvoiceId") REFERENCES "Invoices" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Payments_Users_ReceivedByUserId" FOREIGN KEY ("ReceivedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "LabResults" (
        "Id" uuid NOT NULL,
        "LabOrderId" uuid NOT NULL,
        "ResultValue" character varying(500) NOT NULL,
        "Unit" character varying(50),
        "NormalRange" character varying(200),
        "IsAbnormal" boolean NOT NULL,
        "Remarks" character varying(1000),
        "ResultDate" timestamp with time zone NOT NULL,
        "TechnicianUserId" uuid NOT NULL,
        "ReviewedByDoctorId" uuid,
        "ReviewedAt" timestamp with time zone,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_LabResults" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_LabResults_Doctors_ReviewedByDoctorId" FOREIGN KEY ("ReviewedByDoctorId") REFERENCES "Doctors" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_LabResults_LabOrders_LabOrderId" FOREIGN KEY ("LabOrderId") REFERENCES "LabOrders" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_LabResults_Users_TechnicianUserId" FOREIGN KEY ("TechnicianUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "MedicalRecordAttachments" (
        "Id" uuid NOT NULL,
        "MedicalRecordId" uuid NOT NULL,
        "FileName" character varying(255) NOT NULL,
        "StoredPath" character varying(500) NOT NULL,
        "ContentType" character varying(100) NOT NULL,
        "SizeBytes" bigint NOT NULL,
        "UploadedByUserId" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_MedicalRecordAttachments" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_MedicalRecordAttachments_MedicalRecords_MedicalRecordId" FOREIGN KEY ("MedicalRecordId") REFERENCES "MedicalRecords" ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_MedicalRecordAttachments_Users_UploadedByUserId" FOREIGN KEY ("UploadedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "InvoiceItems" (
        "Id" uuid NOT NULL,
        "InvoiceId" uuid NOT NULL,
        "ItemType" character varying(30) NOT NULL,
        "Description" character varying(300) NOT NULL,
        "Quantity" integer NOT NULL,
        "UnitPrice" numeric(12,2) NOT NULL,
        "LineTotal" numeric(12,2) NOT NULL,
        "LabOrderId" uuid,
        "PrescriptionId" uuid,
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_InvoiceItems" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_InvoiceItems_Amounts" CHECK ("Quantity" > 0 AND "UnitPrice" >= 0 AND "LineTotal" = "Quantity" * "UnitPrice"),
        CONSTRAINT "FK_InvoiceItems_Invoices_InvoiceId" FOREIGN KEY ("InvoiceId") REFERENCES "Invoices" ("Id") ON DELETE CASCADE,
        CONSTRAINT "FK_InvoiceItems_LabOrders_LabOrderId" FOREIGN KEY ("LabOrderId") REFERENCES "LabOrders" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_InvoiceItems_Prescriptions_PrescriptionId" FOREIGN KEY ("PrescriptionId") REFERENCES "Prescriptions" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "PrescriptionItems" (
        "Id" uuid NOT NULL,
        "PrescriptionId" uuid NOT NULL,
        "MedicineId" uuid NOT NULL,
        "Dosage" character varying(100) NOT NULL,
        "Frequency" character varying(100) NOT NULL,
        "Route" character varying(50) NOT NULL,
        "DurationDays" integer NOT NULL,
        "Quantity" integer NOT NULL,
        "QuantityDispensed" integer NOT NULL,
        "Instructions" character varying(500),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_PrescriptionItems" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_PrescriptionItems_Quantities" CHECK ("Quantity" > 0 AND "DurationDays" > 0 AND "QuantityDispensed" >= 0 AND "QuantityDispensed" <= "Quantity"),
        CONSTRAINT "FK_PrescriptionItems_Medicines_MedicineId" FOREIGN KEY ("MedicineId") REFERENCES "Medicines" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_PrescriptionItems_Prescriptions_PrescriptionId" FOREIGN KEY ("PrescriptionId") REFERENCES "Prescriptions" ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE TABLE "PharmacyTransactions" (
        "Id" uuid NOT NULL,
        "MedicineBatchId" uuid NOT NULL,
        "Type" character varying(30) NOT NULL,
        "QuantityChange" integer NOT NULL,
        "TransactionDate" timestamp with time zone NOT NULL,
        "PrescriptionItemId" uuid,
        "PerformedByUserId" uuid NOT NULL,
        "Notes" character varying(500),
        "CreatedAt" timestamp with time zone NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_PharmacyTransactions" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_PharmacyTransactions_Quantity" CHECK ("QuantityChange" <> 0),
        CONSTRAINT "FK_PharmacyTransactions_MedicineBatches_MedicineBatchId" FOREIGN KEY ("MedicineBatchId") REFERENCES "MedicineBatches" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_PharmacyTransactions_PrescriptionItems_PrescriptionItemId" FOREIGN KEY ("PrescriptionItemId") REFERENCES "PrescriptionItems" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_PharmacyTransactions_Users_PerformedByUserId" FOREIGN KEY ("PerformedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Admissions_AdmissionNumber" ON "Admissions" ("AdmissionNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Admissions_DepartmentId" ON "Admissions" ("DepartmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Admissions_DoctorId" ON "Admissions" ("DoctorId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Admissions_PatientId" ON "Admissions" ("PatientId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Admissions_Status" ON "Admissions" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "UX_Admissions_PatientId_Active" ON "Admissions" ("PatientId") WHERE "Status" IN ('Admitted', 'UnderTreatment');
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Appointments_AppointmentDate_Status" ON "Appointments" ("AppointmentDate", "Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Appointments_AppointmentNumber" ON "Appointments" ("AppointmentNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Appointments_CreatedByUserId" ON "Appointments" ("CreatedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Appointments_DepartmentId" ON "Appointments" ("DepartmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Appointments_PatientId_AppointmentDate" ON "Appointments" ("PatientId", "AppointmentDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "UX_Appointments_Doctor_Slot_Active" ON "Appointments" ("DoctorId", "AppointmentDate", "StartTime") WHERE "Status" NOT IN ('Cancelled', 'NoShow');
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_AuditLogs_EntityName_EntityId" ON "AuditLogs" ("EntityName", "EntityId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_AuditLogs_Timestamp" ON "AuditLogs" ("Timestamp");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_AuditLogs_UserId" ON "AuditLogs" ("UserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_BedAssignments_AdmissionId" ON "BedAssignments" ("AdmissionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_BedAssignments_BedId" ON "BedAssignments" ("BedId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "UX_BedAssignments_AdmissionId_Open" ON "BedAssignments" ("AdmissionId") WHERE "ReleasedAt" IS NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "UX_BedAssignments_BedId_Open" ON "BedAssignments" ("BedId") WHERE "ReleasedAt" IS NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Beds_BedNumber" ON "Beds" ("BedNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Beds_RoomId" ON "Beds" ("RoomId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Beds_Status" ON "Beds" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Consultations_AppointmentId" ON "Consultations" ("AppointmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Departments_Code" ON "Departments" ("Code");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Departments_Name" ON "Departments" ("Name");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Discharges_AdmissionId" ON "Discharges" ("AdmissionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Discharges_DischargedByDoctorId" ON "Discharges" ("DischargedByDoctorId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_DoctorAvailabilities_DoctorId_DayOfWeek" ON "DoctorAvailabilities" ("DoctorId", "DayOfWeek");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_DoctorDepartments_DepartmentId" ON "DoctorDepartments" ("DepartmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "UX_DoctorDepartments_DoctorId_Primary" ON "DoctorDepartments" ("DoctorId") WHERE "IsPrimary" = true;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Doctors_EmployeeId" ON "Doctors" ("EmployeeId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Doctors_Specialization" ON "Doctors" ("Specialization");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Doctors_Status" ON "Doctors" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Doctors_UserId" ON "Doctors" ("UserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_InvoiceItems_InvoiceId" ON "InvoiceItems" ("InvoiceId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_InvoiceItems_LabOrderId" ON "InvoiceItems" ("LabOrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_InvoiceItems_PrescriptionId" ON "InvoiceItems" ("PrescriptionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Invoices_AdmissionId" ON "Invoices" ("AdmissionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Invoices_AppointmentId" ON "Invoices" ("AppointmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Invoices_CreatedByUserId" ON "Invoices" ("CreatedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Invoices_InvoiceDate" ON "Invoices" ("InvoiceDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Invoices_InvoiceNumber" ON "Invoices" ("InvoiceNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Invoices_PatientId_InvoiceDate" ON "Invoices" ("PatientId", "InvoiceDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Invoices_Status" ON "Invoices" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabOrders_ConsultationId" ON "LabOrders" ("ConsultationId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabOrders_DoctorId" ON "LabOrders" ("DoctorId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabOrders_LabTestId" ON "LabOrders" ("LabTestId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_LabOrders_OrderNumber" ON "LabOrders" ("OrderNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabOrders_PatientId_OrderedAt" ON "LabOrders" ("PatientId", "OrderedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabOrders_SampleCollectedByUserId" ON "LabOrders" ("SampleCollectedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabOrders_Status_Priority" ON "LabOrders" ("Status", "Priority");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_LabResults_LabOrderId" ON "LabResults" ("LabOrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabResults_ReviewedByDoctorId" ON "LabResults" ("ReviewedByDoctorId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabResults_TechnicianUserId" ON "LabResults" ("TechnicianUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_LabTests_Category" ON "LabTests" ("Category");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_LabTests_Code" ON "LabTests" ("Code");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_MedicalRecordAttachments_MedicalRecordId" ON "MedicalRecordAttachments" ("MedicalRecordId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_MedicalRecordAttachments_UploadedByUserId" ON "MedicalRecordAttachments" ("UploadedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_MedicalRecords_ConsultationId" ON "MedicalRecords" ("ConsultationId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_MedicalRecords_DoctorId" ON "MedicalRecords" ("DoctorId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_MedicalRecords_PatientId_VisitDate" ON "MedicalRecords" ("PatientId", "VisitDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_MedicineBatches_ExpiryDate" ON "MedicineBatches" ("ExpiryDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_MedicineBatches_MedicineId_BatchNumber" ON "MedicineBatches" ("MedicineId", "BatchNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_MedicineBatches_SupplierId" ON "MedicineBatches" ("SupplierId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Medicines_Category" ON "Medicines" ("Category");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Medicines_GenericName" ON "Medicines" ("GenericName");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Medicines_Name_Strength_Form" ON "Medicines" ("Name", "Strength", "Form");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Notifications_UserId_IsRead_CreatedAt" ON "Notifications" ("UserId", "IsRead", "CreatedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Nurses_DepartmentId" ON "Nurses" ("DepartmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Nurses_EmployeeId" ON "Nurses" ("EmployeeId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Nurses_UserId" ON "Nurses" ("UserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Nurses_WardId" ON "Nurses" ("WardId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_NursingNotes_AdmissionId" ON "NursingNotes" ("AdmissionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_NursingNotes_NurseUserId" ON "NursingNotes" ("NurseUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_NursingNotes_PatientId_CreatedAt" ON "NursingNotes" ("PatientId", "CreatedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_PatientAllergies_PatientId" ON "PatientAllergies" ("PatientId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Patients_Email" ON "Patients" ("Email");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Patients_LastName_FirstName" ON "Patients" ("LastName", "FirstName");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Patients_PatientNumber" ON "Patients" ("PatientNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Patients_Phone" ON "Patients" ("Phone");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Patients_Status" ON "Patients" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Patients_UserId" ON "Patients" ("UserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Payments_InvoiceId" ON "Payments" ("InvoiceId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Payments_PaymentDate" ON "Payments" ("PaymentDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Payments_PaymentNumber" ON "Payments" ("PaymentNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Payments_ReceivedByUserId" ON "Payments" ("ReceivedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Payments_TransactionReference" ON "Payments" ("TransactionReference");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Permissions_Code" ON "Permissions" ("Code");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_PharmacyTransactions_MedicineBatchId_TransactionDate" ON "PharmacyTransactions" ("MedicineBatchId", "TransactionDate");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_PharmacyTransactions_PerformedByUserId" ON "PharmacyTransactions" ("PerformedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_PharmacyTransactions_PrescriptionItemId" ON "PharmacyTransactions" ("PrescriptionItemId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_PrescriptionItems_MedicineId" ON "PrescriptionItems" ("MedicineId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_PrescriptionItems_PrescriptionId" ON "PrescriptionItems" ("PrescriptionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Prescriptions_ConsultationId" ON "Prescriptions" ("ConsultationId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Prescriptions_DoctorId" ON "Prescriptions" ("DoctorId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Prescriptions_PatientId_PrescribedAt" ON "Prescriptions" ("PatientId", "PrescribedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Prescriptions_PrescriptionNumber" ON "Prescriptions" ("PrescriptionNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Prescriptions_Status" ON "Prescriptions" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_RefreshTokens_TokenHash" ON "RefreshTokens" ("TokenHash");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_RefreshTokens_UserId" ON "RefreshTokens" ("UserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_RolePermissions_PermissionId" ON "RolePermissions" ("PermissionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Roles_Name" ON "Roles" ("Name");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Rooms_RoomNumber" ON "Rooms" ("RoomNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Rooms_WardId" ON "Rooms" ("WardId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Suppliers_Name" ON "Suppliers" ("Name");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Users_Email" ON "Users" ("Email");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Users_RoleId" ON "Users" ("RoleId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_VitalSigns_AdmissionId" ON "VitalSigns" ("AdmissionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_VitalSigns_PatientId_RecordedAt" ON "VitalSigns" ("PatientId", "RecordedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_VitalSigns_RecordedByUserId" ON "VitalSigns" ("RecordedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Wards_Code" ON "Wards" ("Code");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE INDEX "IX_Wards_DepartmentId" ON "Wards" ("DepartmentId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    CREATE UNIQUE INDEX "IX_Wards_Name" ON "Wards" ("Name");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261001160624_Phase2_DomainModel') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261001160624_Phase2_DomainModel', '8.0.10');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261020120000_PatientAccountLinkAndOptionalDob') THEN
    ALTER TABLE "Patients" ALTER COLUMN "DateOfBirth" DROP NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261020120000_PatientAccountLinkAndOptionalDob') THEN

    INSERT INTO "Patients"
        ("Id", "CreatedAt", "PatientNumber", "UserId", "FirstName", "LastName", "DateOfBirth", "Gender", "BloodGroup",
         "Phone", "Email", "Address", "City", "State", "EmergencyContactName", "EmergencyContactPhone", "RegisteredAt", "Status")
    SELECT gen_random_uuid(), now(),
           'PAT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('patient_number_seq')::text, 6, '0'),
           u."Id", u."FirstName", u."LastName", NULL, 'Unknown', 'Unknown',
           COALESCE(u."PhoneNumber", ''), u."Email", '', '', '', '', '', u."CreatedAt", 'Active'
    FROM "Users" u
    JOIN "Roles" r ON r."Id" = u."RoleId"
    WHERE r."Name" = 'Patient'
      AND NOT EXISTS (SELECT 1 FROM "Patients" p WHERE p."UserId" = u."Id");

    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261020120000_PatientAccountLinkAndOptionalDob') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261020120000_PatientAccountLinkAndOptionalDob', '8.0.10');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261101090000_NotificationDedupKey') THEN
    ALTER TABLE "Notifications" ADD "DedupKey" character varying(200);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261101090000_NotificationDedupKey') THEN
    CREATE UNIQUE INDEX "IX_Notifications_UserId_DedupKey" ON "Notifications" ("UserId", "DedupKey") WHERE "DedupKey" IS NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261101090000_NotificationDedupKey') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261101090000_NotificationDedupKey', '8.0.10');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    CREATE SEQUENCE emergency_patient_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Admissions" ALTER COLUMN "DoctorId" DROP NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD "ApproximateAge" integer;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD "EmergencyNotes" character varying(1000);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD "EmergencyType" character varying(30);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD "IdentificationStatus" character varying(30) NOT NULL DEFAULT 'Identified';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD "IsEmergencyRegistration" boolean NOT NULL DEFAULT FALSE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD "RegisteredByUserId" uuid;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    CREATE INDEX "IX_Patients_RegisteredByUserId" ON "Patients" ("RegisteredByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    ALTER TABLE "Patients" ADD CONSTRAINT "FK_Patients_Users_RegisteredByUserId" FOREIGN KEY ("RegisteredByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261112120000_EmergencyPatientRegistration') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261112120000_EmergencyPatientRegistration', '8.0.10');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;


DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE SEQUENCE ambulance_request_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE NO CYCLE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "AmbulanceProviders" (
        "Id" uuid NOT NULL,
        "Address" character varying(300) NOT NULL,
        "ContactPerson" character varying(150) NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "Email" character varying(256) NOT NULL,
        "LicenseNumber" character varying(100) NOT NULL,
        "Name" character varying(200) NOT NULL,
        "Notes" character varying(1000),
        "Phone" character varying(30) NOT NULL,
        "ReviewedAt" timestamp with time zone,
        "ReviewedByUserId" uuid,
        "Status" character varying(30) NOT NULL,
        "StatusReason" character varying(500),
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_AmbulanceProviders" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_AmbulanceProviders_Review" CHECK ("Status" = 'Pending' OR ("ReviewedByUserId" IS NOT NULL AND "ReviewedAt" IS NOT NULL)),
        CONSTRAINT "FK_AmbulanceProviders_Users_ReviewedByUserId" FOREIGN KEY ("ReviewedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "AmbulanceProviderUsers" (
        "Id" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "IsActive" boolean NOT NULL,
        "ProviderId" uuid NOT NULL,
        "Role" character varying(30) NOT NULL,
        "UpdatedAt" timestamp with time zone,
        "UserId" uuid NOT NULL,
        CONSTRAINT "PK_AmbulanceProviderUsers" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_AmbulanceProviderUsers_AmbulanceProviders_ProviderId" FOREIGN KEY ("ProviderId") REFERENCES "AmbulanceProviders" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceProviderUsers_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "Ambulances" (
        "Id" uuid NOT NULL,
        "Capacity" integer NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "CurrentLatitude" double precision,
        "CurrentLongitude" double precision,
        "DriverUserId" uuid,
        "IsActive" boolean NOT NULL,
        "LastLocationAt" timestamp with time zone,
        "LocationAccuracyMeters" double precision,
        "LocationSpeedKmh" double precision,
        "Make" character varying(100),
        "Model" character varying(100),
        "Notes" character varying(500),
        "OwnerType" character varying(30) NOT NULL,
        "ProviderId" uuid,
        "Status" character varying(30) NOT NULL,
        "Type" character varying(30) NOT NULL,
        "UpdatedAt" timestamp with time zone,
        "VehicleNumber" character varying(30) NOT NULL,
        "Year" integer,
        CONSTRAINT "PK_Ambulances" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_Ambulances_Capacity" CHECK ("Capacity" >= 1),
        CONSTRAINT "CK_Ambulances_Latitude" CHECK ("CurrentLatitude" IS NULL OR "CurrentLatitude" BETWEEN -90 AND 90),
        CONSTRAINT "CK_Ambulances_Longitude" CHECK ("CurrentLongitude" IS NULL OR "CurrentLongitude" BETWEEN -180 AND 180),
        CONSTRAINT "CK_Ambulances_Owner" CHECK (("OwnerType" = 'Hospital' AND "ProviderId" IS NULL) OR ("OwnerType" = 'External' AND "ProviderId" IS NOT NULL)),
        CONSTRAINT "FK_Ambulances_AmbulanceProviders_ProviderId" FOREIGN KEY ("ProviderId") REFERENCES "AmbulanceProviders" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_Ambulances_Users_DriverUserId" FOREIGN KEY ("DriverUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "AmbulanceRequests" (
        "Id" uuid NOT NULL,
        "Address" character varying(500) NOT NULL,
        "ContactPhone" character varying(30),
        "CreatedAt" timestamp with time zone NOT NULL,
        "Description" character varying(1000),
        "EmergencyType" character varying(30) NOT NULL,
        "InjuredCount" integer NOT NULL,
        "Latitude" double precision NOT NULL,
        "Longitude" double precision NOT NULL,
        "PatientId" uuid,
        "PatientLinkedAt" timestamp with time zone,
        "PatientLinkedByUserId" uuid,
        "RequestNumber" character varying(30) NOT NULL,
        "RequesterName" character varying(100),
        "Status" character varying(30) NOT NULL,
        "StatusReason" character varying(500),
        "TrackingTokenHash" character varying(64) NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_AmbulanceRequests" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_AmbulanceRequests_InjuredCount" CHECK ("InjuredCount" BETWEEN 0 AND 500),
        CONSTRAINT "CK_AmbulanceRequests_Latitude" CHECK ("Latitude" BETWEEN -90 AND 90),
        CONSTRAINT "CK_AmbulanceRequests_Longitude" CHECK ("Longitude" BETWEEN -180 AND 180),
        CONSTRAINT "FK_AmbulanceRequests_Patients_PatientId" FOREIGN KEY ("PatientId") REFERENCES "Patients" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceRequests_Users_PatientLinkedByUserId" FOREIGN KEY ("PatientLinkedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "AmbulanceAssignments" (
        "Id" uuid NOT NULL,
        "AcceptedAt" timestamp with time zone,
        "AmbulanceId" uuid NOT NULL,
        "ArrivedAt" timestamp with time zone,
        "AssignedAt" timestamp with time zone NOT NULL,
        "AssignedByUserId" uuid,
        "CompletedAt" timestamp with time zone,
        "CreatedAt" timestamp with time zone NOT NULL,
        "DeclineReason" character varying(500),
        "DriverUserId" uuid NOT NULL,
        "EndedAt" timestamp with time zone,
        "IsActive" boolean NOT NULL,
        "PickedUpAt" timestamp with time zone,
        "RequestId" uuid NOT NULL,
        "StartedAt" timestamp with time zone,
        "Status" character varying(30) NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_AmbulanceAssignments" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_AmbulanceAssignments_AmbulanceRequests_RequestId" FOREIGN KEY ("RequestId") REFERENCES "AmbulanceRequests" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceAssignments_Ambulances_AmbulanceId" FOREIGN KEY ("AmbulanceId") REFERENCES "Ambulances" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceAssignments_Users_DriverUserId" FOREIGN KEY ("DriverUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceAssignments_Users_AssignedByUserId" FOREIGN KEY ("AssignedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "AmbulanceLocationHistories" (
        "Id" uuid NOT NULL,
        "AccuracyMeters" double precision,
        "AmbulanceId" uuid NOT NULL,
        "AssignmentId" uuid NOT NULL,
        "CreatedAt" timestamp with time zone NOT NULL,
        "Heading" double precision,
        "Latitude" double precision NOT NULL,
        "Longitude" double precision NOT NULL,
        "ReceivedAt" timestamp with time zone NOT NULL,
        "SpeedKmh" double precision,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_AmbulanceLocationHistories" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_AmbulanceLocationHistory_Accuracy" CHECK ("AccuracyMeters" IS NULL OR "AccuracyMeters" >= 0),
        CONSTRAINT "CK_AmbulanceLocationHistory_Latitude" CHECK ("Latitude" BETWEEN -90 AND 90),
        CONSTRAINT "CK_AmbulanceLocationHistory_Longitude" CHECK ("Longitude" BETWEEN -180 AND 180),
        CONSTRAINT "CK_AmbulanceLocationHistory_Speed" CHECK ("SpeedKmh" IS NULL OR "SpeedKmh" >= 0),
        CONSTRAINT "FK_AmbulanceLocationHistories_AmbulanceAssignments_AssignmentId" FOREIGN KEY ("AssignmentId") REFERENCES "AmbulanceAssignments" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceLocationHistories_Ambulances_AmbulanceId" FOREIGN KEY ("AmbulanceId") REFERENCES "Ambulances" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE TABLE "AmbulanceStatusHistories" (
        "Id" uuid NOT NULL,
        "AmbulanceId" uuid,
        "ChangedAt" timestamp with time zone NOT NULL,
        "ChangedByUserId" uuid,
        "CreatedAt" timestamp with time zone NOT NULL,
        "FromStatus" character varying(30),
        "Note" character varying(500),
        "RequestId" uuid,
        "Scope" character varying(30) NOT NULL,
        "ToStatus" character varying(30) NOT NULL,
        "UpdatedAt" timestamp with time zone,
        CONSTRAINT "PK_AmbulanceStatusHistories" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_AmbulanceStatusHistory_Target" CHECK ("RequestId" IS NOT NULL OR "AmbulanceId" IS NOT NULL),
        CONSTRAINT "FK_AmbulanceStatusHistories_AmbulanceRequests_RequestId" FOREIGN KEY ("RequestId") REFERENCES "AmbulanceRequests" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceStatusHistories_Ambulances_AmbulanceId" FOREIGN KEY ("AmbulanceId") REFERENCES "Ambulances" ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_AmbulanceStatusHistories_Users_ChangedByUserId" FOREIGN KEY ("ChangedByUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "IX_AmbulanceProviders_Name" ON "AmbulanceProviders" ("Name");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "IX_AmbulanceProviders_LicenseNumber" ON "AmbulanceProviders" ("LicenseNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceProviders_Status" ON "AmbulanceProviders" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceProviders_ReviewedByUserId" ON "AmbulanceProviders" ("ReviewedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "IX_AmbulanceProviderUsers_UserId" ON "AmbulanceProviderUsers" ("UserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceProviderUsers_ProviderId" ON "AmbulanceProviderUsers" ("ProviderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "IX_Ambulances_VehicleNumber" ON "Ambulances" ("VehicleNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_Ambulances_Status" ON "Ambulances" ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_Ambulances_ProviderId" ON "Ambulances" ("ProviderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_Ambulances_DriverUserId" ON "Ambulances" ("DriverUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "UX_Ambulances_DriverUserId" ON "Ambulances" ("DriverUserId") WHERE "DriverUserId" IS NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "IX_AmbulanceRequests_RequestNumber" ON "AmbulanceRequests" ("RequestNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceRequests_Status_CreatedAt" ON "AmbulanceRequests" ("Status", "CreatedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceRequests_PatientId" ON "AmbulanceRequests" ("PatientId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceRequests_PatientLinkedByUserId" ON "AmbulanceRequests" ("PatientLinkedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceAssignments_RequestId" ON "AmbulanceAssignments" ("RequestId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceAssignments_AmbulanceId" ON "AmbulanceAssignments" ("AmbulanceId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceAssignments_DriverUserId" ON "AmbulanceAssignments" ("DriverUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceAssignments_AssignedByUserId" ON "AmbulanceAssignments" ("AssignedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "UX_AmbulanceAssignments_RequestId_Active" ON "AmbulanceAssignments" ("RequestId") WHERE "IsActive" = TRUE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE UNIQUE INDEX "UX_AmbulanceAssignments_AmbulanceId_Active" ON "AmbulanceAssignments" ("AmbulanceId") WHERE "IsActive" = TRUE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceLocationHistories_AssignmentId_ReceivedAt" ON "AmbulanceLocationHistories" ("AssignmentId", "ReceivedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceLocationHistories_AmbulanceId" ON "AmbulanceLocationHistories" ("AmbulanceId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceStatusHistories_RequestId_ChangedAt" ON "AmbulanceStatusHistories" ("RequestId", "ChangedAt");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceStatusHistories_AmbulanceId" ON "AmbulanceStatusHistories" ("AmbulanceId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    CREATE INDEX "IX_AmbulanceStatusHistories_ChangedByUserId" ON "AmbulanceStatusHistories" ("ChangedByUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261115090000_AddAmbulanceManagementAndTracking') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261115090000_AddAmbulanceManagementAndTracking', '8.0.10');
    END IF;
END $EF$;
COMMIT;

