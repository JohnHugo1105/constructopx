using ConstructOPX.Domain.Common;
using ConstructOPX.Application.Common;
using ConstructOPX.Api.Startup;

var builder = WebApplication.CreateBuilder(args);

// CONSTRUCTOPX_DATABASE_CONNECTION is the documented way to supply the connection string (see .env.example); the standard
// ConnectionStrings__ConstructOpx setting works too. No connection string with a password is ever committed.
if (string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("ConstructOpx")) &&
    Environment.GetEnvironmentVariable("CONSTRUCTOPX_DATABASE_CONNECTION") is { Length: > 0 } fromEnvironment)
    builder.Configuration["ConnectionStrings:ConstructOpx"] = fromEnvironment;

// First-time setup outside Development needs a setup code. CONSTRUCTOPX_BOOTSTRAP_TOKEN supplies it (Bootstrap__Token works too).
if (string.IsNullOrWhiteSpace(builder.Configuration["Bootstrap:Token"]) &&
    Environment.GetEnvironmentVariable("CONSTRUCTOPX_BOOTSTRAP_TOKEN") is { Length: > 0 } setupCode)
    builder.Configuration["Bootstrap:Token"] = setupCode;

builder.Services.AddConstructOpxApi(builder.Configuration, builder.Environment);

var confirm = args.FirstOrDefault() == "confirm-plan";
if (confirm)
{
    if (args.Length != 4 || !Guid.TryParse(args[1], out var tenant) || tenant == Guid.Empty ||
        !Guid.TryParse(args[2], out _) || !long.TryParse(args[3], out _))
    {
        Console.Error.WriteLine("Use confirm-plan <tenant> <order> <centavos> and provide the verified reference on standard input.");
        Environment.ExitCode = 2;
        return;
    }
    builder.Services.AddSingleton<ICurrentUser>(new ManualSubscriptions.Operator(tenant));
}
var app = builder.Build();
if (confirm)
{
    try
    {
        await ManualSubscriptions.ConfirmAsync(app, args);
    }
    catch (Exception error)
    {
        Console.Error.WriteLine(error is DomainRuleException or NotFoundException or ConcurrencyConflictException or ValidationFailedException
            ? error.Message : "Confirmation failed. Check the verified reference and request status before retrying.");
        Environment.ExitCode = 1;
    }
    return;
}
if (!app.Environment.IsDevelopment() && string.IsNullOrWhiteSpace(app.Configuration["DataProtection:KeysPath"]))
    app.Logger.LogWarning("DataProtection:KeysPath is not set, so session keys are lost on every restart and everyone is signed out. " +
        "Point it at a persistent folder (docs/operations/deployment.md).");
app.UseConstructOpxPipeline();
app.MapConstructOpxEndpoints();
await app.MigrateIfRequestedAsync();
app.Run();

/// <summary>Made public so integration tests can start the application with WebApplicationFactory.</summary>
public partial class Program;
