using Microsoft.AspNetCore.Http.HttpResults;
using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class JlptExamEndpoints
{
    public static RouteGroupBuilder MapJlptExamEndpoints(this RouteGroupBuilder api)
    {
        var exams = api.MapGroup("/exams/jlpt");

        exams.MapGet("/catalog", (JlptExamService svc) =>
            TypedResults.Ok(svc.GetCatalog()))
            .WithName("GetJlptExamCatalog")
            .WithSummary("Get JLPT N5-N1 exam blueprints, weakness counts, and learner attempt history");

        exams.MapGet("/generate", (string? level, string? mode, string? section, bool? strict, JlptExamService svc) =>
            TypedResults.Ok(svc.GenerateExam(level, mode, section, strict ?? false)))
            .WithName("GenerateJlptExam")
            .WithSummary("Generate a server-tracked JLPT exam paper without exposing answer keys");

        exams.MapPost("/submit", Results<Ok<JlptExamAttemptDetailDto>, ProblemHttpResult> (JlptExamSubmitRequest req, JlptExamService svc) =>
        {
            var (detail, error, statusCode) = svc.SubmitExam(req);
            if (detail is not null)
                return TypedResults.Ok(detail);

            return TypedResults.Problem(
                detail: error ?? "Không thể chấm điểm bài thi.",
                statusCode: statusCode,
                title: statusCode == StatusCodes.Status404NotFound ? "Exam Session Not Found" : "Exam Submission Error");
        })
            .WithName("SubmitJlptExam")
            .WithSummary("Grade a server-tracked JLPT exam session and return full review & Mondai analytics");

        exams.MapGet("/attempts/{id}", Results<Ok<JlptExamAttemptDetailDto>, NotFound> (string id, JlptExamService svc) =>
            svc.GetAttemptDetail(id) is { } detail
                ? TypedResults.Ok(detail)
                : TypedResults.NotFound())
            .WithName("GetJlptAttemptDetail")
            .WithSummary("Retrieve persisted score report, Mondai stats, and full answer review for a past attempt");

        return api;
    }
}
