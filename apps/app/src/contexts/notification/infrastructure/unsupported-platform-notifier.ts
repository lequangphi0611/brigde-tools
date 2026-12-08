import { ToastFailure, type Notifier } from "../../../tools/translator/shared/ports/notifier.port.ts";

/** Nhánh thật không chạy trên Windows: mọi toast thất bại có mã (thay `NoopNotifier`, 007). */
export class UnsupportedPlatformNotifier implements Notifier {
  async notify(): Promise<void> {
    throw new ToastFailure("unsupported_platform");
  }
}
