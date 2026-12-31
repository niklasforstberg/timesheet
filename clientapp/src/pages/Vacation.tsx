import { useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import {
  getHolidays, getVacation, resetVacation, saveVacation, setVacationDay, type Vacation, type VacationYear,
} from "../api/data";
import Modal from "../components/Modal";
import { addDays, combine, dayKey, isoWeek } from "../lib/time";

const WEEKDAYS = ["mån", "tis", "ons", "tor", "fre", "lör", "sön"];
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("sv-SE", { month: "long" }));

// A vacation year as twelve month calendars: click a workday to mark it as
// vacation or not. The balance and its rules live on the server (Services/Vacation.cs).
export default function VacationPage() {
  const { data, isLoading } = useQuery({ queryKey: ["vacation"], queryFn: getVacation });
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const years = data?.years ?? [];
  const today = dayKey(new Date());
  const current = years.find(y => y.start <= today && today < y.end) ?? years[0];
  const year = years.find(y => y.start === picked) ?? current;
  const index = year ? years.indexOf(year) : -1;

  return (
    <>
      <div className="page-header report-header">
        {year ? (
          <div className="month-nav">
            <button className="btn btn-ghost btn-icon" aria-label="Föregående semesterår" disabled={index <= 0}
              onClick={() => setPicked(years[index - 1].start)}><ChevronLeft size={18} /></button>
            <h1>Semester {yearLabel(year)}</h1>
            <button className="btn btn-ghost btn-icon" aria-label="Nästa semesterår" disabled={index >= years.length - 1}
              onClick={() => setPicked(years[index + 1].start)}><ChevronRight size={18} /></button>
            {year !== current && <button className="btn btn-ghost" onClick={() => setPicked(null)}>Detta semesterår</button>}
          </div>
        ) : <h1>Semester</h1>}
        {data?.settings && <button className="btn" onClick={() => setEditing(true)}><Settings size={14} /> Inställningar</button>}
      </div>

      {!isLoading && !data?.settings && (
        <div className="card empty">
          <p>Ange hur många semesterdagar du har per år och hur många du har kvar nu.</p>
          <button className="btn btn-primary" onClick={() => setEditing(true)}>Ställ in semester</button>
        </div>
      )}
      {data?.settings && year && <Year vacation={data} year={year} />}

      {editing && <SettingsModal vacation={data!} onClose={() => setEditing(false)} />}
    </>
  );
}

