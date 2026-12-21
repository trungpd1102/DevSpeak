# Kế hoạch làm app DevSpeak, từ đầu đến cuối

Ngày: 2026-12-18. Dựa trên `architecture.md`. Bản tiếng Anh: `plan.en.md`.
Trạng thái: đã làm xong M0 và M1 (2026-12-18); M1 chờ một tuần dùng thật. Mỗi bước có ô đánh dấu và cách kiểm tra để biết đã xong.

## Khung

| thực tế | ảnh hưởng đến kế hoạch |
| --- | --- |
| 8 đến 12 giờ rảnh mỗi tuần, không làm đêm | một tuần tính là 10 giờ; một chặng dài 2 đến 3 tuần |
| app đang chạy được (thẻ, FSRS, nghe chép, âm dễ lẫn, nói) | không bỏ gì; sau mỗi bước app vẫn dùng được |
| `npm test`, `npm run typecheck` và `npm run e2e` phải luôn xanh | chạy cả ba trước mỗi commit; mỗi bước có kiểm thử đơn vị (`*.test.ts` cạnh mã) và kiểm thử e2e cho luồng người dùng (`e2e/*.spec.ts`, Playwright trên bản web trong Chrome, rộng 360 px) |
| quy tắc TypeScript chặt (không vòng lặp, không `let`, không `switch`, không `any`) | hàm thuần trong `lib/`, kiểm thử bằng `node --test` |
| người dùng, không phải Claude, đăng nhập AWS, Expo và Google | các bước đó ghi **người dùng** |

Làm tiếp trên thư mục hiện có: `src/app` (màn hình expo-router), `src/components/ui.tsx`, `src/lib`, `src/data`. Máy chủ nằm ở thư mục `server/` bên cạnh, cùng kho git.

## Cấu trúc thư mục

```
dev-speak/                      gốc kho git
├── replica/                    tài liệu thiết kế
├── .claude/skills/             ui-ux-pro-max, devspeak-security
├── dev-speak/                  app Expo
│   └── src/
│       ├── app/                chỉ route: (tabs)/, (auth)/ (login, signup, reset), round, settings, my-cards; alias `@/` → src
│       ├── components/         ui.tsx, Planet.tsx, round/ (QuizStep, SayStep, Feedback, Results)
│       ├── data/               cards.ts (bản sao bộ thẻ chung cho lần mở đầu), listening.ts, speaking.ts
│       ├── i18n/               vi.ts, en.ts, index.ts (useT, startLang, formatters)
│       ├── lib/                hàm thuần + kiểm thử: srs, progress, quiz, round, events, cards, profile,
│       │                       auth, api, sync, reminders; store.tsx là tệp duy nhất giữ trạng thái
│       └── shared/             máy chủ cũng dùng; không React, Expo hay AWS: validate.ts, types.ts, errorCodes.ts
└── server/                     package.json riêng, Node 22
    ├── template.yaml           SAM: Lambda api và remind, 7 bảng, lịch chạy, IAM, function URL, CloudFront
    ├── samconfig.toml          dev and prod
    ├── src/domain/            quy tắc thuần, không I/O: password, token, đánh số lô, giờ nhắc
    ├── src/usecases/           mỗi đường dẫn và việc theo lịch một hàm: signup … suggest, remind
    ├── src/ports/              giao diện use case cần: UserStore, CardStore, SessionStore, Suggester, Pusher, Clock
    ├── src/adapters/           dynamodb/ (items, mỗi kiểu truy vấn một hàm), bedrock, webpush, ssm
    ├── src/entry/              http/ (router + api), scheduled/remind, cli/ (invite, reset, users, cards; đều bắt buộc --stage)
    ├── test/                   node --test; DynamoDB Local; Bedrock giả lập
    └── web/                    header CloudFront và script tải bản expo export lên
```

Quy tắc: màn hình chỉ vẽ và gọi `store.tsx`; `store.tsx` gọi hàm thuần trong `lib/`. `src/shared/` là hợp đồng giữa app và máy chủ, được esbuild của SAM đóng gói vào Lambda. `entry/http/router.ts` là tệp duy nhất thấy sự kiện của function URL. `adapters/dynamodb/` là nơi duy nhất tạo lệnh DynamoDB; use case nói chuyện với port. Xem "Mẫu thiết kế" trong kiến trúc. Lệnh của chủ app dùng đăng nhập AWS của chủ app, không bao giờ qua URL.

