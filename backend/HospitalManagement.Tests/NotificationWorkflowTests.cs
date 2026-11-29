using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Models;
using HospitalManagement.Api.Models.Enums;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>Real services + real PostgreSQL: notifications are created by the business operation, atomically.</summary>
public class NotificationWorkflowTests
{
    private static List<NotificationType> Types(params NotificationType[] types) => types.OrderBy(t => t.ToString()).ToList();

    // ---------- appointments ----------

    [PostgresFact]
    public async Task BookingAnAppointment_StoresItAndNotifiesPatientDoctorAndDepartmentNurse()
    {
        await using var w = await World.CreateAsync();

        var created = await w.Appointments().CreateAsync(w.AppointmentRequest(), w.Receptionist.Id, default);

        await using var verify = w.NewContext();
        Assert.True(await verify.Appointments.AnyAsync(a => a.Id == created.Id));
        var patient = Assert.Single(await w.NotificationsOfAsync(w.PatientUser, verify));
        Assert.Equal(NotificationType.AppointmentBooked, patient.Type);
        Assert.Equal(created.Id, patient.RelatedEntityId);
        Assert.Equal(nameof(Appointment), patient.RelatedEntityName);
        Assert.Single(await w.NotificationsOfAsync(w.DoctorUser, verify));
        Assert.Single(await w.NotificationsOfAsync(w.NurseCardioUser, verify));
        Assert.Empty(await w.NotificationsOfAsync(w.NurseOrthoUser, verify));
        Assert.Empty(await w.NotificationsOfAsync(w.Receptionist, verify));      // actor
        Assert.Empty(await w.NotificationsOfAsync(w.Pharmacist, verify));
    }

    [PostgresFact]
    public async Task RejectedBookings_CreateNoNotifications()
    {
        await using var w = await World.CreateAsync();
        await w.Appointments().CreateAsync(w.AppointmentRequest(), w.Receptionist.Id, default);
        var baseline = await w.TotalNotificationsAsync();

        var overlapping = w.AppointmentRequest();
        await Assert.ThrowsAsync<ConflictException>(() => w.Appointments().CreateAsync(overlapping, w.Receptionist.Id, default));

        var inThePast = w.AppointmentRequest(daysAhead: -2, hour: 11);
        await Assert.ThrowsAsync<RequestValidationException>(() => w.Appointments().CreateAsync(inThePast, w.Receptionist.Id, default));

        var unknownDoctor = w.AppointmentRequest(hour: 14);
        unknownDoctor.DoctorId = Guid.NewGuid();
        await Assert.ThrowsAsync<NotFoundException>(() => w.Appointments().CreateAsync(unknownDoctor, w.Receptionist.Id, default));

        await using var verify = w.NewContext();
        Assert.Equal(baseline, await w.TotalNotificationsAsync(verify));
    }

    [PostgresFact]
    public async Task CancellingAnAppointment_UpdatesItAndNotifiesEveryoneInvolved_ExceptTheActor()
    {
        await using var w = await World.CreateAsync();
        var booked = await w.Appointments().CreateAsync(w.AppointmentRequest(), w.Receptionist.Id, default);

        var cancelled = await w.Appointments().CancelAsync(booked.Id, new CancelAppointmentRequest { Reason = "Patient request" }, w.Receptionist.Id, default);

        Assert.Equal(AppointmentStatus.Cancelled, cancelled.Status);
        await using var verify = w.NewContext();
        var row = await verify.Appointments.SingleAsync(a => a.Id == booked.Id);
        Assert.Equal("Patient request", row.CancellationReason);
        Assert.NotNull(row.CancelledAt);
        Assert.Equal(Types(NotificationType.AppointmentBooked, NotificationType.AppointmentCancelled), await w.TypesOfAsync(w.PatientUser, verify));
        Assert.Equal(Types(NotificationType.AppointmentBooked, NotificationType.AppointmentCancelled), await w.TypesOfAsync(w.DoctorUser, verify));
        Assert.Equal(Types(NotificationType.AppointmentCancelled), await w.TypesOfAsync(w.Receptionist2, verify));
        Assert.Empty(await w.NotificationsOfAsync(w.Receptionist, verify));
    }

    [PostgresFact]
    public async Task CancellingTwice_IsRejected_AndDoesNotDuplicateNotifications()
    {
        await using var w = await World.CreateAsync();
        var booked = await w.Appointments().CreateAsync(w.AppointmentRequest(), w.Receptionist.Id, default);
        await w.Appointments().CancelAsync(booked.Id, new CancelAppointmentRequest(), w.Receptionist.Id, default);
        var before = await w.TotalNotificationsAsync();

        await Assert.ThrowsAsync<ConflictException>(() => w.Appointments().CancelAsync(booked.Id, new CancelAppointmentRequest(), w.Receptionist.Id, default));
        await Assert.ThrowsAsync<NotFoundException>(() => w.Appointments().CancelAsync(Guid.NewGuid(), new CancelAppointmentRequest(), w.Receptionist.Id, default));

        Assert.Equal(before, await w.TotalNotificationsAsync(w.NewContext()));
    }

