// @story: 048
import { test, expect, type Harness, type SeedIssue } from "../support/harness";
import type { Locator, Page, Route } from "@playwright/test";

const NOW = "2026-12-01T03:00:00Z";
const T10 = { timeout: 10_000 };
const P1 = { owner: "fake", number: 1 };
const P2 = { owner: "fake", number: 2 };
const P3 = { owner: "fake", number: 3 };
const TITLE_1 = "Fake Project";
const TITLE_2 = "Bảng thứ hai";
const URL_P2 = "https://ghes.example/orgs/fake/projects/2";
const STATUS_OPTIONS = ["未着手", "対応中", "完了"];

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

function issue(nodeId: string, repo: string, number: number, title: string, over: Partial<SeedIssue> = {}): SeedIssue {
  return {
    nodeId,
    repo,
    number,
    url: `https://ghes.example/${repo}/issues/${number}`,
    title,
    body: `${title}の詳細です。`,
    assignees: [],
    updatedAt: NOW,
    comments: [],
    ...over,
  };
}

const TITLE_A = "ログイン画面が崩れる";
const issueA = () => issue("I_A", "acme/web", 12, TITLE_A, { updatedAt: NOW });
const issueD = () => issue("I_D", "acme/web", 13, "別の課題D", { updatedAt: "2026-12-01T02:00:00Z" });
const issueY = () => issue("I_Y", "acme/web", 20, "二枚目の課題Y", { updatedAt: "2026-12-01T02:30:00Z" });

const inboxRow = (page: Page, id: string): Locator => page.locator(`[data-testid="issue-row"][data-issue-id="${id}"]`);
const rowIds = (page: Page) => page.getByTestId("issue-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const bRowIds = (page: Page) => page.getByTestId("backlog-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-issue-id")));
const sidebarProject = (page: Page): Locator => page.getByTestId("sidebar-project");
const sidebarName = (page: Page): Locator => page.getByTestId("sidebar-project-name");
const cards = (page: Page): Locator => page.getByTestId("project-switch-page").getByTestId("viewing-project-option");
const cardOf = (page: Page, label: string): Locator => cards(page).filter({ hasText: label });

/** Từ màn hiện tại: bấm ô project trên sidebar, chờ màn /projects và danh sách card hiện. */
async function openSwitch(page: Page) {
  await sidebarProject(page).click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  await expect(page.getByTestId("project-switch-page")).toBeVisible(T10);
}

/** Bấm card theo tên trên /projects, chờ rời /projects và tên trên sidebar đổi (trạng thái ổn định). */
async function pickProject(page: Page, label: string) {
  await openSwitch(page);
  await cardOf(page, label).click();
  await expect(page).not.toHaveURL(/\/projects$/, T10);
  await expect(sidebarName(page)).toContainText(label, T10);
}

/** Project đang xem = tên trên sidebar. */
async function currentProject(page: Page, label: string) {
  await expect(sidebarName(page)).toContainText(label, T10);
}

/** Mở /projects, kiểm danh sách tên trên các card theo thứ tự, rồi Esc về màn trước. */
async function expectCardNames(page: Page, names: string[]) {
  await openSwitch(page);
  await expect(cards(page)).toHaveCount(names.length, T10);
  for (const [i, name] of names.entries()) await expect(cards(page).nth(i)).toContainText(name);
}
const panel = (page: Page): Locator => page.getByTestId("issue-panel");
const urlIs = (page: Page, id: string) => expect(page).toHaveURL(new RegExp(`/issues/${id}$`));

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
}

/** Hai project: A trên cả hai board, D chỉ fake/1, Y chỉ fake/2 (như 010 AC-12). Đã tải nội dung, chưa dịch. */
async function twoProjects(harness: Harness) {
  await harness.setClock(NOW);
  await harness.setProjects([P1, P2]);
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [] });
  await harness.runPoll();
  await harness.seedBoard({ project: P1, title: TITLE_1, issues: [issueA(), issueD()] });
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueA(), issueY()] });
  await harness.runPoll();
}

/** Chọn project ở Inbox rồi chờ danh sách đổi xong (trạng thái ổn định) trước khi làm gì tiếp. */
async function chooseOnInbox(page: Page, label: string, expectedIds: string[]) {
  await pickProject(page, label);
  await expect.poll(() => rowIds(page), T10).toEqual(expectedIds);
}

