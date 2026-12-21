namespace Timesheet.Models;

public class User
{
    public int Id { get; set; }
    public required string Email { get; set; }
    public required string PasswordHash { get; set; }

    /// <summary>IANA zone used to tell which day an entry belongs to, e.g. in MCP summaries.</summary>
    public string TimeZone { get; set; } = "Europe/Stockholm";

    /// <summary>Pre-selected on new entries when nothing else is chosen.</summary>
    public int? DefaultProjectId { get; set; }

    /// <summary>Day the vacation balance counts from; null when vacation isn't set up.</summary>
    public DateOnly? VacationStart { get; set; }
    /// <summary>Days left on VacationStart.</summary>
    public int VacationOpeningDays { get; set; }
    /// <summary>Days added at the start of each vacation year.</summary>
    public int VacationDaysPerYear { get; set; }
    /// <summary>Month (1–12) the vacation year starts in.</summary>
    public int VacationYearStartMonth { get; set; } = 4;
    /// <summary>Most days carried into the next vacation year; null = no limit.</summary>
    public int? VacationMaxSaved { get; set; }
    /// <summary>Start of the vacation year whose "days will be lost" warning was dismissed.</summary>
    public DateOnly? VacationWarningDismissed { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastSeenAt { get; set; }

    public DateTime? EmailVerifiedAt { get; set; }
    public string? EmailVerificationToken { get; set; }
    public DateTime? EmailVerificationTokenExpiry { get; set; }

    public string? PasswordResetToken { get; set; }
    public DateTime? PasswordResetTokenExpiry { get; set; }
}
