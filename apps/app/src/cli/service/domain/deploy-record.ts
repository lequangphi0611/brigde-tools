import { RELEASE_ID_PATTERN, releaseId } from "./release-id.ts";

/** Bản sao DB lúc deploy; `file` là tên file trong `<dataDir>\backups\`. */
export interface DeployBackup {
  readonly file: string;
  readonly takenAt: string;
  readonly schemaVersion: number;
}

/** `<installRoot>\deploy.json` (020b, ADR-0027). Hợp lệ chỉ khi `release` = `current.txt`. */
export interface DeployRecord {
  readonly release: string;
  readonly previous: string;
  readonly deployedAt: string;
  readonly backup: DeployBackup | null;
}

export const BACKUP_FILE_PATTERN = /^app-\d{8}-\d{6}\.db$/;

/** `app-<YYYYMMDD-HHmmss>.db` theo giờ UTC. */
export function backupFileName(nowIso: string): string {
  return `app-${releaseId(nowIso)}.db`;
}

export function serializeDeployRecord(record: DeployRecord): string {
  return JSON.stringify(record, null, 2) + "\n";
}

const isIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** Thiếu/hỏng/sai dạng → null (BOM được bỏ). `backup.file` phải đúng mẫu tên (chặn đường dẫn lạ). */
export function parseDeployRecord(text: string | null): DeployRecord | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const { release, previous, deployedAt, backup } = r;
  if (typeof release !== "string" || !RELEASE_ID_PATTERN.test(release)) return null;
  if (typeof previous !== "string" || !RELEASE_ID_PATTERN.test(previous)) return null;
  if (!isIso(deployedAt)) return null;
  if (backup === null) return { release, previous, deployedAt, backup: null };
  if (typeof backup !== "object" || backup === undefined || Array.isArray(backup)) return null;
  const b = backup as Record<string, unknown>;
  if (typeof b["file"] !== "string" || !BACKUP_FILE_PATTERN.test(b["file"])) return null;
  if (!isIso(b["takenAt"])) return null;
  const v = b["schemaVersion"];
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return null;
  return { release, previous, deployedAt, backup: { file: b["file"], takenAt: b["takenAt"], schemaVersion: v } };
}