## Các chặng

| chặng | tên | kết quả khi xong | tuần |
| --- | --- | --- | --- |
| M0 | Nền | kho git riêng, hai ngôn ngữ, phông và màu mới | 2 |
| M1 | Lượt ôn | trắc nghiệm và nói trong một lượt, D01 đến D04 | 3 |
| M2 | Máy chủ | AWS, tài khoản, hồ sơ, đồng bộ trên PC và Android bản web | 4 |
| M3 | Nhắc ôn | Web Push trên PC và Android, mở app được khi mất mạng | 2 |
| M4 | App Android và thẻ | APK, nhắc không cần mạng, trắc nghiệm điền chỗ trống, biểu đồ mức nhớ, đường học | 3 |
| M5 | So giọng (tùy chọn) | nhận giọng nói rồi gợi ý mức chấm | 2 |

Khoảng 16 tuần với 10 giờ mỗi tuần, tới hết M4. Số tuần là ước tính; xong M0 và M1 thì tính lại theo tốc độ thật.

## M0 Nền (2 tuần)

Mục tiêu: app trông giống bản vẽ và nói được hai thứ tiếng, chức năng không đổi.

1. [x] **người dùng** Tạo kho git riêng cho `dev-speak/` (thư mục đang nằm trong kho git của cả ổ E). Thêm `.gitignore` cho `node_modules`, `.expo`, `.playwright-mcp`, các tệp export phiên và `ke-hoach-12-thang.md`. Xong 2026-12-18 (Claude chạy `git init`; đã có commit đầu tiên).
2. [~] Cài `@expo-google-fonts/baloo-2`, `@expo-google-fonts/nunito`, `react-native-svg`, `expo-localization`. Bỏ Be Vietnam Pro và JetBrains Mono. Cài xong 2026-12-18. Hai gói font cũ không còn được import nhưng vẫn nằm trong `package.json`: gỡ cần `npm uninstall`, người dùng tự chạy.
3. [x] `lib/theme.ts`: bảng màu ở mục "Giao diện", sáng và tối, cộng bốn màu của bốn phần học. Kiểm tra: mọi cặp màu trong tài liệu có độ tương phản từ 4,5:1 (một script nhỏ, chạy một lần). Xong: màu ở `lib/palette.ts` (không có React, nên `palette.test.ts` kiểm tra mọi cặp màu mỗi lần chạy test), hook ở `lib/theme.ts`.
4. [x] `components/ui.tsx`: nút đất nặn có cạnh dưới cứng và hiệu ứng bấm 120 ms, thẻ, nút tròn, bảng trượt lên, hành tinh (SVG). Tôn trọng chế độ giảm chuyển động. Xong; hành tinh ở `components/Planet.tsx`.
5. [x] `lib/i18n/vi.ts`, `en.ts`, `index.ts`, `useT()`. Chuyển mọi câu chữ của bốn tab và `my-cards.tsx` vào từ điển. Kiểm tra: `en` có kiểu của `vi`; `startLang(['vi-VN'])` ra `vi`, `startLang(['en-US'])` ra `en`, `startLang([])` ra `en`. Xong, đặt ở `src/i18n/` (theo sơ đồ thư mục). `useT()` trả về chính từ điển (`t.cards.flip`, `t.myCards.saved(3)`), nên mọi khóa và tham số đều được kiểm tra kiểu.
6. [x] `DeviceSettings.lang` trong `store.tsx`, tạm đặt nút đổi ngôn ngữ ở tab Hôm nay (chuyển sang D05 ở M1). Ngày và khoảng thời gian qua `Intl` theo ngôn ngữ đã chọn. Xong. Khoảng thời gian: `intervalBetween` trả về số và đơn vị; chữ lấy từ từ điển.
7. [~] Xem từng màn ở cả hai ngôn ngữ, bề rộng 360 px, sáng và tối. Sửa chỗ tràn. Xong trên Chrome 360 px và trên máy ảo Android 14 (điện thoại 360 dp, `DevSpeak_Phone_API_34`). Đã sửa: tab "Sound pairs" tiếng Anh; nút chấm điểm bị ngắt giữa chữ trên Android ("Agai/n"), nên nút nằm chung hàng giờ giữ mỗi dòng nguyên vẹn. Nên xem thêm một lần trên điện thoại thật.

