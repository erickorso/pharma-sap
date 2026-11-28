import { memo, type HTMLAttributes } from "react";

type CardProps = HTMLAttributes<HTMLElement> & {
  title: string;
  lede?: string;
};

export const Card = memo(function Card({ title, lede, className = "", children, ...props }: CardProps) {
  return (
    <section
      className={`min-w-0 rounded-card border border-line bg-surface p-6 shadow-card ${className}`}
      {...props}
    >
      <h2 className="text-[22px] font-medium leading-7 tracking-[-0.02em]">{title}</h2>
      {lede ? <p className="mt-1 max-w-[46ch] text-muted">{lede}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
});
