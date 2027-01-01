import type { CSSProperties } from "react";
import ops from "../Operations.module.css";
import type { HourRowDto } from "./api.ts";
import { errorsCopy } from "./errors-copy.ts";
import styles from "./Errors.module.css";
import { hoursView } from "./hours-logic.ts";

const copy = errorsCopy.hours;
/** Vạch lưới theo ngày và theo giờ; CSS chọn cái nào là hàng (cửa sổ hẹp thì xoay). */
const place = (day: number, hour: number): CSSProperties => ({ "--day": day, "--hour": hour }) as CSSProperties;

/** Lỗi hay xảy ra lúc nào: lưới ngày × giờ chỉ để nhìn, trình đọc màn hình đọc danh sách từng ngày. */
export function HoursBlock({ days }: { readonly days: readonly HourRowDto[] }) {
  const view = hoursView(days);
  return (
    <section className={ops.section} aria-labelledby="errors-hours-heading">
      <h2 id="errors-hours-heading" className="t-title-section">
        {copy.title}
      </h2>
      <p className="t-body" data-testid="errors-hours-summary">
        {view.summary}
      </p>
      <div className={`${styles.hours} t-meta`} style={{ "--hours": view.hours.length, "--days": view.rows.length } as CSSProperties} aria-hidden="true" data-testid="errors-hours">
        {view.hours.map((h, j) => (
          <span key={`h${h}`} className={`${styles.axis} ${ops.muted}`} style={place(1, j + 2)}>
            {copy.label(h)}
          </span>
        ))}
        {view.rows.map((row, i) => (
          <span key={row.day} className={`${styles.axis} ${styles.day} ${ops.muted}`} style={place(i + 2, 1)}>
            {row.label}
          </span>
        ))}
        {view.rows.flatMap((row, i) =>
          row.cells.map((cell, j) => (
            <span key={`${row.day} ${j}`} className={styles.hour} data-level={cell.level} style={place(i + 2, j + 2)}>
              {cell.count > 0 ? cell.count : null}
            </span>
          )),
        )}
      </div>
      <ul className="sr-only" data-testid="errors-hours-text">
        {view.sentences.map((sentence) => (
          <li key={sentence}>{sentence}</li>
        ))}
      </ul>
      <p className={`${ops.sub} t-meta`}>{copy.note}</p>
    </section>
  );
}
