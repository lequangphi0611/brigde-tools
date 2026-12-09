import { useEffect, useRef } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { useRecheck, useStatus, type EnvironmentDto } from "../status/index.ts";
import { envGate, shouldAutoCheck, type EnvGate } from "./env-gate.ts";

export interface EnvCheck {
  readonly env: EnvironmentDto | null;
  readonly loadState: "loading" | "error" | "ok";
  readonly retryLoad: () => void;
  readonly gate: EnvGate;
  readonly recheck: { readonly send: () => void; readonly pending: boolean; readonly failed: boolean };
}

/**
 * Dữ liệu môi trường cho wizard (`GET /api/status`, tự làm mới) + "Kiểm lại". `active` = đang ở bước Môi trường: vào bước khi
 * chưa từng kiểm thì tự gửi `POST /api/status/checks` đúng một lần.
 */
export function useEnvCheck(active: boolean): EnvCheck {
  // `GET /api/status` và `POST /api/status/checks` chỉ admin (061): member không gọi (chưa biết phiên cũng không gọi), dùng nhánh dự phòng của wizard.
  const isAdmin = useIsAdmin();
  const { value, retry } = useStatus({ enabled: isAdmin });
  const recheck = useRecheck();
  const env = isAdmin && value.state === "ok" ? value.data.environment : null;
  const autoSent = useRef(false);
  const wantAuto = isAdmin && active && shouldAutoCheck(env);
  useEffect(() => {
    if (!wantAuto || autoSent.current) return;
    autoSent.current = true;
    recheck.send();
  }, [wantAuto]);
  const loadState = !isAdmin ? "error" : value.state === "ok" ? "ok" : value.state === "loading" ? "loading" : "error";
  return { env, loadState, retryLoad: retry, gate: envGate(env, recheck.pending), recheck };
}