    [PostgresFact]
    public async Task ACancelledSlot_CanBeBookedAgain_AndNotifiesAgain()
    {
        await using var w = await World.CreateAsync();
        var first = await w.Appointments().CreateAsync(w.AppointmentRequest(), w.Receptionist.Id, default);
        await w.Appointments().CancelAsync(first.Id, new CancelAppointmentRequest(), w.Receptionist.Id, default);

        var second = await w.Appointments().CreateAsync(w.AppointmentRequest(), w.Receptionist.Id, default);

        Assert.NotEqual(first.Id, second.Id);
        var types = await w.TypesOfAsync(w.PatientUser, w.NewContext());
        Assert.Equal(3, types.Count);      // booked, cancelled, booked (a different appointment => different event)
    }

    // ---------- prescriptions ----------

    [PostgresFact]
    public async Task CreatingAPrescription_NotifiesThePatientAndPharmacists()
    {
        await using var w = await World.CreateAsync();
        var (medicine, _) = await w.AddMedicineAsync(quantity: 100);

        var created = await w.Prescriptions().CreateAsync(new CreatePrescriptionRequest
        {
            PatientId = w.Patient.Id, DoctorId = w.Doctor.Id,
            Items = [new CreatePrescriptionItemRequest { MedicineId = medicine.Id, Dosage = "1 tab", Frequency = "Daily", DurationDays = 5, Quantity = 5 }],
        }, default);

        await using var verify = w.NewContext();
        var patient = Assert.Single(await w.NotificationsOfAsync(w.PatientUser, verify));
        Assert.Equal(NotificationType.PrescriptionCreated, patient.Type);
        Assert.Equal(created.Id, patient.RelatedEntityId);
        Assert.Equal(Types(NotificationType.PrescriptionCreated), await w.TypesOfAsync(w.Pharmacist, verify));
        Assert.Empty(await w.NotificationsOfAsync(w.Accountant, verify));
    }

    [PostgresFact]
    public async Task AnInvalidPrescription_CreatesNoNotificationsAndNoPrescription()
    {
        await using var w = await World.CreateAsync();
        var (medicine, _) = await w.AddMedicineAsync(quantity: 2);

        await Assert.ThrowsAsync<RequestValidationException>(() => w.Prescriptions().CreateAsync(new CreatePrescriptionRequest
        {
            PatientId = w.Patient.Id, DoctorId = w.Doctor.Id,
            Items = [new CreatePrescriptionItemRequest { MedicineId = medicine.Id, Dosage = "1", Frequency = "d", DurationDays = 1, Quantity = 50 }],   // more than in stock
        }, default));

        await using var verify = w.NewContext();
        Assert.Equal(0, await verify.Prescriptions.CountAsync());
        Assert.Equal(0, await w.TotalNotificationsAsync(verify));
    }

    // ---------- laboratory ----------

    [PostgresFact]
    public async Task LabOrder_NotifiesTechnicians_AndResultNotifiesPatientAndOrderingDoctor()
    {
        await using var w = await World.CreateAsync();
        var test = await w.AddLabTestAsync();

        var order = await w.Laboratory().CreateAsync(new CreateLabOrderRequest { PatientId = w.Patient.Id, DoctorId = w.Doctor.Id, LabTestId = test.Id, Priority = "Urgent" }, default);

        await using var afterOrder = w.NewContext();
        var tech = Assert.Single(await w.NotificationsOfAsync(w.LabTech, afterOrder));
        Assert.Equal(NotificationType.LabOrderCreated, tech.Type);
        Assert.Equal(order.Id, tech.RelatedEntityId);
        Assert.Empty(await w.NotificationsOfAsync(w.PatientUser, afterOrder));          // nothing for the patient until there is a result

        var result = await w.Laboratory().RecordResultAsync(order.Id, new RecordLabResultRequest { ResultValue = "13.5", IsAbnormal = false }, w.LabTech.Id, default);

        Assert.Equal("Completed", result.Status);
        Assert.Equal("13.5", result.ResultValue);
        await using var afterResult = w.NewContext();
        Assert.Equal(Types(NotificationType.LabResultAvailable), await w.TypesOfAsync(w.PatientUser, afterResult));
        Assert.Equal(Types(NotificationType.LabResultAvailable), await w.TypesOfAsync(w.DoctorUser, afterResult));
        Assert.Equal(Types(NotificationType.LabOrderCreated), await w.TypesOfAsync(w.LabTech, afterResult));      // the technician is the actor
        Assert.Empty(await w.NotificationsOfAsync(w.Doctor2User, afterResult));
    }

