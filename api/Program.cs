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
app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");
api.MapCatalogEndpoints();
api.MapLearningEndpoints();
api.MapGameEndpoints();
api.MapUserStateEndpoints();

app.MapFallbackToFile("index.html");
app.Run();

public partial class Program;
