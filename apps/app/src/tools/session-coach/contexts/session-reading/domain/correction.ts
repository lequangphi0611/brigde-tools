import type { CorrectionCue } from "../../../shared/dossier/session-dossier.ts";
import { fold } from "./known-words.ts";

/**
 * Câu của user có vẻ là lời sửa Claude hay lời nhắc (212 AC-5). Chỉ nhìn mặt chữ nên là **đề cử**: "sao không chạy test?" có thể chỉ là hỏi. Nghiêng
 * về nhận dư, vì sót thì AI không bao giờ thấy.
 */
const HEAD_CHARS = 400;

/** So trên chữ đã bỏ dấu. Tiếng Việt viết tắt `k`, `ko`, `hok` là "không". */
const NOT = "(?:khong|ko|kg|hok|k|chua)";
const ME = "(?:toi|minh|em|anh|tui|tao|t|m)";
const WRONG: readonly RegExp[] = [
  new RegExp(String.raw`\b${NOT} phai (?:vay|the|nhu|cai|la|y|cho)|^${NOT} phai\b|\b${NOT} (?:dung|chuan)(?: (?:roi|y|yeu cau|nhu|file|cho|cai)|\s*(?:$|[.,;!?\n]))|^sai\b|\b(?:sai|nham|lech|lac de) (?:roi|het|bet|huong|cho|file|y|yeu cau)|\b(?:bi|van|lai|lam|hieu) (?:sai|nham|loi|thieu|y chang|y nguyen)\b|\bdau (?:co|phai) (?:dung|chuan|the|vay)|\bvan (?:con|vay|the|y nguyen)\b|\bchua (?:sua|chay|lam|xong|fix) duoc\b|\b(?:noi|bao|nhac) (?:bao nhieu|may|nhieu) lan`),
  new RegExp(String.raw`\by ${ME} (?:la|k|ko|khong)|\b${ME} (?:da |vua |co )?(?:bao|noi|dan|nhac|yeu cau|ghi|viet) (?:la |roi|ro|truoc|bao nhieu|may lan|nhieu lan|o tren|di noi lai|rang|phai|dung|khong)|\b(?:da|vua) (?:bao|noi|dan|nhac) (?:roi|la|truoc)|nhac lai|noi lai lan`),
  new RegExp(String.raw`\b(?:sao|tai sao|vi sao|lam gi ma) .{0,30}?\b(?:lai|van|cu|chua|khong|ko|k|tu y|tu dong)\b|\b(?:lai|van|cu) (?:quen|bo qua|tu y|lap lai|khong|ko|chua)\b|\bquen (?:roi|mat|chay|lam|commit|push|cap nhat|test|sua|them|doc)|\btu y\b|\b(?:ai|dau) (?:bao|cho|keu) `),
  /\b(?:lam|sua|viet|chay|thu|doc) lai (?:di|cho|dung|het|tu dau)|\b(?:hoan tac|tra lai nhu|bo het|xoa het|quay lai (?:ban|cach|nhu))|\b(?:dung|ngung) lai\b|\bkhoan\b[ ,]|\b(?:du thua|lam qua|qua pham vi|ngoai pham vi|chech huong|lac huong)\b/,
  /^(?:no|nope|wrong|stop|wait|incorrect)\b(?! (?:need|problem|worries|rush|idea))|\b(?:that'?s|this is|it'?s|you'?re|still) (?:not (?:what|right|correct|it|how)|wrong|incorrect|broken)|\bnot what i\b|\bi (?:said|told you|asked (?:you )?(?:for|to)|meant|already (?:said|told|asked))\b|\bas i (?:said|mentioned)\b|\byou (?:forgot|missed|ignored|skipped|didn'?t|keep|still|should(?:n'?t)? have|broke)\b|\bwhy (?:did|didn'?t|do|are|have) you\b|\b(?:undo|revert) (?:that|this|it|your)\b|\bnot again\b|\bi didn.?t ask\b|\b(?:doesn.?t|didn.?t|does not|did not|not) work(?:ing)?\b|\bstill (?:failing|fails|red|happening)\b|\bwrong (?:file|place|one|branch|way)\b|\b(?:please )?stop (?:doing|adding|changing|running|using)\b|\b(?:that|this|it|you) broke\b|\bactually,? (?:use|do|i|it|no)\b/,
  /違う|違います|ちがう|そうじゃ|そうでは(?:な|あり)|ではなくて?|じゃなくて?|間違(?:い|え|って)|言った(?:はず|よう|とおり|通り|でしょ)|言いました|(?:前|さっき|先ほど)(?:に)?も?(?:言|伝え|お願い)|何度も|なぜ.{0,20}(?:ない|した)|なんで|忘れ(?:て|た|ない)|やり直|元に戻|戻して|勝手に|余計な|まだ(?:直って|でき|動か|駄目|だめ)|それじゃ|直って(?:い)?ない|そこじゃ|頼んで(?:い)?ない|ダメ|だめです|もう一度やって/,
];
const REMINDER: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:tu (?:gio|nay|lan sau)|lan (?:sau|toi)|sau nay|ve sau|moi lan|luc nao cung|luon luon|bao gio cung)\b|\bluon (?:chay|dung|viet|kiem|doc|hoi|tao|commit|tra loi)|\b(?:nho|hay nho|phai nho|dung quen|${NOT} (?:duoc|dc) quen|dung co)\b|(?:^|[.,;!?\n] ?|\bva |\bnhung |\bnha |\bnhe )dung (?!(?:roi|vay|the|y|nhu|khong|ko|la|nghia|chuan|do|yeu cau)\b)`),
  new RegExp(String.raw`\b${NOT} (?:duoc|dc|nen|bao gio)\b|\b${NOT} can (?:phai |them |sua |lam |tao |chay |viet )|\b(?:tuyet doi|nghiem-cam|bat buoc)\b|\bphai .{1,40}\b(?:truoc khi|sau khi|xong moi|roi moi)\b|\btruoc khi .{1,40}\bphai\b|\bchi (?:sua|lam|doi|dung|xai) (?:dung|chuan)\b`),
  /\b(?:always|never|from now on|next time|every time|remember (?:to|that)|don'?t forget|make sure|do not|don'?t|must (?:not|always|never)|you must|only (?:edit|change|touch|use))\b/,
  /必ず|いつも(?!あり)|毎回|今後|次(?:回)?から|これから|絶対に?|ないで(?:ください|下さい|ね)?|しないこと|禁止|てはいけ|忘れずに|覚えて|前に必ず/,
];

/** "đúng", "dùng", "dừng" bỏ dấu thì giống "đừng"; "cấm" giống "cảm ơn": còn dấu thì tách trước. */
const plain = (text: string): string => fold(text.replace(/(?<!\p{L})đúng(?!\p{L})/giu, "chuan").replace(/(?<!\p{L})dùng(?!\p{L})/giu, "xai").replace(/(?<!\p{L})dừng(?!\p{L})/giu, "ngung").replace(/(?<!\p{L})cấm(?!\p{L})/giu, "nghiem-cam").replace(/(?<!\p{L})dựng(?!\p{L})/giu, "xay").replace(/(?<!\p{L})(?:bộ|phần|vùng|ghi) nhớ(?!\p{L})/giu, "memory").replace(/(?<!\p{L})sao (?:lưu|chép)(?!\p{L})/giu, "backup")).replace(/[^\S\n]+/g, " ").trim();

export function correctionCues(raw: string): readonly CorrectionCue[] {
  const text = plain(raw.slice(0, HEAD_CHARS).normalize("NFKC"));
  return [...(WRONG.some((r) => r.test(text)) ? (["wrong"] as const) : []), ...(REMINDER.some((r) => r.test(text)) ? (["reminder"] as const) : [])];
}
