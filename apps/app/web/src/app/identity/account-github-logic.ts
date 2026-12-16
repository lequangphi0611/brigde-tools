import type { StatusTone } from "../../shared/ui/StatusBadge.tsx";
import { githubLoginCopy as copy } from "./account-github-copy.ts";
import { NETWORK_ERROR, type FormError } from "./identity-copy.ts";

/** DTO `GET|PUT /api/account/github-login` (khớp server; web không import server). */
export interface GitHubLoginView {
  readonly login: string;
  readonly source: "username" | "custom";
  readonly status:
    | { readonly state: "matched"; readonly githubLogin: string; readonly checkedAt: string }
    | { readonly state: "not_found"; readonly checkedAt: string }
    | { readonly state: "unchecked"; readonly reason: string | null; readonly checkedAt: string | null };
}

export interface GitHubStatusView {
  readonly tone: StatusTone;
  readonly badge: string;
  readonly sentence: string;
  /** Dòng giờ ("Kiểm lúc 10:05."), `null` khi chưa có lần thử nào. */
  readonly time: string | null;
}

const p2 = (n: number): string => String(n).padStart(2, "0");
/** `HH:mm` theo múi giờ của trình duyệt. */
export function hourMinute(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function reasonSentence(reason: string | null): string {
  switch (reason) {
    case "network":
    case "timeout":
      return copy.reason.retry;
    case "not_authenticated":
      return copy.reason.notAuthenticated;
    case "gh_not_found":
      return copy.reason.ghNotFound;
    case "scope_missing":
      return copy.reason.scopeMissing;
    default:
      return copy.reason.other;
  }
}

/** Trạng thái hiển thị (UI 104): matched `ok`, not_found `warning`, unchecked `neutral` + câu theo reason. */
export function githubStatusView(view: GitHubLoginView): GitHubStatusView {
  const s = view.status;
  if (s.state === "matched") return { tone: "ok", badge: copy.matched.badge, sentence: copy.matched.sentence(s.githubLogin), time: copy.checkedAt(hourMinute(s.checkedAt)) };
  if (s.state === "not_found") return { tone: "warning", badge: copy.notFound.badge, sentence: copy.notFound.sentence(view.login), time: copy.checkedAt(hourMinute(s.checkedAt)) };
  return { tone: "neutral", badge: copy.unchecked.badge, sentence: reasonSentence(s.reason), time: s.checkedAt === null ? null : copy.lastTryAt(hourMinute(s.checkedAt)) };
}

/** Thân "Kiểm tra lại" (D-2): gửi lại đúng thiết lập đang lưu (tự đặt → login đó; theo username → `null`). */
export function recheckLogin(view: GitHubLoginView): string | null {
  return view.source === "custom" ? view.login : null;
}

/** Lỗi khi lưu: cú pháp ở ô, còn lại là lỗi app (`invalid_input` có câu riêng; khác → lỗi mạng). */
export function githubLoginSaveError(code: string): { readonly kind: "syntax" | "app"; readonly error: FormError } {
  if (code === "invalid_github_login") return { kind: "syntax", error: { message: copy.syntaxError } };
  if (code === "invalid_input") return { kind: "app", error: copy.invalidInput };
  return { kind: "app", error: NETWORK_ERROR };
}
