import { CoachFolder } from "../coach-folder.ts";

export { OUTPUT_DIR } from "../coach-folder.ts";
/** File mẫu của bản đầu không có giờ chạy; vẫn nhận để xoá được. */
const OWN_FILE = /^(?:samples-(?:windows|wsl|mac|linux)-[0-9a-f]{6}(?:-\d{8}T\d{6})?\.md|signals-(?:windows|wsl|mac|linux)-[0-9a-f]{6}\.json)$/;

/** Nơi lệnh ghi file cho người chạy (201 AC-10, AC-11). Lỗi ném ra ngoài; người gọi chỉ in mã, vì thông điệp có đường dẫn. */
export interface ScanOutput {
  /** Ghi đè file cũ cùng tên. */
  write(name: string, content: string): Promise<void>;
  /** Xoá mọi file do lệnh này ghi, trả số file. Không có gì thì trả 0. */
  clear(): Promise<number>;
}

export class HomeScanOutput implements ScanOutput {
  private readonly folder: CoachFolder;

  constructor(home: string) {
    this.folder = new CoachFolder(home, OWN_FILE);
  }

  write(name: string, content: string): Promise<void> {
    return this.folder.write(name, content);
  }

  clear(): Promise<number> {
    return this.folder.clear();
  }
}
