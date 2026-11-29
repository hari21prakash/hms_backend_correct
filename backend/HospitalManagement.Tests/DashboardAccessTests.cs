using System.Security.Claims;
using HospitalManagement.Api.Controllers;
using HospitalManagement.Api.Exceptions;
using HospitalManagement.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace HospitalManagement.Tests;

public class DashboardAccessTests
{
    private static async Task<DashboardController> CreateControllerAsync(string role)
    {
        var dbContext = await TestSupport.CreateSeededContextAsync();
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Role, role)], "test");
        return new DashboardController(new DashboardService(dbContext))
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) }
            }
        };
    }

    [Fact]
    public async Task Patient_CannotReadHospitalWideSummary()
    {
        var controller = await CreateControllerAsync("Patient");
        await Assert.ThrowsAsync<ForbiddenException>(() => controller.GetSummary(CancellationToken.None));
    }

    [Fact]
    public async Task Staff_CanReadSummary()
    {
        var controller = await CreateControllerAsync("Hospital Admin");
        var result = await controller.GetSummary(CancellationToken.None);
        Assert.IsType<OkObjectResult>(result);
    }
}
