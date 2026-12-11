import type { AiKeyOwner, SealedSecret, StoredAiKey } from "../domain/ai-key.ts";

export interface StoredAiBaseUrl {
  readonly sealedUrl: SealedSecret;
  readonly updatedAt: string;
  readonly updatedBy: number | null;
}

/** Port lưu trữ bí mật đã niêm phong. Đồng bộ (SQLite). Không bao giờ nhận hay trả bản rõ. */
export interface AiSecretRepository {
  /** `null` khi chưa đặt. */
  baseUrl(): StoredAiBaseUrl | null;
  /** Upsert giá trị duy nhất của app. */
  saveBaseUrl(sealedUrl: SealedSecret, at: string, by: number | null): void;
  /** `null` khi chủ chưa có key. */
  keyOf(owner: AiKeyOwner): StoredAiKey | null;
  /** Upsert theo `owner`; giữ `createdAt` của hàng đã có. */
  saveKey(record: StoredAiKey): void;
  /** Idempotent: trả `true` nếu có hàng bị xoá. */
  deleteKey(owner: AiKeyOwner): boolean;
}