test("AC-7 Lần đầu xem project seq nhỏ nhất, không còn Mọi project", async ({ page, harness }) => {
  await twoProjects(harness);
  await open(page);

  await expect(sidebarProject(page)).toBeVisible(T10);
  await currentProject(page, TITLE_1);
  await expectCardNames(page, [TITLE_1, TITLE_2]);
  await expect(cardOf(page, TITLE_1).getByTestId("viewing-project-current")).toBeVisible();
  await expect(cardOf(page, TITLE_2).getByTestId("viewing-project-current")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/, T10);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  expect(await rowIds(page)).toEqual(["I_A", "I_D"]);
  await expect(inboxRow(page, "I_Y")).toHaveCount(0);
  expect(page.url()).not.toContain("project=");
});

test("AC-8 Đổi trên Inbox, giữ khi sang Backlog, tải lại và tab mới", async ({ page, harness }) => {
  await twoProjects(harness);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);

  await chooseOnInbox(page, TITLE_2, ["I_A", "I_Y"]);
  expect(page.url()).not.toContain("project=");

  await page.getByTestId("nav-backlog").click();
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await expect(sidebarProject(page)).toBeVisible(T10);
  await currentProject(page, TITLE_2);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_2);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_A", "I_Y"]);

  await page.clock.setFixedTime(NOW);
  await page.reload();
  await currentProject(page, TITLE_2);

  const tab = await page.context().newPage();
  await tab.clock.setFixedTime(NOW);
  await tab.goto("/");
  await currentProject(tab, TITLE_2);
  await expect.poll(() => rowIds(tab), T10).toEqual(["I_A", "I_Y"]);
});

test("AC-9 Đổi trên Backlog thì Inbox theo, giữ lọc trạng thái và ô tìm của từng màn", async ({ page, harness }) => {
  await twoProjects(harness);
  await open(page, "/backlog?state=all");
  await expect(sidebarProject(page)).toBeVisible(T10);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_A", "I_D"]);

  await pickProject(page, TITLE_2);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_A", "I_Y"]);
  await expect(page).toHaveURL(/\/backlog\?state=all$/);
  expect(page.url()).not.toContain("project=");

  await page.getByTestId("nav-inbox").click();
  await currentProject(page, TITLE_2);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_Y"]);

  await page.getByTestId("inbox-search-input").fill("二枚目");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_Y"]);

  await pickProject(page, TITLE_1);
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByTestId("inbox-no-results")).toBeVisible(T10);
  await expect(page.getByTestId("inbox-no-results")).toHaveAttribute("data-reason", "search");
});

test("AC-10 Link cũ ?project=<seq> hợp lệ đổi project đang xem rồi bỏ khỏi URL", async ({ page, harness }) => {
  await twoProjects(harness);

  await open(page, "/?project=2&state=all");
  await currentProject(page, TITLE_2);
  await expect(page).toHaveURL(/\/\?state=all$/);
  expect(page.url()).not.toContain("project=");
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_Y"]);

  await open(page, "/backlog");
  await currentProject(page, TITLE_2);

  await open(page, "/backlog?project=1&state=closed");
  await currentProject(page, TITLE_1);
  await expect(page).toHaveURL(/\/backlog\?state=closed$/);

  await page.clock.setFixedTime(NOW);
  await page.goBack();
  await expect(page).toHaveURL(/\/backlog$/, T10);
  await currentProject(page, TITLE_1);
});

test("AC-11 Link cũ ?project=<seq> không hợp lệ không đổi project đang xem", async ({ page, harness }) => {
  await twoProjects(harness);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await chooseOnInbox(page, TITLE_2, ["I_A", "I_Y"]);

  await open(page, "/?project=9");
  const notFound = page.getByTestId("inbox-project-not-found");
  await expect(notFound).toBeVisible(T10);
  const back = notFound.getByRole("link", { name: "Về project đang xem" });
  await expect(back).toHaveAttribute("href", "/");
  await expect(page.getByTestId("issue-row")).toHaveCount(0);
  await back.click();
  await expect(page).toHaveURL(/\/$/, T10);
  await currentProject(page, TITLE_2);

  await open(page, "/backlog?project=9");
  const bNotFound = page.getByTestId("backlog-project-not-found");
  await expect(bNotFound).toBeVisible(T10);
  const bBack = bNotFound.getByRole("link");
  await expect(bBack).toHaveAttribute("href", "/backlog");
  await bBack.click();
  await currentProject(page, TITLE_2);
});

