import { describe, expect, it } from "vitest";
import { backupFileName, parseDeployRecord, serializeDeployRecord, type DeployRecord } from "./deploy-record.ts";

const record: DeployRecord = {
  release: "20261204-030000",
  previous: "20261203-101500",
  deployedAt: "2026-12-04T03:00:10.000Z",
  backup: { file: "app-20261204-030005.db", takenAt: "2026-12-04T03:00:05.000Z", schemaVersion: 11 },
};

describe("deploy record", () => {
  it("serialize rồi parse trả lại đúng", () => {
    expect(parseDeployRecord(serializeDeployRecord(record))).toEqual(record);
    expect(parseDeployRecord(serializeDeployRecord({ ...record, backup: null }))).toEqual({ ...record, backup: null });
  });
  it("bỏ BOM", () => {
    expect(parseDeployRecord("﻿" + serializeDeployRecord(record))).toEqual(record);
  });
  it.each([
    ["null", null],
    ["hỏng", "{x"],
    ["mảng", "[]"],
    ["release lạ", JSON.stringify({ ...record, release: "..\\x" })],
    ["previous thiếu", JSON.stringify({ ...record, previous: undefined })],
    ["deployedAt sai", JSON.stringify({ ...record, deployedAt: "hôm qua" })],
    ["backup.file lạ", JSON.stringify({ ...record, backup: { ...record.backup, file: "..\\app.db" } })],
    ["schemaVersion âm", JSON.stringify({ ...record, backup: { ...record.backup, schemaVersion: -1 } })],
    ["backup thiếu", JSON.stringify({ ...record, backup: undefined })],
  ])("từ chối %s", (_n, text) => {
    expect(parseDeployRecord(text)).toBeNull();
  });
  it("tên bản sao theo giờ UTC", () => {
    expect(backupFileName("2026-12-04T03:00:05.123Z")).toBe("app-20261204-030005.db");
  });
});
