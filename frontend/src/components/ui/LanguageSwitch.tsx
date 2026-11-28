import { useLocale } from "../../i18n/LocaleProvider";
import type { Locale } from "../../i18n/messages";

const nextLocale: Record<Locale, Locale> = { en: "es", es: "en" };

export function LanguageSwitch() {
  const { locale, setLocale, t } = useLocale();
  const next = nextLocale[locale];

  return (
    <button
      type="button"
      aria-label={next === "en" ? t("english") : t("spanish")}
      onClick={() => setLocale(next)}
      className="inline-flex h-6 w-9 shrink-0 cursor-pointer overflow-hidden rounded-control border border-line p-0 leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {next === "en" ? <FlagUk /> : <FlagEs />}
    </button>
  );
}

function FlagEs() {
  return (
    <svg viewBox="0 0 3 2" preserveAspectRatio="xMidYMid slice" className="block h-full w-full" aria-hidden="true">
      <rect width="3" height="2" fill="#AA151B" />
      <rect width="3" height="1" y="0.5" fill="#F1BF00" />
    </svg>
  );
}

function FlagUk() {
  return (
    <svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" className="block h-full w-full" aria-hidden="true">
      <clipPath id="flag-uk">
        <path d="M0,0 H60 V30 H0 Z" />
      </clipPath>
      <g clipPath="url(#flag-uk)">
        <path d="M0,0 V30 H60 V0 Z" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="4" />
        <path d="M30,0 V30 M0,15 H60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 V30 M0,15 H60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}
