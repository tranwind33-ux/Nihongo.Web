namespace Nihongo.Api.Contracts;

public sealed record RegisterRequest(
    string Username,
    string Password,
    string? DisplayName = null,
    bool ImportGuestData = true);

public sealed record LoginRequest(
    string Username,
    string Password);

public sealed record AuthUserDto(
    string Id,
    string Username,
    string DisplayName,
    DateTimeOffset CreatedAtUtc,
    string Role = "user");

public sealed record AuthSessionResponse(
    string Token,
    AuthUserDto User);

public sealed record AuthMeResponse(
    bool Authenticated,
    AuthUserDto? User,
    string ProfileId);
