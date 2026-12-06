import { createRootRoute, HeadContent, Link, Outlet } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { ChartColumnIncreasing, FilePlus, LayoutDashboard } from "lucide-react";

const destinations = [
  {
    to: "/",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    to: "/applications/new",
    label: "New application",
    icon: FilePlus,
  },
  {
    to: "/model-performance",
    label: "Model performance",
    icon: ChartColumnIncreasing,
  },
] as const;

function RootLayout() {
  const reduceMotion = useReducedMotion();
  return (
    <div className="h-dvh bg-canvas font-sans text-neutral-900">
      <div className="flex h-full flex-col-reverse overflow-hidden bg-ink md:flex-row md:p-2 md:pl-0 md:shadow-xl">
        <HeadContent />
        <nav
          aria-label="Main navigation"
          className="flex shrink-0 items-center justify-around pb-[env(safe-area-inset-bottom)] md:w-20 md:flex-col md:justify-start md:gap-2 md:pt-3 md:pb-0"
        >
          <div className="flex w-20 shrink-0 justify-center md:mb-12 md:w-full">
            <img
              src={`${import.meta.env.BASE_URL}creditlens.svg`}
              alt="CreditLens"
              className="size-6 md:size-11"
            />
          </div>
          {destinations.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              title={label}
              activeOptions={{ exact: true }}
              activeProps={{ "aria-current": "page" }}
              className="relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 px-1 text-neutral-400 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-sky-200 aria-[current=page]:text-[#e1f2ff] md:min-h-12 md:w-full md:flex-none"
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      aria-hidden="true"
                      layoutId="active-nav-indicator"
                      transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }}
                      className="pointer-events-none absolute top-0 h-0.5 w-8 rounded-full bg-[#e1f2ff] md:top-3 md:bottom-3 md:left-0 md:h-auto md:w-0.5"
                    />
                  )}
                  <Icon aria-hidden="true" strokeWidth={1.65} className="size-5" />
                  <span className="text-center text-xs font-medium md:sr-only">
                    {label}
                  </span>
                </>
              )}
            </Link>
          ))}
        </nav>
        <main className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-b-2xl bg-white md:rounded-[1.55rem]">
          <div className="page-scroll h-full overflow-auto p-5 md:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export const Route = createRootRoute({ component: RootLayout });
