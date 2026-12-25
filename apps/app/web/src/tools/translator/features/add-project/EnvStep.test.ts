import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EnvStep } from "./EnvStep.tsx";
import type { EnvCheck } from "./use-env-check.ts";

// `Link` cần router; bài test chỉ đọc câu hướng dẫn.
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: () => null }));

const check = { env: null, gate: { github: "never", claude: "never", busy: false, canContinue: false, claudeWarning: false }, loadState: "ready", recheck: { pending: false, failed: false, send: () => {} }, retryLoad: () => {} } as unknown as EnvCheck;

describe("EnvStep: câu về máy chủ GitHub (181 AC-8)", () => {
  it("nêu cả khoá ghHost trong config.json và biến GH_HOST", () => {
    const html = renderToStaticMarkup(createElement(EnvStep, { titleRef: createRef<HTMLHeadingElement>(), check }));
    expect(html).toMatch(/Máy chủ GitHub[^]*<code[^>]*>ghHost<\/code>[^]*<code[^>]*>config\.json<\/code>[^]*<code[^>]*>GH_HOST<\/code>/);
  });
});
