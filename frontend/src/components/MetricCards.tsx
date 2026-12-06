import type { LucideIcon } from "lucide-react";

interface Metric {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
  background: string;
}

export function MetricCards({ metrics, columns = "md:grid-cols-3" }: { metrics: Metric[]; columns?: string }) {
  return (
    <dl className={`mt-8 grid gap-4 ${columns}`}>
      {metrics.map(({ label, value, detail, icon: Icon, background }) => (
        <div key={label} className="dashboard-panel">
          <dt className="flex items-center justify-between gap-3 text-sm font-medium">
            {label}
            <span className={`shrink-0 rounded-xl p-2 ${background}`}><Icon size={20} strokeWidth={1.6} aria-hidden="true" /></span>
          </dt>
          <dd className={`mt-2 font-semibold tracking-tight tabular-nums ${detail ? "text-2xl wrap-anywhere" : "text-4xl"}`}>
            {value}
            {detail && <span className="mt-1 block text-xs font-normal tracking-normal text-muted">{detail}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
