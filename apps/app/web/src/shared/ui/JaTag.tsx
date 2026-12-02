import styles from "./JaTag.module.css";

/** Nhãn "JA" đánh dấu bản gốc tiếng Nhật (màu son `--shu`, chỉ dùng cho việc này). */
export function JaTag({ block = false }: { readonly block?: boolean }) {
  return (
    <span className={`${styles.tag} ${block ? styles.block : ""}`} lang="vi">
      JA
    </span>
  );
}
