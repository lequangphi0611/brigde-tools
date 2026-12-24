export type PassphraseAnswer = { readonly kind: "text"; readonly text: string } | { readonly kind: "cancelled" } | { readonly kind: "no_terminal" };

/** Port: hỏi mật khẩu gói từ bàn phím, không hiện chữ (180). Không bao giờ đọc từ tham số, biến môi trường hay ống dẫn. */
export interface PassphrasePrompt {
  ask(question: string): Promise<PassphraseAnswer>;
}
