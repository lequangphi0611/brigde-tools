import { expect, it } from "vitest";
import { UnsupportedPlatformNotifier } from "./unsupported-platform-notifier.ts";

it("luôn ném ToastFailure unsupported_platform", async () => {
  await expect(new UnsupportedPlatformNotifier().notify()).rejects.toMatchObject({ reason: "unsupported_platform" });
});
