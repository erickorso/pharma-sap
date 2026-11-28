import { ETagInspector } from "./components/features/ETagInspector";
import { LoginView } from "./components/features/LoginView";
import { OrderConsole } from "./components/features/OrderConsole";
import { SystemMonitor } from "./components/features/SystemMonitor";
import { useAuth } from "./hooks/useAuth";
import { useParallax } from "./hooks/useParallax";
import { Button } from "./components/ui/Button";

export function App() {
  const auth = useAuth();
  const wash = useParallax<HTMLDivElement>();

  if (!auth.profile) {
    return <LoginView />;
  }

  return (
    <div className="relative">
      <div ref={wash} className="wash pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[140vh]" aria-hidden="true" />
      <a
        href="#console"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to the order
      </a>
      <header className="mx-auto flex max-w-[1120px] items-center justify-between px-6 py-6">
        <p className="text-[15px]">Pharma SAP</p>
        <div className="flex items-center gap-3">
          <p className="text-[13px] text-muted">
            {auth.profile.name} {auth.profile.role}
          </p>
          <Button tone="quiet" onClick={auth.logout}>
            Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1120px] px-6 pb-24">
        <h1 className="max-w-[16ch] text-[32px] font-medium leading-9 tracking-[-0.03em]">
          Place one order. Keep one row.
        </h1>
        <p className="mt-3 max-w-[42ch] text-muted">The API returns 202. Celery closes the transfer against the SAP mock.</p>
        <div className="mt-10 grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <OrderConsole />
          <SystemMonitor />
          <div className="reveal lg:col-span-2">
            <ETagInspector />
          </div>
        </div>
      </main>
    </div>
  );
}
