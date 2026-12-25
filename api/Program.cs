using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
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

var isBehindProxy = !string.IsNullOrWhiteSpace(cloudPort);

static string ResolveClientIp(HttpContext ctx, bool trustProxy)
{
    if (trustProxy)
    {
        var xff = ctx.Request.Headers["X-Forwarded-For"].ToString();
        if (!string.IsNullOrWhiteSpace(xff))
        {
            var parts = xff.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (parts.Length > 0) return parts[^1];
        }
    }
    return ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
}

builder.Services.AddProblemDetails();
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.ContentType = "application/json; charset=utf-8";
        await context.HttpContext.Response.WriteAsync(
            """{"error":"Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."}""",
            token);
    };

    options.AddPolicy("auth-strict", ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ResolveClientIp(ctx, isBehindProxy),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 12,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
            }));

    options.AddPolicy("write-api", ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ResolveClientIp(ctx, isBehindProxy),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 120,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
            }));
});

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
var dbInstance = app.Services.GetRequiredService<NihongoDatabase>();
ContentSqlSeeder.EnsureSeeded(dbInstance);
app.Services.GetRequiredService<AuthService>().EnsureSeededAdmin();

app.UseExceptionHandler();
app.UseResponseCompression();
app.UseCors();

// Security response headers & SPA HTML cache policy
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["X-Frame-Options"] = "DENY";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    ctx.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";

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

app.UseRateLimiter();

var guestIdRegex = new Regex(@"^[a-zA-Z0-9_-]{8,48}$", RegexOptions.Compiled);
app.Use(async (ctx, next) =>
{
    var token = AuthEndpoints.ExtractBearerToken(ctx.Request);
    var auth = ctx.RequestServices.GetRequiredService<AuthService>();
    var user = auth.ValidateToken(token);
    string? profileScope = null;
    if (user is not null)
    {
        ctx.Items[AuthEndpoints.AuthUserItemKey] = user;
        ctx.Items[AuthEndpoints.AuthTokenItemKey] = token;
        profileScope = $"user:{user.Id}";
    }
    else
    {
        var rawGuestId = ctx.Request.Headers["X-Guest-Id"].ToString().Trim();
        if (rawGuestId.Length > 0 && guestIdRegex.IsMatch(rawGuestId))
        {
            profileScope = $"guest:{rawGuestId}";
        }
    }
    using var _ = NihongoDatabase.UseProfileScope(profileScope);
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
