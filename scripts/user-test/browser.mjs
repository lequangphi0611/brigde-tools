#!/usr/bin/env node
/**
 * Trình duyệt cho agent `user-tester`: chỉ có thao tác của người dùng (nhìn, bấm theo tên, gõ theo nhãn), không có selector hay testid.
 * Trình duyệt sống giữa các lệnh qua CDP. Cách dùng: scripts/user-test/README.md. Chỉ mở địa chỉ của chính máy này.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const DIR = process.env.USER_TEST_DIR ?? join(tmpdir(), "bridge-tools-user-test");
const STATE = join(DIR, "browser.json");
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const [cmd, ...args] = process.argv.slice(2);

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

async function start() {
  if (existsSync(STATE)) fail("Trình duyệt đang mở. Chạy `stop` trước.");
  mkdirSync(DIR, { recursive: true });
  const profile = mkdtempSync(join(DIR, "profile-"));
  const child = spawn(
    process.env.USER_TEST_CHROMIUM ?? chromium.executablePath(),
    ["--headless", "--no-sandbox", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=1280,800", "--lang=vi", "about:blank"],
    { detached: true, stdio: "ignore", env: { ...process.env, TZ: "Asia/Ho_Chi_Minh" } },
  );
  child.on("error", (e) => fail(`Không mở được Chromium: ${e.message}`));
  child.unref();
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100));
  if (!existsSync(portFile)) fail("Chromium không khởi động trong 10 giây.");
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  writeFileSync(STATE, JSON.stringify({ port, profile }));
  console.log(`Đã mở trình duyệt. Ảnh lưu ở ${DIR}`);
}

if (cmd === "start") {
  await start();
  process.exit(0);
}
if (!existsSync(STATE)) fail("Chưa mở trình duyệt: `node scripts/user-test/browser.mjs start`.");
const state = JSON.parse(readFileSync(STATE, "utf8"));
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${state.port}`).catch((e) => {
  rmSync(STATE);
  return fail(`Trình duyệt đã đóng, chạy lại \`start\`. (${e.message.split("\n")[0]})`);
});
const context = browser.contexts()[0];
const page = context.pages().at(-1) ?? (await context.newPage());
page.setDefaultTimeout(5000);

const nth = (locator, n) => locator.nth(Number(n ?? 1) - 1);
const settle = () => page.waitForTimeout(400);
const actions = {
  async goto(url) {
    if (!LOCAL.has(new URL(url).hostname)) fail("Chỉ mở địa chỉ trên máy này (localhost, 127.0.0.1).");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
  },
  look: async () => console.log(await page.locator("body").ariaSnapshot()),
  async shot(name = "man-hinh") {
    const file = join(DIR, `${name.replace(/[^\p{L}\p{N}_-]/gu, "-")}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  },
  /** Bốn ảnh của đúng màn đang mở (giữ hộp thoại, chữ đang gõ): rộng/hẹp × sáng/tối; báo khi trang tràn ngang. Cho designer soát sau khi code. */
  async shots(name = "man-hinh") {
    const base = name.replace(/[^\p{L}\p{N}_-]/gu, "-");
    try {
      for (const [size, viewport] of Object.entries({ rong: { width: 1280, height: 800 }, hep: { width: 480, height: 800 } })) {
        await page.setViewportSize(viewport);
        for (const [theme, colorScheme] of Object.entries({ sang: "light", toi: "dark" })) {
          await page.emulateMedia({ colorScheme });
          await settle();
          const file = join(DIR, `${base}-${size}-${theme}.png`);
          await page.screenshot({ path: file, fullPage: true });
          console.log(file);
        }
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (extra > 0) console.log(`TRÀN NGANG ${extra}px ở bề rộng ${viewport.width}px`);
      }
    } finally {
      await page.emulateMedia({ colorScheme: null });
      await page.setViewportSize({ width: 1280, height: 800 });
    }
  },
  click: (role, name, n) => nth(page.getByRole(role, { name }), n).click(),
  async fill(label, text, n) {
    // Chỉ tính ô nhập (nhãn "Key" còn trùng tên nút, link); nhãn khớp đúng cả chữ được ưu tiên.
    const named = (exact) => page.getByLabel(label, { exact }).or(page.getByPlaceholder(label, { exact })).and(page.locator("input, textarea, select"));
    await nth((await named(true).count()) > 0 ? named(true) : named(false), n).fill(text);
  },
  press: (key) => page.keyboard.press(key),
  back: () => page.goBack(),
  scroll: (px = "600") => page.mouse.move(640, 400).then(() => page.mouse.wheel(0, Number(px))),
  async stop() {
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send("Browser.close").catch(() => {});
    rmSync(STATE);
    await new Promise((r) => setTimeout(r, 500));
    rmSync(state.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  },
};
if (!Object.hasOwn(actions, cmd ?? "")) fail(`Lệnh: start | ${Object.keys(actions).join(" | ")}`);
try {
  await actions[cmd](...args);
  if (["goto", "click", "fill", "press", "back", "scroll"].includes(cmd)) {
    await settle();
    console.log(`Đang ở: ${page.url()} · ${await page.title()}`);
  }
} catch (e) {
  fail(`Không làm được: ${e.message.split("\n").slice(0, 6).join("\n")}`);
}
process.exit(0);
