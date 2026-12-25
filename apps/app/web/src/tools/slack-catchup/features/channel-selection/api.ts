import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { parseChannelList, parseProblem, parseSelection, type ChannelList, type ChannelRef, type Selection, type SelectionProblem } from "./channel-selection-logic.ts";

export const channelsQueryKey = ["slack-catchup", "channels"] as const;

const BASE = "/api/slack-catchup";

export async function fetchChannels(signal?: AbortSignal): Promise<FetchResult<ChannelList>> {
  const result = await getJson(`${BASE}/channels`, signal, parseChannelList);
  if (result.kind !== "ok") return result;
  return result.data === null ? { kind: "error" } : { kind: "ok", data: result.data };
}

export interface SelectionInput {
  readonly channels: readonly ChannelRef[];
  readonly from: string;
  readonly to: string;
}

export type CheckOutcome =
  | { readonly kind: "ok"; readonly selection: Selection }
  | { readonly kind: "problem"; readonly problem: SelectionProblem }
  | { readonly kind: "failed" };

/** Không ném: mạng lỗi, bị huỷ, 5xx, mã lạ hay thân hỏng đều là `failed`. */
export async function postSelectionCheck(input: SelectionInput, signal: AbortSignal): Promise<CheckOutcome> {
  try {
    const res = await fetch(`${BASE}/selection/check`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    const json = (await res.json()) as { selection?: unknown; error?: unknown; problem?: unknown } | null;
    if (res.status === 200) {
      const selection = parseSelection(json?.selection);
      return selection === null ? { kind: "failed" } : { kind: "ok", selection };
    }
    const problem = res.status === 422 && json?.error === "selection_invalid" ? parseProblem(json.problem) : null;
    return problem === null ? { kind: "failed" } : { kind: "problem", problem };
  } catch {
    return { kind: "failed" };
  }
}
