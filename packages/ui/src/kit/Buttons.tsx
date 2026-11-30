import type { ComponentChildren, JSX } from "preact";
import { t, type Locale } from "@guildmark/core";

export type CodexButtonVariant = "primary" | "secondary" | "ghost";

export type CodexButtonProps = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "class"> & {
  readonly variant?: CodexButtonVariant;
  readonly class?: string;
};

export function CodexButton({ variant = "secondary", class: extra, type = "button", ...rest }: CodexButtonProps) {
  return <button {...rest} type={type} class={`gm-btn gm-btn-${variant}${extra ? ` ${extra}` : ""}`} />;
}

/** Vermilion manuscript rubric heading. */
export function Rubric({ children }: { readonly children: ComponentChildren }) {
  return (
    <h3 class="gm-rubric">
      <span class="gm-pilcrow" aria-hidden="true">
        ¶
      </span>
      {children}
    </h3>
  );
}

export function CloseButton({ locale, onClick }: { readonly locale: Locale; readonly onClick: () => void }) {
  return (
    <CodexButton variant="ghost" class="gm-close" onClick={onClick} aria-label={t("panel.close", locale)}>
      ✕
    </CodexButton>
  );
}

export function Meter({ label, value, max, note }: { label: string; value: number; max: number; note?: string }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div class="gm-meter">
      <span>{label}</span>
      <span class="gm-num">{note ?? `${value} / ${max}`}</span>
      <div class="gm-meter-track">
        <div class="gm-meter-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
      </div>
    </div>
  );
}

export function LocaleToggle({ locale, onChange }: { locale: Locale; onChange: (locale: Locale) => void }) {
  return (
    <div class="gm-segment" role="group" aria-label={t("hud.language", locale)}>
      {(["uk", "en"] as const).map((code) => (
        <CodexButton key={code} variant="ghost" aria-pressed={locale === code} onClick={() => onChange(code)}>
          {code.toUpperCase()}
        </CodexButton>
      ))}
    </div>
  );
}
