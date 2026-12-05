import type { StatusDto } from "./api.ts";

export interface BuildLabel {
  readonly version: string;
  /** 7 ký tự đầu của commit; null khi không có. */
  readonly commit: string | null;
}

/** Nhãn dòng "Phiên bản" (020a): `dev` = chạy từ mã nguồn, `unknown` = thông tin bản dựng hỏng. */
export function buildLabel(build: StatusDto["build"]): BuildLabel {
  const version = build.version === "dev" ? "Chạy từ mã nguồn" : build.version === "unknown" ? "Không rõ phiên bản" : build.version;
  const commit = build.version === "dev" || build.version === "unknown" ? null : build.commit;
  return { version, commit: commit === null ? null : commit.slice(0, 7) };
}