Xong khi: `npm test`, `npm run typecheck` xanh; app trên Chrome và trên điện thoại Android (Expo Go) đúng màu và phông của bản vẽ; đổi ngôn ngữ thì mọi nhãn đổi theo.

## M1 Lượt ôn (3 tuần)

Mục tiêu: một lượt trộn trắc nghiệm và nói, có màn kết quả. Chỉ phần nói làm đổi lịch.

1. [x] `lib/quiz.ts`: `buildQuestion(card, kind, deck, seed)` cho `choose` và `listen`. Kiểm thử: 4 đáp án khác nhau, có đáp án đúng, cùng seed ra cùng câu hỏi, đáp án sai ưu tiên chủ đề khác. Xong; thứ tự lấy từ hàm băm theo seed, không dùng `Math.random`.
2. [x] `lib/round.ts`: `buildRound`, `nextSteps`, `roundSummary`. Kiểm thử: thẻ đến hạn vào trước; thẻ mới không vượt `newPerDay`; thẻ mới được hỏi trắc nghiệm trước khi nói, cách nhau ít nhất 2 bước; Quên hoặc Khó thêm trắc nghiệm dạng khác rồi nói, tối đa 2 lần; kết quả trắc nghiệm không chạm `srs`. Xong; `round.ts` không đọc hay ghi `srs`, chỉ màn hình chấm bước nói.
3. [x] `progress.ts`: số `quiz` trong `DayLog`. Bản lưu cũ đọc lên có mặc định (kiểm thử bằng một bản lưu của app hiện nay).
4. [x] D01 Thẻ: "Bắt đầu 20 thẻ", "Chỉ 5 thẻ". Số thẻ mỗi lượt trong cài đặt (5, 10, 20, 50).
5. [x] D02 Lượt ôn: thanh tiến độ; bước trắc nghiệm; bước nói dùng lại màn nói hiện nay (micro, sóng âm theo mức micro, lật thẻ, mẫu có "Nghe chậm", tự chấm).
6. [x] D03 Bảng phản hồi: trượt lên, đúng hay sai kèm dấu tích hoặc dấu nhân, câu đầy đủ, ghi chú, nút nghe. "Tôi không nhớ" tính là sai.
7. [x] D04 Kết quả: số câu nhận ra, số câu nói được, thẻ cần nói lại. Thoát giữa chừng vẫn giữ thẻ đã chấm.
8. [x] D05 Cài đặt: số thẻ mỗi lượt, ngôn ngữ, ô giờ nhắc (chưa làm gì), xuất dữ liệu ra tệp. Xong; trên Android nút xuất mở bảng chia sẻ, trên web tải tệp xuống.
9. [x] Chế độ chỉ trắc nghiệm: 10 câu, không đổi lịch, màn kết quả ghi số thẻ còn chờ nói.

Xong khi: 20 thẻ đi hết một lượt trên điện thoại không lỗi; kiểm thử phủ mọi quy tắc ở "Quyết định chính"; người dùng đã học bằng nó một tuần và thấy độ dài lượt vừa.

Đã kiểm tra 2026-12-18 trên máy ảo Android: một lượt trộn, một lượt chỉ trắc nghiệm, học lại sau khi chấm Quên, màn kết quả, cài đặt, xuất dữ liệu, cả hai ngôn ngữ. Đã sửa: Hermes trong Expo Go không có `toSorted` và `findLast`, nên mã dùng bản sao bằng spread; sóng âm "Giọng tôi" nay nằm dưới nút. Đã thêm kiểm thử e2e: `e2e/round.spec.ts` và `e2e/settings.spec.ts`, 18 bài phủ mọi bước của M1. Chúng tìm ra một lỗi: lượt ôn được tạo trước khi kiểm tra giọng đọc xong, nên máy không có giọng tiếng Anh vẫn nhận câu hỏi nghe; nay lượt ôn chờ kiểm tra xong. Còn lại: một lượt 20 thẻ trên điện thoại thật (bộ thẻ chỉ cho 8 thẻ mới mỗi ngày) và một tuần dùng thật. Máy chủ (4 tuần)

