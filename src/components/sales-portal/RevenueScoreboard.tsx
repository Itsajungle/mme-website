"use client";

// Revenue scoreboard: each month's target against what actually came in, per rep or for the whole team.

import { useEffect, useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { SALES_REPS } from "@/lib/sales-portal/demo-data";
import { CUR } from "@/lib/demo-locale";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Row { rep_id: string; month: number; target: number | string; actual: number | string }

export function RevenueScoreboard({ stationId, filterRepId }: { stationId: string; filterRepId?: string | null }) {
  const year = new Date().getFullYear();
  const thisMonth = new Date().getMonth();
  const [rows, setRows] = useState<Row[]>([]);
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let off = false;
    fetch(`/api/sales-portal/targets?station=${encodeURIComponent(stationId)}&year=${year}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (!off) setRows((d.rows || []) as Row[]); })
      .catch(() => { if (!off) setErr("Could not load targets."); });
    return () => { off = true; };
  }, [stationId, year]);

  const rep = filterRepId ? SALES_REPS.find((r) => r.id === filterRepId) : null;

  // One rep's months, or every rep added together.
  const months = useMemo(
    () => MONTHS.map((label, m) => {
      const mine = rows.filter((r) => r.month === m && (!filterRepId || r.rep_id === filterRepId));
      return { label, target: mine.reduce((s, r) => s + (Number(r.target) || 0), 0), actual: mine.reduce((s, r) => s + (Number(r.actual) || 0), 0) };
    }),
    [rows, filterRepId]
  );

  const ytdTarget = months.slice(0, thisMonth + 1).reduce((s, m) => s + m.target, 0);
  const ytdActual = months.slice(0, thisMonth + 1).reduce((s, m) => s + m.actual, 0);
  const yearTarget = months.reduce((s, m) => s + m.target, 0);
  const max = Math.max(1, ...months.map((m) => Math.max(m.target, m.actual)));
  const empty = months.every((m) => m.target === 0 && m.actual === 0);

  async function setValue(month: number, field: "target" | "actual", value: number) {
    if (!filterRepId) return;
    const current = rows.find((r) => r.rep_id === filterRepId && r.month === month);
    const next = { rep_id: filterRepId, month, target: Number(current?.target) || 0, actual: Number(current?.actual) || 0, [field]: value };
    setRows((rs) => [...rs.filter((r) => !(r.rep_id === filterRepId && r.month === month)), next]);
    setErr("");
    try {
      const res = await fetch("/api/sales-portal/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ station: stationId, repId: filterRepId, year, month, target: next.target, actual: next.actual }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setErr("That change could not be saved. Try again.");
    }
  }

  const fmt = (v: number) => `${CUR()}${v.toLocaleString()}`;

  return (
    <div className="rounded-xl border border-border bg-bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-text">
            <TrendingUp size={16} className="text-accent" />
            Revenue Scoreboard
          </h3>
          <p className="text-xs text-text-muted">
            {rep ? `${rep.name}, ${year}` : `All reps, ${year}`}
            {yearTarget > 0 ? ` · target for the year ${fmt(yearTarget)}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {err && <span className="text-xs text-red-400">{err}</span>}
          {filterRepId ? (
            <button onClick={() => setEditing((v) => !v)} className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-text hover:border-accent">
              {editing ? "Done" : "Edit targets"}
            </button>
          ) : (
            <span className="text-[11px] text-text-muted">Choose a rep above to set their targets</span>
          )}
        </div>
      </div>

      {empty ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-text-muted">
          No targets set for {year} yet. {filterRepId ? "Press Edit targets to add them month by month." : "Choose a rep, then press Edit targets."}
        </p>
      ) : (
        <>
          <div className="flex items-end gap-2" style={{ height: 150 }}>
            {months.map((m, i) => {
              const hit = m.target > 0 && m.actual >= m.target;
              const behind = i < thisMonth && m.actual < m.target;
              return (
                <div key={m.label} className="flex flex-1 flex-col items-center gap-1" title={`${m.label}: target ${fmt(m.target)}, actual ${fmt(m.actual)}`}>
                  <div className="flex w-full items-end justify-center gap-1" style={{ height: 124 }}>
                    <div className="w-[38%] rounded-t bg-white/15" style={{ height: `${(m.target / max) * 100}%` }} />
                    <div className={cn("w-[38%] rounded-t", hit ? "bg-emerald-400" : behind ? "bg-red-400" : "bg-amber-400")} style={{ height: `${(m.actual / max) * 100}%` }} />
                  </div>
                  <span className={cn("text-[10px]", i === thisMonth ? "font-bold text-text" : "text-text-muted")}>{m.label}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 text-[10px] text-text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-white/15" /> Target</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-amber-400" /> Actual</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-emerald-400" /> Target hit</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-red-400" /> Behind</span>
            </div>
            <div className="flex items-center gap-6">
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-text-muted">Year to date</p>
                <p className="font-mono text-xl font-bold text-emerald-400">{fmt(ytdActual)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-text-muted">Target to date</p>
                <p className="font-mono text-xl font-bold text-text">{fmt(ytdTarget)}</p>
              </div>
            </div>
          </div>
        </>
      )}

      {editing && filterRepId && (
        <div className="rounded-lg border border-border bg-bg-deep p-4">
          <div className="grid grid-cols-[60px_1fr_1fr] gap-x-3 gap-y-2 sm:grid-cols-[60px_1fr_1fr_60px_1fr_1fr]">
            {[0, 1].map((col) => (
              <div key={col} className={col === 1 ? "hidden sm:contents" : "contents"}>
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Month</span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Target {CUR()}</span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Actual {CUR()}</span>
              </div>
            ))}
            {MONTHS.map((label, m) => {
              const r = rows.find((x) => x.rep_id === filterRepId && x.month === m);
              return (
                <div key={label} className="contents">
                  <span className={cn("self-center text-xs", m === thisMonth ? "font-bold text-text" : "text-text-secondary")}>{label}</span>
                  {(["target", "actual"] as const).map((f) => (
                    <input
                      key={f}
                      inputMode="numeric"
                      defaultValue={Number(r?.[f]) ? String(Number(r?.[f])) : ""}
                      placeholder="0"
                      onBlur={(e) => {
                        const v = Number(e.target.value.replace(/[^0-9]/g, "")) || 0;
                        if (v !== (Number(r?.[f]) || 0)) void setValue(m, f, v);
                      }}
                      className="w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text focus:border-accent focus:outline-none"
                    />
                  ))}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-text-muted">Each figure saves when you leave the box.</p>
        </div>
      )}
    </div>
  );
}
