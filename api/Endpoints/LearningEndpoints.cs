using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Endpoints;

public static class LearningEndpoints
{
    public static RouteGroupBuilder MapLearningEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/vocabulary/minna", (ReferenceContentService reference) =>
            Results.Ok(reference.GetMinnaVocabLessons()));

        api.MapGet("/vocabulary/minna/{lessonId}", (string lessonId, ReferenceContentService reference) =>
            reference.GetMinnaVocabLesson(lessonId) is { } lesson ? Results.Ok(lesson) : Results.NotFound());

        api.MapGet("/sentences", (string? level, ReferenceContentService reference) =>
            Results.Ok(reference.GetSentences(level)));

        api.MapGet("/courses/n3", (CourseContentService courses) =>
            Results.Ok(courses.GetN3Course()));

        api.MapGet("/courses/n3/{lessonId}", (string lessonId, CourseContentService courses) =>
            courses.GetN3Lesson(lessonId) is { } lesson ? Results.Ok(lesson) : Results.NotFound());

        api.MapPost("/courses/n3/{lessonId}/complete", (string lessonId, CompleteLessonRequest req, CourseContentService courses) =>
        {
            courses.CompleteN3Lesson(lessonId, req);
            return Results.NoContent();
        });

        api.MapGet("/review", (ReviewService review) =>
            Results.Ok(review.GetReviewDeck()));

        api.MapPost("/review/add-batch", (AddReviewBatchRequest req, ReviewService review) =>
            Results.Ok(review.AddReviewBatch(req)));

        api.MapPost("/review/add-items", (AddReviewItemsRequest req, ReviewService review) =>
            TypedResults.Ok(review.AddReviewItems(req)))
            .WithName("AddReviewItems")
            .WithSummary("Push specific wrong or weak items directly into the learner's FSRS deck");

        api.MapPost("/review/rate", (RateReviewRequest req, ReviewService review) =>
            Results.Ok(review.RateReviewCard(req)));

        return api;
    }
}
