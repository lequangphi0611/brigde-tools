import type { Role, UserId } from "../../contexts/identity-access/domain/session.ts";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import type { ChangeSignals, ChangeTopic, SignalTarget } from "../../shared/ports/change-signals.port.ts";

/** Chủ đề nền tảng chỉ gửi cho đúng kết nối được nhắm (052, D-2): quyền/vai trò/phiên của chính họ đổi. */
export const SESSION_TOPIC = "app.session";
export const BATCH_MS = 200;
export const KEEP_ALIVE_MS = 25_000;
export const MAX_CONNECTIONS_PER_USER = 10;
export const MAX_CONNECTIONS_TOTAL = 100;

/**
 * Ai nhận một chủ đề (D-2, D-5): chỉ admin; người có tool; chỉ khi tín hiệu nhắm đích; hoặc (103, D-5) `toolTarget`:
 * tín hiệu có đích → người được nhắm nếu có tool (admin có mọi tool), tín hiệu không đích → chỉ admin (giữ hành vi 052).
 */
export type TopicAudience =
  | { readonly kind: "admin" }
  | { readonly kind: "tool"; readonly tool: string }
  | { readonly kind: "target" }
  | { readonly kind: "toolTarget"; readonly tool: string };

export interface TopicRule {
  readonly topic: ChangeTopic;
  readonly audience: TopicAudience;
}

/** Danh tính + quyền của một kết nối đẩy tại thời điểm mở / kiểm lại. */
export interface PushSubject {
  readonly userId: UserId;
  readonly username: string;
  readonly role: Role;
  readonly access: UserAccess;
  readonly sessionTokenHash: string;
}

/** Nơi ghi của một kết nối (adapter HTTP). `write` ném khi hỏng → kết nối bị bỏ khỏi trạm. */
export interface PushSink {
  write(chunk: string): void;
  close(): void;
}

/** Kiểm lại một kết nối: trả chủ thể hiện tại, hoặc `null` khi phiên không còn hiệu lực / buộc đổi mật khẩu (đóng luồng). */
export type PushResolver = (subject: PushSubject) => PushSubject | null;

export interface PushTimers {
  after(fn: () => void, ms: number): () => void;
  every(fn: () => void, ms: number): () => void;
}

export const realPushTimers: PushTimers = {
  after(fn, ms) {
    const t = setTimeout(fn, ms);
    t.unref();
    return () => clearTimeout(t);
  },
  every(fn, ms) {
    const t = setInterval(fn, ms);
    t.unref();
    return () => clearInterval(t);
  },
};

export interface PushHubOptions {
  readonly timers?: PushTimers;
  /** Dùng cho nhịp giữ kết nối và `revalidate()` không đối số. */
  readonly resolve?: PushResolver;
}

export type OpenResult = { readonly ok: true; readonly id: number; close(): void } | { readonly ok: false; readonly reason: "limit" };

interface Connection {
  readonly id: number;
  /** Số thứ tự tín hiệu lúc mở: tín hiệu ghi nhận trước đó không gửi cho kết nối này (nó vừa tải dữ liệu mới nhất). */
  readonly openedAtSeq: number;
  subject: PushSubject;
  readonly sink: PushSink;
}

function hasTool(subject: PushSubject, tool: string): boolean {
  return subject.access.kind === "full" || subject.access.tools.some((g) => g.tool === tool);
}

/** Hai kết quả `UserAccess` khác nhau ở vai trò, tool, hoặc phạm vi project (so sánh không phụ thuộc thứ tự project). */
export function accessChanged(a: PushSubject, b: PushSubject): boolean {
  if (a.role !== b.role) return true;
  const norm = (x: UserAccess) =>
    x.kind === "full" ? "full" : JSON.stringify([...x.tools].map((g) => [g.tool, g.projects === null ? null : [...g.projects].sort()]).sort((p, q) => String(p[0]).localeCompare(String(q[0]))));
  return norm(a.access) !== norm(b.access);
}

