import { useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { More } from "../../../shared/ui/More.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { copy } from "./ai-settings-copy.ts";
import { keySignature, reentryTitle, savedSignature } from "./ai-settings-logic.ts";
import { AppKeyBlock } from "./AppKeyBlock.tsx";
import { BaseUrlBlock } from "./BaseUrlBlock.tsx";
import { ConnectionCheckBlock } from "./ConnectionCheckBlock.tsx";
import { deleteKeyBlocked, providerBlockView } from "./ai-provider-logic.ts";
import { ParityHint, ProviderBlock } from "./ProviderBlock.tsx";
import { SharedScopeBlock } from "./SharedScopeBlock.tsx";
import { useAiProvider, useAiSettings } from "./use-ai-settings.ts";
import styles from "./AiSettingsPage.module.css";

/**
 * `/admin/ai-settings` (068): base URL, key của app (dạng che), gợi ý model, kiểm thử kết nối; 071: khối "Cách gọi model khi dịch"
 * ngay sau các Notice. 192: giới hạn mã hoá và lệnh so bản dịch thu lại ở cuối trang. Trang chờ cả cài đặt lẫn provider (một trạng thái tải/lỗi chung). 115: khối "Phạm vi key chung" sau khối Key
 * của app, trước Kiểm thử kết nối, với query riêng (tải/lỗi tải chỉ trong khối). Mở trang không gọi gateway.
 */
export function AiSettingsPage() {
  const settings = useAiSettings();
  const [keySaved, setKeySaved] = useState(false);
  const provider = useAiProvider();
  const view = settings.data;
  const providerView = provider.data;
  const reentry = view !== undefined ? reentryTitle(view) : null;

  return (
    <PageLayout width="form" topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="admin-ai-settings-page">
      <div className={styles.body}>
        <p className={`${styles.muted} t-meta`}>{copy.intro}</p>
        {view === undefined || providerView === undefined ? (
          (view === undefined && settings.isError) || (providerView === undefined && provider.isError) ? (
            <Notice
              variant="error"
              role="alert"
              flush
              testId="ai-settings-error"
              title={copy.errorTitle}
              actions={<Button data-testid="ai-settings-retry" onClick={() => { void settings.refetch(); void provider.refetch(); }}>{copy.retry}</Button>}
            >
              <p>{copy.errorBody}</p>
            </Notice>
          ) : (
            <p className="t-meta" role="status" aria-busy="true" data-testid="ai-settings-loading">{copy.loading}</p>
          )
        ) : (
          <>
            {reentry !== null ? (
              <Notice variant="warning" role="note" flush testId="ai-settings-reentry" title={reentry}>
                <p>{copy.reentryBody}</p>
              </Notice>
            ) : null}
            <ProviderBlock view={providerView} />
            <BaseUrlBlock baseUrl={view.baseUrl} />
            <AppKeyBlock key={keySignature(view.appKey)} appKey={view.appKey} deleteBlocked={deleteKeyBlocked(providerView)} saved={keySaved} onSavedChange={setKeySaved} />
            <SharedScopeBlock appKey={view.appKey} provider={providerView.provider} />
            <ConnectionCheckBlock key={savedSignature(view)} view={view} />
            {/* 192: lời giải thích và lệnh so bản dịch đứng sau mọi việc phải làm, thu lại. */}
            <section className={styles.advanced}>
              <More summary={copy.advanced} testId="ai-settings-advanced">
                <div data-testid="ai-settings-limitation">
                  <p className="t-body-strong">{copy.limitationTitle}</p>
                  <p className="t-body">{copy.limitationBody}</p>
                </div>
                {providerBlockView(providerView, null).showParityHint ? <ParityHint /> : null}
              </More>
            </section>
          </>
        )}
      </div>
    </PageLayout>
  );
}
