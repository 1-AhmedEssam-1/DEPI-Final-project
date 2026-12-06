import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

import type { ActivityDay } from "../services/overview";
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
// Both paths share x coordinates, including every day in either period.
const periods = [7, 30];
const positions = [...new Set(periods.flatMap(days =>
  Array.from({ length: days }, (_, i) => i / (days - 1)),
))].sort((a, b) => a - b);

function linePath(values: number[], maximum: number) {
  return positions.map((x, index) => {
    const day = x * (values.length - 1);
    const left = Math.floor(day);
    const height = values[left] + (values[Math.ceil(day)] - values[left]) * (day - left);
    return `${index === 0 ? "M" : "L"} ${x * 100} ${100 - height * 100 / maximum}`;
  }).join(" ");
}

export function ApplicationActivity({ activity }: { activity: ActivityDay[] }) {
  const [days, setDays] = useState(30);
  const reduceMotion = useReducedMotion();
  const transition = { duration: reduceMotion ? 0 : 0.35, ease: "easeInOut" } as const;
  const window = activity.slice(-days);
  const maximum = 4 * Math.max(1, Math.ceil(Math.max(...window.flatMap(day => [day.submitted, day.assessed])) / 4));
  const series = [
    { label: "Submitted", color: "#2563eb", values: window.map(day => day.submitted) },
    { label: "Assessed", color: "#0f766e", values: window.map(day => day.assessed) },
  ];
  const labels = window.map(day => dateFormat.format(new Date(day.date)));
  return (
    <section className="dashboard-panel mt-5" aria-labelledby="activity-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="activity-title" className="text-xl font-semibold">Application activity</h2>
          <p className="mt-1 text-sm text-slate-600">Daily applications · {labels[0]} – {labels.at(-1)}</p>
        </div>
        <div role="group" aria-label="Chart period" className="flex rounded-lg bg-slate-100 p-1">
          {periods.map(period => (
            <button key={period} aria-pressed={period === days} onClick={() => setDays(period)}
              className="rounded-md px-3 py-1.5 text-sm font-medium aria-pressed:bg-white aria-pressed:text-brand aria-pressed:shadow-sm">
              {period} days
            </button>
          ))}
        </div>
      </header>
      <div className="my-5 flex gap-5 text-sm">
        {series.map(item => <span key={item.label} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: item.color }} />{item.label}
        </span>)}
      </div>
      <div className="flex gap-3">
        <div aria-hidden="true" className="-my-2 flex flex-col justify-between text-xs text-slate-500">
          {[maximum, maximum * 0.75, maximum / 2, maximum / 4, 0].map(tick => <span key={tick}>{tick}</span>)}
        </div>
        <svg role="img" aria-label={`Daily submitted and assessed applications over ${days} days. Exact counts follow in Chart data.`}
          viewBox="0 0 100 100" preserveAspectRatio="none" className="h-44 w-full overflow-visible sm:h-52">
          <defs><linearGradient id="volume-fill" x2="0" y2="1">
            <stop stopColor="#3b82f6" stopOpacity=".25" /><stop offset="1" stopColor="#3b82f6" stopOpacity=".01" />
          </linearGradient></defs>
          {[0,25,50,75,100].map(y => <line key={y} x2="100" y1={y} y2={y} stroke="#e2e8f0" vectorEffect="non-scaling-stroke" />)}
          <motion.path initial={false} animate={{ d: linePath(series[0].values, maximum) + " L 100 100 L 0 100 Z" }}
            transition={transition} fill="url(#volume-fill)" />
          {series.map(item => <motion.path key={item.label} initial={false} animate={{ d: linePath(item.values, maximum) }}
            transition={transition} fill="none" stroke={item.color}
            strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
      </div>
      <div aria-hidden="true" className="mt-3 ml-5 flex justify-between text-xs text-slate-500">
        {Array.from(new Set([0, Math.floor(labels.length / 2), labels.length - 1])).map(index => <span key={index}>{labels[index]}</span>)}
      </div>
      <details className="mt-4 text-sm">
        <summary className="w-fit cursor-pointer text-slate-600">Chart data</summary>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead><tr><th>Date</th><th>Submitted</th><th>Assessed</th></tr></thead>
          <tbody>{labels.map((date, index) => <tr key={date} className="border-t border-slate-100">
            <th scope="row" className="py-1 font-normal">{date}</th><td>{series[0].values[index]}</td><td>{series[1].values[index]}</td>
          </tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}
