import type { ConfiguredProjects } from "../tools/translator/contexts/tracking/application/configured-projects.port.ts";

/** DTO màn onboarding (022). `GET /api/onboarding` trả đúng hình này. */
export interface OnboardingView {
  readonly hasProject: boolean;
  /** Đường dẫn tuyệt đối `<dataDir>/config.json`; null khi không biết. */
  readonly configFile: string | null;
}

export interface OnboardingQueryDeps {
  readonly configuredProjects: ConfiguredProjects;
  readonly configFile: string | null;
}

/** Read model (ADR-0013) cho guard `/` và màn onboarding. Nguồn là bảng `tracked_project` qua `ConfiguredProjects` (013a). */
export class OnboardingQuery {
  constructor(private readonly deps: OnboardingQueryDeps) {}

  get(): OnboardingView {
    return { hasProject: this.deps.configuredProjects.list().length > 0, configFile: this.deps.configFile };
  }
}
