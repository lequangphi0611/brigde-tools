import { Link } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { formatDateTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { CatchupCallError, type GatewayDto } from "./api.ts";
import { copy } from "./source-settings-copy.ts";
import { confirmButtonShown, gatewayErrorView, gatewayView, type GatewayFailure } from "./source-settings-logic.ts";
import { useFocusRequest } from "../../shared/use-focus-request.ts";
import { useConfirmGateway, useReadSettings } from "./use-source-settings.ts";
import styles from "./SourceSettings.module.css";

interface GatewayBlockProps {
  readonly gateway: GatewayDto;
}

/** Khối "Địa chỉ AI nhận nội dung Slack". Nút xác nhận gửi đúng dấu vân đang hiện (173 D-5), không đọc lại trước khi gửi. */
export function GatewayBlock({ gateway }: GatewayBlockProps) {
  const confirm = useConfirmGateway();
  const readSettings = useReadSettings();
  const [failure, setFailure] = useState<GatewayFailure | null>(null);
  const [confirmedNow, setConfirmedNow] = useState(false);
  const sending = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const requestFocus = useFocusRequest();
  const headingId = useId();
  const g = copy.gateway;
  const { status, current, confirmed } = gateway;
  const v = gatewayView(status);
  const error = gatewayErrorView(failure, gateway);

  const send = (fingerprint: string): void => {
    if (sending.current) return;
    sending.current = true;
    setFailure(null);
    setConfirmedNow(false);
    confirm.mutate(fingerprint, {
      onSuccess: () => {
        setConfirmedNow(true);
        requestFocus(headingRef);
      },
      onError: (err) => {
        const code = err instanceof CatchupCallError ? err.code : "network";
        const fresh = readSettings()?.gateway;
        setFailure({ code, sent: fingerprint, fresh: fresh?.current?.fingerprint });
        // Trạng thái mới không còn nút xác nhận thì focus về tiêu đề.
        if (fresh !== undefined && !confirmButtonShown(fresh.status)) requestFocus(headingRef);
      },
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="catchup-gateway-block" data-status={status}>
      <div className={styles.head}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{g.title}</h2>
        <StatusBadge tone={v.tone} data-testid="catchup-gateway-state" data-state={status}>{v.label}</StatusBadge>
      </div>
      <p className={`${styles.muted} t-meta`}>
        {g.description}
        {status === "no_gateway" ? (
          g.settingsName
        ) : (
          <Link to="/admin/ai-settings" className={styles.link} data-testid="catchup-gateway-settings-link">{g.settingsName}</Link>
        )}
        .
      </p>
      {status === "no_gateway" ? (
        <Notice
          flush
          testId="catchup-gateway-none"
          title={g.noneTitle}
          actions={<Link to="/admin/ai-settings" className={`${styles.link} t-ui`} data-testid="catchup-gateway-settings-link">{g.openSettings}</Link>}
        >
          <p>{g.noneBody}</p>
        </Notice>
      ) : null}
      {status === "changed" ? (
        <Notice variant="warning" role="note" flush testId="catchup-gateway-changed" title={g.changedTitle}>
          <p>{g.changedBody}</p>
        </Notice>
      ) : null}
      {current !== null && status !== "no_gateway" ? (
        <dl className={styles.facts}>
          <dt className="t-meta">{g.masked}</dt>
          <dd className={styles.mono} data-testid="catchup-gateway-masked">{current.maskedBaseUrl}</dd>
          <dt className="t-meta">{status === "changed" ? g.currentFingerprint : g.fingerprint}</dt>
          <dd className={styles.mono} data-testid="catchup-gateway-fingerprint">{current.fingerprint}</dd>
          {v.confirmedFingerprint && confirmed !== null ? (
            <>
              <dt className="t-meta">{g.confirmedFingerprint}</dt>
              <dd className={styles.mono} data-testid="catchup-gateway-confirmed-fingerprint">{confirmed.fingerprint}</dd>
            </>
          ) : null}
          {v.confirmedAt && confirmed !== null ? (
            <>
              <dt className="t-meta">{g.confirmedAt}</dt>
              <dd data-testid="catchup-gateway-confirmed-at">{formatDateTime(confirmed.confirmedAt)}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {v.compare !== null ? <p className={`${styles.muted} t-meta`}>{v.compare}</p> : null}
      {v.confirm ? <p className={`${styles.consequence} t-body`}>{g.consequence}</p> : null}
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="catchup-gateway-error" data-error={error.code}>{error.message}</p>
      ) : null}
      {v.confirm && current !== null ? (
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={confirm.isPending}
            aria-busy={confirm.isPending ? "true" : undefined}
            onClick={() => send(current.fingerprint)}
            data-testid="catchup-gateway-confirm"
          >
            {confirm.isPending ? g.confirming : g.confirm}
          </Button>
        </div>
      ) : null}
      {status === "confirmed" ? <p className={`${styles.muted} t-meta`} data-testid="catchup-gateway-confirmed-note">{g.confirmedNote}</p> : null}
      <div role="status">
        {confirmedNow && status === "confirmed" ? <p className={`${styles.ok} t-meta`}>{g.confirmedDone}</p> : null}
      </div>
    </section>
  );
}
