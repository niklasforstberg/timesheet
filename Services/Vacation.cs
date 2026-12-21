using Timesheet.Models;

namespace Timesheet.Services;

// The vacation balance: from VacationStart there are VacationOpeningDays left;
// every marked day takes one. At the start of each vacation year what is left
// carries over, at most VacationMaxSaved, and VacationDaysPerYear is added.
public static class Vacation
{
    /// <summary>A weekday that isn't a holiday: the only kind of day that can be vacation.</summary>
    public static bool IsWorkday(DateOnly d) =>
        d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday) && SwedishHolidays.Name(d) == null;

    public static DateOnly YearStart(DateOnly d, int month) =>
        new(d.Month >= month ? d.Year : d.Year - 1, month, 1);

    /// <summary>End is exclusive. Opening is what the year starts with (carried + new days, or the
    /// opening balance in the first year); Lost is what the cap takes when the year ends.</summary>
    public record Year(DateOnly Start, DateOnly End, int Opening, int Used, int Remaining, int Lost);

    /// <summary>Every vacation year from the one VacationStart falls in through the one containing `until`.</summary>
    public static List<Year> Years(User u, IReadOnlyCollection<DateOnly> days, DateOnly until)
    {
        var years = new List<Year>();
        if (u.VacationStart is not { } start) return years;

        var opening = u.VacationOpeningDays;
        for (var y = YearStart(start, u.VacationYearStartMonth); y <= until; y = y.AddYears(1))
        {
            var end = y.AddYears(1);
            var used = days.Count(d => d >= start && d >= y && d < end);
            var remaining = opening - used;
            var carried = u.VacationMaxSaved is { } max ? Math.Min(remaining, max) : remaining;
            years.Add(new Year(y, end, opening, used, remaining, remaining - carried));
            opening = carried + u.VacationDaysPerYear;
        }
        return years;
    }

    /// <summary>Unmarked workdays from `today` to the end of its vacation year.</summary>
    public static int FreeWorkdays(DateOnly today, DateOnly end, IReadOnlySet<DateOnly> days)
    {
        var n = 0;
        for (var d = today; d < end; d = d.AddDays(1))
            if (IsWorkday(d) && !days.Contains(d)) n++;
        return n;
    }
}
