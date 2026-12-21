import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChartColumn, Clock, FolderKanban, LogOut, Palmtree, PiggyBank, Settings, X } from "lucide-react";
import { getMe, logout } from "../api/auth";
import { dismissVacationWarning, getRunning, getVacation } from "../api/data";
import { addDays, combine, formatTimer, secondsBetween } from "../lib/time";
import { useClickOutside } from "../lib/useClickOutside";

export default function Layout() {
  useTimerTitle();

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark"><Clock size={16} strokeWidth={2.5} /></span>
          timesheet
        </div>
        <UserMenu />
      </header>
      <aside className="sidebar">
        <NavLink to="/" end><Clock size={18} /><span>Tidrapport</span></NavLink>
        <div className="sidebar-section">Analysera</div>
        <NavLink to="/reports"><ChartColumn size={18} /><span>Rapporter</span></NavLink>
        <NavLink to="/timebank"><PiggyBank size={18} /><span>Tidsbank</span></NavLink>
        <NavLink to="/vacation"><Palmtree size={18} /><span>Semester</span></NavLink>
        <div className="sidebar-section">Hantera</div>
        <NavLink to="/projects"><FolderKanban size={18} /><span>Projekt</span></NavLink>
        <NavLink to="/settings"><Settings size={18} /><span>Inställningar</span></NavLink>
      </aside>
      <main className="content">
        <VacationWarning />
        <Outlet />
      </main>
    </div>
  );
}

// Shown on every page once the days over the carry-over cap no longer fit in
// the workdays left of the vacation year (with a week to spare); dismissable per year.
function VacationWarning() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["vacation"], queryFn: getVacation });
  const dismiss = useMutation({
    mutationFn: dismissVacationWarning,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["vacation"] }),
  });
  const w = data?.warning;
  if (!w) return null;

  const lastDay = addDays(combine(w.yearEnd, "00:00"), -1).toLocaleDateString("sv-SE", { day: "numeric", month: "long" });
  return (
    <div className="banner">
      <span>
        Du har {w.remaining} semesterdagar kvar men högst {w.maxSaved} kan sparas. Ta ut {w.lost} {w.lost === 1 ? "dag" : "dagar"} till
        senast {lastDay}, annars går de förlorade – det finns {w.freeWorkdays} lediga arbetsdagar kvar. <Link to="/vacation">Planera semester</Link>
      </span>
      <button className="btn btn-ghost btn-icon" aria-label="Dölj varningen" disabled={dismiss.isPending}
        onClick={() => dismiss.mutate(w.yearStart)}><X size={14} /></button>
    </div>
  );
}

// The running timer ticks in the browser tab's title, whichever page is open.
function useTimerTitle() {
  const { data: running = null } = useQuery({ queryKey: ["running"], queryFn: getRunning, refetchOnWindowFocus: true });
  useEffect(() => {
    if (!running) { document.title = "timesheet"; return; }
    const tick = () => { document.title = `${formatTimer(secondsBetween(running.start, null))} · timesheet`; };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [running]);
}

function UserMenu() {
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: getMe });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, open, useCallback(() => setOpen(false), []));

  return (
    <div className="picker user-menu" ref={ref}>
      <button className="avatar" onClick={() => setOpen(o => !o)} aria-label="Konto">
        {(me?.email ?? "").slice(0, 2).toUpperCase()}
      </button>
      {open && (
        <div className="dropdown dropdown-right">
          <div className="dropdown-group">{me?.email}</div>
          <button className="dropdown-item" onClick={logout}><LogOut size={14} /> Logga ut</button>
        </div>
      )}
    </div>
  );
}