Mục tiêu: đăng nhập trên PC và điện thoại, học ở máy nào cũng thấy cùng tiến độ.

Tuần 1, mã dùng chung và sự kiện:

1. [x] `lib/events.ts`: các kiểu sự kiện, `applyEvent(state, event)`. Kiểm thử: đảo thứ tự ra cùng kết quả; lần chấm muộn hơn thắng; số đếm cộng dồn; `removeCard` không hoàn lại.
   Xong 2026-12-18. Kiểu sự kiện đặt trong `src/shared/types.ts` để máy chủ dùng chung. Bài kiểm thử đảo thứ tự chạy mọi thứ tự của một nhóm sự kiện từ hai thiết bị (120 thứ tự). Thẻ tạm dừng giữ thời điểm thay đổi, nên thay đổi muộn hơn thắng dù đến theo thứ tự nào. `removeCard` không còn là sự kiện (xem "Cách đồng bộ"); xóa thẻ dùng dấu xóa, kiểm thử ở bước 3.
2. [x] Đưa mọi thay đổi trong `store.tsx` qua sự kiện; thêm hàng chờ gửi (chỉ ghi sau khi đăng nhập).
   Xong 2026-12-18. Chấm thẻ và luyện tập đi qua sự kiện; thẻ, bản ghi âm và cài đặt thì không, vì chúng không nằm trong nhật ký sự kiện. Phần đọc dữ liệu đã lưu chuyển sang `lib/saved.ts` để kiểm thử được dữ liệu của M1: thẻ riêng trong `custom` được thêm chủ sở hữu và thời điểm sửa. `account` để null đến khi có đăng nhập (tuần 4), nên hàng chờ hiện vẫn trống. e2e: thẻ từ M1 vẫn hiện và được học trước; lần chấm còn sau khi tải lại. Đã thử trên máy ảo Android với dữ liệu M1 có sẵn.
3. [x] `lib/cards.ts`: `mergeCards(local, downloaded)` có dấu xóa; thẻ có thêm `owner` và `updatedAt`; `data/cards.ts` thành bản sao cho lần mở đầu. Kiểm thử: sửa muộn hơn thắng, dấu xóa làm mất thẻ, thẻ chung và thẻ riêng không đụng nhau.
   Xong 2026-12-18. Trước khi đăng nhập, thẻ riêng có chủ là `me` (không tên đăng nhập nào ngắn vậy); khi gộp, mọi thẻ không thuộc `shared` đều tính là thẻ của người dùng. `deckOf` cũng bỏ qua thẻ đang tạm dừng. e2e: thẻ đã xóa vẫn mất sau khi tải lại.
4. [x] `lib/validate.ts`: `checkUsername`, `checkPassword`, `checkProfile`, `checkCard`, kiểm tra sự kiện và lô. Dùng chung cho app và máy chủ. Kiểm thử từng quy định trong `dynamodb.md`.
   Xong 2026-12-18, là `src/shared/validate.ts` kèm `errorCodes.ts`. Thêm hai quy định vào `dynamodb.md`: tên đăng nhập `shared` bị giữ lại, vì tài khoản đó sẽ sở hữu thẻ có sẵn; id thẻ dài 3 đến 80 ký tự (`daily-1` có sẵn dài 7), thẻ riêng bắt đầu bằng `mine-`. Kiểm tra thêm: sự kiện `seed` đi một mình, trong lô `seed-<deviceId>`.

Tuần 2, logic máy chủ chưa cần AWS:

4. [x] `server/` có `package.json` riêng (Node 22, TypeScript, `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`). Hàm xử lý là hàm thường: `signup`, `login`, `logout`, `logoutAll`, `changePassword`, `reset`, `getProfile`, `putProfile`, `deleteAccount`, `getCards`, `putCard`, `deleteCard`, `postEvents`, `getEvents`, `putReminder`, `deleteReminder`.
   Xong 2026-12-21, theo bố cục lục giác: `src/domain`, `ports/stores.ts`, `usecases/`, `adapters/memory` và `adapters/dynamodb`, `entry/http`. `tsconfig.json` của máy chủ gộp thẳng `dev-speak/src/shared`, nên app và máy chủ không lệch nhau. Cả 16 use case đều có kiểm thử trên kho nhớ trong bộ nhớ, với đồng hồ do kiểm thử tự dịch.
