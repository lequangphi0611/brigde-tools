# ADR-0023: Thêm project từ UI: mô tả project một lần gọi, thêm không gọi lại GitHub, poller thức dậy

- Trạng thái: Proposed
- Ngày: 2026-12-02
- Liên quan: story 013b (spec `docs/features/013b-project-wizard/spec.md`), ADR-0010 (`GitHubGateway` qua `gh api graphql`), ADR-0019 (kiểm môi trường), ADR-0021 (bảng project là nguồn sự thật, `source`), 022 (poller nằm im), ADR-0017 (route write)

## Bối cảnh
- 013a đưa danh sách project vào bảng `tracked_project` (`source = config | app`); `config.json` chỉ là nguồn nhập đồng bộ lúc khởi động, chạm hàng `config`. Hàng `app` để dành cho wizard.
- Nhánh thật quyết định "poller nằm im" (`IdlePollScheduler`) **một lần lúc khởi động** khi bảng rỗng (022, 013a). Thêm project lúc chạy theo cách đó thì không bao giờ được quét tới lần khởi động sau.
- Wizard cần, trước khi chọn quy tắc đóng: tên project, danh sách field single select + option, vài repo để người dùng nhận ra board. `scanProject` cần biết trước field Status và phân trang toàn bộ board.
- Một số trường GraphQL cần cho wizard (`ProjectV2.fields`, `options`, `items.totalCount`) chưa đo trên GHES 3.20.

## Quyết định (đề xuất)
1. **Port `GitHubGateway.describeProject(project): ProjectDescription`**: một lần `gh api graphql` (`operationName: "DescribeProject"`, biến qua stdin) lấy `title`, `fields(first: 100)` (chỉ giữ `ProjectV2SingleSelectField { name options { name } }`), `items(first: 100) { totalCount, content { __typename, ... on Issue { repository { nameWithOwner } } } }`. Repo chỉ là **mẫu** từ 100 item đầu. Lỗi như `scanProject` (`project_not_found` cho cả "không có" lẫn "không có quyền", hint token ưu tiên). `FakeGitHub` + `fake-gh.mjs` + contract test chung.
2. **Hai bước ghi tách bạch:** `InspectProject` (parse URL theo `GH_HOST`, chặn trùng, gọi `describeProject`, không ghi) và `AddProject` (một `UnitOfWork`, **không gọi GitHub**): thêm hàng `source = app` chưa lấy mốc, hoặc theo dõi lại hàng đã bỏ (lấy mốc lại, `seq` giữ, `source` → `app`); project đang theo dõi → từ chối. So trùng không phân biệt hoa thường owner.
3. **Nhánh thật luôn dựng vòng poll và scheduler.** `PollScheduler` nằm im khi không có project (in `[poll] IDLE no_project` một lần) và có `wake()`: chạy vòng ngay (đang chạy thì thêm đúng một vòng ngay sau). `AddProject` thành công → `wake()`. Vòng vẫn tuần tự qua `PollRound` (giữ giả định 013a).
4. Quan hệ với `config.json` giữ ADR-0021: đồng bộ không bao giờ bỏ hàng `app`; config khai báo project đã có hàng `app` thì chiếm hàng đó (`source = config`, `CloseRule` theo config).
5. Hai route `POST /api/projects/inspect`, `POST /api/projects` (`access: write`, bắt buộc JSON). `inspect` là POST vì chạy lệnh ngoài theo yêu cầu (như `POST /api/status/checks`).

## Các lựa chọn đã cân nhắc
- **Dùng `scanProject` cho wizard:** phải biết field trước, phân trang toàn bộ board (≈3 lần gọi) chỉ để hiện tên + repo; không trả danh sách field/option. Loại.
- **`ProjectV2.repositories` (repo liên kết):** nhiều board không liên kết repo nên danh sách rỗng gây hiểu nhầm. Loại.
- **`AddProject` gọi lại `describeProject` để kiểm field và lưu tên:** thêm nhánh lỗi GitHub ở bước cuối; field sai đã an toàn (`warn=status_field_missing`); tên được chu kỳ đầu ghi ngay nhờ `wake`. Loại.
- **Chạy riêng chu kỳ của project mới khi thêm** (song song vòng đang chạy): phá giả định quét tuần tự của 013a (đọc lại trong transaction giữa các project). Loại.
- **Đợi tới chu kỳ hẹn giờ kế tiếp:** người dùng thấy "chưa quét" tới `pollIntervalMin` phút; khi app khởi động không có project thì không bao giờ quét. Loại.
- **Ghi project vào `config.json` từ UI:** ghi file người dùng sửa tay (định dạng, comment, đua ghi), lại cần khởi động lại để đồng bộ. Loại.

## Hệ quả
- Mỗi lần bấm "Kiểm tra" một lần gọi `gh`; mỗi lần thêm một vòng poll ngay (≈3 lần gọi mỗi project cho board ~286 item). Chấp nhận vì GHES tắt rate limit (ADR-0010).
- `Deps.pollCycle` của nhánh thật luôn có (trước: `undefined` khi chưa có project); `IdlePollScheduler` không còn được nhánh thật dùng.
- Hàng `app` chưa sửa/bỏ được từ UI (016/018/story sửa quy tắc); cách tạm là khai báo vào `config.json` để đồng bộ chiếm quyền.
- Project trùng do owner khác hoa/thường giữa `config.json` và hàng có sẵn vẫn có thể xảy ra (đồng bộ 013a so chính xác); wizard thì chặn.

## Để mở
- Kiểm chứng trên GHES 3.20 (bảng kiểm 013b bước 2): hình dạng `fields`/`options`/`totalCount`, `projectV2: null` khi không có quyền. Sai hình → `bad_output`, sửa query.
- Thiếu file `config.json` khi project nằm trong DB: khuyến nghị giao 021.

## Bổ sung 120a (ADR-0056)
- Hàng `app` gỡ được từ UI (admin trên `/admin/projects`; member là người thêm ở đầu Backlog khi không còn ai khác xem): `DELETE /api/projects/:seq`. Thêm lại hàng đã gỡ đi qua `AddProject` như theo dõi lại (lấy mốc lại, `seq` giữ).
