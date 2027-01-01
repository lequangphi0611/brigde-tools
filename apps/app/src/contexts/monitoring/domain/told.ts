import type { ExternalService } from "../../../shared/ports/external-calls.port.ts";
import type { Outage } from "./outage.ts";

/** Việc một tin nói tới (234): hệ ngoài hỏng từ `from` tới `to` (`null` = lúc gửi vẫn đang hỏng), hoặc một mã lỗi ở một tool. Giờ là ISO UTC. */
export type ToldAbout =
  | { readonly kind: "outage"; readonly service: ExternalService; readonly from: string; readonly to: string | null }
  | { readonly kind: "error"; readonly tool: string; readonly code: string };

/** Một tin admin đã gửi về một việc. */
export interface ToldMessage {
  readonly id: number;
  readonly sentAt: string;
  readonly sentBy: number;
  readonly about: ToldAbout;
  readonly recipientIds: readonly number[];
}

type OutageSpan = Pick<Outage, "service" | "fromMs" | "toMs">;

/** Cuối khoảng giờ tin nói tới: hệ ngoài còn hỏng lúc gửi thì là lúc gửi. Không bao giờ sau lúc gửi, vì tin không nói được về đợt hỏng chưa xảy ra. */
const endMs = (about: Extract<ToldAbout, { kind: "outage" }>, sentAt: string): number => Math.min(Date.parse(about.to ?? sentAt), Date.parse(sentAt));

/**
 * Tin có nói tới sự cố này không: cùng hệ, và hai khoảng giờ chạm nhau. Không so đúng giờ bắt đầu, vì sự cố suy ra lúc đọc nên giờ đó đổi được (cửa sổ
 * đọc 7 ngày trôi qua, admin đổi chu kỳ quét).
 */
export const isAboutOutage = ({ about, sentAt }: ToldMessage, outage: OutageSpan): boolean =>
  about.kind === "outage" && about.service === outage.service && Date.parse(about.from) <= outage.toMs && endMs(about, sentAt) >= outage.fromMs;

/** Tin nói tới sự cố này, hoặc tới một đợt hỏng sau đó của cùng hệ: người nhận đã biết chuyện mới hơn thì không cần báo lại chuyện cũ. */
export const isAboutOutageOrLater = ({ about, sentAt }: ToldMessage, outage: OutageSpan): boolean =>
  about.kind === "outage" && about.service === outage.service && endMs(about, sentAt) >= outage.fromMs;

export const isAboutError = ({ about }: ToldMessage, tool: string, code: string): boolean => about.kind === "error" && about.tool === tool && about.code === code;

/** Giờ của tin gần nhất tới người này; `null` khi chưa có. `messages` mới nhất trước. Người gửi cũng tính là đã biết: họ không nhận tin của chính mình. */
export const toldAtOf = (userId: number, messages: readonly ToldMessage[]): string | null =>
  messages.find((m) => m.sentBy === userId || m.recipientIds.includes(userId))?.sentAt ?? null;
