/**
 * Bảng ca mẫu "Chọn chỗ" (159, ADR-0064): server và web viết công thức riêng, cùng một bảng ca. Web không import được file này
 * (`architecture.test.ts` cấm import ra ngoài `web/src`), nên bảng được chép ở `apps/app/web/src/tools/todo/features/board/free-board.test.ts`.
 * Đổi công thức hay ca mẫu thì đổi cả hai nơi.
 *
 * `from`: `child` = sticky con của sticky ở `parent` (điểm bắt đầu theo `parent` và `right`); `view` = form hay sticky mới, bắt đầu từ
 * góc trên trái `corner` của phần bảng đang thấy. `clearance` = phần phải chừa của cái sắp đặt; `others[].clearance` = của sticky đã có.
 */
export interface SpotCase {
  readonly name: string;
  readonly from: { readonly kind: "child"; readonly parent: { readonly x: number; readonly y: number } } | { readonly kind: "view"; readonly corner: { readonly x: number; readonly y: number } };
  /** `R`: mép phải của bảng. */
  readonly right: number;
  readonly clearance: number;
  readonly others: ReadonlyArray<{ readonly spot: { readonly x: number; readonly y: number }; readonly clearance: number }>;
  readonly expected: { readonly x: number; readonly y: number };
}

const at = (x: number, y: number, clearance = 48) => ({ spot: { x, y }, clearance });
const childOf = (x: number, y: number) => ({ kind: "child", parent: { x, y } }) as const;
const view = { kind: "view", corner: { x: 0, y: 0 } } as const;

export const SPOT_CASES: readonly SpotCase[] = [
  { name: "sticky con của S(0,0), N(296,0) dải một dòng", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0)], expected: { x: 296, y: 48 } },
  { name: "N dải hai dòng", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0, 67)], expected: { x: 296, y: 67 } },
  { name: "đã có một sticky con ở (296,48)", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0), at(296, 48, 66)], expected: { x: 296, y: 114 } },
  { name: "thêm sticky hàng dưới ở (296,142)", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0), at(296, 48, 66), at(296, 142)], expected: { x: 296, y: 190 } },
  { name: "S ở cột cuối: sang bên trái", from: childOf(592, 0), right: 961, clearance: 90, others: [at(592, 0), at(296, 0)], expected: { x: 296, y: 48 } },
  { name: "hai bên đều không đủ: sát mép phải", from: childOf(150, 0), right: 581, clearance: 90, others: [at(150, 0)], expected: { x: 301, y: 48 } },
  { name: "form, có một sticky ở góc", from: view, right: 961, clearance: 67, others: [at(0, 0)], expected: { x: 0, y: 48 } },
  { name: "form, thêm sticky ở (0,48) và (0,142)", from: view, right: 961, clearance: 67, others: [at(0, 0), at(0, 48), at(0, 142)], expected: { x: 0, y: 190 } },
  { name: "form, bảng trống", from: view, right: 961, clearance: 67, others: [], expected: { x: 0, y: 0 } },
];
