import { CodexButton } from "./Buttons";

export interface StepperProps {
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

/** A 1..max counter. */
export function Stepper({ label, value, max, onChange }: StepperProps) {
  return (
    <div class="gm-choice" role="group" aria-label={label}>
      <span class="gm-aux">{label}</span>
      <div class="gm-price">
        <CodexButton aria-label={`${label} −`} disabled={value <= 1} onClick={() => onChange(value - 1)}>
          −
        </CodexButton>
        <strong class="gm-num gm-price-value">{value}</strong>
        <CodexButton aria-label={`${label} +`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </CodexButton>
      </div>
    </div>
  );
}
