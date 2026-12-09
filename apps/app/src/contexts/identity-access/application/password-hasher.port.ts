/**
 * Port: băm mật khẩu (029, D-3). Bất đồng bộ (KDF chậm, không chặn event loop). Gọi NGOÀI transaction.
 * Chuỗi băm tự mô tả tham số nên đổi tham số sau này không cần migration.
 */
export interface PasswordHasher {
  /** Băm với salt ngẫu nhiên; hai lần băm cùng mật khẩu cho hai chuỗi khác nhau. */
  hash(password: string): Promise<string>;
  /** `true` chỉ khi khớp. Chuỗi hỏng hoặc tham số lạ → `false`, không ném. */
  verify(password: string, stored: string): Promise<boolean>;
}
