using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class AuthEndpoints
{
    public const string AuthUserItemKey = "Nihongo.AuthUser";
    public const string AuthTokenItemKey = "Nihongo.AuthToken";

    public static RouteGroupBuilder MapAuthEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/auth/register", (RegisterRequest req, AuthService auth) =>
        {
            var (session, error) = auth.Register(req);
            return session is not null
                ? Results.Ok(session)
                : Results.BadRequest(new { error = error ?? "Không thể đăng ký tài khoản." });
        }).RequireRateLimiting("auth-strict");

        api.MapPost("/auth/login", (LoginRequest req, AuthService auth) =>
        {
            var (session, error) = auth.Login(req);
            return session is not null
                ? Results.Ok(session)
                : Results.Json(new { error = error ?? "Sai thông tin đăng nhập." }, statusCode: StatusCodes.Status401Unauthorized);
        }).RequireRateLimiting("auth-strict");

        api.MapGet("/auth/me", (HttpContext ctx, NihongoDatabase db) =>
        {
            var user = ctx.Items[AuthUserItemKey] as AuthUserDto;
            return Results.Ok(new AuthMeResponse(user is not null, user, db.ProfileId));
        });

        api.MapPost("/auth/logout", (HttpContext ctx, AuthService auth) =>
        {
            var token = ctx.Items[AuthTokenItemKey] as string;
            auth.Logout(token);
            return Results.NoContent();
        });

        return api;
    }

    public static string? ExtractBearerToken(HttpRequest req)
    {
        var header = req.Headers.Authorization.ToString();
        if (header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        {
            var token = header["Bearer ".Length..].Trim();
            return token.Length > 0 ? token : null;
        }
        return null;
    }
}
