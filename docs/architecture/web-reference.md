# Tra cứu web (`apps/app/web`)

Chi tiết theo vùng code, tra khi sửa đúng vùng đó (tìm bằng tên file, tên symbol hoặc số story); không cần đọc cả file. **Luật bắt buộc nằm ở `apps/app/web/CLAUDE.md`**, file này không thay luật nào. Khác với code hoặc test thì code và test đúng, sửa lại đây.

Story đổi một vùng có mục ở đây thì cập nhật mục đó. Chi tiết chỉ thuộc một tool thì ghi ở `docs/product/tools/<tool>/README.md` hoặc `docs/domain/bounded-contexts/`, không thêm vào đây.

## Cấu trúc

### `main.tsx`

nạp tokens.css + base.css TRƯỚC, rồi QueryClientProvider + RouterProvider

### `app/`

chỉ phần lắp ráp shell

### `app/router.tsx`

nối route của từng tool vào rootRoute, gắn AppShell + NotFoundPage, Register type. `RouteError` vẽ `NoAccessPage` cho lỗi quyền và `PageLoadFailedPage` cho `PageLoadError` (199)

### `app/router.test.ts`

khoá URL và cách mã hoá id (toast ADR-0005 phụ thuộc)

### `app/tool-registry.ts`

danh sách tool theo thứ tự sidebar

### `app/query-client.ts`

mặc định TanStack Query (retry: false…)

### `app/shell/`

