import { fileURLToPath } from "node:url";

// Entry point "@app/ai-core/testing": bộ hợp đồng provider. Chỉ import từ file test; kéo theo vitest.
export { runAiProviderContract, type AiContractScenario, type AiContractSubject } from "./application/ai-provider.contract.ts";

/** Đường dẫn tuyệt đối của script giả thay Claude CLI (không bao giờ gọi AI thật). */
export const FAKE_CLAUDE_CLI_PATH = fileURLToPath(new URL("./infrastructure/claude-cli/testing/fake-claude-cli.mjs", import.meta.url));
