# 181 — Đặt máy chủ GitHub (`ghHost`) trong `config.json`

- Trạng thái: done
- Tool: platform
- Context: hạ tầng dùng chung (`startup.ts`, `app-config.ts`), CLI `service`, `github-check`, `scripts/diagnose/index.mjs`; không đổi domain
- Cần UI: không, chỉ đổi một câu hướng dẫn có sẵn
- Cỡ: S. Story đầu của đợt "Chuyển sang Mac mini" (`docs/product/roadmap.md`)

## User story
Là admin, tôi muốn đặt máy chủ GitHub một lần trong cấu hình của app, để không phải đặt biến môi trường mỗi khi cài, chẩn đoán hay đổi máy.

## Hành trình
Admin cài máy mới: mở `<dataDir>/config.json`, thêm `"ghHost": "<máy chủ>"`, cài app. Quên thì lệnh in `gh_host_unset` kèm tên khoá cần thêm. Máy Windows đang chạy: không phải làm gì.

## Hiện trạng (đã đọc code)
| Nơi đọc `GH_HOST` | Khi nào | Thiếu thì |
|---|---|---|
| `startup.ts` | Khởi động, trước cả `config.json` | `[startup] FAIL gh_host_unset`, app không lên |
| `composition-root.ts` | Dựng app; so với URL board và issue người dùng dán | Coi là chuỗi rỗng |
| `gh-cli-runner.ts` | Mỗi lần gọi `gh`: process con kế thừa môi trường của app | `gh` tự chọn máy chủ mặc định |
| `install-service.ts` | Lúc cài, chép vào `service.json.env` | `FAIL install gh_host_unset` |
| `run-github-check.ts`, `scripts/diagnose/index.mjs` | Khi chạy tay, đọc từ Terminal | Báo lỗi |

Launcher biến `service.json.env` thành biến môi trường của app, nên bản cài hiện tại luôn có `GH_HOST`.

## Quyết định
1. **Khoá `ghHost` trong `config.json`, không có màn hình** (user chốt 2026-12-24). Đi cùng gói chuyển máy, dùng chung hai hệ điều hành, CLI đọc được khi app tắt.
2. **Biến `GH_HOST` thắng `config.json`**, để bản cài Windows đang chạy không đổi hành vi.
3. **Đổi máy chủ khi DB đã có dữ liệu thì app từ chối chạy.** Project trong DB không ghi máy chủ. `issue_card.url` có tên máy chủ nhưng chỉ là link để mở, không dùng để suy ra máy chủ của dữ liệu. Đổi host thì app quét board cùng owner và số trên máy chủ mới và có thể trộn hai nguồn vào một board. Rủi ro này có từ trước với biến môi trường, nhưng sửa trong file thì dễ gặp hơn. Muốn sang hẳn máy chủ khác thì dùng `dataDir` mới.
4. **So hai tên máy chủ** sau khi bỏ khoảng trắng hai đầu và đổi về chữ thường.
5. **Chỉ kiểm định dạng khoá `ghHost`.** Biến `GH_HOST` giữ nguyên như hiện nay, vì kiểm chặt thêm có thể làm bản cài đang chạy không lên được.

## Acceptance criteria

```gherkin
Scenario: AC-1 Lấy máy chủ từ config.json
  Given không có biến GH_HOST, config.json có "ghHost": "ghes.example"
  When app khởi động
  Then app chạy với máy chủ đó, và mọi lần gọi gh đều nhận GH_HOST bằng máy chủ đó
  And log có "[startup] gh_host=config", không in tên máy chủ

Scenario: AC-2 Biến môi trường thắng, bản cài hiện tại không đổi
  Given GH_HOST có giá trị, từ service.json hoặc từ phiên chạy
  When app khởi động
  Then dùng giá trị đó như hiện nay, dù config.json có ghHost hay không, và log có "[startup] gh_host=env"
  And hai giá trị khác nhau (bỏ khoảng trắng hai đầu, không kể hoa thường) thì log thêm "[startup] WARN gh_host_mismatch", không in giá trị

Scenario: AC-3 Không có ở đâu cả
  Given không có GH_HOST và config.json không có ghHost
  When khởi động app hoặc chạy "service install"
  Then vẫn là FAIL gh_host_unset, mã thoát 2, kèm một dòng chỉ khoá ghHost trong config.json
  And không có GH_HOST mà config.json thiếu hoặc hỏng thì dòng đầu vẫn là FAIL gh_host_unset như hiện nay

Scenario: AC-4 Giá trị sai
  Given ghHost có "https://", dấu "/", khoảng trắng ở giữa hoặc để rỗng
  When khởi động hoặc cài
  Then FAIL config_invalid field=ghHost, không in giá trị
  And "ghes.example" và "ghes.example:8443" đều hợp lệ
  And giá trị của biến GH_HOST không bị kiểm định dạng, như hiện nay

Scenario: AC-5 Cài mà không đặt biến môi trường
  Given config.json có ghHost, phiên cài không có GH_HOST
  When chạy "service install"
  Then cài được, và service.json không ghi GH_HOST, để config.json là nơi duy nhất phải sửa
  And phiên cài có GH_HOST thì service.json ghi như hiện nay

Scenario: AC-6 Các lệnh chẩn đoán dùng cùng quy tắc
  Given không có GH_HOST, config.json trong dataDir có ghHost
  When chạy "pnpm github-check" hoặc "pnpm diagnose"
  Then chúng dùng ghHost đó và gọi gh với đúng máy chủ đó
  And GH_HOST trong phiên vẫn thắng

Scenario: AC-7 Không trộn dữ liệu của hai máy chủ
  Given DB đang có project và đã ghi nhận máy chủ A
  When app khởi động với máy chủ B
  Then in "[startup] FAIL gh_host_changed", mã thoát 2, không đổi gì trong project và issue
  And dòng kế nói hai lối ra: đặt lại máy chủ cũ, hoặc thêm ghHostRenamedFrom nếu máy chủ chỉ đổi tên
  And DB đã đóng và khoá dataDir đã nhả, nên sửa cấu hình xong là chạy lại được ngay
  And lần đầu chạy bản này app ghi nhận máy chủ đang dùng, không báo lỗi
  And DB không còn project đang theo dõi và không còn issue nào thì đổi tự do
  And config.json có "ghHostRenamedFrom" bằng máy chủ A thì app coi là cùng máy chủ đổi tên, chạy tiếp và ghi nhận B

Scenario: AC-8 Câu hướng dẫn trên màn thêm project
  When xem bước kiểm môi trường
  Then câu về máy chủ GitHub nêu cả khoá ghHost trong config.json và biến GH_HOST
```

