using Nihongo.Api.Infrastructure;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class CatalogEndpoints
{
    public static RouteGroupBuilder MapCatalogEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/health", (string? db, NihongoDatabase database) =>
        {
            var checkDb = string.Equals(db, "1", StringComparison.OrdinalIgnoreCase)
                || string.Equals(db, "true", StringComparison.OrdinalIgnoreCase);
            var (health, healthy) = database.CheckHealth(checkDb);
            return healthy
                ? Results.Ok(health)
                : Results.Json(health, statusCode: StatusCodes.Status503ServiceUnavailable);
        });

        api.MapGet("/kana", (CatalogService catalog) => Results.Ok(catalog.GetKana()));
        api.MapPost("/kana/{character}/remember", (string character, CatalogService catalog) =>
            Results.Ok(new { character, remembered = catalog.ToggleKanaRemembered(character) }));

        api.MapGet("/vocabulary", (string? q, string? level, int? page, int? pageSize, CatalogService catalog) =>
            Results.Ok(catalog.SearchVocabulary(q, level, page ?? 1, pageSize ?? 12)));

        api.MapGet("/kanji", (string? q, string? level, int? page, int? pageSize, CatalogService catalog) =>
            Results.Ok(catalog.SearchKanji(q, level, page ?? 1, pageSize ?? 24)));

        api.MapGet("/kanji/{character}", (string character, CatalogService catalog) =>
            catalog.GetKanjiDetail(character) is { } detail ? Results.Ok(detail) : Results.NotFound());

        api.MapGet("/kanji/{character}/context", (string character, string? text, int? index, CatalogService catalog) =>
            Results.Ok(catalog.GetKanjiContextCompounds(character, text, index ?? -1)));

        api.MapGet("/kanji/{character}/documents", (string character, CourseContentService courses) =>
            Results.Ok(courses.GetKanjiDocuments(character)));

        api.MapPost("/kanji/{character}/remember", (string character, CatalogService catalog) =>
            Results.Ok(new { character, remembered = catalog.ToggleKanjiRemembered(character) }));

        api.MapGet("/grammar", (string? q, string? level, int? page, int? pageSize, CatalogService catalog) =>
            Results.Ok(catalog.SearchGrammar(q, level, page ?? 1, pageSize ?? 10)));

        api.MapGet("/grammar/notebook", (string? lessonId, string? q, ReferenceContentService reference) =>
            Results.Ok(reference.GetNotebookGrammar(lessonId, q)));

        api.MapGet("/classroom/sources", (CourseContentService courses) =>
            Results.Ok(courses.GetClassroomSources()));

        api.MapGet("/classroom/asset/{dirName}/{folder}/{fileName}", (string dirName, string folder, string fileName, HttpResponse response, CourseContentService courses) =>
        {
            if (courses.ResolveClassroomAsset(dirName, folder, fileName) is not { } file)
                return Results.NotFound();
            response.Headers.CacheControl = "public, max-age=86400";
            return Results.File(file.Path, file.ContentType);
        });

        api.MapGet("/classroom/{sourceId}", (string sourceId, CourseContentService courses) =>
            courses.GetClassroomItems(sourceId) is { } items ? Results.Ok(items) : Results.NotFound());

        return api;
    }
}
