"use client";

import { useState } from "react";
import type { HourOut } from "@/lib/api";
import { formatPaise } from "@/lib/money";
import { hourLabel } from "@/lib/reports";

/** Orders by hour as a bar chart: one series, a hover/focus tooltip per bar. The
 * list of values stays available to screen readers (and in print) as a table. */
export function HourChart({ hours, tall = false }: { hours: HourOut[]; tall?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...hours.map((h) => h.orders));
  const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const ticks = [0, nice / 2, nice];
  const W = 100 / hours.length;
  const active = hover === null ? null : hours[hover];
  return (
    <div>
      <div className={`relative ${tall ? "h-64" : "h-52"}`} onMouseLeave={() => setHover(null)}>
        <div className="absolute top-2 right-0 bottom-7 left-0" aria-hidden>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 flex translate-y-1/2 items-center gap-2" style={{ bottom: `${(t / nice) * 100}%` }}>
              <span className="num w-6 text-right text-[0.8125rem] text-muted-foreground">{t}</span>
              <span className={`h-px flex-1 ${t === 0 ? "bg-input" : "bg-border"}`} />
            </div>
          ))}
        </div>
        <div className="absolute top-2 right-0 bottom-7 left-8 flex items-end">
          {hours.map((h, i) => (
            <button
              key={h.hour}
              type="button"
              className="group relative flex h-full items-end justify-center outline-none"
              style={{ width: `${W}%` }}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${hourLabel(h.hour)}: ${h.orders} order${h.orders === 1 ? "" : "s"}`}
            >
              <span
                className={`w-[70%] max-w-7 rounded-t-[6px] bg-chart-bar transition-opacity ${hover !== null && hover !== i ? "opacity-40" : ""} group-focus-visible:ring-2 group-focus-visible:ring-ring`}
                style={{ height: `${(h.orders / nice) * 100}%`, minHeight: h.orders ? 3 : 0 }}
              />
            </button>
          ))}
        </div>
        <div className="absolute right-0 bottom-0 left-8 flex" aria-hidden>
          {hours.map((h, i) => (
            <span key={h.hour} className="num text-center text-[0.8125rem] text-muted-foreground" style={{ width: `${W}%` }}>
              <span className={i % 4 === 0 ? "" : i % 2 === 0 ? "hidden sm:inline" : "hidden"}>{hourLabel(h.hour).replace(" ", "").toLowerCase()}</span>
            </span>
          ))}
        </div>
        {active && hover !== null && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
            style={{ left: `calc(2rem + (100% - 2rem) * ${(hover + 0.5) / hours.length})`, top: `calc(${(1 - active.orders / nice) * 100}% * 0.8 - 2.5rem)` }}
          >
            <p className="font-semibold">{hourLabel(active.hour)}–{hourLabel((active.hour + 1) % 24)}</p>
            <p className="num text-muted-foreground">{active.orders} order{active.orders === 1 ? "" : "s"} · {formatPaise(active.gross_paise)}</p>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Orders by hour</caption>
        <tbody>
          {hours.map((h) => (
            <tr key={h.hour}><th scope="row">{hourLabel(h.hour)}</th><td>{h.orders}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
