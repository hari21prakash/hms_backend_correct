using HospitalManagement.Api.Data;
using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using HospitalManagement.Api.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>
/// Business-rule tests for stock, expiry and dispensing. They run on the EF InMemory provider, which does not enforce
/// database constraints or serializable isolation, so these tests prove the application rules; the PostgreSQL check
/// constraints (CK_MedicineBatches_Stock etc.) are a second line of defence.
/// </summary>
public class PharmacyWorkflowTests
{
    private static AppDbContext NewContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static DateOnly Today => PharmacyRules.Today();

    private static async Task<Medicine> AddMedicineAsync(AppDbContext db, string name = "Paracetamol")
    {
        var medicine = new Medicine { Name = name, Category = "Analgesic", Strength = "500 mg", Form = MedicineForm.Tablet };
        db.Medicines.Add(medicine);
        await db.SaveChangesAsync();
        return medicine;
    }

    private static async Task<MedicineBatch> AddBatchAsync(AppDbContext db, Guid medicineId, string number, int quantity, DateOnly expiry)
    {
        var batch = new MedicineBatch
        {
            MedicineId = medicineId,
            BatchNumber = number,
            ExpiryDate = expiry,
            ReceivedDate = Today,
            PurchasePrice = 1m,
            SellingPrice = 2m,
            QuantityReceived = quantity,
            QuantityOnHand = quantity,
        };
        db.MedicineBatches.Add(batch);
        await db.SaveChangesAsync();
        return batch;
    }

    private static async Task<Prescription> AddPrescriptionAsync(AppDbContext db, Guid medicineId, int quantity)
    {
        var role = new Role { Name = "Doctor", Description = "Doctor" };
        var user = new User { Email = "doc@test.local", PasswordHash = "x", FirstName = "Doc", LastName = "Tor", Role = role };
        var doctor = new Doctor { User = user, EmployeeId = "D-1", Specialization = "GM", Qualification = "MBBS" };
        var patient = new Patient
        {
            PatientNumber = "P-1", FirstName = "Pat", LastName = "Ient", Phone = "1", Address = "a", City = "c", State = "s",
            EmergencyContactName = "e", EmergencyContactPhone = "1",
        };
        var prescription = new Prescription
        {
            PrescriptionNumber = "RX-TEST-1",
            Patient = patient,
            Doctor = doctor,
            PrescribedAt = DateTime.UtcNow,
            Items =
            {
                new PrescriptionItem { MedicineId = medicineId, Dosage = "1", Frequency = "daily", Route = "Oral", DurationDays = 5, Quantity = quantity },
            },
        };
        db.Prescriptions.Add(prescription);
        await db.SaveChangesAsync();
        return prescription;
    }

    [Fact]
    public async Task ReceiveStock_CreatesBatch_AndPurchaseLedgerEntry()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var actor = Guid.NewGuid();
        var service = new PharmacyStockService(db);

        var batch = await service.ReceiveStockAsync(new ReceiveStockRequest
        {
            MedicineId = medicine.Id, BatchNumber = "B1", ExpiryDate = Today.AddDays(200), PurchasePrice = 1, SellingPrice = 2, Quantity = 40,
        }, actor, CancellationToken.None);

