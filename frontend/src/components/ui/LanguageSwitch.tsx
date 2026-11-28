import { useLocale } from "../../i18n/LocaleProvider";

const options = [
  { id: "en", flag: "🇬🇧", labelKey: "english" },
  { id: "es", flag: "🇪🇸", labelKey: "spanish" },
] as const;

export function LanguageSwitch() {
  const { locale, setLocale, t } = useLocale();

  return (
    <div role="group" aria-label={t("language")} className="inline-flex gap-1">
      {options.map((option) => {
        const selected = locale === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            aria-label={t(option.labelKey)}
            onClick={() => setLocale(option.id)}
            className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-control border px-2.5 text-[13px] transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${selected ? "border-ink bg-surface text-ink" : "border-line bg-surface text-muted hover:text-ink"}`}
          >
            <span aria-hidden="true">{option.flag}</span>
            {option.id.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
