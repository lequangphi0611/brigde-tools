import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { NumberField } from "../NumberField.tsx";
import ops from "../Operations.module.css";
import { parseThreshold } from "../parse-threshold.ts";
import { ThresholdsForm, ThresholdsFrame } from "../ThresholdsFrame.tsx";
import type { SavedThresholds } from "../use-save-thresholds.ts";
import type { SpeedThresholds } from "./api.ts";
import { measuredText } from "./format.ts";
import { speedCopy } from "./speed-copy.ts";
import { useSaveSpeedThresholds } from "./use-speed.ts";
import styles from "./Speed.module.css";

const copy = speedCopy.form;
/** Mốc đo có sẵn và khoảng cho phép của server. */
const SLOW_MARKS_MS = [1_000, 2_000, 3_000, 5_000, 10_000];
const LIMITS = { slowPercent: { min: 1, max: 50 }, failedPercent: { min: 1, max: 50 }, waitMinutes: { min: 5, max: 240 } } as const;
const FIELDS = [
  { key: "slowPercent", testId: "speed-slow-percent", floor: copy.slowFloor },
  { key: "failedPercent", testId: "speed-failed-percent", floor: copy.failedFloor },
  { key: "waitMinutes", testId: "speed-wait-minutes", floor: null },
] as const;
type NumberKey = (typeof FIELDS)[number]["key"];

const frameCopy = {
  ...speedCopy.thresholds,
  line: (t: SpeedThresholds) => speedCopy.thresholds.line(measuredText(t.slowMs), t.slowPercent, t.failedPercent, t.waitMinutes),
};

/** Dòng nêu bốn ngưỡng; bấm "Đổi ngưỡng" thì form thay đúng chỗ đó. */
export function SpeedThresholdsBlock({ thresholds, updatedAt }: { readonly thresholds: SpeedThresholds; readonly updatedAt: number }) {
  return (
    <ThresholdsFrame testId="speed-thresholds" thresholds={thresholds} updatedAt={updatedAt} copy={frameCopy} renderForm={(current, onSaved, onCancel) => <SpeedForm thresholds={current} onSaved={onSaved} onCancel={onCancel} />} />
  );
}

interface SpeedFormProps {
  readonly thresholds: SpeedThresholds;
  readonly onSaved: (result: SavedThresholds<SpeedThresholds>) => void;
  readonly onCancel: () => void;
}

function SpeedForm({ thresholds, onSaved, onCancel }: SpeedFormProps) {
  const save = useSaveSpeedThresholds();
  const [slowMs, setSlowMs] = useState(thresholds.slowMs);
  const [values, setValues] = useState<Record<NumberKey, string>>({
    slowPercent: String(thresholds.slowPercent),
    failedPercent: String(thresholds.failedPercent),
    waitMinutes: String(thresholds.waitMinutes),
  });
  const [invalid, setInvalid] = useState<ReadonlySet<NumberKey>>(new Set());
  const select = useRef<HTMLSelectElement>(null);
  const slowPercent = useRef<HTMLInputElement>(null);
  const failedPercent = useRef<HTMLInputElement>(null);
  const waitMinutes = useRef<HTMLInputElement>(null);
  const inputs: Record<NumberKey, RefObject<HTMLInputElement>> = { slowPercent, failedPercent, waitMinutes };
  useEffect(() => select.current?.focus(), []);
  const submit = (): void => {
    const parsed = FIELDS.map(({ key }) => [key, parseThreshold(values[key], LIMITS[key])] as const);
    const wrong = parsed.filter(([, n]) => n === null).map(([key]) => key);
    setInvalid(new Set(wrong));
    save.reset();
    const first = wrong[0];
    if (first !== undefined) return inputs[first].current?.focus();
    const numbers = Object.fromEntries(parsed) as Record<NumberKey, number>;
    save.mutate({ slowMs, ...numbers }, { onSuccess: onSaved });
  };
  return (
    <ThresholdsForm testId="speed-thresholds" copy={copy} saving={save.isPending} failed={save.isError} onSubmit={submit} onCancel={onCancel}>
      <SlowMarkField selectRef={select} value={slowMs} onChange={setSlowMs} />
      {FIELDS.map(({ key, testId, floor }) => {
        const { min, max } = LIMITS[key];
        return (
          <NumberField
            key={key}
            text={copy[key]}
            hint={floor === null ? copy.range(min, max) : `${copy.range(min, max)} ${floor}`}
            error={invalid.has(key) ? copy.error(min, max) : null}
            inputRef={inputs[key]}
            value={values[key]}
            onChange={(value) => setValues((old) => ({ ...old, [key]: value }))}
            testId={testId}
            errorTestId={`${testId}-error`}
          />
        );
      })}
    </ThresholdsForm>
  );
}

function SlowMarkField({ selectRef, value, onChange }: { readonly selectRef: RefObject<HTMLSelectElement>; readonly value: number; readonly onChange: (ms: number) => void }) {
  const id = useId();
  return (
    <div className={ops.field}>
      <label className="t-label" htmlFor={id}>
        {copy.slowMs.label}
      </label>
      <p className={`${ops.sentence} t-body`}>
        {copy.slowMs.before}
        <select id={id} ref={selectRef} className={styles.select} data-testid="speed-slow-ms" value={value} onChange={(e) => onChange(Number(e.target.value))}>
          {SLOW_MARKS_MS.map((ms) => (
            <option key={ms} value={ms}>
              {copy.seconds(ms / 1_000)}
            </option>
          ))}
        </select>
      </p>
    </div>
  );
}