test("AC-12 Project đang xem bị bỏ theo dõi", async ({ page, harness }) => {
  await twoProjects(harness);
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await chooseOnInbox(page, TITLE_2, ["I_A", "I_Y"]);

  await harness.setProjects([P1]);
  await open(page);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_D"]);
  await expect(sidebarProject(page)).toHaveAttribute("href", "/projects/new", T10);
  await currentProject(page, TITLE_1);

  await open(page, "/backlog");
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);

  await harness.setProjects([P1, P2]);
  await open(page);
  await currentProject(page, TITLE_2);
});

test("AC-13 Đổi sang project vừa bị bỏ theo dõi khi trang đang mở", async ({ page, harness }) => {
  await twoProjects(harness);

  // Giữ các lần làm mới GET danh sách project (nhịp poll) để /projects còn card cũ tới khi bấm chọn xong.
  let hold = false;
  const held: Route[] = [];
  await page.route(
    (url) => url.pathname === "/api/viewing-project",
    (route) => {
      if (hold && route.request().method() === "GET") held.push(route);
      else void route.continue();
    },
  );

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await currentProject(page, TITLE_1);
  await openSwitch(page);
  await expect(cards(page)).toHaveCount(2, T10);

  hold = true;
  await harness.setProjects([P1, P3]);
  await cardOf(page, TITLE_2).click();

  const err = page.getByTestId("viewing-project-error");
  await expect(err).toBeVisible(T10);
  await expect(err).toContainText("Không đổi được project");
  await expect(page).toHaveURL(/\/projects$/);

  hold = false;
  for (const r of held.splice(0)) void r.continue().catch(() => {});
  await expect(cards(page)).toHaveCount(2, T10);
  await expect(cards(page).nth(0)).toContainText(TITLE_1, T10);
  await expect(cards(page).nth(1)).toContainText("fake/3", T10);
  await expect(cardOf(page, TITLE_1)).toHaveAttribute("aria-current", "true");
  await expect(cardOf(page, TITLE_1).getByTestId("viewing-project-current")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/, T10);
  await currentProject(page, TITLE_1);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_D"]);
});

/** Đi hết wizard bằng gợi ý mặc định cho P2 (bước rules chọn "không dùng trường"), rồi bấm Thêm. */
async function runWizard(page: Page) {
  await page.getByTestId("wizard-project-url").fill(URL_P2);
  await page.getByTestId("wizard-project-inspect").click();
  await expect(page.getByTestId("wizard-project-summary")).toBeVisible(T10);
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible();
  await page.getByTestId("wizard-rules-field-none").check();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible();
  await page.getByTestId("wizard-add").click();
}

test("AC-14 Thêm project bằng wizard thì project mới thành project đang xem", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.seedIssues([]);
  await harness.runPoll();
  await harness.seedIssues([issueA(), issueD()]);
  await harness.runPoll();
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issueY()], statusOptions: STATUS_OPTIONS });

  await open(page, "/backlog");
  await page.getByTestId("backlog-add-project").click();
  await expect(page).toHaveURL(/\/projects\/new/, T10);
  await expect(page.getByTestId("wizard-step-project")).toBeVisible(T10);
  await runWizard(page);

  await expect(page).toHaveURL(/\/backlog$/, T10);
  await currentProject(page, "fake/2");

  await harness.runPoll();
  await page.getByTestId("nav-inbox").click();
  await expect(page).toHaveURL(/\/$/, T10);
  await currentProject(page, TITLE_2);
  await expect(page.getByTestId("inbox-empty")).toBeVisible(T10);
});

