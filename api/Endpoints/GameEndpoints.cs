using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class GameEndpoints
{
    public static RouteGroupBuilder MapGameEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/game/pool", (string? topic, string? level, int? count, bool? weakOnly, GameProgressService gp) =>
            Results.Ok(gp.GetGamePool(topic, level, count ?? 36, weakOnly ?? false)));

        api.MapGet("/quiz/questions", (string? level, GameProgressService gp) =>
            Results.Ok(gp.CreateQuiz10(level)));

        api.MapPost("/quiz/attempt", (RecordQuizAttemptRequest request, GameProgressService gp) =>
        {
            gp.RecordQuizAttempt(request);
            return Results.NoContent();
        });

        api.MapPost("/weakness/record", (RecordWeaknessRequest request, GameProgressService gp) =>
        {
            gp.RecordWeakness(request);
            return Results.NoContent();
        });

        api.MapDelete("/weakness/{*itemKey}", (string itemKey, GameProgressService gp) =>
        {
            gp.DismissWeakness(Uri.UnescapeDataString(itemKey));
            return Results.NoContent();
        });

        api.MapGet("/progress", (GameProgressService gp) =>
            Results.Ok(gp.GetProgress()));

        return api;
    }
}
