using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class UserStateEndpoints
{
    public static RouteGroupBuilder MapUserStateEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/user/state", (UserStateService state) =>
            Results.Ok(state.GetAllState()));

        api.MapPut("/user/state/{key}", (string key, JsonElement payload, UserStateService state) =>
            state.SaveState(key, payload) ? Results.NoContent() : Results.BadRequest(new { error = "Unknown state key." }));

        api.MapPost("/user/study-heartbeat", (StudyHeartbeatRequest req, UserStateService state) =>
            Results.Ok(state.RecordStudyHeartbeat(req.Seconds, req.Page)));

        api.MapGet("/user/backup", (UserStateService state) =>
            Results.Ok(state.ExportBackup()));

        api.MapPost("/user/backup", (JsonElement payload, UserStateService state) =>
        {
            var restored = state.ImportBackup(payload);
            return restored > 0
                ? Results.Ok(new { restored })
                : Results.BadRequest(new { error = "Backup file contains no valid documents." });
        });

        return api;
    }
}
