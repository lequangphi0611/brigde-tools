import { getJson } from "../../../../shared/api/get-json.ts";
import { putResultOf, type PutScanResult, type ScanRow } from "./board-scan-logic.ts";

/** `PUT /api/projects/:seq/scan` (018, chỉ admin). Không ném: mạng hỏng hay hình lạ → `unknown`. */
export async function putBoardScan(seq: number, paused: boolean): Promise<PutScanResult> {
  try {
    const res = await fetch(`/api/projects/${seq}/scan`, {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ paused }),
    });
    return putResultOf(res.status, await res.json().catch(() => undefined));
  } catch {
    return putResultOf(null, undefined);
  }
}

/** Khoá có tập `seq` đang theo dõi: đổi tập là một query mới, không đọc lại câu trả lời của lần theo dõi trước. */
export const scanWatchQueryKey = (seqs: readonly number[]) => ["translator", "board-scan", "watch", seqs.join(",")] as const;

/** `GET /api/projects/manage`, chỉ lấy trạng thái quét (nhẹ hơn nhiều so với `GET /api/admin/data`). Ném khi lỗi. */
export async function fetchScanRows({ signal }: { readonly signal?: AbortSignal }): Promise<readonly ScanRow[]> {
  const res = await getJson("/api/projects/manage", signal, (j) => {
    const projects = (j as { projects?: unknown } | null)?.projects;
    if (!Array.isArray(projects)) throw new Error("bad projects/manage body");
    return projects as readonly ScanRow[];
  });
  if (res.kind !== "ok") throw new Error("projects/manage unavailable");
  return res.data;
}
