import type { LucideIcon } from "lucide-react";

interface Metric {
  label: string;
  value: string | number;
  icon: LucideIcon;
  background: string;
}

export function MetricCards({ metrics }: { metrics: Metric[] }) {
  return (
    <dl className="mt-8 grid gap-4 md:grid-cols-3">
      {metrics.map(({ label, value, icon: Icon, background }) => (
        <div key={label} className="dashboard-panel">
          <dt className="flex items-center justify-between gap-3 text-sm font-medium">
            {label}
            <span className={`rounded-xl p-2 ${background}`}><Icon size={20} strokeWidth={1.6} aria-hidden="true" /></span>
          </dt>
          <dd className="mt-2 text-4xl font-semibold tracking-tight tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
