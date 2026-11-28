import { memo, type InputHTMLAttributes } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
};

export const Input = memo(function Input({ label, id, className = "", ...props }: InputProps) {
  const fieldId = id ?? props.name;
  return (
    <label htmlFor={fieldId} className="block min-w-0 text-[13px] text-muted">
      {label}
      <input
        id={fieldId}
        className={`mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:bg-bg ${className}`}
        {...props}
      />
    </label>
  );
});
