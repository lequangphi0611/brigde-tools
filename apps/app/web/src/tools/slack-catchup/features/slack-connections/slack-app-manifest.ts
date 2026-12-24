/**
 * Manifest app Slack chỉ đọc, nguyên văn như vision mục 6. Unit server (`server/slack-app-manifest.test.ts`) đọc hằng này và so quyền
 * với `ALLOWED_SLACK_USER_SCOPES`: đổi ở đây thì giữ dạng chuỗi mẫu, không ghép chuỗi.
 */
export const SLACK_APP_MANIFEST = `display_information:
  name: Catchup Read Only
oauth_config:
  scopes:
    user:
      - channels:read
      - groups:read
      - channels:history
      - groups:history
      - users:read`;
