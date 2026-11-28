import { memo, type ButtonHTMLAttributes } from "react";
import { useLocale } from "../../i18n/LocaleProvider";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "quiet";
  pending?: boolean;
};

const tones = {
  primary:
    "bg-accent text-on-accent hover:bg-accent-press disabled:bg-line disabled:text-muted",
  quiet: "bg-surface text-ink border border-line hover:bg-bg disabled:text-muted",
} as const;

export const Button = memo(function Button({
  tone = "primary",
  pending = false,
  className = "",
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  const { t } = useLocale();
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending}
      className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-control px-4 text-[15px] transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px disabled:cursor-not-allowed ${tones[tone]} ${className}`}
      {...props}
    >
      {pending ? t("sending") : children}
    </button>
  );
});
