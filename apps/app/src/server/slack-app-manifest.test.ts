import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ALLOWED_SLACK_USER_SCOPES } from "../tools/slack-catchup/contexts/catchup/domain/slack-scopes.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (relative: string): string => readFileSync(path.resolve(HERE, relative), "utf8").replace(/\r\n/g, "\n");

/** Chữ manifest trong hằng chuỗi của web (server không import web). */
const webManifest = (): string => /SLACK_APP_MANIFEST = `([^`]*)`/.exec(read("../../web/src/tools/slack-catchup/features/slack-connections/slack-app-manifest.ts"))?.[1] ?? "";
const visionManifest = (): string => /```yaml\n(display_information:[\s\S]*?)```/.exec(read("../../../../docs/product/tools/slack-catchup/vision.md"))?.[1] ?? "";

/** Các mục `- x` dưới một khoá YAML của manifest. */
const userScopes = (manifest: string): string[] => [...(/\n {4}user:\n((?: {6}- [^\n]+\n?)+)/.exec(manifest)?.[1] ?? "").matchAll(/- (\S+)/g)].map((m) => m[1]!);

describe("174 AC-25 manifest trang hướng dẫn khớp server", () => {
  it("đúng 5 quyền đọc của ALLOWED_SLACK_USER_SCOPES, không quyền bot", () => {
    for (const manifest of [webManifest(), visionManifest()]) {
      expect(userScopes(manifest)).toEqual([...ALLOWED_SLACK_USER_SCOPES]);
      expect(manifest).not.toMatch(/bot/i);
    }
  });

  it("web giữ nguyên văn manifest của vision", () => {
    expect(webManifest().trimEnd()).toBe(visionManifest().trimEnd());
  });
});