function Year({ vacation, year }: { vacation: Vacation; year: VacationYear }) {
  const qc = useQueryClient();
  const first = combine(year.start, "00:00");
  const months = Array.from({ length: 12 }, (_, i) => new Date(first.getFullYear(), first.getMonth() + i, 1));
  const holidays = new Map(useQueries({
    queries: [...new Set(months.map(m => m.getFullYear()))].map(y =>
      ({ queryKey: ["holidays", y], queryFn: () => getHolidays(y), staleTime: Infinity })),
  }).flatMap(q => q.data ?? []).map(h => [h.date, h.name]));
  const days = new Set(vacation.days);
  const start = vacation.settings!.start;
  const today = dayKey(new Date());

  const toggle = useMutation({
    mutationFn: (key: string) => setVacationDay(key, !days.has(key)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["vacation"] });
      qc.invalidateQueries({ queryKey: ["timebank"] });
    },
  });

  const isWorkday = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6 && !holidays.has(dayKey(d));
  const workdays = (m: Date) => {
    let n = 0;
    for (let d = m; d.getMonth() === m.getMonth(); d = addDays(d, 1)) if (isWorkday(d) && !days.has(dayKey(d))) n++;
    return n;
  };
  const yearWorkdays = months.reduce((s, m) => s + workdays(m), 0);
  const lastDay = addDays(combine(year.end, "00:00"), -1).toLocaleDateString("sv-SE", { day: "numeric", month: "long" });

  return (
    <>
      <div className="report-stats">
        <div className="stat">
          <div className="stat-label">Kvar</div>
          <div className={`stat-value${year.remaining < 0 ? " neg" : ""}`}>{year.remaining} {plural(year.remaining)}</div>
          {year.lost > 0 && <div className="small neg">{year.lost} över taket – går förlorade efter {lastDay}</div>}
        </div>
        <div className="stat">
          <div className="stat-label">{year.start <= start ? "Kvar vid start" : "Ingående (sparade + årets)"}</div>
          <div className="stat-value">{year.opening} {plural(year.opening)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Arbetsdagar</div>
          <div className="stat-value">{yearWorkdays}</div>
        </div>
      </div>

      {toggle.error && <div className="alert alert-error">{toggle.error.message}</div>}
      <div className="vac-months">
        {months.map(m => {
          const lead = (m.getDay() + 6) % 7;
          const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
          for (let d = m; d.getMonth() === m.getMonth(); d = addDays(d, 1)) cells.push(d);
          // Each row starts with its week number.
          const items = cells.flatMap((d, i) => i % 7 === 0 ? [isoWeek(addDays(m, i - lead)), d] : [d]);
          return (
            <div key={dayKey(m)} className="card vac-month">
              <div className="vac-month-head">
                <span className="vac-month-name">{m.toLocaleDateString("sv-SE", { month: "long", year: "numeric" })}</span>
                <span className="muted small">{workdays(m)} arbetsdagar</span>
              </div>
              <div className="vac-grid">
                <div />
                {WEEKDAYS.map((w, i) => <div key={w} className={`vac-day-name${i >= 5 ? " red" : ""}`}>{w.slice(0, 2)}</div>)}
                {items.map((d, i) => {
                  if (typeof d === "number") return <div key={`w${i}`} className="vac-week">v{d}</div>;
                  if (!d) return <div key={`x${i}`} />;
                  const key = dayKey(d);
                  const holiday = holidays.get(key);
                  const on = days.has(key);
                  const canToggle = isWorkday(d) && key >= start;
                  const label = d.toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" });
                  return (
                    <button key={key} type="button" disabled={!canToggle || toggle.isPending}
                      className={`vac-day${on ? " on" : ""}${isWorkday(d) ? "" : " red"}${key === today ? " today" : ""}`}
                      title={holiday ? `${label} (${holiday})` : on ? `${label}: semester` : label}
                      aria-pressed={canToggle ? on : undefined}
                      onClick={() => toggle.mutate(key)}>
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function SettingsModal({ vacation, onClose }: { vacation: Vacation; onClose: () => void }) {
  const qc = useQueryClient();
  const s = vacation.settings;
  const [perYear, setPerYear] = useState(String(s?.daysPerYear ?? 25));
  const [month, setMonth] = useState(s?.yearStartMonth ?? 4);
  const [maxSaved, setMaxSaved] = useState(s?.maxSaved == null ? "" : String(s.maxSaved));
  const [start, setStart] = useState(s?.start ?? dayKey(new Date()));
  const [opening, setOpening] = useState(String(s?.openingDays ?? 0));
  const [confirmReset, setConfirmReset] = useState(false);

  const int = (t: string) => /^-?\d+$/.test(t.trim()) ? Number(t) : null;
  const valid = int(perYear) !== null && int(perYear)! >= 0 && int(opening) !== null && start !== ""
    && (maxSaved.trim() === "" || (int(maxSaved) !== null && int(maxSaved)! >= 0));

  const done = () => {
    qc.invalidateQueries({ queryKey: ["vacation"] });
    qc.invalidateQueries({ queryKey: ["timebank"] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => saveVacation({
      start, openingDays: int(opening)!, daysPerYear: int(perYear)!, yearStartMonth: month,
      maxSaved: maxSaved.trim() === "" ? null : int(maxSaved),
    }),
    onSuccess: done,
  });
  const reset = useMutation({ mutationFn: resetVacation, onSuccess: done });

  return (
    <Modal open onClose={onClose} title="Semester – inställningar"
      footer={<>
        {s && (confirmReset
          ? <button className="btn btn-danger" style={{ marginRight: "auto" }} onClick={() => reset.mutate()}>Bekräfta nollställning</button>
          : <button className="btn btn-danger-ghost" style={{ marginRight: "auto" }} onClick={() => setConfirmReset(true)}>Nollställ</button>)}
        <button className="btn btn-ghost" onClick={onClose}>Avbryt</button>
        <button className="btn btn-primary" disabled={!valid || save.isPending} onClick={() => save.mutate()}>Spara</button>
      </>}>
      {(save.error || reset.error) && <div className="alert alert-error">{(save.error ?? reset.error)!.message}</div>}
      {confirmReset && <div className="alert alert-error">Inställningarna och alla markerade semesterdagar tas bort, t.ex. när du byter jobb.</div>}
      <div className="field-group">
        <label className="field-label" htmlFor="vac-per-year">Semesterdagar per år</label>
        <input id="vac-per-year" className="field" inputMode="numeric" value={perYear} onChange={e => setPerYear(e.target.value)} />
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="vac-month">Semesteråret börjar</label>
        <select id="vac-month" className="field" value={month} onChange={e => setMonth(Number(e.target.value))}>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>1 {name}</option>)}
        </select>
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="vac-max">Max sparade dagar till nästa år (tomt = ingen gräns)</label>
        <input id="vac-max" className="field" inputMode="numeric" value={maxSaved} onChange={e => setMaxSaved(e.target.value)} />
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="vac-start">Räkna från</label>
        <input id="vac-start" className="field" type="date" value={start} onChange={e => setStart(e.target.value)} />
      </div>
      <div className="field-group">
        <label className="field-label" htmlFor="vac-opening">Semesterdagar kvar den dagen</label>
        <input id="vac-opening" className="field" inputMode="numeric" value={opening} onChange={e => setOpening(e.target.value)} />
      </div>
    </Modal>
  );
}

function yearLabel(y: VacationYear): string {
  const a = Number(y.start.slice(0, 4)), b = Number(y.end.slice(0, 4));
  return y.start.slice(5) === "01-01" ? String(a) : `${a}/${String(b).slice(2)}`;
}

const plural = (n: number) => Math.abs(n) === 1 ? "dag" : "dagar";