        Assert.Equal(40, batch.QuantityOnHand);
        var ledger = await db.PharmacyTransactions.SingleAsync();
        Assert.Equal(PharmacyTransactionType.Purchase, ledger.Type);
        Assert.Equal(40, ledger.QuantityChange);
        Assert.Equal(actor, ledger.PerformedByUserId);
    }

    [Fact]
    public async Task ReceiveStock_RejectsAlreadyExpiredBatch()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var service = new PharmacyStockService(db);

        await Assert.ThrowsAsync<RequestValidationException>(() => service.ReceiveStockAsync(new ReceiveStockRequest
        {
            MedicineId = medicine.Id, BatchNumber = "OLD", ExpiryDate = Today.AddDays(-1), Quantity = 5,
        }, Guid.NewGuid(), CancellationToken.None));

        Assert.Empty(db.MedicineBatches);
        Assert.Empty(db.PharmacyTransactions);
    }

    [Fact]
    public async Task ReceiveStock_RejectsDuplicateBatchNumber_IgnoringCase()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        await AddBatchAsync(db, medicine.Id, "ABC-1", 10, Today.AddDays(100));
        var service = new PharmacyStockService(db);

        await Assert.ThrowsAsync<ConflictException>(() => service.ReceiveStockAsync(new ReceiveStockRequest
        {
            MedicineId = medicine.Id, BatchNumber = "abc-1", ExpiryDate = Today.AddDays(100), Quantity = 5,
        }, Guid.NewGuid(), CancellationToken.None));
    }

    [Fact]
    public async Task WriteOff_CannotMakeStockNegative()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var batch = await AddBatchAsync(db, medicine.Id, "B1", 5, Today.AddDays(100));
        var service = new PharmacyStockService(db);

        await Assert.ThrowsAsync<RequestValidationException>(() => service.AdjustStockAsync(batch.Id, new AdjustStockRequest
        {
            Type = PharmacyTransactionType.WriteOff, Quantity = 6, Reason = "damaged",
        }, Guid.NewGuid(), CancellationToken.None));

        Assert.Equal(5, (await db.MedicineBatches.SingleAsync()).QuantityOnHand);
        Assert.Empty(db.PharmacyTransactions);
    }

    [Fact]
    public async Task WriteOff_RemovesStock_AndWritesNegativeLedgerEntryWithReason()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var batch = await AddBatchAsync(db, medicine.Id, "B1", 10, Today.AddDays(100));
        var service = new PharmacyStockService(db);

        var result = await service.AdjustStockAsync(batch.Id, new AdjustStockRequest
        {
            Type = PharmacyTransactionType.WriteOff, Quantity = 4, Reason = "broken in storage",
        }, Guid.NewGuid(), CancellationToken.None);

        Assert.Equal(6, result.QuantityOnHand);
        var ledger = await db.PharmacyTransactions.SingleAsync();
        Assert.Equal(-4, ledger.QuantityChange);
        Assert.Equal(PharmacyTransactionType.WriteOff, ledger.Type);
        Assert.Equal("broken in storage", ledger.Notes);
    }

    [Fact]
    public async Task Adjustment_RequiresDirection()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var batch = await AddBatchAsync(db, medicine.Id, "B1", 10, Today.AddDays(100));
        var service = new PharmacyStockService(db);

        await Assert.ThrowsAsync<RequestValidationException>(() => service.AdjustStockAsync(batch.Id, new AdjustStockRequest
        {
            Type = PharmacyTransactionType.Adjustment, Quantity = 1, Reason = "recount",
        }, Guid.NewGuid(), CancellationToken.None));
    }

    [Fact]
    public async Task Dispense_DeductsStock_UpdatesQuantities_AndMarksPrescriptionDispensed()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var early = await AddBatchAsync(db, medicine.Id, "EARLY", 3, Today.AddDays(30));
        var late = await AddBatchAsync(db, medicine.Id, "LATE", 10, Today.AddDays(300));
        var prescription = await AddPrescriptionAsync(db, medicine.Id, 5);
        var itemId = prescription.Items.Single().Id;
        var service = new DispensingService(db);

        var worksheet = await service.DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items =
            [
                new DispenseItemRequest
                {
                    PrescriptionItemId = itemId,
                    Allocations = [new DispenseAllocationRequest { BatchId = early.Id, Quantity = 3 }, new DispenseAllocationRequest { BatchId = late.Id, Quantity = 2 }],
                },
            ],
        }, Guid.NewGuid(), CancellationToken.None);

        Assert.Equal("Dispensed", worksheet.Status);
        Assert.Equal(0, (await db.MedicineBatches.SingleAsync(batch => batch.Id == early.Id)).QuantityOnHand);
        Assert.Equal(8, (await db.MedicineBatches.SingleAsync(batch => batch.Id == late.Id)).QuantityOnHand);
        Assert.Equal(5, (await db.PrescriptionItems.SingleAsync()).QuantityDispensed);
        Assert.Equal(2, await db.PharmacyTransactions.CountAsync(t => t.Type == PharmacyTransactionType.Dispense && t.QuantityChange < 0));
    }

    [Fact]
    public async Task Dispense_Partially_MarksPrescriptionPartiallyDispensed()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var batch = await AddBatchAsync(db, medicine.Id, "B1", 10, Today.AddDays(100));
        var prescription = await AddPrescriptionAsync(db, medicine.Id, 5);
        var service = new DispensingService(db);

        var worksheet = await service.DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items = [new DispenseItemRequest { PrescriptionItemId = prescription.Items.Single().Id, Allocations = [new DispenseAllocationRequest { BatchId = batch.Id, Quantity = 2 }] }],
        }, Guid.NewGuid(), CancellationToken.None);

        Assert.Equal("PartiallyDispensed", worksheet.Status);
        Assert.Equal(3, worksheet.Items.Single().Remaining);
    }

    [Fact]
    public async Task Dispense_RejectsExpiredBatch_AndLeavesStockUntouched()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var expired = await AddBatchAsync(db, medicine.Id, "EXP", 10, Today.AddDays(-2));
        var prescription = await AddPrescriptionAsync(db, medicine.Id, 3);
        var service = new DispensingService(db);

        await Assert.ThrowsAsync<RequestValidationException>(() => service.DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items = [new DispenseItemRequest { PrescriptionItemId = prescription.Items.Single().Id, Allocations = [new DispenseAllocationRequest { BatchId = expired.Id, Quantity = 3 }] }],
        }, Guid.NewGuid(), CancellationToken.None));

        Assert.Equal(10, (await db.MedicineBatches.SingleAsync()).QuantityOnHand);
        Assert.Empty(db.PharmacyTransactions);
    }

    [Fact]
    public async Task Dispense_RejectsMoreThanBatchHasOrPrescriptionAllows()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var batch = await AddBatchAsync(db, medicine.Id, "B1", 2, Today.AddDays(100));
        var prescription = await AddPrescriptionAsync(db, medicine.Id, 5);
        var service = new DispensingService(db);
        var itemId = prescription.Items.Single().Id;

        // more than the batch holds
        await Assert.ThrowsAsync<RequestValidationException>(() => service.DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items = [new DispenseItemRequest { PrescriptionItemId = itemId, Allocations = [new DispenseAllocationRequest { BatchId = batch.Id, Quantity = 3 }] }],
        }, Guid.NewGuid(), CancellationToken.None));

        // more than the prescription still needs
        var big = await AddBatchAsync(db, medicine.Id, "B2", 50, Today.AddDays(100));
        await Assert.ThrowsAsync<RequestValidationException>(() => service.DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items = [new DispenseItemRequest { PrescriptionItemId = itemId, Allocations = [new DispenseAllocationRequest { BatchId = big.Id, Quantity = 6 }] }],
        }, Guid.NewGuid(), CancellationToken.None));

        Assert.Equal(0, (await db.PrescriptionItems.SingleAsync()).QuantityDispensed);
        Assert.Empty(db.PharmacyTransactions);
    }

    [Fact]
    public async Task Dispense_AllowsSeveralAllocationsFromTheSameBatch_WithoutDoubleCountingStock()
    {
        await using var db = NewContext();
        var medicine = await AddMedicineAsync(db);
        var batch = await AddBatchAsync(db, medicine.Id, "B1", 4, Today.AddDays(100));
        var prescription = await AddPrescriptionAsync(db, medicine.Id, 4);
        var service = new DispensingService(db);

        var worksheet = await service.DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items =
            [
                new DispenseItemRequest
                {
                    PrescriptionItemId = prescription.Items.Single().Id,
                    Allocations = [new DispenseAllocationRequest { BatchId = batch.Id, Quantity = 2 }, new DispenseAllocationRequest { BatchId = batch.Id, Quantity = 2 }],
                },
            ],
        }, Guid.NewGuid(), CancellationToken.None);

        Assert.Equal("Dispensed", worksheet.Status);
        Assert.Equal(0, (await db.MedicineBatches.SingleAsync()).QuantityOnHand);
    }

    [Fact]
    public async Task PrescriptionLookup_ExcludesExpiredStock_AndReportsZeroWhenOnlyExpiredExists()
    {
        await using var db = NewContext();
        var mixed = await AddMedicineAsync(db, "Mixed");
        await AddBatchAsync(db, mixed.Id, "OLD", 50, Today.AddDays(-5));
        await AddBatchAsync(db, mixed.Id, "NEW", 5, Today.AddDays(100));
        var expiredOnly = await AddMedicineAsync(db, "ExpiredOnly");
        await AddBatchAsync(db, expiredOnly.Id, "OLD2", 20, Today.AddDays(-1));

        var lookup = await new PrescriptionService(db).GetLookupAsync(CancellationToken.None);

        Assert.Equal(5, lookup.Medicines.Single(item => item.Name == "Mixed").QuantityOnHand);
        Assert.Equal(0, lookup.Medicines.Single(item => item.Name == "ExpiredOnly").QuantityOnHand);
    }
}
