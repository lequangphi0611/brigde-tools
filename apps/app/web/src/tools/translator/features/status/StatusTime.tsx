import { formatTime } from "../../../../shared/lib/format-time.ts";

interface StatusTimeProps {
  readonly iso: string;
  readonly now: Date;
  readonly testId?: string;
}

/** Giờ theo múi giờ trình duyệt qua `formatTime`, kèm `dateTime` ISO. */
export function StatusTime({ iso, now, testId }: StatusTimeProps) {
  return (
    <time dateTime={iso} data-testid={testId}>
      {formatTime(iso, now)}
    </time>
  );
}
