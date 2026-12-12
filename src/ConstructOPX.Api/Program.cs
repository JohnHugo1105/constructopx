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
    builder.Services.AddSingleton<ICurrentUser>(new ManualSubscriptions.Operator(Guid.Parse(args[1])));
var app = builder.Build();
if (confirm)
{
    await ManualSubscriptions.ConfirmAsync(app, args);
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
