import type { SourceRejection } from "../../contexts/session-reading/domain/session-source.ts";

const SAMPLES: Readonly<Record<"windows" | "mac" | "linux", string>> = {
  windows: `    WSL      "//wsl.localhost/<tên distro>/home/<tên trong WSL>/.claude/projects"   (tên distro: wsl --list)
    Windows  "C:/Users/<tên>/.claude/projects"`,
  mac: `    Mac      "/Users/<tên>/.claude/projects"`,
  linux: `    Linux, WSL  "/home/<tên>/.claude/projects"`,
};

/** Phần nói sai ở đâu, để ghép sau "đường dẫn". */
export function rejectionText(reason: SourceRejection, windows: boolean): string {
  switch (reason) {
    case "empty":
      return "để trống.";
    case "too_long":
      return "dài quá mức cho phép (1024 ký tự).";
    case "invalid_char":
      return 'có ký tự không dùng được trong đường dẫn, thường là dấu nháy bị dính vào hoặc một trong các ký tự < > : " | ? *.';
    case "dot_segment":
      return 'có đoạn "." hoặc "..". Gõ thẳng thư mục cần tới.';
    case "not_absolute":
      return windows ? "chưa phải đường dẫn đầy đủ: phải bắt đầu bằng ổ đĩa (C:/) hoặc //wsl.localhost/. Hay gặp: các dấu \\ bị mất khi gõ, nên gõ dấu /." : "chưa phải đường dẫn đầy đủ: phải bắt đầu bằng dấu /.";
    case "unexpanded":
      return "bắt đầu bằng ký hiệu viết tắt (~, %…% hoặc $…) mà lệnh không tự đổi. Gõ hẳn đường dẫn ra.";
    case "wrong_platform":
      return windows ? "là dạng của Linux hoặc Mac. Thư mục nằm trong WSL thì thêm //wsl.localhost/<tên distro> vào trước." : "là dạng của Windows. Máy này cần đường dẫn bắt đầu bằng dấu /.";
    case "network_path":
      return "trỏ tới máy khác trên mạng. Lệnh chỉ đọc session trên chính máy này; trên Windows thì thêm được WSL qua //wsl.localhost/.";
    case "device_path":
      return "là dạng đường dẫn thiết bị (\\\\?\\ hoặc \\\\.\\), không được nhận. Bỏ phần đó đi.";
    case "distro_invalid":
      return "thiếu tên distro, hoặc tên có ký tự lạ. Tên distro đứng ngay sau //wsl.localhost/.";
    case "too_broad":
      return "mới tới ổ đĩa hoặc distro. Cần tới tận thư mục projects của Claude Code.";
  }
}

/** Lời chỉ dẫn khi đường dẫn bị từ chối (200 AC-1): nói sai ở đâu và mẫu đúng, **không** in lại chữ người dùng đã gõ. */
export function pathHelp(index: number, reason: SourceRejection, platform: string): string {
  const windows = platform === "win32";
  return `Đường dẫn thứ ${index} ${rejectionText(reason, windows)}\n  Mẫu đúng:\n${SAMPLES[windows ? "windows" : platform === "darwin" ? "mac" : "linux"]}\n`;
}