    [PostgresFact]
    public async Task ASecondLabResult_IsRejected_WithoutExtraNotifications()
    {
        await using var w = await World.CreateAsync();
        var test = await w.AddLabTestAsync();
        var order = await w.Laboratory().CreateAsync(new CreateLabOrderRequest { PatientId = w.Patient.Id, DoctorId = w.Doctor.Id, LabTestId = test.Id }, default);
        await w.Laboratory().RecordResultAsync(order.Id, new RecordLabResultRequest { ResultValue = "1" }, w.LabTech.Id, default);
        var before = await w.TotalNotificationsAsync();

        await Assert.ThrowsAsync<ConflictException>(() => w.Laboratory().RecordResultAsync(order.Id, new RecordLabResultRequest { ResultValue = "2" }, w.LabTech.Id, default));
        await Assert.ThrowsAsync<RequestValidationException>(() => w.Laboratory().RecordResultAsync(order.Id, new RecordLabResultRequest { ResultValue = "  " }, w.LabTech.Id, default));

        Assert.Equal(before, await w.TotalNotificationsAsync(w.NewContext()));
    }

    // ---------- billing ----------

    private static CreateInvoiceRequest Invoice(Patient patient, decimal discount = 0) => new()
    {
        PatientId = patient.Id, DiscountAmount = discount,
        Items = [new CreateInvoiceItemRequest { ItemType = InvoiceItemType.Consultation, Description = "Consultation", Quantity = 1, UnitPrice = 100m }],
    };

    [PostgresFact]
    public async Task Invoice_NotifiesThePatientAndOtherAccountants_AndPaymentsFollow()
    {
        await using var w = await World.CreateAsync();

        var invoice = await w.Billing().CreateInvoiceAsync(Invoice(w.Patient), w.Accountant.Id, default);
        var payment = await w.Billing().RecordPaymentAsync(new CreatePaymentRequest { InvoiceId = invoice.Id, Amount = 40m, Method = PaymentMethod.Cash }, w.Accountant.Id, default);

        await using var verify = w.NewContext();
        Assert.Equal(Types(NotificationType.InvoiceCreated, NotificationType.PaymentReceived), await w.TypesOfAsync(w.PatientUser, verify));
        Assert.Equal(Types(NotificationType.InvoiceCreated, NotificationType.PaymentReceived), await w.TypesOfAsync(w.Accountant2, verify));
        Assert.Empty(await w.NotificationsOfAsync(w.Accountant, verify));
        var paymentNote = (await w.NotificationsOfAsync(w.PatientUser, verify)).Single(n => n.Type == NotificationType.PaymentReceived);
        Assert.Equal(payment.Id, paymentNote.RelatedEntityId);
        Assert.Contains("Remaining balance", paymentNote.Message);

        await w.Billing().RecordPaymentAsync(new CreatePaymentRequest { InvoiceId = invoice.Id, Amount = 60m, Method = PaymentMethod.Card }, w.Accountant.Id, default);
        var last = (await w.NotificationsOfAsync(w.PatientUser, w.NewContext())).Last(n => n.Type == NotificationType.PaymentReceived);
        Assert.Contains("fully paid", last.Message);
    }

    [PostgresFact]
    public async Task AnOverpayment_IsRejected_AndNotNotified()
    {
        await using var w = await World.CreateAsync();
        var invoice = await w.Billing().CreateInvoiceAsync(Invoice(w.Patient), w.Accountant.Id, default);
        var before = await w.TotalNotificationsAsync();

        await Assert.ThrowsAsync<RequestValidationException>(() =>
            w.Billing().RecordPaymentAsync(new CreatePaymentRequest { InvoiceId = invoice.Id, Amount = 500m, Method = PaymentMethod.Cash }, w.Accountant.Id, default));

        await using var verify = w.NewContext();
        Assert.Equal(before, await w.TotalNotificationsAsync(verify));
        Assert.Equal(0, await verify.Payments.CountAsync());
    }

    // ---------- failed transactions ----------

    [PostgresFact]
    public async Task WhenTheDatabaseRejectsTheBusinessWrite_NoNotificationIsPersisted_OrPushed()
    {
        await using var w = await World.CreateAsync();

        // Discount larger than the subtotal => negative total => PostgreSQL check constraint fails at SaveChanges,
        // AFTER the notifications were staged in the same unit of work.
        await Assert.ThrowsAsync<DbUpdateException>(() => w.Billing().CreateInvoiceAsync(Invoice(w.Patient, discount: 999m), w.Accountant.Id, default));

        await using var verify = w.NewContext();
        Assert.Equal(0, await verify.Invoices.CountAsync());
        Assert.Equal(0, await w.TotalNotificationsAsync(verify));
        Assert.Empty(w.Broadcaster.Sent);
    }

