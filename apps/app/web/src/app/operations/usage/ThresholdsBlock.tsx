import { useEffect, useRef, useState } from "react";
import { NumberField } from "../NumberField.tsx";
import { parseThreshold } from "../parse-threshold.ts";
import { ThresholdsForm, ThresholdsFrame } from "../ThresholdsFrame.tsx";
import type { SavedThresholds } from "../use-save-thresholds.ts";
import type { Thresholds } from "./api.ts";
import { usageCopy } from "./usage-copy.ts";
import { THRESHOLD_LIMITS } from "./usage-logic.ts";
import { useSaveUsageThresholds } from "./use-usage.ts";

const copy = usageCopy.form;
const frameCopy = {
  line: (t: Thresholds) => usageCopy.thresholds(t.startDays, t.idleDays),
  edit: usageCopy.edit,
  editLabel: usageCopy.editLabel,
  saved: copy.saved,
  savedStale: copy.savedStale,
};

interface ThresholdsBlockProps {
  /** Mốc của dữ liệu đang hiện. */
  readonly thresholds: Thresholds;
  /** Giờ của lần tải được gần nhất. */
  readonly updatedAt: number;
}

/** Dòng nêu hai mốc; bấm "Đổi mốc" thì form thay đúng chỗ đó. */
export function ThresholdsBlock({ thresholds, updatedAt }: ThresholdsBlockProps) {
  return (
    <ThresholdsFrame testId="usage-thresholds" thresholds={thresholds} updatedAt={updatedAt} copy={frameCopy} renderForm={(current, onSaved, onCancel) => <UsageForm thresholds={current} onSaved={onSaved} onCancel={onCancel} />} />
  );
}

interface UsageFormProps {
  readonly thresholds: Thresholds;
  readonly onSaved: (result: SavedThresholds<Thresholds>) => void;
  readonly onCancel: () => void;
}

function UsageForm({ thresholds, onSaved, onCancel }: UsageFormProps) {
  const save = useSaveUsageThresholds();
  const [start, setStart] = useState(String(thresholds.startDays));
  const [idle, setIdle] = useState(String(thresholds.idleDays));
  const [invalid, setInvalid] = useState({ start: false, idle: false });
  const startRef = useRef<HTMLInputElement>(null);
  const idleRef = useRef<HTMLInputElement>(null);
  useEffect(() => startRef.current?.focus(), []);
  const submit = (): void => {
    const startDays = parseThreshold(start, THRESHOLD_LIMITS.startDays);
    const idleDays = parseThreshold(idle, THRESHOLD_LIMITS.idleDays);
    setInvalid({ start: startDays === null, idle: idleDays === null });
    save.reset();
    if (startDays === null) return startRef.current?.focus();
    if (idleDays === null) return idleRef.current?.focus();
    save.mutate({ startDays, idleDays }, { onSuccess: onSaved });
  };
  const { startDays, idleDays } = THRESHOLD_LIMITS;
  return (
    <ThresholdsForm testId="usage-thresholds" copy={copy} saving={save.isPending} failed={save.isError} onSubmit={submit} onCancel={onCancel}>
      <NumberField text={copy.start} hint={copy.hint(startDays.min, startDays.max)} error={invalid.start ? copy.error(startDays.min, startDays.max) : null} inputRef={startRef} value={start} onChange={setStart} testId="usage-start-days" errorTestId="usage-start-error" />
      <NumberField text={copy.idle} hint={copy.hint(idleDays.min, idleDays.max)} error={invalid.idle ? copy.error(idleDays.min, idleDays.max) : null} inputRef={idleRef} value={idle} onChange={setIdle} testId="usage-idle-days" errorTestId="usage-idle-error" />
    </ThresholdsForm>
  );
}
