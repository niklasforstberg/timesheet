using Microsoft.EntityFrameworkCore;
using Timesheet.Data;
using Timesheet.Infrastructure;
using Timesheet.Models;
using Timesheet.Services;

namespace Timesheet.Endpoints;

// Vacation settings, the marked days and the balance per vacation year (see Services/Vacation.cs).
public static class VacationEndpoints
{
    // Warn when no more than this many spare workdays are left beyond the days that would be lost.
    private const int WarningMarginDays = 5;

    public static void MapVacationEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/vacation").RequireAuthorization();

        group.MapGet("/", async (ApplicationDbContext db, HttpContext context) =>
        {
            var userId = context.User.UserId();
            var user = await db.Users.FirstAsync(u => u.Id == userId);
            var zone = await TimeEntryEndpoints.UserZone(db, userId);
            var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, zone));
            var days = await db.VacationDays.Where(v => v.UserId == userId).Select(v => v.Date).OrderBy(d => d).ToListAsync();

            if (user.VacationStart is not { } start) return Results.Ok(new VacationDto(null, days, [], null));

            // Always one year ahead, for planning.
            var until = (days.Count > 0 && days[^1] > today ? days[^1] : today).AddYears(1);
            var years = Vacation.Years(user, days, until);

            WarningDto? warning = null;
            var current = years.FirstOrDefault(y => y.Start <= today && today < y.End);
            if (current is { Lost: > 0 } && user.VacationWarningDismissed != current.Start)
            {
                var free = Vacation.FreeWorkdays(today, current.End, days.ToHashSet());
                if (free <= current.Lost + WarningMarginDays)
                    warning = new WarningDto(current.Start, current.End, current.Remaining, user.VacationMaxSaved!.Value, current.Lost, free);
            }

            var settings = new SettingsDto(start, user.VacationOpeningDays, user.VacationDaysPerYear, user.VacationYearStartMonth, user.VacationMaxSaved);
            return Results.Ok(new VacationDto(settings, days, years, warning));
        });

        group.MapPut("/", async (SettingsDto request, ApplicationDbContext db, HttpContext context) =>
        {
            if (request.YearStartMonth is < 1 or > 12) return Results.BadRequest("Okänd månad.");
            if (request.DaysPerYear is < 0 or > 366) return Results.BadRequest("Ogiltigt antal dagar per år.");
            if (request.OpeningDays is < -366 or > 366) return Results.BadRequest("Ogiltigt antal dagar kvar.");
            if (request.MaxSaved is < 0 or > 366) return Results.BadRequest("Ogiltigt antal sparade dagar.");

            var userId = context.User.UserId();
            var user = await db.Users.FirstAsync(u => u.Id == userId);
            user.VacationStart = request.Start;
            user.VacationOpeningDays = request.OpeningDays;
            user.VacationDaysPerYear = request.DaysPerYear;
            user.VacationYearStartMonth = request.YearStartMonth;
            user.VacationMaxSaved = request.MaxSaved;
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        // Starting over, e.g. at a new job: the settings and every marked day go.
        group.MapDelete("/", async (ApplicationDbContext db, HttpContext context) =>
        {
            var userId = context.User.UserId();
            await db.VacationDays.Where(v => v.UserId == userId).ExecuteDeleteAsync();
            var user = await db.Users.FirstAsync(u => u.Id == userId);
            user.VacationStart = null;
            user.VacationOpeningDays = 0;
            user.VacationDaysPerYear = 0;
            user.VacationYearStartMonth = 4;
            user.VacationMaxSaved = null;
            user.VacationWarningDismissed = null;
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        group.MapPut("/days/{date}", async (DateOnly date, ApplicationDbContext db, HttpContext context) =>
        {
            var userId = context.User.UserId();
            var start = await db.Users.Where(u => u.Id == userId).Select(u => u.VacationStart).FirstAsync();
            if (start == null) return Results.BadRequest("Ställ in semester först.");
            if (date < start) return Results.BadRequest("Dagen ligger före semesterns startdatum.");
            if (!Vacation.IsWorkday(date)) return Results.BadRequest("Bara vardagar som inte är röda dagar kan vara semester.");

            if (!await db.VacationDays.AnyAsync(v => v.UserId == userId && v.Date == date))
            {
                db.VacationDays.Add(new VacationDay { UserId = userId, Date = date });
                await db.SaveChangesAsync();
            }
            return Results.NoContent();
        });

        group.MapDelete("/days/{date}", async (DateOnly date, ApplicationDbContext db, HttpContext context) =>
        {
            var userId = context.User.UserId();
            await db.VacationDays.Where(v => v.UserId == userId && v.Date == date).ExecuteDeleteAsync();
            return Results.NoContent();
        });

        // Hides the warning for the rest of that vacation year.
        group.MapPost("/warning/dismiss", async (DismissRequest request, ApplicationDbContext db, HttpContext context) =>
        {
            var userId = context.User.UserId();
            var user = await db.Users.FirstAsync(u => u.Id == userId);
            user.VacationWarningDismissed = request.YearStart;
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    public record SettingsDto(DateOnly Start, int OpeningDays, int DaysPerYear, int YearStartMonth, int? MaxSaved);
    public record DismissRequest(DateOnly YearStart);

    /// <summary>Lost: days over the cap when the year ends; FreeWorkdays: unmarked workdays left to take them on.</summary>
    public record WarningDto(DateOnly YearStart, DateOnly YearEnd, int Remaining, int MaxSaved, int Lost, int FreeWorkdays);

    public record VacationDto(SettingsDto? Settings, List<DateOnly> Days, List<Vacation.Year> Years, WarningDto? Warning);
}