test("AC-15 Chưa có project nào thì vào onboarding, thêm xong xem project mới", async ({ page, harness }) => {
  await harness.setClock(NOW);
  await harness.setProjectConfigured(false);
  await harness.seedBoard({ project: P2, title: TITLE_2, issues: [issue("I_OLD", "acme/web", 30, "古い課題")], statusOptions: STATUS_OPTIONS });

  for (const path of ["/", "/backlog", "/?project=1"]) {
    await open(page, path);
    await expect(page).toHaveURL(/\/onboarding/, T10);
  }

  await expect(page.getByTestId("wizard-step-env")).toBeVisible(T10);
  await expect(page.getByTestId("wizard-env-github")).toHaveAttribute("data-state", "ok", T10);
  await page.getByTestId("wizard-next").click();
  await page.getByTestId("wizard-project-url").fill(URL_P2);
  await page.getByTestId("wizard-project-inspect").click();
  await expect(page.getByTestId("wizard-project-summary")).toBeVisible(T10);
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-rules")).toBeVisible();
  await page.getByTestId("wizard-next").click();
  await expect(page.getByTestId("wizard-step-confirm")).toBeVisible();
  await page.getByTestId("wizard-add").click();
  await expect(page).toHaveURL(/\/backlog$/, T10);

  await harness.runPoll();
  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(page.getByTestId("backlog-project-title")).toContainText(TITLE_2, T10);
});

test("AC-16 Trang issue, toast và chuông không đổi project đang xem", async ({ page, harness }) => {
  await twoProjects(harness);
  await harness.runTranslation();

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await currentProject(page, TITLE_1);
  await expect(page.getByTestId("bell-count")).toHaveText("3", T10);
  await page.getByTestId("bell").click();
  await expect(page.locator('[data-testid="bell-item"][data-issue-id="I_Y"]')).toBeVisible(T10);
  await page.getByTestId("bell").press("Escape");

  await open(page, "/issues/I_Y");
  await expect(page.getByTestId("issue-page")).toBeVisible(T10);
  await expect(page.getByTestId("issue-title-vi")).toHaveText("[vi] 二枚目の課題Y", T10);

  await page.getByTestId("nav-inbox").click();
  await currentProject(page, TITLE_1);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_D"]);
  await expect(inboxRow(page, "I_Y")).toHaveCount(0);
  await expect(page.getByTestId("bell-count")).toHaveText("2", T10);
});

test("AC-17 j/k trong panel chỉ đi trong project đang xem", async ({ page, harness }) => {
  await twoProjects(harness);
  await harness.runTranslation();

  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await inboxRow(page, "I_A").locator("a").first().click();
  await expect(panel(page)).toBeVisible(T10);
  await urlIs(page, "I_A");
  // Chờ nội dung I_A hiện xong rồi mới nhấn phím, tránh race (057).
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText(`[vi] ${TITLE_A}`, T10);

  await page.keyboard.press("j");
  await urlIs(page, "I_D");
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText("[vi] 別の課題D", T10);
  await page.keyboard.press("j");
  await urlIs(page, "I_D");
  await expect(panel(page).getByTestId("issue-title-vi")).toHaveText("[vi] 別の課題D");
});

test("AC-18 Hàng đợi và Tình trạng không lọc theo project đang xem", async ({ page, harness }) => {
  await twoProjects(harness); // chưa runTranslation: A, D, Y đang chờ trong hàng đợi

  await open(page);
  await currentProject(page, TITLE_1);

  await open(page, "/queue");
  await expect(page.locator('[data-testid="queue-row"][data-issue-id="I_Y"]')).toBeVisible(T10);

  await open(page, "/status");
  await expect(page.getByTestId("status-poll-projects")).toBeVisible(T10);
  const rows = page.getByTestId("status-poll-project");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-seq", "1");
  await expect(rows.nth(0)).toContainText(TITLE_1);
  await expect(rows.nth(1)).toHaveAttribute("data-seq", "2");
  await expect(rows.nth(1)).toContainText(TITLE_2);
});

/** Hai project, đã dịch hết; D (chỉ fake/1) được đánh dấu đã đọc như người dùng. */
async function twoProjectsDRead(page: Page, harness: Harness) {
  await twoProjects(harness);
  await harness.runTranslation();
  await open(page);
  await expect(page.getByTestId("issue-row")).toHaveCount(2, T10);
  await inboxRow(page, "I_D").getByTestId("issue-row-mark-read").click();
  await expect(inboxRow(page, "I_D").getByTestId("issue-row-mark-read")).toHaveCount(0, T10);
}


