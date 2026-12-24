namespace RabbitEars.Api;

/// <summary>
/// Keeps other websites from working the TV at home. Anyone on the home network may press the
/// buttons, but a page from elsewhere, open in a browser on that network, may not.
/// </summary>
/// <remarks>
/// Browsers let any page open a WebSocket to any address, and say which site the page came from in
/// the Origin header. Clients that are not browsers send no Origin and are let through. A site
/// that points its own name at the box (DNS rebinding) is not caught; docs/security.md accepts that. The demo
/// needs none of this: its rooms are public and made up by each visitor.
/// </remarks>
public static class SameSite
{
    /// <summary>Goes before the hub and the endpoints that change something.</summary>
    public static void UseSameSiteControls(this WebApplication app) =>
        app.Use(async (context, next) =>
        {
            var path = context.Request.Path;
            if ((path.StartsWithSegments("/hub") || path.StartsWithSegments("/api/rescan")) && !IsSameSite(context.Request))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return;
            }
            await next(context);
        });

    // The scheme is not compared: behind a proxy that adds HTTPS, the page is https and this request is http.
    private static bool IsSameSite(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        return origin.Length == 0
            || (Uri.TryCreate(origin, UriKind.Absolute, out var uri)
                && string.Equals(uri.Authority, request.Host.Value, StringComparison.OrdinalIgnoreCase));
    }
}