5. [x] `server/lib/password.ts`: `hashPassword`, `verifyPassword` với scrypt N=2^17; `server/lib/token.ts`. Kiểm thử: sai mật khẩu thì trượt, chuỗi lưu tách được, tham số cũ được báo.
   Xong 2026-12-21, là `domain/password.ts` (`makeHasher`) và `domain/secrets.ts` (token, mã, SHA-256). Kiểm thử chạy với N=2^10, kèm một bài xác nhận chi phí thật ghi `scrypt$17$8$1$`. Mã dùng bảng chữ Crockford; `checkCode` đọc O/I/L thành 0/1/1.
6. [x] DynamoDB Local trong Docker; kiểm thử `appendBatch` (id lô trùng thì trả "đã nhận rồi"; hai bên ghi đua nhau ra số liên tiếp), tải về (đọc tới bộ đếm), xóa tài khoản (không còn gì của tên đăng nhập đó ở bảng nào).
   Xong 2026-12-21: `npm run db:start`, rồi `npm run test:db` (15 bài, mỗi tệp dùng bộ bảng riêng). Ba bên ghi đua nhau nhận 1, 2, 3; sáu bên cùng lúc chạm giới hạn 3 lần thử lại và một số nhận `busy`, đúng thiết kế.
7. [x] Lớp bọc Lambda: sự kiện function URL → hàm xử lý → JSON, mã lỗi, giới hạn 64 KB, CORS.
   Xong 2026-12-21. `entry/http/router.ts` và `lambda.ts`; origin được phép lấy từ `WEB_ORIGIN`, stage từ `STAGE`. 11 bài kiểm thử, gồm cả việc dòng log không bao giờ chứa nội dung, token, tên hay mã.

Tuần 3, đưa lên AWS:

8. [ ] **người dùng** Trên tài khoản AWS: MFA cho root, một người dùng IAM để đưa lên (`AdministratorAccess` tạm thời, thu hẹp sau), AWS CLI đăng nhập bằng `aws configure sso` hoặc access key để ngoài kho git, cảnh báo ngân sách 1 USD.
9. [x] `server/template.yaml` (SAM): mỗi bản bảy bảng với số đơn vị theo `dynamodb.md` (`prod` 18 + 18, `dev` 7 + 7), TTL trên `expiresAt`, Lambda `api` 1.024 MB có function URL và CORS, quyền tối thiểu, giữ log 14 ngày. `sam deploy --config-env dev`.
   Viết xong 2026-12-21, chưa deploy (cần bước 8 trước). Số đơn vị mỗi bảng nằm trong khối `Mappings`, nên hai stage dùng chung một template. Lambda được đóng gói bằng `npm run build` (esbuild), vì esbuild của SAM không với tới `../dev-speak/src/shared`. Máy này chưa cài SAM CLI nên còn phải chạy `sam validate --lint`; gói đã được thử trọn vòng trên DynamoDB Local qua đúng đường mã thật (đăng ký, đăng nhập, gửi sự kiện, tải về), một lần băm đủ mạnh mất khoảng 370 ms ở đây.
10. [ ] Đo một lần băm trên Lambda; mục tiêu dưới 1 giây.
11. [x] Lệnh của chủ app: `npm run invite`, `npm run reset -- <tên>`, `npm run users`, `npm run cards -- import`, đều bắt buộc `--stage`. Nạp 72 thẻ có sẵn vào `dev`.
   Xong 2026-12-21, là `src/entry/cli/`, chạy bằng `node --experimental-strip-types`. 12 bài kiểm thử. `cards.shared.json` chứa 72 thẻ có sẵn; đã nạp và xuất thử trên DynamoDB Local. Nạp vào `dev` trên AWS chờ bước 8. Cách dùng trong `server/README.md`.
12. [ ] S3 bucket + CloudFront cho `expo export --platform web`; header CSP chặt. **người dùng** Kiểm tra mức miễn phí CloudFront trên tài khoản.

