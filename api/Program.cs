using Nihongo.Api.Endpoints;
using Nihongo.Api.Infrastructure;
using Nihongo.Api.Services;

var builder = WebApplication.CreateBuilder(args);

var cloudPort = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(cloudPort))
{
    builder.Configuration["Urls"] = $"http://0.0.0.0:{cloudPort}";
    builder.WebHost.UseUrls($"http://0.0.0.0:{cloudPort}");
}

builder.Services.AddProblemDetails();
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);
builder.Services.AddSingleton<NihongoDatabase>();
builder.Services.AddSingleton<CatalogService>();
builder.Services.AddSingleton<GameProgressService>();
builder.Services.AddSingleton<ReviewService>();
builder.Services.AddSingleton<CourseContentService>();
builder.Services.AddSingleton<ReferenceContentService>();
builder.Services.AddSingleton<UserStateService>();
builder.Services.AddSingleton<JlptExamService>();
builder.Services.AddSingleton<AuthService>();
builder.Services.AddSingleton<AdminService>();
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5178")
              .AllowAnyHeader()
              .AllowAnyMethod());
});

var app = builder.Build();
ContentSqlSeeder.EnsureSeeded(app.Services.GetRequiredService<NihongoDatabase>());
app.UseExceptionHandler();
app.UseResponseCompression();
app.UseCors();
app.Use(async (ctx, next) =>
{
    var path = ctx.Request.Path.Value ?? "";
    if (!path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) && !path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase))
    {
        ctx.Response.Headers.CacheControl = "no-cache, no-store, must-revalidate";
        ctx.Response.Headers.Pragma = "no-cache";
    }
    await next();
});
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        var path = ctx.Context.Request.Path.Value ?? "";
        if (path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        }
    }
});

app.Use(async (ctx, next) =>
{
    var token = AuthEndpoints.ExtractBearerToken(ctx.Request);
    var auth = ctx.RequestServices.GetRequiredService<AuthService>();
    var user = auth.ValidateToken(token);
    if (user is not null)
    {
        ctx.Items[AuthEndpoints.AuthUserItemKey] = user;
        ctx.Items[AuthEndpoints.AuthTokenItemKey] = token;
    }
    using var _ = NihongoDatabase.UseProfileScope(user is not null ? $"user:{user.Id}" : null);
    await next();
});

var api = app.MapGroup("/api");
api.MapAuthEndpoints();
api.MapAdminEndpoints();
api.MapCatalogEndpoints();
api.MapLearningEndpoints();
api.MapJlptExamEndpoints();
api.MapGameEndpoints();
api.MapUserStateEndpoints();

app.MapFallbackToFile("index.html");
app.Run();

public partial class Program;
