import { ArchitectureReplay } from "./components/features/ArchitectureReplay";
import { DatabaseInspector } from "./components/features/DatabaseInspector";
import { ETagInspector } from "./components/features/ETagInspector";
import { LoginView } from "./components/features/LoginView";
import { OrderConsole } from "./components/features/OrderConsole";
import { SystemMonitor } from "./components/features/SystemMonitor";
import { useAuth } from "./hooks/useAuth";
import { useParallax } from "./hooks/useParallax";
import { Button } from "./components/ui/Button";
import { LanguageSwitch } from "./components/ui/LanguageSwitch";
import { useLocale } from "./i18n/LocaleProvider";

export function App() {
  const auth = useAuth();
  const { t } = useLocale();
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
        {t("skip")}
      </a>
      <header className="mx-auto flex max-w-[1120px] items-start justify-between gap-6 px-6 py-6">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">Pharma SAP</p>
          <h1 className="mt-2 max-w-[18ch] text-[32px] font-medium leading-9 tracking-[-0.03em]">{t("heroTitle")}</h1>
          <p className="mt-3 max-w-[68ch] text-[15px] leading-6">{t("heroPlain")}</p>
          <p className="mt-2 max-w-[68ch] text-[15px] leading-6 text-muted">{t("heroExpert")}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <p className="text-[13px] text-muted">
            {auth.profile.name} {auth.profile.role}
          </p>
          <LanguageSwitch />
          <Button tone="quiet" onClick={auth.logout}>
            {t("signOut")}
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1120px] px-6 pb-24">
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <OrderConsole />
          <SystemMonitor />
          <div className="reveal lg:col-span-2">
            <ETagInspector />
          </div>
        </div>
        <div className="mt-4">
          <ArchitectureReplay />
        </div>
        <div className="mt-4">
          <DatabaseInspector />
        </div>
      </main>
    </div>
  );
}
