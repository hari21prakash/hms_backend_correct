using HospitalManagement.Api.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HospitalManagement.Tests;

public class NotificationMigrationTests
{
    [PostgresFact]
    public async Task TheMigrationSnapshot_MatchesTheModel()
    {
        await using var w = await World.CreateAsync();
        Assert.False(w.Db.Database.HasPendingModelChanges(), "Run 'dotnet ef migrations add' - the model and the migration snapshot differ.");
    }

    [PostgresFact]
    public async Task TheNotificationMigration_IsAdditive_AndKeepsExistingRows()
    {
        var admin = Environment.GetEnvironmentVariable(PostgresFactAttribute.EnvironmentVariable)!;
        var name = "hms_mig_" + Guid.NewGuid().ToString("N")[..10];
        await using (var c = new Npgsql.NpgsqlConnection(admin)) { await c.OpenAsync(); await new Npgsql.NpgsqlCommand($"CREATE DATABASE \"{name}\"", c).ExecuteNonQueryAsync(); }
        var cs = new Npgsql.NpgsqlConnectionStringBuilder(admin) { Database = name, Pooling = false }.ConnectionString;
        try
        {
            var options = new DbContextOptionsBuilder<HospitalManagement.Api.Data.AppDbContext>().UseNpgsql(cs).Options;
            await using var db = new HospitalManagement.Api.Data.AppDbContext(options);
            var migrator = Microsoft.EntityFrameworkCore.Infrastructure.AccessorExtensions.GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrator>(db.Database);

            await migrator.MigrateAsync("PatientAccountLinkAndOptionalDob");              // the schema production has today
            await db.Database.ExecuteSqlRawAsync(@"
INSERT INTO ""Roles"" (""Id"",""CreatedAt"",""Name"",""Description"",""IsSystemRole"") VALUES ('11111111-1111-1111-1111-111111111111', now(), 'R', 'R', false);
INSERT INTO ""Users"" (""Id"",""CreatedAt"",""Email"",""PasswordHash"",""FirstName"",""LastName"",""RoleId"",""IsActive"") VALUES ('22222222-2222-2222-2222-222222222222', now(), 'a@b.c', 'x', 'A', 'B', '11111111-1111-1111-1111-111111111111', true);
INSERT INTO ""Notifications"" (""Id"",""CreatedAt"",""UserId"",""Type"",""Title"",""Message"",""IsRead"") VALUES (gen_random_uuid(), now(), '22222222-2222-2222-2222-222222222222', 'General', 'old 1', 'm', false), (gen_random_uuid(), now(), '22222222-2222-2222-2222-222222222222', 'General', 'old 2', 'm', true);");

            await migrator.MigrateAsync();                                                  // apply the new migration on top of existing data

            Assert.Equal(2, await db.Notifications.CountAsync());
            Assert.Equal(2, await db.Notifications.CountAsync(n => n.DedupKey == null));
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());

            // Old rows (NULL key) never conflict; a keyed duplicate for the same user does.
            db.Notifications.Add(new Notification { UserId = Guid.Parse("22222222-2222-2222-2222-222222222222"), Title = "x", Message = "m", DedupKey = "k" });
            await db.SaveChangesAsync();
            db.Notifications.Add(new Notification { UserId = Guid.Parse("22222222-2222-2222-2222-222222222222"), Title = "y", Message = "m", DedupKey = "k" });
            await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());

            // ... and the migration can be rolled back without touching the other columns.
            db.ChangeTracker.Clear();
            await migrator.MigrateAsync("PatientAccountLinkAndOptionalDob");
            Assert.Equal(2, await db.Database.SqlQueryRaw<int>("SELECT COUNT(*)::int AS \"Value\" FROM \"Notifications\" WHERE \"Title\" LIKE 'old%'").SingleAsync());
        }
        finally
        {
            Npgsql.NpgsqlConnection.ClearAllPools();
            await using var c = new Npgsql.NpgsqlConnection(admin); await c.OpenAsync();
            await new Npgsql.NpgsqlCommand($"DROP DATABASE IF EXISTS \"{name}\" WITH (FORCE)", c).ExecuteNonQueryAsync();
        }
    }
}
