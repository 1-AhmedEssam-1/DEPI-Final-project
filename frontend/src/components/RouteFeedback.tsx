import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

export function RouteError({ error }: ErrorComponentProps) {
  const router = useRouter();
  return <section role="alert" className="dashboard-panel">
    <h1 className="text-xl font-semibold">Couldn’t load this page</h1>
    <p className="my-4">{error instanceof Error ? error.message : "Please try again."}</p>
    <button className="application-primary" onClick={() => void router.invalidate()}>Retry</button>
  </section>;
}

export function NotFound() {
  return <section className="dashboard-panel">
    <h1 className="mb-4 text-xl font-semibold">Page not found</h1>
    <Link to="/" className="text-brand underline">Back to overview</Link>
  </section>;
}

export function Pending() {
  return <p role="status" className="dashboard-panel">Loading…</p>;
}

export function RequestError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 text-sm">
    <p>{error.message}</p>
    <button type="button" className="font-medium text-brand underline" onClick={onRetry}>Retry</button>
  </div>;
}
