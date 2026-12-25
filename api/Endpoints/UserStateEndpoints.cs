using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class UserStateEndpoints
{
    private const int MaxStatePayloadBytes = 512 * 1024;    // 512 KB per state document
    private const int MaxBackupPayloadBytes = 2 * 1024 * 1024; // 2 MB per backup import

    public static RouteGroupBuilder MapUserStateEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/user/state", (UserStateService state) =>
            Results.Ok(state.GetAllState()));

        api.MapPut("/user/state/{key}", (HttpContext ctx, string key, JsonElement payload, UserStateService state) =>
        {
            if (ctx.Request.ContentLength > MaxStatePayloadBytes || payload.GetRawText().Length > MaxStatePayloadBytes)
                return Results.Json(new { error = "Dữ liệu quá lớn (tối đa 512 KB)." }, statusCode: StatusCodes.Status413PayloadTooLarge);
            return state.SaveState(key, payload) ? Results.NoContent() : Results.BadRequest(new { error = "Unknown state key." });
        }).RequireRateLimiting("write-api");

        api.MapPost("/user/study-heartbeat", (StudyHeartbeatRequest req, UserStateService state) =>
            Results.Ok(state.RecordStudyHeartbeat(req.Seconds, req.Page)))
            .RequireRateLimiting("write-api");

        api.MapGet("/user/backup", (UserStateService state) =>
            Results.Ok(state.ExportBackup()));

        api.MapPost("/user/backup", (HttpContext ctx, JsonElement payload, UserStateService state) =>
        {
            if (ctx.Request.ContentLength > MaxBackupPayloadBytes || payload.GetRawText().Length > MaxBackupPayloadBytes)
                return Results.Json(new { error = "File sao lưu quá lớn (tối đa 2 MB)." }, statusCode: StatusCodes.Status413PayloadTooLarge);
            var restored = state.ImportBackup(payload);
            return restored > 0
                ? Results.Ok(new { restored })
                : Results.BadRequest(new { error = "Backup file contains no valid documents." });
        }).RequireRateLimiting("write-api");

        return api;
    }
}
