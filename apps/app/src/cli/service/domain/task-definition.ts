export const TASK_NAME = "Bridge Tools";
export const LOGON_DELAY_SECONDS = 30;

export interface TaskDefinition {
  readonly name: string;
  readonly trigger: { readonly type: "logon"; readonly user: string; readonly delaySeconds: number };
  readonly principal: { readonly user: string; readonly logonType: "Interactive"; readonly runLevel: "Limited" };
  readonly settings: {
    readonly multipleInstances: "IgnoreNew";
    /** `null` = không giới hạn (mặc định của Task Scheduler là 72 giờ). */
    readonly executionTimeLimitSeconds: null;
    readonly allowStartIfOnBatteries: true;
    readonly stopIfGoingOnBatteries: false;
    readonly restartOnFailure: false;
  };
  readonly action: {
    readonly execute: "powershell.exe";
    /** Đối số đã dựng sẵn, gồm `-EncodedCommand <base64 UTF-16LE của script>`. */
    readonly arguments: string;
    readonly workingDirectory: string;
    /** Script PowerShell trước khi mã hoá (để test và để adapter không phải giải mã). */
    readonly script: string;
  };
}

export interface TaskDefinitionOptions {
  readonly installRoot: string;
  readonly nodePath: string;
  /** `DOMAIN\user` hiện tại. */
  readonly user: string;
}

/** Quote chuỗi literal PowerShell: nháy đơn, nháy đơn lồng nhau nhân đôi. */
export function psQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** Script của action: ngắn, cố định; mọi logic ở `launcher.mjs` (ADR-0026). */
export function launcherCommand(nodePath: string, installRoot: string): string {
  const launcher = `${installRoot.replace(/[\\/]+$/, "")}\\launcher.mjs`;
  const node = psQuote(nodePath);
  // Node không còn: thoát 4 (không để PowerShell báo 0 khi `&` không chạy được). Mã khác lấy từ launcher/app.
  return `if (-not (Test-Path -LiteralPath ${node})) { exit 4 }; & ${node} ${psQuote(launcher)}; exit $(if ($null -eq $LASTEXITCODE) { 1 } else { $LASTEXITCODE })`;
}

/** Định nghĩa task `Bridge Tools` (spec 020a, mục Task). Thuần; adapter dịch sang `ScheduledTasks`. */
export function taskDefinition(options: TaskDefinitionOptions): TaskDefinition {
  const script = launcherCommand(options.nodePath, options.installRoot);
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return {
    name: TASK_NAME,
    trigger: { type: "logon", user: options.user, delaySeconds: LOGON_DELAY_SECONDS },
    principal: { user: options.user, logonType: "Interactive", runLevel: "Limited" },
    settings: {
      multipleInstances: "IgnoreNew",
      executionTimeLimitSeconds: null,
      allowStartIfOnBatteries: true,
      stopIfGoingOnBatteries: false,
      restartOnFailure: false,
    },
    action: {
      execute: "powershell.exe",
      arguments: `-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encoded}`,
      workingDirectory: options.installRoot,
      script,
    },
  };
}