| AC | Khoá bằng | File |
|---|---|---|
| AC-1, AC-2, AC-3 | unit | `startup.test.ts`, `gh-cli-runner.test.ts`, wiring test của `composition-root` |
| AC-4 | unit | `app-config.test.ts` |
| AC-5 | unit (fake) | `install-service.test.ts` |
| AC-6 | unit | test của `github-check` và `diagnose` |
| AC-7 | integration, SQLite thật | test cạnh `startup.ts` |
| AC-8 | unit của component | test cạnh `EnvStep.tsx` |

Không thêm e2e. Các câu có chữ `GH_HOST` đang bị e2e 009 và 011 khoá giữ nguyên.

## Tác động domain
- **Thuật ngữ:** Máy chủ GitHub (`ghHost`).
- **Migration:** không; máy chủ đã ghi nhận lưu bằng `SettingStore` có sẵn.
- **Port, ADR:** không.

## Hiệu năng
Không ảnh hưởng: chỉ thêm việc đọc một khoá cấu hình và so máy chủ một lần lúc khởi động, không thêm request, không gọi AI.

## Ngoài phạm vi
- Màn hình nhập máy chủ, tạo `config.json` hộ người dùng, nhiều máy chủ cùng lúc.
- Tự chuyển `GH_HOST` từ `service.json` sang `config.json` trên bản Windows đang chạy.

**Cắt được nếu cần:** phần `diagnose` ở AC-6. Không cắt `ghHostRenamedFrom`: thiếu nó thì máy chủ đổi tên là app kẹt, không có lối ra.

## Câu hỏi mở
- [x] Quyết định 3 (từ chối chạy khi đổi máy chủ): user đồng ý 2026-12-24.

## Kế hoạch implement
1. Khoá `ghHost`, `ghHostRenamedFrom` trong `app-config.ts` và hàm thuần chọn máy chủ theo thứ tự ưu tiên, trả cả nguồn. AC-2, 4.
2. `startup.ts` dùng hàm đó và trả máy chủ đã chọn; giữ thứ tự báo lỗi ở AC-3. Hai dòng log mới. AC-1, 2, 3.
3. `startup.ts` kiểm máy chủ đã đổi sau khi mở DB, trước khi đồng bộ project; từ chối thì đóng DB rồi nhả khoá. AC-7.
4. `composition-root.ts` nhận máy chủ từ `startup` thay cho `process.env`; truyền vào `gh` qua tuỳ chọn `env` có sẵn của `gh-cli-runner.ts`. AC-1.
5. `install-service.ts`. AC-3, 5.
6. `run-github-check.ts`, `scripts/diagnose/index.mjs`. AC-6.
7. Câu hướng dẫn ở `EnvStep.tsx`; README vận hành (mục Chuẩn bị, bảng lỗi). AC-8.

## Workflow log
| Bước | Thời điểm | Kết quả |
|---|---|---|
| 1 Phân tích | 2026-12-24 | Spec draft, 8 AC. User chốt `config.json`, không UI. Còn 1 câu hỏi |
| 1b Tư vấn | 2026-12-24 | advisor (solution): so host sau khi chuẩn hoá, dòng lỗi nêu lối ra, từ chối thì nhả khoá, không kiểm định dạng GH_HOST; quyết theo khuyến nghị |
| GATE 1 | 2026-12-24 | User duyệt |
| 2, 3 Design, e2e | 2026-12-24 | Bỏ qua: không màn hình mới, không e2e mới (khoá bằng unit) |
| 4 Implement | 2026-12-24 | 7 bước, `5f910607`…`587bc4c7`. Dòng `gh_host=` in ở `main-wiring.ts` vì file log mở ở đó |
| 6 Review | 2026-12-24 | Độc lập: 1 must-fix: board bỏ khỏi `config.json` còn issue nên đổi máy chủ lọt kiểm. Sửa ở `5b58abf8` kèm 3 should-fix; "đang có dữ liệu" = còn project theo dõi hoặc còn issue. Bản sửa được reviewer của 179 đọc lại: không có lỗi logic |
| 6b Có gì mới | 2026-12-24 | Không có note (`whats-new-writer`) |