AppShell (layout gốc; /setup, /login, /change-password và /invite/* không có sidebar: `shell-layout.ts` `hasSidebar`), Sidebar (dựng từ registry + khối người dùng; 192: `nav-model.ts` logic thuần, `use-nav.ts` phần chạm trình duyệt và router, `NavGroupItem`, `NavLink`), khung `shell-banners` (223: một ô lưới ở hàng trên của cột nội dung cho mọi thứ không phải `main`, gồm `MessageBar` rồi `ToolBanners`, banner của các tool, 092; thêm dải mới thì đặt trong khung này), `PageLoading` (dòng "Đang tải trang…", 199, mục "Tải sau theo tool")

### `app/identity/`

- danh tính nền tảng (029): trang /setup, /login, /account, `/invite/$token` (059: InvitePage, công khai, `invite-page-logic.ts` chọn trạng thái; `isInvitePath` miễn guard phiên và session-expiry), guard phiên của rootRoute (session-guard.ts, root-guard.ts), safe-redirect.ts, session-expiry.ts (401 giữa chừng → /login; 403 forbidden → đọc lại phiên + `router.invalidate()`), tool-access.ts (`visibleTools`, `toolAccessTarget`, copy trang chưa được cấp quyền), use-session.ts, UserBlock (sidebar); khu Tài khoản (073): `/account` (029, Thông tin + Đổi mật khẩu) và `/account/ai-key` (`AccountAiKeyPage`: khối "Key AI của bạn" `AccountAiKeyBlock` + `AccountAiKeyForm` + `AccountAiKeyCheck` + `AccountAiKeyDeleteConfirm`, query riêng `["app","account-ai-key"]` tải lại khi focus;
- 114: phần tử "key đang dùng" `AccountAiKeyInUse` ngay sau câu giới thiệu, query riêng `["app","account-ai-key-in-use"]` (`GET /api/account/ai-key/in-use`) tải lại khi focus và sau Lưu/Xoá key, đang tải / lỗi tải chỉ ở phần tử đó;
- 115: `source = app` có `excludedFeatures` thì thêm đoạn thứ hai `account-ai-key-in-use-excluded`; copy `account-ai-key-copy.ts`, logic `account-ai-key-logic.ts`), hai route cùng cấp `rootRoute`, nối bằng thanh con `AccountNav` (qua `AccountArea`, `aria-current` theo đường đi đúng); trang mới của khu thêm route `/account/<x>` + một mục cuối `AccountNav`; `UserBlock` sáng ở mọi `/account/*`; `UserBlock` có hàng "Tin nhắn" (223, `MessagesNavLink` của `app/messages/`) trên hàng tên

### `app/ai-connection/`

(073) phần dùng chung của key AI giữa Cài đặt AI (admin/ai-settings, key của app) và Key AI của bạn (identity, key cá nhân): kiểu DTO (`AiKeyView`, `AiConnectionCheck`…), copy chung 068 (`ai-connection-copy.ts`: một hằng cho hai nơi), bảng nhãn tính năng key chung theo mã (115, `shared-key-features.ts`: `worklog` → "Worklog Assistant", mã chưa có nhãn hiện chính mã; dùng ở khối Phạm vi key chung và đoạn `account-ai-key-in-use-excluded` của trang Key AI; 116 thêm `member-translate`) và logic thuần (`ai-connection-logic.ts`: `checkResultView`, `modelsMessageView`, `keyErrorMessage`… nhận **bộ copy theo nơi dùng**, không đọc copy cố định). Mỗi nơi gắn bộ copy của mình ở logic của nó; câu khác nhau (vd. "Báo admin" cho người dùng) nằm ở copy của nơi đó

### `app/admin/`

- khu Quản trị (058): tool HỆ THỐNG `admin` (tool.ts `system: true`, routes.ts gọi `requireTool("admin")`, /admin chuyển /admin/invites), members/ (màn Thành viên 033, bố cục bảng gọn 063: `MembersPage` (`table`, một menu mở mỗi lúc) + `MemberRow` (`tr` năm ô + ô ⋯; ở < 900px cùng DOM thành thẻ bằng CSS) + năm hộp thoại `AccessEditor`/`LockConfirm`/`ResetConfirm`/`UsernameEditor`/`RoleConfirm` (062: nâng/hạ admin) + hộp kết quả `TempPasswordResult`, đều là `Dialog` đặt trong ô cuối của hàng; logic thuần `member-logic.ts` (`memberMenu` quyết mục menu, gồm mục Nâng lên admin / Hạ xuống thành viên của 062), copy `member-copy.ts`; query `["admin","members"]` tải lại khi focus; mật khẩu tạm giữ theo id member ở state của trang, không lưu ở đâu khác), shared/ (`GrantPicker`: bộ chọn project dùng chung của Link mời và Thành viên, nhận tiền tố `data-testid`; `ToolGrantOption` (088): một ô "Cho dùng \<tên tool>" cho tool `scope: "none"`. `Selection` của hai màn là `tool → project[] | true`: `true` = đã chọn tool không theo project, thân gửi `{ tool }` không `projects` (`selectedGrants` ở `invites/invite-logic.ts`); `accessToSelection` cần danh mục tool cấp được để biết scope), invites/ (trang Link mời: logic thuần invite-logic.ts, copy gom ở invite-copy.ts, sao chép bằng navigator.clipboard, dự phòng chọn sẵn ô + hint, không execCommand), ai-settings/ (trang Cài đặt AI 068: `AiSettingsPage` + ba khối `BaseUrlBlock`/`AppKeyBlock`/`ConnectionCheckBlock` + `DeleteKeyConfirm`;
- 071: khối `ProviderBlock` "Cách gọi model khi dịch" đầu trang (logic thuần `ai-provider-logic.ts`, query con `["admin","ai-settings","provider"]`, chọn radio là gửi `PUT …/provider`; câu lỗi giữ tới lần chọn kế tiếp hoặc tới khi provider đã lưu đổi / API từ vô hiệu sang chọn được (`keepProviderError`); đang dùng API thì `AppKeyBlock` vô hiệu "Xoá key");
- 115: khối `SharedScopeBlock` "Phạm vi key chung" sau `AppKeyBlock`, trước `ConnectionCheckBlock` (query con `["admin","ai-settings","shared-key-scope"]` riêng: đang tải / lỗi tải + Thử lại chỉ trong khối; logic thuần `shared-key-scope-logic.ts`; công tắc `input type="checkbox" role="switch"` primitive trong feature, đổi là gửi `PUT …/shared-key-scope`, `data-shared` = giá trị server đã lưu, `checked` = giá trị đang hiện; câu lỗi giữ tới lần đổi kế tiếp); logic thuần `ai-settings-logic.ts` (copy theo lý do/mã, nút Kiểm thử vô hiệu khi chưa đủ cấu hình, ô token trống thì bỏ trường `token`; phần chung với 073 bọc `ai-connection/` bằng copy 068), copy `ai-settings-copy.ts` (chuỗi chung đọc từ `ai-connection/ai-connection-copy.ts`); query `["admin","ai-settings"]` tải lại khi focus và theo chủ đề `admin.aiSettings`; form key và kết quả kiểm thử dựng lại khi giá trị đã lưu đổi (`key` theo chữ ký); mở trang không gọi gateway). projects/ (118: trang `/admin/projects` "Project", mục nav thứ tư `nav-admin-projects`; một khối `MemberOwnersBlock` "Owner member được thêm board": textarea mỗi dòng một owner, gửi mọi dòng như đã gõ (kể cả dòng trống, để `index` của `invalid_owner` trỏ đúng dòng), logic thuần `member-owners-logic.ts` (ô nhập chưa sửa theo dữ liệu server, đã sửa giữ chữ đang gõ), copy `member-owners-copy.ts`; đọc chung query `["translator","member-owners"]` của translator;
- 120a, ADR-0056: khối `ProjectListBlock` "Board đang theo dõi" (`admin-projects-list`) **trên** khối owner: bảng (thẻ ở ≤ 899px) "Thêm bởi" / số member được xem / chip "Mới" / nút "Gỡ board" (board `app`) mở hộp `ProjectRemoveDialog` của feature translator `project-removal` (qua `index.ts`; trang Dữ liệu của 228 cũng mở hộp này; với admin, khung "Không hoàn tác được" có thêm câu dẫn sang Tạm dừng quét; gỡ lỗi thì focus về nút còn bấm được), gỡ xong câu `admin-projects-removed` + focus `h2` của khối; query `["admin","projects","manage"]` (`use-project-manage.ts`, `GET /api/projects/manage`) dùng chung với `useBadge` của mục nav (mount ở sidebar mọi trang của admin), làm mới theo chủ đề `translator.projects`; mốc đã xem `PUT /api/projects/manage/seen` chỉ ở trang này, khi `newCount > 0` và `asOf` chưa gửi trong lần xem (`nextSeenUpTo`); tập `seq` "Mới" cộng dồn suốt lần xem (`markNewSeqs`); logic thuần `project-list-logic.ts`, copy `project-list-copy.ts`;
- 120b: ô Thao tác của board `app` có nút "Quy tắc đóng" `admin-project-close-rule` trước nút gỡ (`rowActions`), mở hộp `CloseRuleDialog` của feature translator `close-rule` (qua `index.ts`) đặt **ngoài vòng lặp hàng** (state `ruleTarget`) để hộp sống qua lần làm mới danh sách khi hàng rời bảng; đóng thì focus về nút của hàng, hoặc khi board đã không còn (inspect 404 / lưu `project_not_found`) làm mới query và focus `h2` của khối);
- 119: đoạn `admin-projects-restricted-help` sau câu dẫn khối (hằng `restrictedDefault` biến thể Mở sẵn), lượt tự cấp `admin-project-self-grants` dưới dòng nguồn của ô Board (`selfGrantsView`: 3 mới nhất + `details` "Và {n} lượt khác"), ô Thao tác của **mọi** hàng là `actionStack` (cột 152px): công tắc Hạn chế `admin-project-restricted` (`shared/ui/Switch`, mỗi hàng một mutation `useProjectRestricted`, bấm là gửi `PUT /api/projects/:seq/restricted`, đang gửi hiện giá trị mới và chờ danh sách tải lại, `data-restricted` = giá trị đã lưu) → `admin-project-restricted-error` → `admin-project-close-rule` → `admin-project-remove` / `admin-project-config-note`; câu trình đọc màn hình của huy hiệu đếm theo loại mục (`projectsNewBadge`: chỉ board mới giữ câu 120a). Ở `app/` vì là nền tảng, không phải `tools/`


### `app/operations/`

Nhóm menu "Vận hành" (224): trang chỉ admin để theo dõi và hỏi thăm người dùng. Khi kiểm quyền vẫn là tool `admin` (mục nav khai ở `app/admin/tool.ts` với `section: "ops"`, route gọi `requireTool("admin")`), nhưng có `routes.ts`, `pages.ts` riêng nên có file tải sau và trần bundle riêng (ADR-0074).

- 223, 233, ADR-0087: `messages/` (trang `/admin/messages` "Nhắn tin", mục `nav-messages` cuối nhóm Vận hành, testid không mang tiền tố `nav-admin-`). `useCompose` giữ nháp ở mức trang (để mục Đã gửi điền được tin đính chính), gửi qua cờ ref, không dùng `useMutation` (mất mạng thì TanStack tạm dừng rồi tự gửi lại); mất câu trả lời thì giữ form và chỉ đọc lại Đã gửi, cảnh báo "chưa rõ" giữ tới khi gửi được hoặc điền sẵn tin mới, kể cả khi lần sau bị từ chối (`afterFailure`); điền sẵn từ trang khác thì focus ô "Gửi tới", tin đính chính thì focus ô nội dung (e2e 233); 4xx ngoài danh sách (`MessageCallError.rejected`) thì báo "Chưa gửi được tin" (`message-send-rejected`); lỗi người nhận của server đứng trước lỗi tại chỗ tới khi chọn lại (`outcomeAfterChange`, `visibleNotice`); đọc lại hỏng thì giữ danh sách, hiện `sent-refresh-error`; thu hồi lỗi cũng đọc lại. Danh sách người nhận tải lại thì `pruneSelected` bỏ người không còn gửi được, đang chọn từng người thì nói tên. Query `["admin","messages","audiences"]`, `["admin","messages","sent"]` (vô hạn, 50 tin một trang), `["admin","messages","recipients",id]` (`gcTime: 0`, tải mới mỗi lần mở hộp) đều `networkMode: "always"` (nên hai query đầu đặt `refetchOnReconnect: true`); không có chủ đề đẩy cho admin. Thu hồi xong vá hàng bằng `setQueryData` từ response, rồi invalidate Đã gửi và hai query tin của người nhận. Điền sẵn cho 224–226: `navigate({ to: "/admin/messages", state: messagePrefillState({ people, body, level }) as never })` (`messages/prefill.ts`; chỉ giữ id còn trong audiences; điền xong thì xoá khỏi state lịch sử ngay, để nav-memory không đưa lại, tải lại trang thì mất điền sẵn). Logic thuần `compose-logic.ts`, `sent-logic.ts`, copy `message-copy.ts`.
- 228, ADR-0086: `data/` (trang `/admin/data` "Dữ liệu", mục `nav-data` giữa Tốc độ và Nhắn tin). Query `["admin","data"]` (`GET /api/admin/data`) để **tắt** (mỗi lần đọc cả file DB, app đứng trong lúc đó), tải bằng `refetch` khi mở trang, bấm "Thử lại" và sau một thao tác; giữ cache để lần mở sau hỏng vẫn hiện số cũ; không tải lại khi quay lại tab. Có số liệu thì `h1` là câu chính `data-summary`, chữ ở thanh trên không phải heading (`TopbarTitle heading={false}`). `useBoardActions` (`use-board-actions.ts`): gỡ, tạm dừng, quét lại (018) xong thì tải lại **một lần**, câu kết quả và focus chỉ áp khi bảng đã theo số mới (chờ `dataUpdatedAt`); câu thuộc khối nào do `resultFor` (khối tạm dừng hết board thì lên khối không ai mở). Khối `PausedBlock` chỉ vẽ khi `boards.paused` khác rỗng; còn board `catching_up` thì `useCatchUpWatch` hỏi `GET /api/projects/manage`, board đổi trạng thái thì tải lại một lần, focus chỉ dời khi đang ở hàng vừa biến mất. Hộp dùng của translator: `BoardScanDialog`, `ProjectRemoveDialog` với `memberNames` (tên chỉ nêu khi khớp số của xem trước). Logic thuần `data-logic.ts` (câu đầu trang, gộp loại, lý do bảng trống), copy `data-copy.ts`. Trang Cần xử lý (`idle_board`) và Tốc độ (`queue.idleBoards`, chỉ khi `queue.over`) dẫn sang đây.
- 230, ADR-0089: khối "Tự dọn dữ liệu cũ" cuối `/admin/data` (`CleanupBlock`, `CleanupDialog`, `CleanupList`, `use-cleanup.ts`, `cleanup-logic.ts`, `cleanup-copy.ts`, `cleanup-api.ts`). Query `["admin","issue-cleanup"]` tách khỏi `["admin","data"]`; khi `running` thì `refetchInterval` 2 giây (không có tín hiệu đẩy báo xong lượt), không tải lại số liệu cả trang. Lưu xong vá cache bằng response rồi vẫn `invalidateQueries`. Bị từ chối 409 hay mất câu trả lời cũng đọc lại, vì server có thể đã lưu. Ô số ngày giữ chữ đang gõ (`typed`), tải lại nền không đè. Xem trước `["admin","issue-cleanup-preview",days]` để tắt, `gcTime: 0`, tải khi mở hộp; `409` thì tải lại tại chỗ (danh sách đang mở vẫn mở), không tự bật. Danh sách chỉ dựng 100 dòng của trang đang xem; link mở tab mới nên dùng `Link` thường, không `issuePanelNav`. Nút đang gửi chỉ `aria-disabled` để giữ focus.
- 224, ADR-0086: `usage/` (trang `/admin/usage` "Mức sử dụng", mục `nav-usage` đầu nhóm Vận hành). Query `["admin","usage"]` (`GET /api/admin/usage`), không có chủ đề đẩy và không poll: tải lại khi mở trang và khi quay lại tab. Lưu mốc (`useSaveUsageThresholds` trên `use-save-thresholds.ts`, `networkMode: "always"`) chờ tải lại xong mới đóng form; câu "Đã lưu mốc. Các danh sách đã xếp lại." chỉ hiện khi dữ liệu đang hiện đã theo mốc mới; tải lại lỗi thì hiện `usage-thresholds-saved-stale` và dòng mốc nêu mốc vừa lưu tới khi tải được bản mới. Mọi ngày tính trên chuỗi `YYYY-MM-DD` của server (`usage-logic.ts`), không dùng đồng hồ trình duyệt. `PeopleTable` dùng cho ba danh sách; cột tool chỉ admin bỏ khi danh sách không có admin (giữ ô trống ở cuối); dưới 1100px mỗi người một khối. Vạch `UsageBars` cao theo lượt cao nhất của chính ô đó. "Soạn tin hỏi thăm" điền sẵn trang Nhắn tin (mức Thông tin, bỏ chính người đang xem). Copy `usage-copy.ts`.
- 224, 225, 226: phần chung của các trang trong nhóm ở `Operations.module.css` (khối trang, câu phụ, bảng `table` + `stack` xếp khối dưới 1100px, `cell`/`toolLabel`, dòng ngưỡng và form) và `CopyButton.tsx` (nút chép kèm dòng báo; trang Nhắn tin, Lỗi và Tốc độ dùng). Trang Mức sử dụng và Tốc độ dùng chung `ThresholdsFrame.tsx` (dòng ngưỡng, khung form, focus, câu đã lưu), `NumberField.tsx`, `parse-threshold.ts`, `use-save-thresholds.ts`; `errors/LoadState.tsx` cũng là khối tải của trang Tốc độ. CSS riêng của một trang để trong thư mục trang đó.
- 225, ADR-0086: `errors/` (trang `/admin/errors` "Lỗi" và `/admin/errors/$userId`, mục `nav-errors` giữa Mức sử dụng và Nhắn tin, sáng ở cả hai route). Query `["admin","errors"]` và `["admin","errors","person",userId]` (404 → `not_found`), không có chủ đề đẩy và không poll. Mọi giờ theo giờ VN (`time-text.ts`), không theo múi giờ máy; "hôm nay" là `today` của server. Luật chọn câu là hàm thuần: `errors-logic.ts` (câu đầu trang, nên nhắn ai, cột "Có thể vì", "Nên làm gì", nội dung chép không có tên người), `person-logic.ts` (kết luận, lời khuyên, gom dòng theo sự cố, ghép lệch tối đa 15 phút), `message-body.ts` (tin gợi ý mức Quan trọng; `pickOutage` là hàm chọn sự cố chung cho lời khuyên và tin; `scatteredOutside` là trường hợp chỉ có lỗi hệ ngoài lẻ tẻ, kèm danh sách mã thử lại vô ích; `KEY_PROBLEMS`, `GITHUB_SETUP`, `needsAdmin` ở `errors-logic.ts` là mã chỉ admin sửa được, riêng `ai_failed:rate_limited` chỉ khi sự cố còn đang diễn ra: xét mã trước rồi mới xét sự cố đang diễn ra hay đã qua), `code-labels.ts` (mã + tool → câu; mã lạ hiện nguyên mã; thêm mã mới ở server thì thêm câu ở đây), `tool-name.ts` (`toolName` chung của hai trang; trong câu "ở …" dùng `placeName` để không viết "Toàn app"), `hours-logic.ts`. Lưới giờ là một DOM, CSS xoay hàng/cột dưới 900px (biến `--day`, `--hour`). Quay về từ trang một người thì focus link "Xem từng lần" của người đó (`return-focus.ts`, đặt khi trang đó rời sang `/admin/errors` bằng bất cứ cách nào). Copy `errors-copy.ts`.
- 226, ADR-0086: `speed/` (trang `/admin/speed` "Tốc độ", mục `nav-speed` giữa Lỗi và Nhắn tin). Query `["admin","speed"]` (`GET /api/admin/speed`), không có chủ đề đẩy và không poll; lưu bốn ngưỡng thì tải lại. Luật vượt ngưỡng là của server (`over`, `attention`), web không xét lại; so tỷ lệ với ngưỡng ở web chỉ để chọn câu khi chưa vượt. Logic thuần: `speed-logic.ts` (máy nặng, chậm hơn thường ngày, chưa có số đo: mốc cố định), `summary-logic.ts` (ba câu đầu trang), `places-logic.ts` (huy hiệu, chữ, thứ tự từng chỗ), `chart-logic.ts` (khung bằng 3 lần ngưỡng nên đường đứt luôn ở 1/3), `machine-logic.ts`, `routes-logic.ts` (nội dung chép), `format.ts` ("hơn 5%" khi làm tròn bằng ngưỡng mà đã vượt). "Báo N người" dùng `outageMessage` và `recipientsOf` của trang Lỗi. Copy `speed-copy.ts`.
- 227, ADR-0086: `attention/` (trang `/admin/attention` "Cần xử lý", mục `nav-attention` đứng đầu nhóm Vận hành, có huy hiệu `data-tone`). Query trang `["admin","attention"]`, số ở menu `["admin","attention-count"]`; hai key không chung tiền tố để invalidate trang không kéo theo số. Không có chủ đề đẩy, nên cả hai đặt `refetchInterval` 5 phút (`ATTENTION_REFRESH_MS`, ngoại lệ của luật không tự poll; spec 227 chốt nhịp này). Đang ở trang thì query đếm tắt và `page-query.ts` đặt số theo lần tải trang (`setQueryData`, huỷ lần đếm đang bay trước). Mức, thứ tự và số là của server; `attention-logic.ts` (thuần) chỉ ghép câu, chọn đích, bỏ loại việc lạ. `use-attention-badge.ts`, `count-query.ts` và `nav-badge.ts` nằm ở phần chung (mục menu khai ở `app/admin/tool.ts`): đừng cho chúng import phần của trang. "Báo N người" dùng `outageMessage`, `recipientsOf`, `messagePrefillState`.
- 234, ADR-0086/0087: "đã báo ai, lúc nào". Luật chung ở `told.ts` (người cần báo, câu "đã báo", nút "còn lại", câu khuyên của Lỗi và Tốc độ, câu "đã hỏi"); `errors/people.ts` giữ `joinNames`/`recipientsOf` để `told.ts` và `errors-logic.ts` không import vòng. Thiếu `told`/`toldAt` là chưa báo. `outageMessage`/`personMessage` trả `{ body, about }` từ cùng một nhánh; `MessagePrefill.about` mở ô "Ghi là đã …", bỏ chữ soạn sẵn thì ô tự bỏ tick một lần (`editBody`) (`Draft.about`, `aboutLabel`), `pruneSelected` giữ nguyên nó; tin đính chính lấy `correctionAbout` (đang hỏng thì chốt ở giờ gửi tin cũ). Không invalidate thêm: ba trang tải lại khi mở. Việc loại lỗi không mang loại lỗi, nên phần điền sẵn kèm `errorKind` (chỉ ở web) để nhãn ô khớp dòng được nêu; tin đính chính không có thì `codeLabel(code, null, …)` không nói key AI chung hay riêng. Dòng "đã báo" vẽ bằng `ToldLine.tsx` (dấu tích trang trí, lớp `.told`).

### `app/messages/`

Tin admin nhắn, phía người nhận (223, 233, ADR-0087), phần nền tảng. `index.ts` xuất thứ shell và menu dùng (`MessageBar`, `MessagesNavLink`, `useUnreadMessages`, `unreadDescription`) và hai query key của người nhận (trang Nhắn tin của admin invalidate sau khi thu hồi); trang `/messages` (`MessagesPage`) tải sau qua `app/identity/pages.ts`, route `messagesRoute` ở `app/identity/routes.ts`, không qua `index.ts`.
- Query `["app","messages","unread"]` (menu, thanh ngang, chấm ở nút "Mở menu") và `["app","messages","list"]` (trang), cả hai theo chủ đề `app.messages` và nằm ở `REREAD_AFTER_IN_FLIGHT`. `useUnreadMessages` không gọi khi chưa đăng nhập hay buộc đổi mật khẩu; đang tải, lỗi → `null` (không số, không thanh).
- `MessageBar`: một tin một lúc (`important[0]`); nút "Đã hiểu" dùng `aria-disabled` (giữ focus) khi đang ghi nhận và 600 ms sau khi đổi tin (`switchLocked`); biến mất lúc focus ở trong thì focus `main h1`; chỉ `BarBody` mang `key` theo tin (đổi tin thì thu gọn).
- `useMyMessages`: `PUT /api/messages/seen` cho tin Thông tin chưa đọc khi tab đang hiện (chia lượt 200, ref nhớ id đã gửi, lỗi thì gửi lại ở lượt tải kế, `usePolledQuery().updatedAt`); `newIds` giữ nhãn "Mới" tới khi rời trang.
- Logic thuần `message-logic.ts`, copy `message-copy.ts`, DTO và fetch `api.ts`.

### `app/whats-new/`

Modal Có gì mới (126, ADR-0059 "Quyết định (126)"): `WhatsNewHost` (qua `index.ts`) gắn ở `AppShell` trong nhánh có sidebar, ngoài lưới `.shell`; mỗi lần nhánh đó gắn với phiên `authenticated` không bị buộc đổi mật khẩu thì `GET /api/whats-new` đúng một lần (`use-whats-new.ts`, query tắt, xem ngoại lệ có tên ở mục Dữ liệu); có đợt → `WhatsNewDialog` (`Dialog` `wide`, focus vào thân cuộn `whats-new-body`, `stopPropagation` mọi `keydown` trong hộp để Esc không đóng panel issue phía sau) hiện **bản chụp** (`whatsNewModalReducer` `idle → open → closed`); đóng (nút "Đã xem" / Escape) = biến mất ngay + `PUT /api/whats-new/seen` với đúng id đang hiện, nhóm ≤ 50 (`seenChunks`), lỗi nuốt, không thử lại; GET lỗi / sai hình (`parseWhatsNew`) / quá 10 giây → không vẽ gì. Nhãn tool từ `tool-registry.ts` (`app` → "Chung", id lạ → chính id), mục `audience: "admin"` thêm "Chỉ admin"; logic thuần `whats-new-logic.ts`, copy `whats-new-copy.ts`

### `app/new-version/`

Gợi ý bản mới (129, ADR-0059 "Quyết định (129)"; `index.ts` còn xuất `fetchServerVersion` cho trang lỗi của 199): `NewVersionHost` (qua `index.ts`) gắn **một lần** ở vị trí thứ hai của Fragment trong `AppShell`, chung cho nhánh có và không có sidebar (đổi nhánh không gắn lại), ở mọi trang kể cả `/login`, `/setup`, `/change-password`, `/invite/*`; `GET /api/health` (`api.ts`, `build.version`, `parseServerVersion`: sai hình = lần kiểm hỏng) qua query bật `["app","server-version"]` (`use-new-version.ts`); mốc của tab = phiên bản lần kiểm thành công đầu tiên, giữ ở store cấp module `version-store.ts` (không ở cache: `queryClient.clear()` không đặt lại mốc); khác mốc → `NewVersionNotice` (`role="status"`, "Có bản mới của Bridge Tools." + nút "Tải lại" = `location.reload()`, `data-layout` sidebar|plain chọn chỗ đặt, `position: fixed` góc dưới-trái, z-index 43); trả đúng mốc (rollback) → ẩn; lần kiểm hỏng không đổi gì, không báo lỗi; **không bao giờ tự tải lại**, không nút đóng. Logic thuần `new-version-logic.ts`, copy `new-version-copy.ts`

### `app/usage/`

Báo lượt mở màn hình (220, ADR-0086): `POST /api/usage {tool, board?, issue?}`. 228: cùng request đó báo board được mở (`usageBody`, chỉ translator): Inbox, Backlog gửi `board` (`?project=` hoặc `"viewing"`), trang issue và `?issue=` ở màn nào cũng gửi `issue` (bỏ khi dài hơn 150 ký tự hay thân quá 256 byte, vì server từ chối cả request). Một chỗ cho cả app, màn hình không tự báo. `screen.ts` (thuần): `ROUTE_USAGE` khai **mọi** route là id tool hay `null` (route của `app/`, `/worklog-assistant/admin`, `/slack-catchup/admin`), `screen.test.ts` đỏ khi route mới chưa khai; match lỗi, đường lạ không báo. `tracker.ts` (thuần): tab ẩn thì nợ một lượt; quay lại sau ≥ 5 phút tính từ mốc rời sớm nhất thì thêm một lượt. `install-usage.ts` (gọi ở `main.tsx`) nghe `router.onResolved`, `visibilitychange`, `focus`, `blur`; không nằm trong component nên StrictMode không đếm đôi. Chưa đăng nhập, đang buộc đổi mật khẩu, hay trang "Không tải được trang" (`pageLoadFailed` của `shared/router/lazy-pages.ts`) thì không báo. `api.ts` gửi một lần, nuốt lỗi, vẫn hút hết thân phản hồi (để nguyên thì request treo, e2e theo dõi `/api/*` chờ mãi); `session-expiry.ts` bỏ qua 401/403 của `/api/usage`.

### `app/client-errors/`

Web tự báo khi trang hỏng (221, ADR-0086): `POST /api/client-errors {tool, code, at?}`. Một chỗ cho cả app, màn hình không tự báo. `report.ts` (thuần): `render_failed` / `asset_failed` từ lỗi boundary bắt được, `script_error` từ `window.error`, `promise_rejected` từ `unhandledrejection`. Không báo: ResizeObserver loop, AbortError, lỗi có khung đầu hay `filename` ngoài origin, "Script error." không nguồn, `ToolAccessDenied`, `AdminOnlyDenied`. Lỗi `beforeLoad` báo là `render_failed`: guard mới phải tự nuốt lỗi mạng như các guard đang có, nếu không mất mạng cũng thành trang hỏng. `at` chỉ là `<file đã băm>.js:dòng:cột`. `tool` dựa trên `ROUTE_USAGE` của `app/usage/screen.ts` (trang cấu hình tính cho tool đó, `/admin…` là `admin`, còn lại `app`). Chỉ gửi khi đã đăng nhập và không bị buộc đổi mật khẩu; mỗi (tool, code, at) một lần, tối đa 50 mỗi lần tải trang, đổi người thì quên các khoá đã gửi. `install-client-errors.ts`: `reportCaughtError` là `defaultOnCatch` của router (cả sidebar, vì là component của route gốc, đi qua đây); route nào đặt `onCatch` riêng phải tự gọi nó. Lỗi boundary đã nhận thì bỏ ở `window.error`. `api.ts` gửi một lần, nuốt lỗi; `session-expiry.ts` bỏ qua 401/403.

### `app/NotFoundPage.tsx`

### `app/NoAccessPage.tsx`

trang "chưa được cấp quyền" (030), vẽ bởi defaultErrorComponent khi ToolAccessDenied

### `tools/<tool-id>/`

### `tools/<tool-id>/tool.ts`

ToolDefinition: id, name, icon, nav, system? (030), bell? (chuông của tool hiển thị đầu tiên có chuông, mọi người thấy tool đều có (103 bỏ `adminOnly` của 031); shell chọn qua `visibleBell` ở `app/identity/tool-access.ts`), sidebarHeader? (ô đầu sidebar, 048), landing? (trang mặc định của `/` khi khác mục nav đầu tiên, 090), banner? (component shell đặt trên nội dung trang, ở mọi trang có sidebar, cho người thấy tool; trả `null` thì không thêm DOM nào; lọc qua `bannerTools` ở `app/identity/tool-access.ts`, 092)

### `tools/<tool-id>/routes.ts`

createRoute(... getParentRoute: () => rootRoute ...) cho từng trang của tool; `component` là `page("<Tên>")` (tải sau), còn `validateSearch`, `beforeLoad` và mọi guard ở phần chung

### `tools/<tool-id>/pages.ts`, `app/admin/pages.ts`, `app/identity/pages.ts`, `app/operations/pages.ts`

Component route của tool, một file JS `tool-<thư mục>-…` mỗi tool (199). Xem mục "Tải sau theo tool"

### `tools/<tool-id>/features/<feature>/`

### `tools/<tool-id>/features/<feature>/index.ts`

public API: chỉ thứ routes.ts / feature khác cần

### `tools/<tool-id>/features/<feature>/<Feature>Page.tsx`

component của route: nối hook dữ liệu với component trình bày

### `tools/<tool-id>/features/<feature>/<Component>.tsx + <Component>.module.css`

### `tools/<tool-id>/features/<feature>/use-<x>.ts`

hook (query/mutation, state UI)

### `tools/<tool-id>/features/<feature>/<x>.ts + <x>.test.ts`

logic thuần

### `tools/<tool-id>/features/<feature>/api.ts`

DTO + fetch + query key của feature

### `tools/<tool-id>/shared/`

chỉ khi ≥ 2 feature của cùng tool cần

### `shared/`

### `shared/ui/`

primitive theo design system (danh sách bên dưới)

### `shared/api/`

change-feed/ (052: luồng đẩy SSE qua SharedWorker, một kết nối cho mọi tab; `installChangeFeed`, `useFeedStatus`, `pollIntervalMs`), getJson/FetchResult, Polled + usePolledQuery, session-expiry (bọc fetch: 401 unauthenticated/setup_required → callback do app/identity đăng ký)

### `shared/router/`

rootRoute dùng chung, kiểu ToolDefinition, tool-guard.ts (requireTool, ToolAccessDenied)

### `shared/lib/`

hàm thuần không thuộc tool nào (format-time, gồm `formatVnDateTime` giờ Việt Nam; local-day-tick) và hook nhỏ dùng chung (use-local-day-tick: render lại lúc nửa đêm địa phương, 108; use-copy: sao chép, dự phòng chọn sẵn chữ)

### `styles/`

tokens.json → tokens.css (sinh bằng pnpm tokens), base.css (reset, [hidden])

## Menu, nhớ chỗ, hỏi trước khi rời

**Menu (192).** `navGroups` chia mục theo `ToolNavItem.section`: vắng = việc hằng ngày trong nhóm của tool; `"setup"` = nhóm "Thiết lập" của từng người; `"ops"` = nhóm "Vận hành" (224); `"admin"` = nhóm "Quản trị". Mục mới phải chọn đúng nhóm. Nhóm gập/mở và menu thu thành cột hình (nút hoặc Ctrl/Cmd+B) nhớ ở `localStorage` khoá `bridge-tools.nav`; nhóm chứa trang đang mở luôn hiện mở mà không ghi vào lựa chọn; nhóm gập hiện số gộp (`rollUp`). Cửa sổ 1200 đến 1599px có panel issue nằm cạnh thì menu tạm thu (`railState`), `<html data-nav>` đổi `--sidebar-width`. Dưới 900px là thanh trên cao `--bar-h` với nút mở menu, không còn hàng nav cuộn ngang.

**Nhớ chỗ theo mục menu (192).** `shared/router/nav-memory.ts` (bộ nhớ của tab, quên khi đăng xuất, đổi người hay đổi project): bấm lại một mục thì về đúng địa chỉ và chỗ cuộn lúc rời. State chỉ sống trong component mà cần đi theo thì `registerLeaveState`. Cuộn lại bằng `shared/lib/restore-scroll.ts` (chờ trang đủ cao), không tự gọi `scrollTo` theo giờ.

**Hỏi trước khi rời (192).** Trang có thay đổi chưa lưu: điều hướng do `useBlocker` chặn; đăng xuất không qua router nên trang đăng ký thêm `registerLeaveQuestion` (`shared/router/leave-question.ts`). Hộp hỏi nằm ở `shared/ui/LeaveGuard.tsx` (223; logic `shared/router/leave-guard-logic.ts`, `leave-asker.ts`), nhận `dirty`, chữ và testid; Worklog dùng qua `tools/worklog-assistant/shared/LeaveGuard.tsx` (chữ, testid của tool), trang Nhắn tin truyền thẳng. Không viết hộp hỏi thứ hai. Trang tự lưu (201) đưa thêm `trySave`: lưu được thì đi luôn, không lưu được mới hỏi.

## Panel issue

- Mở issue từ danh sách (Inbox, Backlog, Hàng đợi, "Tải nội dung", dán URL issue vào ô tìm của Inbox) dùng `issuePanelNav(list, search, id)` (`features/issue-reader`, có `mask` `/issues/$id` + `unmaskOnReload` đặt trong mask), không tự viết `Link to="/issues/$id"` trong danh sách; `IssuePanel` + testid `issue-panel*` là hợp đồng (027, ADR-0025). Panel **không modal** (112): portal, không lớp phủ, không `aria-modal`, không bẫy focus, không `inert` trên `#root`; focus vào gốc panel khi mở, Esc đóng qua `panelEscapeAction` (bỏ qua khi đang gõ hoặc khi phím đã bị xử lý). Panel đang mở thì bấm dòng khác / đổi bộ lọc dùng `issuePanelNav(list, search, id, { panelOpen: true })` (thay mục lịch sử, `replace`); dòng danh sách dùng `PanelRowLink` (`aria-current="true"` trên link của dòng đang xem); đóng theo `closeStrategy` (lùi lịch sử chỉ khi search danh sách chưa đổi).
- (054b) Link cha / dòng sub-issue của khối quan hệ trong ruột: vỏ truyền `issueLink` cho `IssueReader` (`issue-links.tsx`): panel `panelIssueLink(list)` = `issuePanelNav(..., { panelOpen: true, push: true })` (`push`, độ sâu `issuePanelDepth` + 1, Back về issue trước), trang đầy đủ `PageIssueLink` (`Link` tới `/issues/$id`); Esc / nút Đóng lùi `độ sâu + 1` mục (`history.go`), đóng hẳn về danh sách. Phần tử trong panel không mang `data-issue-id`. Bố cục `side` (≥1200px, `panel-layout.ts`) / `cover`: `data-layout` trên gốc panel, `data-issue-panel` trên `<html>`, `--page-inset-end` chừa chỗ cho danh sách và hàng banner của tool (092); `main` chỉ `inert` ở `cover`, panel `cover` bắt đầu từ mép trên của `main` (dưới banner; < 900px thanh trên của shell `sticky` trong lúc panel mở).
- (192) Đang đọc trong panel mà sang trang đầy đủ rồi quay lại: `reading-return.ts` trả danh sách và panel về đúng chỗ cuộn, `reading-handoff.ts` mang theo "Đánh dấu chưa đọc" và danh sách gốc. Gốc `issue-panel` không được dịch chuyển bằng transform (e2e đo ngay khi hiện).

## Quyền theo tool và trang mặc định

**Quyền theo tool (030, ADR-0031).** `GET /api/session` trả `access.tools`; `SessionDto` giữ `access`. `ToolDefinition.system?: true` = tool hệ thống (chỉ admin thấy). `visibleTools(tools, session)` (`app/identity/tool-access.ts`): admin thấy mọi tool, member chỉ tool có trong `access.tools` và không `system`; Sidebar dựng từ tool hiển thị (chuông và `sidebarHeader` lấy từ tool hiển thị đầu tiên có trường đó; không tool nào thì `sidebar-no-tools`, không chuông, không `sidebar-project`). Mọi route của tool gọi `requireTool("<id>", context)` (`shared/router/tool-guard.ts`) ĐẦU `beforeLoad` (sau guard phiên, trước guard riêng như onboarding): không có quyền thì ném `ToolAccessDenied`, `defaultErrorComponent` của router vẽ `NoAccessPage` (`no-access-page`, `data-reason`, `data-tool`) trong shell, URL giữ nguyên, không gọi API của tool. Route nền tảng (`/account`, `/account/ai-key`, `/login`, `/setup`) không gọi `requireTool`. Route tool mới phải gọi `requireTool`. **Trang mặc định của `/` (088):** sau guard phiên, `landingGuard` (`app/identity/root-guard.ts`) chuyển `/` tới mục nav hiển thị đầu tiên của tool hiển thị đầu tiên (`defaultLanding` ở `app/identity/tool-access.ts`) khi người dùng không phải admin, không thấy Issue Translator nhưng thấy tool khác (vd member chỉ có `worklog-assistant` → `/worklog-assistant`; `ToolDefinition.landing` thắng mục nav đầu tiên khi người xem thấy mục đó); còn lại `/` giữ nguyên. Ẩn UI không phải lớp bảo vệ: server kiểm (ADR-0017).

## Trang chỉ admin và thao tác của member

- **Trang chỉ admin trong tool được cấp (061).** `ToolNavItem.adminOnly: true` → `visibleNavItems` bỏ mục với member (hook huy hiệu không mount, không poll); route gọi `requireAdminPage(toolId, context)` (`shared/router/tool-guard.ts`) SAU `requireTool`, member bị ném `AdminOnlyDenied` → `NoAccessPage` biến thể `data-reason="admin"`. Phiên chưa biết → fail open. Component của tool ẩn link tới trang chỉ admin và không gọi API `adminOnly` khi không phải admin bằng `useIsAdmin()` (`shared/api/viewer-role.ts`, đọc cache phiên, không fetch). Thao tác ghi mức `scoped` (116, ADR-0053: ghi trong phạm vi board được cấp) **không** phải `adminOnly` và không ẩn bằng `useIsAdmin()`: trang issue/panel của member hiện Dịch ngay và gọi `POST /api/issues/:id/translate-now`;
- (117) Inbox của member có board xem được dán URL issue vào ô tìm để mở (`OpenByLinkRow`: member chỉ khi danh sách đã tải và có ≥ 1 board) và Backlog của member có nút "Tải nội dung" (dòng chỉ có mốc giống admin) (031 AC-10 vẫn đúng: member không gọi route `adminOnly` nào). Câu lỗi của hai thao tác này chọn biến thể theo `useIsAdmin()` (`copyRoleOf`: chưa biết phiên → member): copy member không có lệnh vận hành (`gh …`, `pnpm …`), biến môi trường, tên máy chủ hay đoạn `code` (`githubReasonHintMember` ở `tools/translator/shared/github-hint.ts`); copy admin giữ nguyên. Hook `use-translate-now` (`features/issue-reader`) phân biệt `409 { error: "ai_unavailable", reason }` (lý do đã biết → `aiReason`, Notice `translate-now-ai-notice`, không tải lại trang) với lỗi mạng/5xx/phản hồi hỏng (`failed`, `translate-now-error`); 409 khác hình hoặc lý do lạ tính là lỗi.
- (118, ADR-0055) Member **được Thêm project** khi admin đã cho phép ít nhất một owner: query chung `["translator","member-owners"]` (`GET /api/projects/member-owners`, `tools/translator/shared/member-owners.ts` + `use-member-owners.ts`, tải lại theo chủ đề `translator.projects`), lối vào `backlog-add-project`, `project-switch-add`, `translator-no-board-add` theo hàm thuần `canMemberAddProject` (chưa tải / lỗi / rỗng → ẩn; admin không chờ query); guard `/projects/new` (`requireProjectAdder` ở `routes.ts`, quyết định thuần `newProjectAccess`): admin vào, member rỗng → `AdminOnlyDenied`, có owner hoặc lỗi đọc → vào; wizard luồng `add` chọn copy bằng `copyRoleOf(useIsAdmin())` (`inspectErrorCopy(error, ctx, role)`, `addErrorCopy(error, role)`), `useAddProject` chỉ invalidate khoá `onboarding`/`status` khi admin (trang member không phát `GET /api/onboarding`, `/api/status*`); `/onboarding` vẫn chỉ admin.
- (120a, ADR-0056) Member là người thêm board (`project.addedByMe` của `GET /api/backlog`) có nút `backlog-remove-project` ở đầu Backlog (`canRemoveFromBacklog`; admin gỡ ở `/admin/projects`), mở hộp `project-remove-confirm` của feature `project-removal` (dùng chung với admin; mỗi lần mở đọc mới `GET /api/projects/:seq/removal` bằng query tắt có khoá riêng mỗi lần mở; biến thể theo `copyRoleOf`, copy member không có `config.json`, số member, link mời có board), route `scoped` `DELETE /api/projects/:seq`; đóng hộp trả focus về nút, gỡ xong về `/`.
- (120b) Cùng điều kiện (`canEditCloseRuleFromBacklog`, không phụ thuộc người xem khác), nút `backlog-close-rule` giữa `backlog-add-project` và `backlog-remove-project` mở hộp `close-rule-dialog` của feature `close-rule` (dùng chung với admin): mỗi lần mở gọi `POST /api/projects/:seq/close-rule/inspect` (thân `{}`) bằng query tắt có khoá riêng mỗi lần mở (tín hiệu đẩy, focus không tải lại, form không dựng lại khi Backlog/danh sách làm mới); form ban đầu = quy tắc đang lưu (`initialEditRules`, tên lạ → `close-rule-stale`), phần chọn field/cột là `RulesPicker` của `add-project` (qua `index.ts`, tiền tố testid `wizard-rules` | `close-rule`; DOM wizard không đổi); lưu `PUT /api/projects/:seq/close-rule` (route `scoped`), chống bấm hai lần bằng cờ đồng bộ; copy theo `copyRoleOf`.
- (119, ADR-0057) Kiểm tra của member trả `409 self_grantable` (board đang theo dõi, owner được phép, không hạn chế) → bước Project hiện khối `wizard-self-grant` (`Notice` mặc định, không phải lỗi) với nút `wizard-self-grant-submit` gọi route `scoped` `POST /api/projects/self-grant` (`useSelfGrant`: invalidate như member thêm board rồi mở `/backlog?project=<seq>`; lỗi `wizard-self-grant-error` theo mã, copy `self-grant.ts`); thêm bị đua (`POST /api/projects` trả `self_grantable`) thì nút đó nằm trong `wizard-add-error` và `wizard-add` vô hiệu. Thao tác ghi còn lại của translator (Theo dõi lại…) vẫn chỉ admin.

## Mất quyền giữa chừng

**Bắt 403 giữa chừng (030):** `shared/api/session-expiry.ts` nhận `403 { error: "forbidden" }` từ `/api/*` cùng origin → callback `onAccessLost` do `app/identity/session-expiry.ts` đăng ký: đọc lại `GET /api/session` (bỏ cache), nếu quyền/vai trò đổi thì `router.invalidate()` (guard chạy lại, hiện trang chưa được cấp quyền); quyền không đổi thì không làm gì. Quyền được cấp thêm chỉ hiện sau khi tải lại trang.

## Query: cập nhật nền và query tắt

Cập nhật nền đi qua `shared/api/change-feed` (052, ADR-0037): server đẩy chủ đề, client invalidate query theo chủ đề; poll chỉ là dự phòng khi luồng mất (`pollIntervalMs`). Feature không viết poll/`setInterval`/`EventSource` riêng. Query rẻ (đọc bộ nhớ server) mà câu trả lời đang chạy có thể đã cũ khi tín hiệu tới (092 query nhắc) khai báo ở `REREAD_AFTER_IN_FLIGHT` (`topics.ts`): tín hiệu hay lần bắt kịp tới lúc nó đang tải → controller tải lại thêm một lần sau khi lần đó xong (TanStack gộp `invalidateQueries` vào lần đang chạy, kể cả `cancelRefetch: true` khi chưa có dữ liệu).

Query mà mỗi lần tải là một lần gọi hệ ngoài đắt (vd. đọc worklog từ Jira, 090) để **tắt** (`enabled: false`, `gcTime: 0`) và tải bằng `refetch` khi mở trang/đổi key/bấm nút (cùng mẫu: preview lô log 096 `["worklog-assistant","log-batch-preview",dates]`, tải khi mở hộp xác nhận, "Thử lại", "Kiểm lại dòng còn lại" và sau `draft_changed`/`lines_blocked`; hộp chỉ tin bản tải sau khi mở): luồng đẩy tải lại mọi query đang bật khi mở hoặc nối lại luồng (`invalidateAll`), không tải lại query tắt. Query nhắc log work `["worklog-assistant","reminder"]` (092) **bật** vì chỉ đọc bản đếm trong bộ nhớ server, không chờ Jira; chỉ `WorklogReminderBanner` poll nó (`refetchInterval` 60 giây, `refetchIntervalInBackground`), badge và khối cài đặt chỉ đọc cache.

## Query: Slack Catchup

Danh sách channel của Slack Catchup `["slack-catchup","channels"]` (175f, `tools/slack-catchup/features/channel-selection/use-channel-list.ts`) cùng mẫu query đắt: **tắt** (`enabled: false`, `gcTime: 0`), tải bằng `refetch` khi mở trang và khi bấm "Tải lại" / "Thử lại"; tải lại lỗi thì giữ danh sách cũ. Kết quả "Kiểm tra lựa chọn" (`use-selection-check.ts`) gắn với bản của lựa chọn và của danh sách: một trong hai đổi thì huỷ request và bỏ kết quả.

Memo mới nhất của Slack Catchup `["slack-catchup","memo-latest",username]` (176f, `features/memo-run/use-memo-latest.ts`) là query **bật** (server chỉ đọc bộ nhớ và DB), `gcTime: 0`, chủ đề `slack-catchup.memo` và nằm trong `REREAD_AFTER_IN_FLIGHT`; poll dự phòng `pollIntervalMs` chỉ khi memo đang chạy hoặc `busy`. Ngoại lệ có tên: sau tạo và huỷ, cache được vá bằng memo trong response (`mergeWritten`, không đè trạng thái mới hơn) rồi mới đọc lại; `POST …/memos` chỉ gửi từ hộp xác nhận (`use-create-memo.ts`), không qua `useMutation`, không tự thử lại. Id memo đã xem ở `localStorage` `slack-catchup.memo-seen` chỉ để thu gọn khung.

Danh sách memo `["slack-catchup","memos",username]` và trang đọc `["slack-catchup","memo",id,username]` (177f, `features/memo-reader/use-memo-queries.ts`) là query **bật**, `gcTime: 0` (nội dung không nằm lại sau khi rời trang), chủ đề `slack-catchup.memo` và nằm trong `REREAD_AFTER_IN_FLIGHT`; poll dự phòng chỉ khi có memo đang chạy. 404 thay nội dung đang có (memo vừa bị xoá), lỗi khác thì giữ. Xoá xong huỷ lượt đọc danh sách đang bay, bỏ hàng bằng `setQueryData` rồi đọc lại; trang đọc `replace` về danh sách rồi `removeQueries`. Nội dung memo không vào URL, tiêu đề tab hay `localStorage`.

- Ngoại lệ có tên (175f): lựa chọn channel và khoảng ngày của Slack Catchup là store trong bộ nhớ của tab (`features/channel-selection/selection-store.ts`, `useSyncExternalStore`), để còn khi sang trang khác; bỏ khi đăng xuất hoặc người khác đăng nhập; không URL, không `localStorage` / `sessionStorage`.
- (192) Chữ đang gõ ở ô chat Soạn log là ngoại lệ dùng `sessionStorage` (`features/chat/chat-text-store.ts`), để không mất khi rời trang hay tải lại.
- 176f: store giữ thêm chữ của ô "cách gọi" (đổi không làm kết quả kiểm cũ đi) và `isPrivate` của từng channel; "Chạy lại" thay cả lựa chọn bằng của memo cũ (`replace`). Mỗi channel giữ cả tên và tên workspace lần thấy cuối (chép dữ liệu server có chủ ý) để còn gọi tên được khi channel biến mất.

## Query: Có gì mới, phiên bản server

Ngoại lệ có tên (126): query Có gì mới `["app","whats-new"]` (`app/whats-new/use-whats-new.ts`) **tắt** (`enabled: false`, `gcTime: 0`) để luồng đẩy (`invalidateAll` khi mở/nối lại luồng, chủ đề `app.session`) và focus cửa sổ không hỏi lại: modal hiện tối đa một lần mỗi lần shell có sidebar được gắn và hiện bản chụp. Tải bằng `refetch` đúng một lần khi gắn (phiên `authenticated`, `mustChangePassword` tắt); trạng thái modal chỉ nhận kết quả của chính lần `refetch` đó, không đọc `data` của cache.

Query phiên bản server `["app","server-version"]` (129, `app/new-version/use-new-version.ts`) **bật** để được kiểm ở mọi `invalidateAll` của luồng đẩy (luồng nối lại sau restart của deploy), thêm listener `focus` của cửa sổ + `visibilitychange` trên tài liệu (gộp bằng microtask, huỷ lần đang chạy để câu trả lời có sau lúc quay lại); **không** có chủ đề đẩy, không khoá trong bảng chủ đề, không poll theo chu kỳ. Kết quả ghi vào store cấp module, gợi ý không đọc `data` của cache; hook nghe `QueryCache` `removed` để vẽ lại sau `queryClient.clear()` (observer dựng lại query trong cache).

## Query: Worklog Assistant (bộ rule, ticket)

Ngoại lệ có tên (100): chi tiết bộ rule được share `["worklog-assistant","shared-rule-sets",id]` (`features/shared-rules/shared-rule-set-query.ts`) **tắt** (`enabled: false`, `gcTime: 0`) để **không bao giờ tự tải lại**, kể cả khi luồng đẩy mở/nối lại/`app.session` (controller tải lại mọi query đang bật, bất kể `staleTime`/`refetchOnMount`): trang đang xem phiên bản nào thì "Copy" gửi đúng phiên bản đó để server trả `409 share_changed` / `404` (e2e 100 AC-4/AC-5 dựa vào điều này). Tải một lần khi dựng (`refetch` trong `useSharedRuleSet`), "Thử lại" (`refetch`), và sau copy `share_changed` / `404` bằng `refetchSharedRuleSet` (`fetchQuery` `staleTime: 0`; `invalidateQueries`/`refetchQueries` bỏ qua query tắt), cùng lúc `invalidateQueries` khoá danh sách `["worklog-assistant","shared-rule-sets"]`. Hộp xem trước bản share (100) luôn `refetch` `["worklog-assistant","rule-sets",id,"share"]` khi mở và chỉ tin bản tải sau khi mở.

Ngoại lệ có tên (093b): lần kiểm ticket bộ rule (`features/rules/use-ticket-check.ts`) giữ kết quả `GET …/rule-sets/:id/ticket-check` trong `useReducer` (`ticketCheckReducer`, thuần, có test), không qua query cache: kết quả gắn với `(ruleSetId, version)` vừa lưu, mỗi lần chạy cấp `seq` mới và bỏ response cũ (khác `seq` hoặc khác bộ/phiên bản), chạy lại hoặc unmount thì huỷ request; chỉ tự chạy sau lưu `200` có `changed: true`, còn lại bằng nút; không lưu, tải lại trang thì mất.

Tự log (205, `tools/worklog-assistant/features/auto-log`): lịch là query thường `["worklog-assistant","auto-log-schedule"]` (chủ đề `worklog-assistant.reminder`, có trong `REREAD_AFTER_IN_FLIGHT`; `gcTime: 0` để không tải được thì không hiện lịch cũ). Nhìn trước (`GET …/auto-log/preview`) không qua query cache: ngoại lệ có tên `preview-session.ts` (thuần, có test) vì một lần gọi có thể đọc Jira, phải theo thứ tự (đọc title và worklog của ngày xong mới gọi `check=missing`; sau lưu nháp, giữ dòng; "Kiểm lại" gọi `fresh`), huỷ lần cũ và bỏ kết quả lệch `version`. Không gắn lần gọi có `check` vào chủ đề nào: lịch tải lại (`dataUpdatedAt` đổi) thì gọi lại không `check`. Thanh nhiều ngày nhận gợi ý qua prop `extra` của `day/PendingDraftsBar.tsx` (chat ghép hai feature; `day` không import `auto-log`). Dấu giữ đổi mà phiên bản nháp không đổi, và form còn chữ chưa lưu thì `adopt` bỏ qua bản đọc lại: giữ, bỏ giữ xong gọi `session.mark` (áp theo id, đè cả câu trả lời của `PUT` gửi trước lúc đó). `duration-logic.ts` nằm ở `tools/worklog-assistant/shared/` vì chat và auto-log cùng dùng.

Kết quả tự log (206): `ToolDefinition.banner` là `WorklogBanner` của `features/auto-log`. Có kết quả chưa đóng (`autoLogResults` của `GET /reminder`) thì nó thế chỗ banner nhắc qua prop `takeover` của `reminder/WorklogReminderBanner.tsx` (vẫn một chỗ poll, tiêu đề tab và thông báo nhắc vẫn chạy); khung chung là `reminder/BannerFrame.tsx`. Banner nằm trong phần tải đầu của mọi trang nên câu (`result-copy.ts`, `result-parts.ts`, `banner-view.ts`) tách khỏi `auto-log-copy.ts`; câu trang ngày `resultText` (`result-text.ts`) dùng chung với bảng nháp. Đã đóng: `result-dismissals.ts` ẩn ngay, gửi hỏng thì hiện lại từ lần đọc sau, bỏ khi đổi người. `localStorage` `worklog-auto-log-notified` nhớ id đã gửi thông báo. Kết quả ngày (`day-result-api.ts`) có key nằm dưới `["worklog-assistant","reminder"]` nên đọc lại theo tín hiệu nhắc; `DayAutoLog` được `WorklogDayRoute.tsx` đưa vào trang ngày (`day` không import `auto-log`), lần chạy mới thì trang đọc lại worklog và nháp.

Bảng nháp khi tự log (206): (a) `draft-session.ts`: `batch_in_progress` của lần tự lưu (và của "Giữ lại", `flush(…, quiet)`) không báo lỗi, thử lại sau `BATCH_RETRY_MS`; lần lưu do bấm Log, Chuyển ngày, đổi ngày, Gửi vẫn báo. `409 version_conflict` chỉ được coi là "app vừa log" khi `appRun` (`GET /auto-log/preview`) có lần chạy đã log dòng mà form chưa nhận (so phiên bản lúc `noteAppRun` lần đầu thấy lần chạy), không còn lần lưu mất phản hồi, số dòng bị bớt khớp (ít hơn chỉ khi từng thấy `running`) **và** bản trên app chỉ bớt dòng (`removedOnly`): bỏ dòng đã log (kể cả dòng dựng lại bằng "Hoàn tác", theo `BoardRow.was`, để không log hai lần), giữ chữ đang gõ; còn lại là xung đột như cũ. 207: cùng điều kiện (ngày đã tự log, không lần lưu mất phản hồi), bản trên app chỉ **thêm** dòng đang giữ ở cuối (`onlyReturned`: hoàn tác trả dòng về) thì thêm vào form rồi lưu lại (`removedOnly` và `onlyReturned` đều coi dòng cũ mất dấu chưa rõ là xung đột); dòng cũ đổi chữ hay dấu (giữ, chưa rõ: gộp lúc đó có thể xoá dòng mà worklog vừa bị xoá trên Jira) hay dòng thêm không giữ (chat, tab khác gõ) vẫn là xung đột. (b) Trang đọc lại nháp và khối Đã log khi nhìn trước thấy lần chạy mới, không theo mọi tín hiệu (tab khác sửa nháp vẫn phải ra xung đột lúc lưu). (c) Dòng chưa rõ: `UncertainNote.tsx` (link là `issueUrl` của `uncertainTicket`, ticket đã gửi, server gắn vào dòng nháp; "Chưa có" → `POST /drafts/confirm-not-logged` rồi `session.confirmed`, vì phiên bản không đổi); `lineCheckView` không nói lại câu "không rõ" của lần log, và nhận `failure` của nhìn trước cho dòng Jira từ chối. (d) Hộp log **vẫn chọn sẵn** dòng chưa rõ (e2e 097 AC-4 khoá), chỉ thêm nhãn ở dòng và câu ở tóm tắt. Vòng đợi của "Giữ lại" ở `auto-log/hold-flow.ts`. (e) `unsaved_error` do `boardAutoView` đè lên các trạng thái còn sắp tự log. Dòng `done` lấy dáng từ `resultTone` như trang ngày (`empty_draft` ở trang ngày: cảnh báo khi ngày chưa có worklog, đã có thì trung tính).

Hoàn tác lần tự log (207, `features/auto-log`): hộp `UndoDialog.tsx` do `UndoHost.tsx` giữ ở mức trang ngày (route đưa vào prop `AutoLogUndo`; `day` không import `auto-log`), nên trang đọc lại không làm mất hộp. Nút ở trang ngày và link ở banner chỉ ghi một yêu cầu vào store bộ nhớ `undo-request.ts` (ngoại lệ có tên: lấy đúng một lần nên tải lại và Back không mở lại; hết hạn 30 giây; bỏ khi đổi người; banner nạp ở phần tải đầu). Lời gọi và việc làm mới ở `undo-run.ts` (ngoài component, ngoại lệ có tên: danh sách người nghe cấp module): khoá bấm hai lần theo id, làm mới mọi query `["worklog-assistant"]`, và báo trang đang mở đọc lại worklog (query tắt) trừ khi app từ chối trước khi chạy. Không tự gọi lại; mất kết nối thì "Xem lại" chỉ đọc lại. Câu và nút của hộp ở `undo-logic.ts`. Hộp là của một ngày: đổi ngày thì đóng ở mọi bước (lời gọi đang chạy tự xong); mở lại khi id đó còn đang chạy thì nhận lại đúng lời gọi (`runningUndo`), không hỏi lại. Mở hộp theo yêu cầu dựa trên một lần đọc kết quả ngày **sau** yêu cầu (`readUndoTarget`), không theo cache. `DayAutoLog` báo trang đọc lại cả khi số đã hoàn tác, chưa rõ đổi (`runChange`; bỏ qua số do chính tab này vừa hoàn tác, `ownUndo`). Mọi lần đọc lại vì Jira vừa đổi dùng `readAfterCurrent` (đợi lần đang chạy, kể cả lần tải đầu, rồi đọc thêm). Bảng nháp nghe `onUndoFinished`, và đọc lại khối "Đã log trên Jira" khi số hoàn tác của nhìn trước đổi (tab khác). Đọc kết quả hỏng lúc mở hộp thì hộp hiện lỗi chung. Hộp dùng chung `shared/LineDialog.module.css` với hộp chuyển ngày (204).

## Danh sách ngoại lệ có tên

Các file được phép khác luật ở `apps/app/web/CLAUDE.md`, mục Dữ liệu (ghi, vá cache, chép dữ liệu server, store cấp module). Lý do của từng file: tìm tên file trong tài liệu này.

- Chung: Có gì mới `use-whats-new.ts`; phiên bản `use-new-version.ts`; Quan tâm `use-interest.ts`; Cần xử lý `page-query.ts`.
- Worklog: `use-worklog-calendar.ts`, `use-worklog-reminder.ts`, `use-log-batch.ts`, `use-ticket-check.ts`, `use-move-dialog.ts`, `use-move-logged.ts`, `use-edit-examples.ts`, `use-rule-set-share.ts`, `shared-rule-set-query.ts`.
- Worklog, nháp và tự log: `board-logic.ts`, `draft-session.ts`, `use-draft-board.ts`, `ticket-titles.ts`, `use-ticket-titles.ts`, `preview-session.ts`, `result-dismissals.ts`, `undo-request.ts`, `undo-run.ts`.
- Slack Catchup: `use-channel-list.ts`, `selection-store.ts`, `use-memo-latest.ts`, `use-memo-queries.ts`, `use-create-memo.ts`, `use-delete-memo.ts` (memo xoá xong thì gỡ ngay khỏi cache danh sách rồi mới đọc lại, và huỷ lượt đọc đang bay để nó không đưa memo trở lại).
- Todo: `board-stores.ts`, `dock-store.ts`, `spot-sender.ts`, `board-tree.ts`.

## Vá cache sau khi ghi

Ghi: `useMutation` trong hook của feature. Xong thì `invalidateQueries` đúng key bị ảnh hưởng, không tự sửa cache hay state cho khớp. Ngoại lệ có tên: query tắt vì đắt (đoạn trên) mà tải lại chỉ để phản ánh một ghi cục bộ thì vá bằng `setQueryData` từ response của ghi (091: bấm Nghỉ/Bỏ nghỉ trên lịch worklog, `features/calendar/use-worklog-calendar.ts`; tải lại sẽ là một lần đọc tháng từ Jira). Lưu giờ nhắc (092, `features/reminder/use-worklog-reminder.ts`) đặt `times` từ response bằng `setQueryData` để chip hiện ngay, rồi vẫn `invalidateQueries` key nhắc (rẻ) để `due` khớp server. Đổi Quan tâm (106, `tools/translator/features/issue-reader/use-interest.ts`): không cập nhật trước; response `PUT /api/issues/:id/interest` đặt `interest` của query trang issue bằng `setQueryData` (nút đổi tại chỗ, cùng phần tử) rồi vẫn `invalidateQueries` key trang issue (rẻ, tránh lần tải cũ về sau ghi đè) và chuông. Xoá ví dụ sửa (099, `features/rules/use-edit-examples.ts` `useForgetEditExample`): sau `200`/`404` bỏ thẻ khỏi `["worklog-assistant","edit-examples",ruleSetId]` bằng `setQueryData` (không optimistic trước khi server trả lời) rồi vẫn `invalidateQueries` key đó; lưu bộ rule thành công và "Dùng bộ này" invalidate mọi key `["worklog-assistant","edit-examples"]` để `usable` theo phiên bản mới nhất. Share bộ rule (100, `features/rules/use-rule-set-share.ts`): lưu bộ thành công, đổi tên thành công, share / tắt share invalidate mọi key `["worklog-assistant","rule-sets",id,"share"]` (`refreshRuleSetShares`, predicate `isRuleSetShareKey`); copy `201` (`features/shared-rules`) đợi `["worklog-assistant","rule-sets"]` tải lại rồi mới mở trang bộ rule của bộ mới.

## Form khởi tạo một lần từ dữ liệu server

Không chép dữ liệu server vào `useState`. Không thêm thư viện state toàn cục (Redux, Zustand…) khi chưa có ADR. Ngoại lệ có tên (093, 094): form sửa bộ rule (`tools/worklog-assistant/features/rules/`) khởi tạo **một lần** từ dữ liệu đầu của query chi tiết bộ đang xem `["worklog-assistant","rule-sets",id]` (danh sách bộ: `["worklog-assistant","rule-sets"]`) vào `useReducer` (`rulesReducer`, thuần, có test; gồm `instruction`) và chỉ dựng lại khi lưu `200`, "Huỷ thay đổi", "Tải bản mới nhất", hoặc đổi bộ đang xem (editor remount theo id bộ); tải lại nền (focus, luồng đẩy, kể cả 404) không bao giờ đổi form. Sau lưu `200`, instruction trong form = bản đã gửi qua `normalizeInstruction` bản web (`features/rules/instruction.ts`, cùng bảng ca test với domain) vì response `PUT /rules` không mang instruction. Lưu gửi `baseVersion` = phiên bản form làm gốc; `409 version_conflict` → Notice + tải lại, không gộp. Query bật với `gcTime: 0` để mở lại trang luôn khởi tạo từ một lần tải mới. Cùng mẫu (095, 201): form nháp của bảng ngày (`tools/worklog-assistant/features/chat/`, `boardReducer` ở `board-logic.ts`) dựng từ `["worklog-assistant","drafts",date]` khi không còn gì chưa lưu, hoặc khi "Tải bản mới nhất" / đổi ngày. Nháp tự lưu (201): bộ điều phối `draft-session.ts` (thuần, có test, đọc qua `useSyncExternalStore`) giữ form, dòng đang mở, Hoàn tác và **gọi thẳng `PUT`, không qua `useMutation`** (mỗi lúc một request, lần sau dùng `version` vừa nhận, không tự tạm dừng khi trình duyệt báo offline); `200` thì `setQueryData` key nháp và gộp `id`/phiên bản vào form, giữ nguyên khoá React của dòng. Lưu khi ngừng gõ 1,5 giây, rời ô ticket, đóng/xoá dòng; đang chờ AI thì hoãn. Việc cần bản đã lưu (Log, Chuyển ngày, Gửi, đổi ngày, rời trang) gọi `flush` trước. Dòng mở bằng nút bút, chuyển động đo bằng JS (`row-motion.ts`). Tiêu đề ticket (201): `ticket-titles.ts` + `use-ticket-titles.ts`, không phải query (mỗi lần hỏi là một lần đọc Jira): nhóm 5 khoá tuần tự, kết quả giữ tới khi rời trang, đổi ngày thì huỷ. Hộp log lên Jira (096, `LogBatchDialog` + `use-log-batch.ts`, logic `log-batch-logic.ts`): ô chọn ngày là trạng thái UI (`DaySelection`, ngày vắng = đang chọn), tóm tắt/ticket/dòng/thân `POST /log-batch` tính lại ở web từ preview; bấm xác nhận khoá ngay bằng cờ đồng bộ + `logging` (TanStack báo `isPending` trễ một nhịp, nên chống bấm hai lần không dựa vào nó); có response thì trang làm mới nháp các ngày, `refetch` khối Đã log đúng một lần, invalidate query nhắc.

Nháp tự lưu (201, `tools/worklog-assistant/features/chat`): `draft-session.ts` (thuần, có test) giữ form, dòng đang mở, Hoàn tác và thứ tự các `PUT`; `use-draft-board.ts` nối với cache; `use-ticket-titles.ts` + `ticket-titles.ts` đọc tiêu đề ngoài TanStack Query. Các điểm đã chốt:
- `PUT` ghi cả ngày: mỗi lúc một request; thay đổi tới trong lúc đang bay (kể cả về đúng bản gốc, hay ở ngày khác) được xét lại khi nó xong. "Còn chưa lưu" là `hasUnsaved` (đang gửi, lần gửi mất phản hồi, hoặc form khác bản đã lưu), không phải `isDirty` trần.
- Hạn chờ `SAVE_TIMEOUT_MS`; quá hạn là app không phản hồi. `409` ngay sau một lần như vậy thì đọc `GET /drafts`: nội dung đúng bản đã gửi (`sameContent`, chuẩn hoá như server) thì nhận id và phiên bản rồi lưu tiếp, khác thì là xung đột.
- Mốc Hoàn tác của dòng đang mở tính lại khi người dùng làm việc khác (xoá, hoàn tác, Log, Chuyển ngày) và khi form dựng lại từ bản đọc mới.
- Lượt chat bảo "log đi" khi đang gõ dở mã ticket thì đợi rời ô (`flush(…, waitTicket)`); nút bấm thì không đợi.
- Vùng `role="alert"` đọc `status.alert`, giữ tới khi lưu được, để gõ tiếp không đọc lại cùng câu.

Chuyển ngày dòng nháp (203, `tools/worklog-assistant/features/chat`): `move-day-logic.ts` (thuần) và `MoveDayPanel.tsx` dùng chung cho `LogBatchDialog.tsx` và `BoardMoveDialog.tsx`; `use-move-draft.ts` khoá bằng cờ đồng bộ. Hai nơi giữ ảnh chụp dòng người dùng thấy lúc mở ("cả ngày" là đúng các id đó). `use-log-batch.ts` giữ `dates` trong state (thêm ngày đích sau khi chuyển) và mốc `since` để bỏ bản preview tải trước lần chuyển. Chuyển ngày không gọi Jira nên chỉ invalidate nháp, nháp của trang ngày, `pending-drafts` và nhắc, không đọc lại khối Đã log. `line-check.ts` giữ cả dòng chỉ có cảnh báo trùng (bảng không hiện gì), để `jiraWarnDates` nhắc trước khi chuyển; dòng "không rõ đã ghi chưa" giữ riêng ở trang (`uncertainAfterResult`, state ở `WorklogChatPage` và `WorklogDayPage`) vì lần kiểm sau xoá lý do, chỉ bỏ khi dòng log xong. "Hôm nay" của màn chuyển ở bảng lấy bản muộn nhất giữa bản đọc nháp và lời nhắc (`moveTodayOf`; `today` của form gốc chỉ dùng khi chưa đọc được, vì `sameDay` không so `today`).

Chuyển ngày worklog đã log (204, `tools/worklog-assistant/features/day`): `move-logic.ts` (máy trạng thái của lô và mọi câu theo mã, thuần) + `move-api.ts` (mã ngoài bảng là "chưa rõ"); `use-move-logged.ts` gửi **tuần tự**, `useMutation` với `networkMode: "always"`, không hạn chờ, không tự gửi lại, hộp bị gỡ thì dừng gửi. Lô dừng là `onMovedIds` bỏ dòng đã chuyển ngay; `onSettled` (đọc lại trang) hoãn tới sau lần tự đọc cả hai ngày (mất trả lời), để trang chỉ đọc lại một lần. "Đọc lại" và ngày đích gọi `fetchWorklogDay` ngoài query của trang (ngày đích: key `["worklog-assistant","move-target",date]`, query tắt). Dòng trong hộp là **ảnh chụp lúc mở** (bản trước khi chuyển, để chép lại khi Jira đổi thêm thứ khác): không lấy lại từ query. `use-move-dialog.ts` giữ lựa chọn theo `?date=` và vá cache ngày (`without-worklogs.ts`) rồi vẫn `reread()`. Hộp **không** tải sau bằng `import()`: chunk lazy import ngược chunk `pages.ts` làm mất tên `tool-worklog-assistant-*` mà phép đo trần và e2e dựa vào, và trần vẫn tính cả phần tải sau. `relativeDayOf`, `shortDate`, `PICKABLE_BACK_DAYS` ở `day-logic.ts`, `chat/move-day-logic.ts` dùng lại.

## Store cấp module của Todo

Ngoại lệ có tên (145, `tools/todo/features/board`): hàng chờ ghi nhanh và tick là store cấp module (`board-stores.ts`, đọc bằng `useSyncExternalStore`), chỉ chứa thứ server **chưa** xác nhận, để rời trang vẫn gửi tiếp; gắn theo username (`useViewerName`), bỏ khi người dùng chủ động đăng xuất hoặc người khác đăng nhập (`shared/api/session-signals.ts`: `setAnonymous`/`setAuthenticated` báo, store đăng ký `onSignOut`/`onSignIn`), phiên hết hạn thì giữ; còn dòng chờ thì `beforeunload` hỏi. Ghi xong: huỷ lượt đọc bảng đang chạy, vá cache bằng `setQueryData` từ response, rồi vẫn `invalidateQueries` (để tab đang ghi không phụ thuộc tín hiệu đẩy). Cùng khuôn đó cho khay thông báo và ngăn xếp "Hoàn tác" (`dock-store.ts`, 146): cấp module để còn khi sang trang khác, bỏ khi đổi người, không lưu `localStorage`. Lệnh sửa, xoá, hoàn tác (`board-writes.ts`) không hiện kết quả trước khi server trả lời; chưa rõ kết quả thì đọc lại bảng; đổi người giữa chừng thì bỏ kết quả; sửa tên chỉ vá `title`, sửa sticky chỉ vá `name` và `color`. Sắp xếp, Hôm nay (147), cờ Quan trọng (150a) và nhãn Đang làm (195) dùng chung `arrangeStore`: mỗi lúc một lệnh, không hàng lệnh (lệnh Hôm nay mang `day` đang hiện và chỉ áp lên danh sách có đúng ngày đó, `today` hoặc `plan` (194, `listOf`); bảng không còn ngày đó thì không áp; câu lỗi gọi "Hôm nay" hay thứ và ngày kế hoạch theo bảng lúc phát lệnh; khu Ngày mai `PlanStrip.tsx` do `TodayArea` vẽ sau khu gợi ý, ba nút sắp xếp của nó và của dải chung `today-order.ts`; mục "Đưa vào …" của sticky và của dải chung `row-plan.ts` và `PlanMenuItem.tsx` (197), dòng nhắc nằm ngoài nút và nối bằng `aria-describedby` nên tên nút không đổi); lệnh đang gửi áp lên bảng lúc vẽ bằng hàm thuần (chuyển sticky thì chờ server), thành công mới vá cache, lỗi thì bỏ lệnh. Dời sticky và đổi kiểu bảng (159) **không** đi chung `arrangeStore` (nó bỏ lệnh mới khi đang có lệnh gửi) mà qua `spotQueue` (`spot-sender.ts`): mỗi sticky tối đa một `PUT` đang chạy và giữ chỗ cuối, lệnh đổi kiểu bảng chờ các lần dời trước nó, lần dời sau thì chờ nó; chỗ đang chờ áp lên bảng lúc vẽ (`withQueued`); mất câu trả lời thì đọc lại bảng rồi mới báo lỗi; một lệnh đổi kiểu lỗi hay `layout_changed` thì bỏ cả hàng; đổi người thì xoá hàng. Hàng chờ ghi nhanh chỉ vá cache sau mỗi việc và tải lại một lần khi hàng cạn. Cây việc (157): `board-tree.ts` là nơi duy nhất suy tên, màu, "Từ: …", tiến độ và nhánh; không đọc thẳng `name`, `color` của sticky ở chỗ khác (sticky con có `null`).

## `localStorage`

`localStorage` chỉ cho tuỳ chọn hiển thị (mẫu `view-mode.ts`), luôn có giá trị mặc định khi đọc lỗi. Ngoại lệ có tên (092): mốc nhắc đã đóng `worklog-reminder-dismissed` và mốc đã gửi Web Notification `worklog-reminder-notified` (giá trị `<YYYY-MM-DD> <HH:mm>`, nhớ theo trình duyệt, đồng bộ giữa tab qua sự kiện `storage`; `features/reminder/reminder-storage.ts`).

## Thiếu key hoặc kết nối cá nhân

- **Thiếu key/kết nối cá nhân (073 D-10).** Tính năng của tool cần key hay kết nối **của chính người dùng** (key AI cá nhân, token Jira cá nhân, …) mà người dùng chưa có / cần nhập lại / bị từ chối: màn của tính năng hiện `Notice` `warning` nói thiếu gì bằng lời người dùng, kèm **một nút/link điều hướng thẳng tới trang cài đặt đúng chỗ** (`Link` có kiểu, không chỉ chữ "vào trang Tài khoản"); không mở hộp nhập key ngay trong tool. Key AI cá nhân: đích `/account/ai-key`, lý do lấy từ `reason` của server (`key_not_set`, `key_needs_reentry`); từ 114 (luật key chung, ADR-0052) `key_not_set` nghĩa là "không có key riêng và app không có key chung dùng được", nên câu của Notice nói cả hai và thêm "hoặc báo admin"; lỗi lúc gọi bằng key chung tới web là `failed` ("… báo admin"), không bao giờ Notice dẫn tới trang key;
- (115, ADR-0052 Bổ sung 115) `shared_key_off` = admin tắt key chung cho tính năng này và người dùng chưa có key riêng: Notice `warning` có nút tới `/account/ai-key` (lối ra là lưu key riêng) và "hoặc báo admin"; tool mới gọi AI theo người dùng thêm `shared_key_off` vào tập lý do Notice của mình (mẫu: `CredentialReason` của `features/chat/api.ts`, `REVIEW_NOTICE_REASONS` của `features/rules/api.ts`); lỗi phía cấu hình app (`base_url_*`) thì nói "báo admin", không dẫn tới trang key. Mẫu đã theo: worklog ngày/lịch khi chưa kết nối Jira ("Mở trang Kết nối Jira", `day-copy.ts`); key AI cá nhân: trang Soạn log bằng chat của worklog-assistant (095, `features/chat/chat-logic.ts` `aiNoticeView`, `worklog-chat-ai-notice` + `worklog-chat-ai-key-link`). Copy và testid do spec của story chốt.

### Số việc còn lại của Hôm nay ở menu (196)

`features/today-count` nằm trong phần chung (199) vì `tool.ts` lấy `useTodayCountBadge` từ đó: **không import gì của feature `board`** (kéo store và logic bảng vào thì phần chung thêm khoảng 12,6 kB). Một chỗ hiện duy nhất là cache của query `["todo","today-count",username]`, khoá nằm ngoài `["todo","board"]` để `patchBoard` không huỷ nó; chủ đề `todo.board` trỏ tới cả hai, cả hai đều ở `REREAD_AFTER_IN_FLIGHT`.

- Query đếm tắt khi địa chỉ là `/todo`, khi `boardBusy` (còn tick hay lệnh sắp xếp đang gửi) và khi luồng đẩy còn `connecting`: hỏi trước khi luồng mở thì `invalidateAll` của lần mở đầu tải lại, thành hai request cho một lần mở trang.
- Lúc tắt thì số do `features/board/count-publisher.ts` ghi vào cache đó (`publishTodayCount`, huỷ lượt đếm đang chạy trước). Nó ở cấp module như `board-stores.ts`, đọc `cachedBoard()` + `withCommand` (`board-command.ts`) + lần tick đang gửi qua `openTodayCount` (đúng hàm của dải), nên rời trang lúc đang gửi không hiện lại số cũ. Ghi khi trang đang mở, hoặc còn bận, và một lần cuối lúc hết bận; rời trang mà không bận thì không ghi. `useBoard` mở nó sau `switchOwner`.

## Huy hiệu sidebar (`NavBadge`)

Huy hiệu sidebar (`NavBadge`): mặc định là cảnh báo có số; `tone: "neutral"` + `testId` là dấu trạng thái không số (vd. `nav-queue-paused`); (120a) `tone: "info"` là số thông tin, không phải cảnh báo: chỉ số trên `--nav-border` (mục đang mở: `--nav-bg`), không icon (vd. `admin-projects-new-badge` của mục "Project", testid không mang tiền tố `nav-admin-` vì e2e 068 AC-1 so mảng testid có tiền tố đó; `todo-nav-count` của mục "Todo", testid không mang tiền tố `nav-todo-` vì e2e 145 AC-1 đếm nó). (234) `urgent` là việc gấp: `Sidebar` vẽ thêm hàng `nav-severe` dưới tên app, ngoài vùng cuộn, dẫn tới mục mang nó (icon của mục); chỉ `attentionBadge` đặt, khi `severe` > 0, không thêm request.

## `shared/ui`: chi tiết component

### `PageLayout` (+ `TopbarTitle`, `TopbarActions`)

`main` = thanh trên + trang; mọi trang đều bọc bằng nó. `padding-right: var(--page-inset-end)` (112: panel issue cạnh nhau đặt biến này trên `<html>`); (192) `width="form"` cho trang là biểu mẫu; phần tử dính hay nổi chừa `--frame-gap` (`base.css`)

### `PageMessage` (+ `PageMessageMuted`)

thông báo chiếm cả trang: không tìm thấy, chưa có dữ liệu

### `Notice`

hộp thông báo trong trang (`default` / `error` / `warning` / `success`), có `title`, `actions`

### `Button`

nút `primary` / `secondary` / `ghost`, mặc định `type="button"`; `size="compact"` (cao 24px, vùng bấm 32px) cho nút đứng trong hàng tiêu đề; `flush="start"`/`"end"` cho nút `ghost` ở mép khối (chữ thẳng lề nội dung); (192) `danger` cho việc xoá hoặc không lùi được

### `IconLink`

như `IconButton` nhưng là `<a href>` (điều hướng), vd. "Mở trang đầy đủ" của panel. Ngoại lệ quy tắc hai lần: mới một nơi dùng, giữ ở `shared/ui` vì cùng họ `IconButton` (designer yêu cầu)

### `IconButton`

nút vuông chỉ có icon, `label` làm tên truy cập + tooltip, `busy` → `disabled` + `aria-busy`; `tooltipSide` (mặc định như cũ) đặt phía tooltip. `below-end` (201): hiện dưới, neo mép phải nút, cho nút ở mép phải khối (bút, xoá của dòng nháp) để không che cột bên trái và không tràn ngang

### `MenuButton` (+ `MenuItem`, `MenuSeparator`, `menuItemClass`, logic phím thuần `menu-keys.ts`)

nút ⋯ + menu WAI-ARIA (`role="menu"`, mục `menuitem`), nằm ngay cạnh nút trong DOM, mở bên trái nút (không che nút hàng dưới) và lật lên khi thiếu chỗ; Escape trả focus nút, bấm ra ngoài đóng; trạng thái mở do cha giữ (mỗi lúc một menu). Dùng ở màn Thành viên (063)

### `Dialog`

hộp thoại modal bằng `<dialog>` + `showModal()`: có mặt trong DOM = đang mở, bấm nền không đóng, Escape gọi `onDismiss` (hoặc `dismissible={false}`: không đóng, tự mở lại nếu Chrome vẫn đóng ở Escape lần hai). **Khác `IssuePanel`** (portal, không modal từ 112): hộp nằm tại chỗ cha đặt (vd. trong `member-row`) để locator theo hàng hoạt động; top layer lo hiện trên cùng và chặn phần còn lại. Cha tự trả focus khi đóng. Nền phủ `--scrim`. Mang `role="dialog"` tường minh (089). Nhận thuộc tính `data-*` và đặt lên chính `<dialog>` cạnh `data-testid` (vd. `data-kind`); `size="xl"` (960px, 098) và `busy` (`aria-busy`) là tuỳ chọn thêm, mặc định như cũ

### `Tooltip`

chú thích hiện khi hover và focus, bọc một phần tử tương tác; `side` chọn phía (mặc định như cũ)

### `TruncatedText` (+ logic thuần `tooltip-placement.ts`: `tooltipPlacement`, `oneLineOf`)

chữ dài (vd. description worklog, 113) hiện **một dòng** cắt "…" trong một `<button type="button">` (tên truy cập = chữ một dòng, không `aria-describedby`), toàn văn trong tooltip `role="tooltip"` portal vào `body`, `position: fixed` (không bị khung cuộn của bảng cắt), testid `<testId>-tooltip`, chỉ có trong DOM khi mở. Hover mở sau 150 ms, focus mở ngay, rê sang tooltip vẫn mở (đóng sau 100 ms khi chuột rời cả hai), Enter/Space/bấm chỉ mở, Esc đóng giữ focus, mất focus đóng, mỗi lúc một tooltip; dưới trigger 4px, lật lên khi thiếu chỗ, kẹp trong khung nhìn (cao quá thì cuộn bên trong). Khác `Tooltip` (nhãn ngắn của nút icon, CSS `::after`). Dùng ở trang Worklog theo ngày, khối "Đã log trên Jira" và bảng worklog đã log 101 của trang chat

### `Switch`

công tắc bật/tắt: `input type="checkbox" role="switch"` vẽ bằng CSS (36×20px, bật nền `--ai`), nhận `checked`/`disabled`/`onChange`/`aria-*`/`data-*`; đặt trong `label` của nơi dùng, dòng trạng thái có chữ do nơi dùng lo. Dùng ở khối Phạm vi key chung (115) và công tắc Hạn chế của `/admin/projects` (119)

### `StatusBadge`

nhãn trạng thái `translating` / `failed` / `neutral` / `accent` (192), luôn có chữ

### `More`

(192) phần thu lại bằng `<details>` cho việc ít dùng hoặc lời giải thích dài; `open` chuyển `true` thì tự mở (vd. ô bên trong có lỗi)

### `TextControl.module.css`

(191) dáng chung của ô nhập, ô chọn, textarea: `composes` `control` / `compact` / `area`, chỉ thêm phần riêng

### `JaTag`

nhãn "JA" cho bản gốc tiếng Nhật

### `Markdown`

**cách duy nhất** render markdown không tin cậy (sanitize, ADR-0014)

### `Icons`

icon nét, `aria-hidden`, có `size`

## Tải sau theo tool (199)

Quyết định và lý do: ADR-0017 "Bổ sung 199".

- **`shared/router/lazy-pages.ts`:** `lazyPages(() => import("./pages.ts"))` trả `page("<Tên>")`, bọc `lazyRouteComponent`. Mọi lỗi của `import()` đổi thành `PageLoadError`: câu lỗi gốc của trình duyệt khiến `lazyRouteComponent` tự tải lại trang. Lỗi nằm lại trong component tới lần router `preload` sau (lần điều hướng kế tiếp thì thử lại).
- **`app/PageLoadFailedPage.tsx`** (+ `page-load-failed.ts`): thay trang cũ, menu còn nguyên; testid `page-load-failed`, `page-load-reload`, `page-load-no-reply`. "Tải lại" hỏi `GET /api/health` (`fetchServerVersion` của `app/new-version`, hạn 10 giây) rồi mới `location.reload()`; không trả lời thì đứng yên. Không tự tải lại, không `sessionStorage`.
- **`app/shell/PageLoading.tsx`** (+ `page-loading.ts`): "Đang tải trang…" (testid `page-loading`, `role="status"`) khi `location.pathname` khác `resolvedLocation.pathname` quá 400 ms; đổi search trên cùng trang không tính. Vùng `role="status"` luôn có trong DOM, rỗng khi không chờ. `position: fixed`, z-index 44, không nhận chuột. Lần tải đầu không có (màn trắng như trước).
- **`vite.config.ts`:** `moduleSideEffects` trả `false` cho `features/*/index.ts` (thiếu là phần chung phình từ 152 lên 303 kB); `cssCodeSplit: false` (một file CSS, thứ tự luật không theo thứ tự mở tool); tên chunk `tool-<thư mục>-` từ `pages.ts`.
- **CSS:** thứ tự luật giữa các module đi theo cách Vite ghép file JS, không theo thứ tự import mong muốn. Hai lớp của hai module trên cùng một phần tử phải phân thắng thua bằng độ ưu tiên, không bằng thứ tự.
- **Cảnh báo lúc dựng** `CloseRuleDialog … reexported through module … both modules are dependencies of each other`: vòng import giữa barrel của các feature translator; các file ra không có vòng.
- **Trần:** `scripts/bundle/` (`pnpm bundle:check`) dựng bản riêng có manifest ra thư mục tạm; số của tool = phần chung cộng mọi file `pages.ts` kéo theo, kể cả `import()`. Hoãn tải một thư viện trong tool bằng `import()` không làm số này giảm: muốn giảm thì sửa cách đo công khai, kèm lý do.

## Tạm dừng quét board (018)

- Phần người xem ở `tools/translator/shared/board-scan.ts` (kiểu `BoardScanDto`, giờ "12/09 14:20" luôn kèm ngày, câu ở Inbox/Backlog/Tình trạng) và `shared/BoardPausedLine.tsx`; không kéo hộp xác nhận.
- Phần admin ở `features/board-scan/`: `BoardScanDialog` (`board-pause-*`, `board-resume-*`; `onDone` trả promise thì hộp giữ trạng thái đang gửi tới khi nơi mở đọc lại xong), `scanCopy`, `useCatchUpWatch` (trang không theo tín hiệu đẩy), `catchingSeqs`/`scanChanges`.
- **Ngoại lệ của luật "feature không viết poll":** còn board `catching_up` thì đọc `GET /api/projects/manage` mỗi 3 giây (`refetchInterval`), vì quét bù xong không phát chủ đề của query này. Trang Project đặt nhịp trên query sẵn có (nhịp truyền vào `useProjectManage` từ khối danh sách, huy hiệu sidebar không hỏi theo; `use-project-manage.ts` ở phần tải đầu nên không import `features/board-scan`); hết board thì thôi.
- `/admin/projects`: hộp đặt ngoài vòng lặp hàng; focus về nút trạng thái mới chỉ sau khi hàng được vẽ lại (effect đợi nút xuất hiện).
- **`networkMode: "always"`** cho mọi mutation và query của 018 (`BoardScanDialog`, `use-load-new.ts`, `useCatchUpWatch`): mất mạng thì báo lỗi ngay, không để TanStack treo hộp, treo nút rồi tự gửi lại lúc có mạng.
- `useCatchUpWatch` thôi hỏi về board đã báo đổi (`unreported`), kể cả khi nơi dùng đọc lại lỗi; board rời khối chờ thì quên. Nhiều board xong cùng nhịp thì một câu nêu đủ tên (`scanCopy.caughtUp`).
- Focus đang chờ ở `/admin/projects` do `focus-decision.ts` quyết: đã phải đợi mà người dùng sang chỗ khác thì bỏ, đọc lại lỗi hay hàng không còn thì về `h2`. Trang Dữ liệu: nút đã mở hộp không còn trong DOM thì về `h2` của khối.
- Câu kết quả của trang Dữ liệu và Project dùng `shared/ui/ResultLine`.
- Trang issue: `NotScannedNote` + `use-load-new.ts` (`POST /api/issues/:id/load`); nút chỉ `aria-disabled` khi đang tải để giữ focus, khoá bấm hai lần bằng cờ đồng bộ; câu "Đã tải…" chỉ sống tới khi rời trang (`key` theo issue).
- (230) Issue đã dọn: xét `issue.contentsCleanedAt` trước `contentsLoaded` (server vẫn trả `contentsLoaded: true`). `CleanedNote` + `use-reload.ts` (cùng `POST /api/issues/:id/load`, `404 issue_unavailable` là câu trả lời chứ không phải lỗi) luôn vẽ ở một chỗ với `key` theo issue để câu "Đã tải lại" còn sau khi `contentsCleanedAt` về `null`; khi đã dọn thì ẩn `issue-closed`, `NotScannedNote`, Dịch ngay và hàng tên cột.
