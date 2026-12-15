import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FetchResult } from "../../../../shared/api/get-json.ts";
import { createFeedController } from "../../../../shared/api/change-feed/controller.ts";
import type { SharedRuleSetDto } from "../../shared/shared-rule-set-dto.ts";
import { sharedRuleSetQueryKey, sharedRuleSetsQueryKey } from "./api.ts";
import { refetchSharedRuleSet, SharedRuleSetGone, sharedRuleSetQueryOptions } from "./shared-rule-set-query.ts";

const dto = (version: number): SharedRuleSetDto => ({ id: 7, version, name: "Bộ A" }) as unknown as SharedRuleSetDto;

/** Server giả: trả lần lượt các kết quả (giữ kết quả cuối). */
function server(...results: FetchResult<SharedRuleSetDto | undefined>[]) {
  const load = vi.fn((_id: number, _signal: AbortSignal) => Promise.resolve(results.length > 1 ? results.shift()! : results[0]!));
  return load;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

let unsubscribe: () => void = () => undefined;
afterEach(() => unsubscribe());

/** Trang chi tiết đang mở: một observer của query chi tiết, tải lần đầu như `useSharedRuleSet` (refetch khi dựng). */
async function mountDetail(load: ReturnType<typeof server>) {
  const client = new QueryClient();
  const observer = new QueryObserver(client, sharedRuleSetQueryOptions(7, load));
  unsubscribe = observer.subscribe(() => undefined);
  // Trước lần tải đầu: chưa dữ liệu, chưa lỗi → trang "đang tải".
  expect(observer.getCurrentResult()).toMatchObject({ data: undefined, isError: false, isPending: true });
  await observer.refetch();
  return { client, observer };
}

describe("query chi tiết bộ được share (100 AC-4/AC-5)", () => {
  it("dựng: tải đúng một lần", async () => {
    const load = server({ kind: "ok", data: dto(1) });
    const { observer } = await mountDetail(load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().data).toEqual(dto(1));
  });

  it("luồng đẩy (mở lần đầu, mất rồi có lại, app.session, chủ đề) không bao giờ tải lại chi tiết", async () => {
    const load = server({ kind: "ok", data: dto(1) }, { kind: "ok", data: dto(2) });
    const { client, observer } = await mountDetail(load);
    const feed = createFeedController({ client, isHidden: () => false, onSessionChanged: () => undefined });
    feed.handleStatus("connecting");
    feed.handleStatus("open");
    feed.handleStatus("closed");
    feed.handleStatus("open");
    feed.handleChange(["app.session"]);
    feed.handleChange(["worklog-assistant.reminder"]);
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().data).toEqual(dto(1));
    // Đối chứng: `invalidateQueries` thẳng khoá chi tiết cũng không tải lại query tắt.
    await client.invalidateQueries({ queryKey: sharedRuleSetsQueryKey });
    await client.refetchQueries({ queryKey: sharedRuleSetQueryKey(7) });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("copy share_changed: refetchSharedRuleSet tải lại tường minh, observer nhận phiên bản mới", async () => {
    const load = server({ kind: "ok", data: dto(1) }, { kind: "ok", data: dto(2) });
    const { client, observer } = await mountDetail(load);
    await refetchSharedRuleSet(client, 7, load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(observer.getCurrentResult().data).toEqual(dto(2));
  });

  it("copy 404: refetchSharedRuleSet → lỗi SharedRuleSetGone trên observer, không ném", async () => {
    const load = server({ kind: "ok", data: dto(1) }, { kind: "not_found" });
    const { client, observer } = await mountDetail(load);
    await expect(refetchSharedRuleSet(client, 7, load)).resolves.toBeUndefined();
    expect(observer.getCurrentResult().error).toBeInstanceOf(SharedRuleSetGone);
  });

  it("lỗi tải lần đầu → isError; Thử lại (refetch của observer) → có dữ liệu", async () => {
    const load = server({ kind: "error" }, { kind: "ok", data: dto(1) });
    const { observer } = await mountDetail(load);
    expect(observer.getCurrentResult()).toMatchObject({ isError: true, data: undefined });
    expect(observer.getCurrentResult().error).not.toBeInstanceOf(SharedRuleSetGone);
    await observer.refetch();
    expect(observer.getCurrentResult().data).toEqual(dto(1));
  });
});