    [PostgresFact]
    public async Task AfterAFailedOperation_TheSameOperationCanStillSucceed_WithExactlyOneSetOfNotifications()
    {
        await using var w = await World.CreateAsync();
        await Assert.ThrowsAsync<DbUpdateException>(() => w.Billing().CreateInvoiceAsync(Invoice(w.Patient, discount: 999m), w.Accountant.Id, default));

        await using var retryContext = w.NewContext();
        await w.Billing(retryContext).CreateInvoiceAsync(Invoice(w.Patient), w.Accountant.Id, default);

        await using var verify = w.NewContext();
        Assert.Equal(1, await verify.Invoices.CountAsync());
        Assert.Single(await w.NotificationsOfAsync(w.PatientUser, verify));
        Assert.Single(await w.NotificationsOfAsync(w.Accountant2, verify));
    }

    // ---------- pharmacy stock ----------

    [PostgresFact]
    public async Task WritingOffStockBelowTheReorderLevel_AlertsPharmacyOversight_OncePerOutstandingAlert()
    {
        await using var w = await World.CreateAsync();
        var (medicine, batch) = await w.AddMedicineAsync(quantity: 20, reorderLevel: 10);

        await w.Stock().AdjustStockAsync(batch.Id, new AdjustStockRequest { Type = PharmacyTransactionType.WriteOff, Quantity = 2, Reason = "damaged" }, w.Pharmacist.Id, default);
        Assert.Equal(0, await w.TotalNotificationsAsync(w.NewContext()));                       // 18 left - still above 10

        await w.Stock().AdjustStockAsync(batch.Id, new AdjustStockRequest { Type = PharmacyTransactionType.WriteOff, Quantity = 10, Reason = "recall" }, w.Pharmacist.Id, default);
        await using var verify = w.NewContext();
        Assert.Equal(Types(NotificationType.LowMedicineStock), await w.TypesOfAsync(w.Pharmacist, verify));
        Assert.Equal(Types(NotificationType.LowMedicineStock), await w.TypesOfAsync(w.HospitalAdmin, verify));
        Assert.Equal(Types(NotificationType.LowMedicineStock), await w.TypesOfAsync(w.SuperAdmin, verify));
        Assert.Empty(await w.NotificationsOfAsync(w.PatientUser, verify));

        await w.Stock().AdjustStockAsync(batch.Id, new AdjustStockRequest { Type = PharmacyTransactionType.WriteOff, Quantity = 1, Reason = "again" }, w.Pharmacist.Id, default);
        Assert.Single(await w.NotificationsOfAsync(w.Pharmacist, w.NewContext()));              // still one unread alert, not two
        Assert.Equal(medicine.Id, (await w.NotificationsOfAsync(w.Pharmacist, w.NewContext())).Single().RelatedEntityId);
    }

    [PostgresFact]
    public async Task DispensingStockBelowTheReorderLevel_AlertsPharmacyStaff()
    {
        await using var w = await World.CreateAsync();
        var (medicine, batch) = await w.AddMedicineAsync(quantity: 12, reorderLevel: 10);
        var prescription = await w.Prescriptions().CreateAsync(new CreatePrescriptionRequest
        {
            PatientId = w.Patient.Id, DoctorId = w.Doctor.Id,
            Items = [new CreatePrescriptionItemRequest { MedicineId = medicine.Id, Dosage = "1", Frequency = "d", DurationDays = 5, Quantity = 5 }],
        }, default);
        w.Db.ChangeTracker.Clear();

        await using var db = w.NewContext();
        var itemId = (await db.PrescriptionItems.SingleAsync(i => i.PrescriptionId == prescription.Id)).Id;
        await w.Dispensing(db).DispenseAsync(new DispenseRequest
        {
            PrescriptionId = prescription.Id,
            Items = [new DispenseItemRequest { PrescriptionItemId = itemId, Allocations = [new DispenseAllocationRequest { BatchId = batch.Id, Quantity = 5 }] }],
        }, w.Pharmacist.Id, default);

        await using var verify = w.NewContext();
        var types = await w.TypesOfAsync(w.Pharmacist, verify);
        Assert.Contains(NotificationType.LowMedicineStock, types);
        Assert.Contains(NotificationType.PrescriptionCreated, types);
        Assert.Contains(NotificationType.LowMedicineStock, await w.TypesOfAsync(w.HospitalAdmin, verify));
    }
}