/**
 * Trạm đẩy (052, ADR-0037): giữ các kết nối đẩy đang mở trong bộ nhớ process, nhận tín hiệu (`ChangeSignals`), gộp trong
 * 200 ms rồi mỗi kết nối nhận một message `event: change` chỉ chứa tên chủ đề. Ghi socket luôn ở tick sau (hẹn giờ), không bao
 * giờ trong lời gọi `signal` (handler bus/transaction không làm I/O, ADR-0011).
 */
export class PushHub implements ChangeSignals {
  private readonly timers: PushTimers;
  private resolver: PushResolver | undefined;
  private readonly rules: TopicRule[] = [];
  private readonly connections = new Map<number, Connection>();
  private seq = 0;
  /** Chủ đề đang chờ phát → số thứ tự lần ghi nhận gần nhất. */
  private broadcast = new Map<ChangeTopic, number>();
  private targeted = new Map<UserId, Map<ChangeTopic, number>>();
  private direct = new Map<number, Set<ChangeTopic>>();
  private cancelBatch: (() => void) | null = null;
  private cancelKeepAlive: (() => void) | null = null;
  private nextId = 1;

  constructor(options: PushHubOptions = {}) {
    this.timers = options.timers ?? realPushTimers;
    this.resolver = options.resolve;
  }

  /** Gắn hàm kiểm lại mặc định khi Identity được lắp sau trạm (composition root). */
  bindResolver(resolve: PushResolver): void {
    this.resolver = resolve;
  }

  /** Đăng ký chủ đề + người nhận (thứ tự đăng ký = thứ tự trong message). Chủ đề trùng: ném. */
  registerTopics(rules: readonly TopicRule[]): void {
    for (const r of rules) {
      if (this.rules.some((x) => x.topic === r.topic)) throw new Error(`chủ đề đã đăng ký: ${r.topic}`);
      this.rules.push(r);
    }
  }

  /** Mọi chủ đề đã đăng ký, thứ tự đăng ký (harness `"all"`).  */
  allTopics(): readonly ChangeTopic[] {
    return this.rules.map((r) => r.topic);
  }

  /** Chủ đề đã đăng ký của một tool (tiền tố `<tool>.`), thứ tự đăng ký. */
  topicsOf(tool: string): readonly ChangeTopic[] {
    return this.rules.filter((r) => r.topic.startsWith(`${tool}.`)).map((r) => r.topic);
  }

  /** Ghi nhận tín hiệu (đồng bộ, không ghi socket). Chủ đề chưa đăng ký bị bỏ qua. */
  signal(topics: readonly ChangeTopic[], target?: SignalTarget): void {
    let any = false;
    for (const t of topics) {
      if (!this.rules.some((r) => r.topic === t)) continue;
      any = true;
      if (target) {
        let map = this.targeted.get(target.userId);
        if (!map) this.targeted.set(target.userId, (map = new Map()));
        map.set(t, ++this.seq);
      } else this.broadcast.set(t, ++this.seq);
    }
    if (any) this.scheduleFlush();
  }

  /** Còn chỗ cho một kết nối nữa của người dùng này không (kiểm trước khi mở luồng để trả 503 bằng JSON). */
  canOpen(userId: UserId): boolean {
    if (this.connections.size >= MAX_CONNECTIONS_TOTAL) return false;
    let mine = 0;
    for (const c of this.connections.values()) if (c.subject.userId === userId) mine++;
    return mine < MAX_CONNECTIONS_PER_USER;
  }

  /** Mở một kết nối: kiểm giới hạn (10/người, 100 tổng), gửi `retry` + comment mở. */
  open(subject: PushSubject, sink: PushSink): OpenResult {
    if (!this.canOpen(subject.userId)) return { ok: false, reason: "limit" };
    const conn: Connection = { id: this.nextId++, openedAtSeq: this.seq, subject, sink };
    this.connections.set(conn.id, conn);
    this.ensureKeepAlive();
    if (!this.safeWrite(conn, "retry: 2000\n\n: open\n\n")) return { ok: false, reason: "limit" };
    return { ok: true, id: conn.id, close: () => this.remove(conn, false) };
  }

  connectionCount(): number {
    return this.connections.size;
  }

  /** Các kết nối đang mở (cho harness và số đo). */
  list(): readonly { readonly userId: UserId; readonly username: string }[] {
    return [...this.connections.values()].map((c) => ({ userId: c.subject.userId, username: c.subject.username }));
  }

