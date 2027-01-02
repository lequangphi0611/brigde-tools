import styles from "./AdminMessagesPage.module.css";

/** Trích 3 dòng đầu của tin trong hộp thoại (223, 233): để biết đang xem, đang thu hồi tin nào. */
export function MessageQuote({ body, testId }: { readonly body: string; readonly testId?: string }) {
  return (
    <blockquote className={styles.quote} data-testid={testId}>
      <div className={`${styles.quoteText} t-body`}>{body}</div>
    </blockquote>
  );
}