test("AC-24 Ô project trên sidebar", async ({ page, harness }) => {
  await twoProjects(harness);
  await harness.runTranslation();

  for (const path of ["/", "/queue", "/status", "/issues/I_A"]) {
    await open(page, path);
    await expect(sidebarProject(page)).toBeVisible(T10);
    await expect(sidebarName(page)).toContainText(TITLE_1, T10);
    await expect(page.getByTestId("sidebar-project-ref")).toHaveText("fake/1");
    await expect(sidebarProject(page)).toHaveAttribute("href", "/projects");
  }

  // Ngoài nhóm "Issue Translator", đặt trước các nhóm tool của menu.
  await open(page);
  await expect(sidebarProject(page)).toBeVisible(T10);
  const sidebar = page.getByTestId("app-sidebar");
  await expect(sidebar.getByRole("navigation", { name: "Điều hướng" }).getByTestId("sidebar-project")).toHaveCount(0);
  const projectBox = await sidebarProject(page).boundingBox();
  const toolsBox = await sidebar.getByRole("navigation", { name: "Điều hướng" }).boundingBox();
  expect(projectBox).not.toBeNull();
  expect(toolsBox).not.toBeNull();
  expect(projectBox!.y).toBeLessThan(toolsBox!.y);
  await expect(page.getByTestId("inbox-project-select")).toHaveCount(0);

  // Chỉ một project: ô dẫn tới thêm project.
  await harness.setProjects([P1]);
  await open(page);
  await expect(sidebarProject(page)).toHaveAttribute("href", "/projects/new", T10);
  await expect(sidebarName(page)).toContainText(TITLE_1);

  // Chưa có project nào: không có ô.
  await harness.setProjectConfigured(false);
  await open(page);
  await expect(page).toHaveURL(/\/onboarding/, T10);
  await expect(sidebarProject(page)).toHaveCount(0);
});

test("AC-25 Đổi project qua /projects rồi quay về màn trước", async ({ page, harness }) => {
  await twoProjectsDRead(page, harness);
  await open(page, "/backlog?state=all");
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);

  await sidebarProject(page).click();
  await expect(page).toHaveURL(/\/projects$/, T10);
  const first = cardOf(page, TITLE_1);
  const second = cardOf(page, TITLE_2);
  await expect(first.getByTestId("viewing-project-current")).toBeVisible(T10);
  await expect(first).toHaveAttribute("aria-current", "true");
  await expect(second.getByTestId("viewing-project-option-ref")).toHaveText("fake/2");
  await expect(second.getByTestId("viewing-project-unread")).toHaveText("2");
  await expect(first.getByTestId("viewing-project-unread")).toHaveText("1");

  await second.click();
  await expect(page).toHaveURL(/\/backlog\?state=all$/, T10);
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_2, T10);
  await expect(sidebarName(page)).toContainText(TITLE_2, T10);
  await expect.poll(() => bRowIds(page), T10).toEqual(["I_A", "I_Y"]);
});

test("AC-26 Quay lại không đổi; thêm project; deep link", async ({ page, harness }) => {
  await twoProjects(harness);

  // Esc về màn trước, project không đổi.
  await open(page, "/backlog?state=all");
  await expect(page.getByTestId("backlog-project-title")).toHaveText(TITLE_1, T10);
  await openSwitch(page);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/backlog\?state=all$/, T10);
  await currentProject(page, TITLE_1);

  // "Quay lại" cũng vậy.
  await openSwitch(page);
  await page.getByTestId("project-switch-back").click();
  await expect(page).toHaveURL(/\/backlog\?state=all$/, T10);
  await currentProject(page, TITLE_1);

  // Thêm project.
  await openSwitch(page);
  await page.getByTestId("project-switch-add").click();
  await expect(page).toHaveURL(/\/projects\/new$/, T10);

  // Vào thẳng /projects rồi chọn card khác: về "/".
  await open(page, "/projects");
  await expect(page.getByTestId("project-switch-page")).toBeVisible(T10);
  await expect(cards(page)).toHaveCount(2, T10);
  await cardOf(page, TITLE_2).click();
  await expect(page).toHaveURL(/\/$/, T10);
  await currentProject(page, TITLE_2);
  await expect.poll(() => rowIds(page), T10).toEqual(["I_A", "I_Y"]);
});