Tuần 4, phía app:

13. [x] `lib/auth.ts`, `lib/api.ts` (fetch kèm mã phiên, mã lỗi đổi qua `t()`), expo-secure-store trên điện thoại.
   Xong 2026-12-21. `lib/api.ts` (một `request` cùng hàm có kiểu cho từng route; mất mạng là `offline`), `lib/auth.ts` (kiểm tra form, tên thiết bị, đồng bộ hồ sơ với cài đặt), `lib/session.ts` + `.web.ts` (expo-secure-store trên điện thoại, localStorage trên web). 6 + 8 test.
14. [x] D06 Đăng nhập, D07 Đăng ký, D08 Đặt lại. Lần đăng nhập đầu gửi tiến độ sẵn có thành `seed`. Phiên hết hạn chỉ dừng đồng bộ.
   Xong 2026-12-21: `app/login.tsx`, `signup.tsx`, `reset.tsx` cùng `components/auth.tsx` (khung có hành tinh, chữ báo lỗi). Seed được xếp hàng lúc đăng nhập đầu và gửi thành `seed-<deviceId>`. `badSession` đặt `sync.isSessionEnded`; Hôm nay và Cài đặt mời đăng nhập lại với tên điền sẵn. Chạy thử với máy chủ cục bộ (`npm run serve`): 7 test đầu-cuối trong `e2e/auth.spec.ts`.
15. [x] D09 Thẻ của tôi: sửa, xóa có dấu xóa, tải về khi đồng bộ; nút "Gợi ý" làm ở bước 19.
   Xong 2026-12-21: sửa tại chỗ (`CardForm`), dấu xóa gửi bằng `DELETE`, tải về gộp bằng `mergeCards`. Gợi ý chờ bước 19.
16. [x] D05 thêm các trường hồ sơ, "Đồng bộ ngay", lần đồng bộ gần nhất, đổi mật khẩu, đăng xuất, đăng xuất mọi thiết bị, xóa tài khoản.
   Xong 2026-12-21: `components/AccountSettings.tsx` (thẻ hồ sơ, đồng bộ, tài khoản). Đăng xuất đồng bộ trước và, khi mất mạng, nói rõ bao nhiêu thay đổi sẽ mất.
17. [x] Đồng bộ lúc mở, lúc xong lượt, lúc quay lại, khi bấm "Đồng bộ ngay". Giữ hàng chờ khi mất mạng; thử lại giãn dần.
   Xong 2026-12-21: `lib/sync.ts` (`runSync`: gửi sự kiện, tải sự kiện, gửi thẻ, tải thẻ, hồ sơ; bỏ qua lô của chính máy; thử lại 5 giây nhân đôi tới 10 phút) và `syncNow` trong store. 9 test, hai test là vòng hai-thiết-bị thật qua router của máy chủ trong bộ nhớ. Chưa lên AWS: cả tuần 4 chạy trên DynamoDB Local.
18. [ ] **người dùng** Chuyển thẻ nhắc đến mức lương và Expensify thành thẻ tự thêm trước khi lên `prod`.
19. [ ] Nút "Gợi ý" ở D09: `POST /v1/suggest` gọi Claude Haiku 5.5 qua Bedrock (`@aws-sdk/client-bedrock-runtime`, hồ sơ suy luận toàn cầu), quyền `bedrock:InvokeModel` cho đúng mô hình đó trong `template.yaml`, tối đa 30 lần mỗi ngày, ba câu để chọn. Kiểm thử với lời gọi mô hình được giả lập. **người dùng** Bật quyền dùng Claude Haiku 5.5 trong bảng điều khiển Bedrock.
20. [ ] Đưa `prod` lên; người dùng đăng ký bằng mã mời đầu tiên; đăng nhập trên PC (web) và điện thoại (web trong Chrome); học ở máy này, thấy ở máy kia.

Xong khi: hai máy cùng học lúc mất mạng rồi vẫn khớp nhau; sai mật khẩu 5 lần bị khóa 15 phút; xóa tài khoản thử xong bảng không còn gì của nó; `tsc` và kiểm thử xanh ở cả `dev-speak/` và `server/`.

## M3 Nhắc ôn (2 tuần)

