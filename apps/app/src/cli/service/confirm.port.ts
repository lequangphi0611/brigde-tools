/** Port: hỏi người dùng một câu có/không (adapter thật đọc một dòng stdin). `y`/`yes` không phân biệt hoa thường → true; khác, rỗng, EOF → false. */
export interface Confirm {
  ask(question: string): Promise<boolean>;
}
