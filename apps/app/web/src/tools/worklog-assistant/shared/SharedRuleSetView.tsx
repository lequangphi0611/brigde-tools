import { useId } from "react";
import type { SharedRuleSetDto } from "./shared-rule-set-dto.ts";
import { sharedRowView, viewCopy } from "./shared-rule-set-view.ts";
import styles from "./SharedRuleSetView.module.css";

interface SharedRuleSetViewProps {
  readonly ruleSet: SharedRuleSetDto;
  /** Tiền tố testid: `worklog-share-preview` (hộp xem trước của chủ) | `worklog-shared-detail` (chi tiết của người xem). */
  readonly testIdPrefix: string;
  /** Có heading tên bộ + "Người share" + "Phiên bản N" (hộp xem trước); chi tiết đã có các dòng đó ở đầu trang. */
  readonly withHeader: boolean;
  /** Cấp heading của tên bộ; heading từng dự án thấp hơn một cấp khi có header, bằng cấp này khi không. */
  readonly headingLevel: 2 | 3;
}

type HeadingTag = "h2" | "h3" | "h4";
const tagOf = (level: number): HeadingTag => (level <= 2 ? "h2" : level === 3 ? "h3" : "h4");

/**
 * Nội dung chỉ đọc một bộ rule được share (100 mục UI): instruction chữ thuần (`pre-wrap`, không Markdown), bảng dự án `ul`/`li` có heading,
 * mỗi dự án một `dl` nhãn–giá trị. Dùng chung cho hộp xem trước của chủ và trang chi tiết của người xem (cùng hình như server dựng cùng DTO).
 */
export function SharedRuleSetView({ ruleSet, testIdPrefix, withHeader, headingLevel }: SharedRuleSetViewProps) {
  const idBase = useId();
  const NameTag = tagOf(headingLevel);
  const RowTag = tagOf(withHeader ? headingLevel + 1 : headingLevel);
  return (
    <div className={styles.view}>
      {withHeader ? (
        <div className={styles.head}>
          <NameTag className={`${styles.name} t-title-section`}>{ruleSet.name}</NameTag>
          <p className={`${styles.muted} t-meta`}>
            <span data-testid={`${testIdPrefix}-owner`}>{viewCopy.owner(ruleSet.ownerName)}</span>
            {" · "}
            <span className={styles.num}>{viewCopy.version(ruleSet.version)}</span>
          </p>
        </div>
      ) : null}
      <div className={styles.section}>
        <p className={`${styles.label} t-label`}>{viewCopy.instruction}</p>
        {ruleSet.instruction === "" ? (
          <p className={`${styles.muted} t-body`} data-testid={`${testIdPrefix}-instruction`}>
            {viewCopy.noInstruction}
          </p>
        ) : (
          <p className={`${styles.instruction} t-body`} data-testid={`${testIdPrefix}-instruction`}>
            {ruleSet.instruction}
          </p>
        )}
      </div>
      <div className={styles.section}>
        <p className={`${styles.label} t-label`}>{viewCopy.projects(ruleSet.rows.length)}</p>
        <ul className={styles.rows} aria-label={viewCopy.projectsLabel}>
          {ruleSet.rows.map((m, index) => {
            const row = sharedRowView(m, index);
            const headingId = `${idBase}-row-${index}`;
            return (
              <li key={index} className={styles.row} data-testid={`${testIdPrefix}-row`} data-index={index} aria-labelledby={headingId}>
                <RowTag id={headingId} className={`${styles.rowTitle} t-body-strong`}>
                  {row.title}
                </RowTag>
                <dl className={`${styles.fields} t-body`}>
                  <dt className={styles.term}>{viewCopy.label.kind}</dt>
                  <dd className={styles.value}>{row.kind}</dd>
                  <dt className={styles.term}>{viewCopy.label.defaultTicket}</dt>
                  <dd className={styles.value}>{row.defaultTicket === null ? <Blank /> : <span className={styles.mono}>{row.defaultTicket}</span>}</dd>
                  <dt className={styles.term}>{viewCopy.label.workTypes}</dt>
                  <dd className={styles.value}>{row.workTypes === null ? <Blank /> : <span className={styles.mono}>{row.workTypes}</span>}</dd>
                  <dt className={styles.term}>{viewCopy.label.signals}</dt>
                  <dd className={styles.value}>
                    {row.signals.length === 0 ? (
                      <Blank />
                    ) : (
                      row.signals.map((line) => (
                        <span key={line} className={styles.line}>
                          {line}
                        </span>
                      ))
                    )}
                  </dd>
                  <dt className={styles.term}>{viewCopy.label.patterns}</dt>
                  <dd className={styles.value}>
                    {row.patterns.length === 0 ? (
                      <Blank />
                    ) : (
                      row.patterns.map((p, j) => (
                        <span key={j} className={`${styles.line} ${styles.mono}`}>
                          {p}
                        </span>
                      ))
                    )}
                  </dd>
                </dl>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Ô trống: "—" (ẩn với trình đọc màn hình) + chữ ẩn "không có". */
function Blank() {
  return (
    <>
      <span className={styles.muted} aria-hidden="true">
        {viewCopy.blank}
      </span>
      <span className="sr-only">{viewCopy.blankSr}</span>
    </>
  );
}