  /** Đóng mọi luồng (tắt app, harness drop). Không còn kết nối thì dừng hẹn giờ. */
  closeAll(): void {
    for (const c of [...this.connections.values()]) this.remove(c, true);
  }

  /**
   * Kiểm lại mọi kết nối (D-6): chủ thể không còn hợp lệ → đóng luồng; vai trò/tool/phạm vi project đổi → kết nối đó nhận
   * `app.session`; không đổi → không gửi gì.
   */
  revalidate(resolve: PushResolver | undefined = this.resolver): void {
    if (!resolve) return;
    for (const c of [...this.connections.values()]) {
      let next: PushSubject | null;
      try {
        next = resolve(c.subject);
      } catch {
        continue; // lỗi tạm thời khi đọc: giữ nguyên, lần kiểm sau thử lại
      }
      if (!next) {
        this.remove(c, true);
        continue;
      }
      const changed = accessChanged(c.subject, next);
      c.subject = next;
      if (changed) {
        let set = this.direct.get(c.id);
        if (!set) this.direct.set(c.id, (set = new Set()));
        set.add(SESSION_TOPIC);
        this.scheduleFlush();
      }
    }
  }

  private recipient(subject: PushSubject, rule: TopicRule): boolean {
    switch (rule.audience.kind) {
      case "target":
        return false;
      case "admin":
        return subject.access.kind === "full";
      case "tool":
      case "toolTarget":
        return hasTool(subject, rule.audience.tool);
    }
  }

  private scheduleFlush(): void {
    if (this.cancelBatch) return;
    this.cancelBatch = this.timers.after(() => {
      this.cancelBatch = null;
      this.flush();
    }, BATCH_MS);
  }

  private flush(): void {
    const broadcast = this.broadcast;
    const targeted = this.targeted;
    const direct = this.direct;
    this.broadcast = new Map();
    this.targeted = new Map();
    this.direct = new Map();
    for (const conn of [...this.connections.values()]) {
      const mine = targeted.get(conn.subject.userId);
      const own = direct.get(conn.id);
      const topics = this.rules
        .filter((r) => {
          const fresh = (m: ReadonlyMap<ChangeTopic, number> | undefined): boolean => (m?.get(r.topic) ?? 0) > conn.openedAtSeq;
          if (r.audience.kind === "target") return own?.has(r.topic) === true || fresh(mine);
          if (r.audience.kind === "toolTarget") {
            // Không đích chỉ tới admin; có đích tới người được nhắm nếu có tool (103, D-5).
            return (fresh(broadcast) && conn.subject.access.kind === "full") || ((fresh(mine) || own?.has(r.topic) === true) && this.recipient(conn.subject, r));
          }
          const wanted = fresh(broadcast) || fresh(mine) || own?.has(r.topic) === true;
          return wanted && this.recipient(conn.subject, r);
        })
        .map((r) => r.topic);
      if (topics.length === 0) continue;
      this.safeWrite(conn, `event: change\ndata: ${JSON.stringify({ topics })}\n\n`);
    }
  }

  private ensureKeepAlive(): void {
    if (this.cancelKeepAlive) return;
    this.cancelKeepAlive = this.timers.every(() => {
      for (const c of [...this.connections.values()]) this.safeWrite(c, ": ping\n\n");
      this.revalidate();
    }, KEEP_ALIVE_MS);
  }

  /** Ghi một đoạn; ghi lỗi → bỏ kết nối khỏi trạm. */
  private safeWrite(conn: Connection, chunk: string): boolean {
    try {
      conn.sink.write(chunk);
      return true;
    } catch {
      this.remove(conn, true);
      return false;
    }
  }

  private remove(conn: Connection, closeSink: boolean): void {
    if (!this.connections.delete(conn.id)) return;
    this.direct.delete(conn.id);
    if (closeSink) {
      try {
        conn.sink.close();
      } catch {
        // đã đóng
      }
    }
    if (this.connections.size === 0) {
      this.cancelKeepAlive?.();
      this.cancelKeepAlive = null;
    }
  }
}