1. [ ] Manifest web, service worker (bấm thông báo mở D01; lưu sẵn tệp để mở khi mất mạng).
2. [ ] Lambda `remind`: `dueReminders(now)` kiểm thử không cần AWS; `web-push` với khóa VAPID từ SSM; EventBridge Scheduler `rate(15 minutes)` trong `template.yaml`.
3. [ ] `reminderSupport()`; D05 "Bật nhắc ôn" chỉ xin quyền khi bấm; `PUT /v1/reminder` kèm độ lệch giờ và ngôn ngữ.
4. [ ] Gặp 404 và 410 thì xóa lời nhắc; app đăng ký lại khi mở.
5. [ ] **người dùng** Thử trên Windows (trình duyệt chạy nền, tắt Không làm phiền) và trên điện thoại Android bằng Chrome.

Xong khi: ngày không học thì cả hai máy được nhắc, ngày đã học ở máy bất kỳ thì không máy nào bị nhắc.

## M4 App Android và thẻ (3 tuần)

1. [ ] **người dùng** Tài khoản Expo; `eas build --platform android --profile preview` để ra tệp APK. Cài vào điện thoại.
2. [ ] `expo-notifications`: đặt lịch 7 ngày tới, đặt lại sau mỗi lượt. Trên Android chỉ bật nhắc ở một trong hai bản web hoặc APK.
3. [ ] Chọn cụm `gap` cho cả 72 thẻ có sẵn (làm tay; kiểm thử mỗi cụm xuất hiện đúng một lần trong `en`). Thêm `gap` và `gapAudio` vào `buildQuestion`.
4. [ ] Tạm dừng thẻ (sự kiện `pauseCard`) trong Thẻ của tôi.
5. [ ] Biểu đồ mức nhớ ở D01, `strengthGroups` có kiểm thử.
6. [ ] Tab Hôm nay thành đường học 4 nút tròn, có "Học tiếp" và dấu tích.
7. [ ] Expo Updates để đổi JavaScript không cần cài lại.

Xong khi: APK nhắc được khi mất mạng; một lượt dùng được cả bốn dạng trắc nghiệm; đường học chạy ở cả hai ngôn ngữ.

## M5 So giọng (tùy chọn, 2 tuần)

1. [ ] Kiểm tra trước: thư viện nhận giọng nói có chạy với Expo SDK 58 và bản build riêng không; âm thanh có rời khỏi máy (lên máy chủ Google hoặc Apple) không? Ghi câu trả lời vào kiến trúc trước khi code.
2. [ ] Nếu chấp nhận được: so từ nhận được với `lib/diff.ts`, gợi ý mức chấm, người dùng quyết định.

## Cách làm ở mọi bước

- Viết kiểm thử, rồi hàm, rồi màn hình.
- Commit sau mỗi ô đánh dấu; lời commit ghi đã đổi gì và vì sao.
- Trước mỗi commit: `npm test`, `npm run typecheck`, `npm run e2e`, trong `server/` cũng vậy.
- Xong mỗi chặng: cập nhật `architecture.md`, `architecture.en.md`, `features.csv` (cột `clone`) và kế hoạch này. Tính lại số tuần còn lại.
- Không lấy gì của MochiVocab, Duolingo hay ELSA ngoài ý bố cục.
- Không để bí mật trong kho git; khóa AWS nằm trong tệp riêng của AWS CLI.

## Rủi ro và việc kiểm tra sớm

| rủi ro | lúc gặp | kiểm tra sớm |
| --- | --- | --- |
| scrypt quá chậm trên Lambda | M2 tuần 3 | đo một lần ở bước 10, trước khi làm phía app |
| `react-native-svg` hoặc phông mới làm hỏng Expo Go | M0 | cài ngay trong buổi đầu của M0 |
| Web Push bị chặn trên điện thoại Android của người dùng | M3 | thử một push nhỏ ở bước 1 của M3 trước khi viết Lambda |
| hết số lần build miễn phí của EAS trong tháng | M4 | tối đa 5 bản build mỗi tháng |
| thời gian rảnh xuống dưới 8 giờ mỗi tuần | bất kỳ | M0 đến M2 đã cho app dùng được; M3 và M4 để sau được |
