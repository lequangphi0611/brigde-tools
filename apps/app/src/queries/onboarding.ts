import type { ConfiguredProject } from "../contexts/tracking/application/configured-project.port.ts";

/** DTO màn onboarding (022). `GET /api/onboarding` trả đúng hình này. */
export interface OnboardingView {
  readonly hasProject: boolean;
  /** Đường dẫn tuyệt đối `<dataDir>/config.json`; null khi không biết. */
  readonly configFile: string | null;
}

export interface OnboardingQueryDeps {
  readonly configuredProject: ConfiguredProject;
  readonly configFile: string | null;
}

/** Read model (ADR-0013) cho guard `/` và màn onboarding. Nguồn là cấu hình, không phải bảng `tracked_project`. */
export class OnboardingQuery {
  constructor(private readonly deps: OnboardingQueryDeps) {}

  get(): OnboardingView {
    return { hasProject: this.deps.configuredProject.get() !== null, configFile: this.deps.configFile };
  }
}
