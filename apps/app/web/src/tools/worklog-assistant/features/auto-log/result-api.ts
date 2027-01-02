/** `false` = chưa đóng được. Không bao giờ ném. */
export async function postDismissResults(ids: readonly number[]): Promise<boolean> {
  try {
    const res = await fetch("/api/worklog-assistant/auto-log/results/dismiss", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ids }),
    });
    return res.status === 200;
  } catch {
    return false;
  }
}
