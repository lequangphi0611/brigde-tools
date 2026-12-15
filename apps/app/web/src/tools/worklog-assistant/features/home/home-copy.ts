/** Copy trang tool Worklog Assistant (spec 088, mục UI, nguyên văn; thân Notice đã đặt theo spec 089). */
export const copy = {
  title: "Kết nối Jira",
  lead: "Worklog Assistant giúp bạn log work lên Jira của công ty. Để bắt đầu, app cần địa chỉ Jira do admin đặt, sau đó mỗi người kết nối Jira bằng token cá nhân của mình.",
  unsetTitle: "Chưa đặt địa chỉ Jira",
  unsetAdmin: "Đặt địa chỉ Jira Server/Data Center của công ty để mọi người bắt đầu kết nối.",
  unsetMember: "Admin cần đặt địa chỉ Jira của công ty trước khi bạn kết nối được. Hãy nhờ admin đặt, rồi tải lại trang này.",
  readyTitle: "Đã có địa chỉ Jira",
  readyBody: "Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới.",
  /** 102: thân Notice "Đã có địa chỉ Jira" khi Loại Jira là Cloud. */
  readyBodyCloud: "Mỗi người kết nối Jira bằng email và API token Atlassian của chính mình ở khối bên dưới.",
  settingsLink: "Mở Cài đặt Jira",
  loading: "Đang tải trạng thái Jira…",
  errorTitle: "Không tải được trạng thái Jira",
  errorBody: "Kiểm tra app còn chạy rồi thử lại.",
  retry: "Thử lại",
} as const;
