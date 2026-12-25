using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class AdminEndpoints
{
    public static RouteGroupBuilder MapAdminEndpoints(this RouteGroupBuilder api)
    {
        var admin = api.MapGroup("/admin");

        admin.MapGet("/overview", (HttpContext ctx, AdminService svc) =>
            RequireAdmin(ctx, out _) is { } err ? err : Results.Ok(svc.GetOverview()));

        admin.MapGet("/users", (HttpContext ctx, string? q, string? role, string? status, AdminService svc) =>
            RequireAdmin(ctx, out _) is { } err ? err : Results.Ok(svc.GetUsers(q, role, status)));

        admin.MapPost("/users", (HttpContext ctx, AdminCreateUserRequest req, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            var (created, msg) = svc.CreateUser(actor!, req);
            return created is not null ? Results.Ok(created) : Results.BadRequest(new { error = msg });
        });

        admin.MapGet("/users/{id}/detail", (HttpContext ctx, string id, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out _) is { } err) return err;
            return svc.GetUserDetail(id) is { } detail
                ? Results.Ok(detail)
                : Results.NotFound(new { error = "Không tìm thấy hồ sơ người dùng." });
        });

        admin.MapGet("/exam-results", (HttpContext ctx, string? level, string? type, string? q, int? limit, AdminService svc) =>
            RequireAdmin(ctx, out _) is { } err ? err : Results.Ok(svc.GetExamResults(level, type, q, limit ?? 80)));

        admin.MapPut("/users/{id}/role", (HttpContext ctx, string id, AdminUpdateRoleRequest req, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            var (ok, msg) = svc.UpdateUserRole(actor!, id, req.Role);
            return ok ? Results.NoContent() : Results.BadRequest(new { error = msg });
        });

        admin.MapPut("/users/{id}/status", (HttpContext ctx, string id, AdminToggleStatusRequest req, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            var (ok, msg) = svc.SetUserDisabled(actor!, id, req.IsDisabled);
            return ok ? Results.NoContent() : Results.BadRequest(new { error = msg });
        });

        admin.MapPost("/users/{id}/reset-password", (HttpContext ctx, string id, AdminResetPasswordRequest req, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            var (ok, msg) = svc.ResetUserPassword(actor!, id, req.NewPassword);
            return ok ? Results.NoContent() : Results.BadRequest(new { error = msg });
        });

        admin.MapPost("/users/{id}/revoke-sessions", (HttpContext ctx, string id, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            var (revoked, msg) = svc.RevokeUserSessions(actor!, id);
            return msg is null ? Results.Ok(new { revoked }) : Results.BadRequest(new { error = msg });
        });

        admin.MapDelete("/users/{id}", (HttpContext ctx, string id, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            var (ok, msg) = svc.DeleteUser(actor!, id);
            return ok ? Results.NoContent() : Results.BadRequest(new { error = msg });
        });

        admin.MapPost("/sessions/purge", (HttpContext ctx, AdminService svc) =>
        {
            if (RequireAdmin(ctx, out var actor) is { } err) return err;
            return Results.Ok(new { purged = svc.PurgeExpiredSessions(actor!) });
        });

        admin.MapGet("/audit-logs", (HttpContext ctx, int? limit, AdminService svc) =>
            RequireAdmin(ctx, out _) is { } err ? err : Results.Ok(svc.GetAuditLogs(limit ?? 50)));

        return api;
    }

    private static IResult? RequireAdmin(HttpContext ctx, out AuthUserDto? actor)
    {
        actor = ctx.Items[AuthEndpoints.AuthUserItemKey] as AuthUserDto;
        if (actor is null)
            return Results.Json(new { error = "Vui lòng đăng nhập tài khoản quản trị." }, statusCode: StatusCodes.Status401Unauthorized);
        if (!string.Equals(actor.Role, "admin", StringComparison.OrdinalIgnoreCase))
            return Results.Json(new { error = "Tài khoản này không có quyền quản trị." }, statusCode: StatusCodes.Status403Forbidden);
        return null;
    }
}
