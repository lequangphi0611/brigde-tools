// @story: 083
// Bugfix: hàng bảng Thành viên (063 AC-4) cao 71px > 64 trên runner Linux. Test tái hiện cùng dữ liệu với 063 AC-4,
// in chiều cao từng ô khi đỏ để chỉ ra ô làm hàng cao.
import { test, expect, type Harness } from "../support/harness";
import type { Page, PlaywrightWorkerArgs } from "@playwright/test";

const T0 = "2026-12-10T01:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const M_NAME = "Octo-Cat";
const L_NAME = "link-user";
const K_NAME = "Khoa-K";

type Playwright = PlaywrightWorkerArgs["playwright"];

async function seed(harness: Harness, page: Page, playwright: Playwright, baseURL: string) {
  await harness.setClock(T0);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: "Fake Project", issues: [] });
  await harness.seedBoard({ project: P2, title: "Bảng thứ hai", issues: [] });
  await harness.runPoll();

  await harness.createAccount({ username: M_NAME, password: "member-pass-123", role: "member" });
  await harness.setAccess(M_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
  await harness.createSession(M_NAME);

  const res = await page.request.post("/api/admin/invites", {
    data: { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: 7 },
  });
  expect(res.status()).toBe(201);
  const invite = (await res.json()).invite as { url: string };
  const anon = await playwright.request.newContext({ baseURL });
  const signup = await anon.post(`/api/invites/${invite.url.split("/invite/")[1]!}/signup`, { data: { username: L_NAME, password: "link-pass-1234" } });
  expect(signup.ok()).toBe(true);
  await anon.dispose();

  await harness.createAccount({ username: K_NAME, password: "khoa-pass-1234", role: "member" });
  await harness.setAccess(K_NAME, [{ tool: "translator", projects: ["org:fake/1"] }]);
  const list = await page.request.get("/api/admin/members");
  const { members } = (await list.json()) as { members: Array<{ id: number; username: string }> };
  const k = members.find((m) => m.username === K_NAME)!;
  const lock = await page.request.post(`/api/admin/members/${k.id}/lock`, { data: {} });
  expect(lock.ok()).toBe(true);
}

test("AC-1 E2E: mỗi hàng bảng Thành viên ≤ 64px ở 1280×800 (cùng dữ liệu 063 AC-4)", async ({ page, harness, playwright, baseURL }) => {
  await seed(harness, page, playwright, baseURL!);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin/members");
  const rows = page.getByTestId("member-row");
  await expect(rows).toHaveCount(4, T10);
  await expect(page.getByRole("table")).toHaveCount(1);

  for (let i = 0; i < 4; i++) {
    const r = rows.nth(i);
    const box = await r.boundingBox();
    // Chiều cao từng ô và số dòng chữ của từng khối con: chỉ để chẩn đoán khi đỏ.
    const detail = await r.evaluate((tr) =>
      JSON.stringify({
        font: getComputedStyle(tr).fontFamily,
        cells: [...tr.children].map((td) => ({
          h: Math.round(td.getBoundingClientRect().height),
          w: Math.round(td.getBoundingClientRect().width),
          parts: [...td.querySelectorAll("[data-testid]")].map((el) => ({
            id: el.getAttribute("data-testid"),
            h: Math.round(el.getBoundingClientRect().height),
            text: (el.textContent ?? "").slice(0, 40),
          })),
        })),
      }),
    );
    expect(box!.height, `hàng ${i}: ${detail}`).toBeLessThanOrEqual(64);
  }
});

test("AC-2 E2E: ở 720px hàng vẫn là thẻ có nhãn cột (chặn hồi quy)", async ({ page, harness, playwright, baseURL }) => {
  await seed(harness, page, playwright, baseURL!);
  await page.setViewportSize({ width: 720, height: 800 });
  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row")).toHaveCount(4, T10);
  await expect(page.getByRole("columnheader")).toHaveCount(0);
  const k = page.getByTestId("member-row").filter({ has: page.getByTestId("member-username").filter({ hasText: /^Khoa-K$/ }) });
  await expect(k.getByText("Trạng thái", { exact: true })).toBeVisible();
  await expect(k.getByTestId("member-locked-at")).toContainText("Khoá lúc");
  await expect(page.getByTestId("member-row").filter({ hasText: M_NAME }).getByTestId("member-sessions")).toContainText("1 phiên đang mở");
});
