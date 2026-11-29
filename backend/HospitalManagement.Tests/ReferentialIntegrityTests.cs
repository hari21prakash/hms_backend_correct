using HospitalManagement.Api.DTOs;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Services;
using Xunit;

namespace HospitalManagement.Tests;

/// <summary>Every workflow that references a patient must reject an id that does not exist.</summary>
public class ReferentialIntegrityTests
{
    private static readonly Guid MissingPatient = Guid.NewGuid();

    [Fact]
    public async Task Appointment_CannotBeCreatedForMissingPatient()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new AppointmentService(dbContext);

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateAsync(new CreateAppointmentRequest
        {
            PatientId = MissingPatient,
            DoctorId = Guid.NewGuid(),
            AppointmentDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1)),
            StartTime = new TimeOnly(9, 0),
            EndTime = new TimeOnly(9, 30)
        }, Guid.NewGuid(), CancellationToken.None));
    }

    [Fact]
    public async Task Admission_CannotBeCreatedForMissingPatient()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new AdmissionService(dbContext);

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateAsync(new CreateAdmissionRequest
        {
            PatientId = MissingPatient,
            DoctorId = Guid.NewGuid(),
            DepartmentId = Guid.NewGuid(),
            BedId = Guid.NewGuid()
        }, CancellationToken.None));
    }

    [Fact]
    public async Task Prescription_CannotBeCreatedForMissingPatient()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new PrescriptionService(dbContext);

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateAsync(new CreatePrescriptionRequest
        {
            PatientId = MissingPatient,
            DoctorId = Guid.NewGuid(),
            Items = [new CreatePrescriptionItemRequest { MedicineId = Guid.NewGuid(), Dosage = "1", Frequency = "daily" }]
        }, CancellationToken.None));
    }

    [Fact]
    public async Task LabOrder_CannotBeCreatedForMissingPatient()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new LaboratoryService(dbContext);

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateAsync(new CreateLabOrderRequest
        {
            PatientId = MissingPatient,
            DoctorId = Guid.NewGuid(),
            LabTestId = Guid.NewGuid()
        }, CancellationToken.None));
    }

    [Fact]
    public async Task Invoice_CannotBeCreatedForMissingPatient()
    {
        await using var dbContext = await TestSupport.CreateSeededContextAsync();
        var service = new BillingService(dbContext);

        await Assert.ThrowsAsync<NotFoundException>(() => service.CreateInvoiceAsync(new CreateInvoiceRequest
        {
            PatientId = MissingPatient,
            Items = [new CreateInvoiceItemRequest { Description = "Consultation", Quantity = 1, UnitPrice = 10m }]
        }, Guid.NewGuid(), CancellationToken.None));
    }
}
