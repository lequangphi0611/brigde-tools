import styles from "./IssueTrail.module.css";

/** Trail của trang issue: "Inbox" (chữ, không link) / `repo#number` hoặc "Issue". */
export function IssueTrail({ label }: { readonly label: string }) {
  return (
    <p className={`${styles.trail} t-ui`}>
      <span className={styles.muted}>Inbox</span>
      <span className={styles.muted} aria-hidden="true">/</span>
      <span>{label}</span>
    </p>
  );
}
