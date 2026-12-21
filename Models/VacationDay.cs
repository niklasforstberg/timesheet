namespace Timesheet.Models;

/// <summary>A whole weekday taken (or planned) as vacation.</summary>
public class VacationDay
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public DateOnly Date { get; set; }
}
