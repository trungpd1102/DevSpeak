# Kiến trúc: DevSpeak, phần trắc nghiệm, nói, tài khoản, đồng bộ và nhắc ôn

Bổ sung cho app DevSpeak đã có, dựa trên `recon.md` và `features.csv`. Không làm lại MochiVocab.
Ngày: 2026-12-17, cập nhật 2026-12-18: máy chủ chuyển sang AWS; thêm tài khoản, hồ sơ và giao diện hai ngôn ngữ.
Trạng thái: đã thiết kế xong, chưa viết code.
Bản tiếng Anh: `architecture.en.md`, luôn sửa cùng lúc với tệp này.

Các tệp liên quan:

- `plan.md`: kế hoạch làm từng chặng, có ô đánh dấu và cách kiểm tra.
- `recon.md`: nghiên cứu MochiVocab.
- `features.csv`: danh sách tính năng và trạng thái của DevSpeak.
- `dynamodb.md` (tiếng Anh): cách lưu dữ liệu trên máy chủ, các kiểu truy vấn và mức dung lượng.
- `schema.sql`: thiết kế cũ trên Cloudflare D1, đã được `dynamodb.md` thay thế, chỉ giữ để tham khảo.

Từ dùng trong tài liệu:

| từ | nghĩa |
| --- | --- |
| Chủ app | người quản lý tài khoản AWS và mời người khác dùng; hiện là bạn |
| Mã phiên (session token) | chuỗi bí mật ngẫu nhiên máy chủ cấp cho thiết bị lúc đăng nhập; thiết bị gửi kèm mọi lần gọi |
| Mã mời, mã đặt lại | mã dùng một lần do chủ app tạo bằng lệnh, để đăng ký và để đặt mật khẩu mới |

## Đã chốt

| việc | quyết định | ai chốt |
| --- | --- | --- |
| Cách học | có cả trắc nghiệm và nói | người dùng |
| Lịch ôn | giữ FSRS, chỉ phần nói làm đổi lịch | đề xuất |
| Đồng bộ | có, qua máy chủ riêng và miễn phí | người dùng |
| Máy chủ | AWS, vùng Singapore: Lambda có function URL, DynamoDB, EventBridge Scheduler, S3 và CloudFront, nằm trong mức miễn phí vĩnh viễn | người dùng |
| Người dùng | nhiều tài khoản; chỉ đăng ký được bằng mã mời của chủ app | người dùng |
| Đăng nhập | tên đăng nhập và mật khẩu; mật khẩu chỉ lưu dạng băm scrypt | người dùng |
| Quên mật khẩu | chủ app chạy lệnh tạo mã đặt lại dùng một lần; không dùng email | người dùng |
| Hồ sơ | tên hiển thị, mục tiêu học, ngôn ngữ giao diện, chỉ tiêu mỗi ngày | người dùng |
| Thẻ | mọi thẻ nằm trên máy chủ: bộ chung do chủ app quản, cộng thẻ riêng của từng người; thiết bị giữ bản sao | người dùng |
| Thêm thẻ | gõ một từ; Claude viết ba câu mới theo tiếng Anh của lập trình viên kèm tiếng Việt; người dùng chọn một, sửa rồi lưu | người dùng |
| Ngôn ngữ giao diện | tiếng Việt và tiếng Anh; lần đầu theo ngôn ngữ của máy; đổi được trong hồ sơ; nội dung thẻ vẫn bằng tiếng Việt | người dùng |
| Thông báo | PC và Android làm trước | người dùng |
| iPhone | chưa cần, nhưng để sẵn chỗ | người dùng |
| Giao diện | đất nặn, màu thiên hà, bố cục lấy ý từ Duolingo, MochiVocab và ELSA | người dùng |
| Bản thu âm | ở lại trên máy, không đồng bộ | đề xuất |

## Sơ đồ hệ thống

### Toàn bộ hệ thống

Viền liền: đã có. Viền đứt: sẽ làm, kèm số đợt. Màu xám: để sẵn chỗ cho iPhone.

```mermaid
flowchart TB
  subgraph devices["Thiết bị của bạn"]
    direction LR
    pc["PC<br/>bản web · đợt 2"]
    androidWeb["Android<br/>bản web · đợt 2"]
    androidApk["Android<br/>app APK · đợt 4"]
    iphone["iPhone<br/>để sẵn chỗ"]
  end

  subgraph app["App DevSpeak, chạy trên từng thiết bị"]
    direction TB
    screens["Màn hình<br/>Hôm nay · Thẻ · Nghe · Nói"]
    round["Lượt ôn<br/>trắc nghiệm và nói · đợt 1"]
    fsrs["Lịch ôn FSRS"]
    voice["Giọng đọc và thu âm"]
    store[("Dữ liệu trên máy")]
    takes[("Bản thu âm<br/>không rời khỏi máy")]
    sync["Đồng bộ<br/>hàng chờ sự kiện · đợt 2"]
    auth["Đăng nhập và hồ sơ<br/>mã phiên trong bộ nhớ an toàn · đợt 2"]
    lang["Tiếng Việt hoặc tiếng Anh<br/>giao diện · đợt 1"]
    localReminder["Điện thoại tự nhắc<br/>chỉ có trong APK · đợt 4"]

    screens --> round
    screens --> voice
    screens --> lang
    round -->|"chỉ phần nói"| fsrs
    round -->|"số câu trắc nghiệm"| store
    fsrs --> store
    voice --> takes
    store <--> sync
    auth --> sync
    store --> localReminder
  end

  subgraph cloud["AWS, vùng Singapore, mức miễn phí vĩnh viễn"]
    direction TB
    static["S3 và CloudFront<br/>tệp bản web · đợt 2"]
    api["Lambda api, function URL<br/>tài khoản, hồ sơ, sự kiện · đợt 2"]
    sched["EventBridge Scheduler<br/>15 phút một lần · đợt 3"]
    remind["Lambda remind · đợt 3"]
    ddb[("DynamoDB, bảy bảng<br/>users · sessions · cards<br/>events · batches · reminders · invites")]
    ssm["SSM Parameter Store<br/>khóa ký thông báo"]

    api <--> ddb
    sched --> remind
    remind <-->|"ai đến giờ mà chưa học"| ddb
    remind --> ssm
  end

  owner["Máy tính của chủ app<br/>lệnh tạo mã mời, mã đặt lại"]
  push["Dịch vụ thông báo<br/>Google · Microsoft · Mozilla · Apple"]

  devices --> app
  static -->|"tải bản web"| devices
  auth <-->|"HTTPS, tên đăng nhập và mật khẩu"| api
  sync <-->|"HTTPS và mã phiên"| api
  owner -->|"quyền AWS"| ddb
  remind -->|"lời nhắc, không kèm nội dung học"| push
  push -->|"thông báo · đợt 3"| devices

  classDef built fill:#d5f0ec,stroke:#0f766e,stroke-width:2px,color:#12312e
  classDef planned fill:#fff4d6,stroke:#b45309,stroke-width:2px,stroke-dasharray:6 4,color:#3b2506
  classDef later fill:#e5e7eb,stroke:#6b7280,stroke-width:2px,stroke-dasharray:2 4,color:#374151
  classDef outside fill:#e0e7ff,stroke:#4338ca,stroke-width:2px,color:#1e1b4b
  class screens,fsrs,voice,store,takes built
  class pc,androidWeb,androidApk,round,sync,auth,lang,localReminder,static,api,sched,remind,ddb,ssm,owner planned
  class iphone later
  class push outside
```

### Một thẻ đi qua lượt ôn

```mermaid
flowchart LR
  pick{"Thẻ nào?"}
  quizNew["Trắc nghiệm<br/>chọn câu hoặc nghe"]
  others["Vài thẻ khác"]
  say["Nói thành tiếng<br/>rồi tự chấm"]
  grade{"Chấm thế nào?"}
  again["Trắc nghiệm<br/>dạng khác"]
  schedule[("Cập nhật lịch ôn")]
  done(["Xong thẻ này"])

  pick -->|"mới"| quizNew --> others --> say
  pick -->|"đến hạn"| say
  say --> schedule
  say --> grade
  grade -->|"Được, Dễ"| done
  grade -->|"Quên, Khó<br/>tối đa 2 lần"| again --> say
```

### Đồng bộ và nhắc ôn theo thời gian

```mermaid
sequenceDiagram
  autonumber
  participant A as Android
  participant L as Lambda api
  participant D as DynamoDB
  participant P as PC
  participant R as Lambda remind
  participant N as Dịch vụ thông báo

  Note over A,L: Một lần trên mỗi máy, cần có mạng
  A->>L: Đăng nhập bằng tên và mật khẩu
  L->>D: Đọc thông tin đăng nhập, kiểm tra mã băm scrypt
  L->>D: Lưu mã băm của mã phiên mới
  L-->>A: Mã phiên và hồ sơ
  A->>A: Giữ mã phiên trong bộ nhớ an toàn

  Note over A: Học lúc không có mạng
  A->>A: Lưu trên máy và xếp vào hàng chờ
  Note over A,L: Có mạng trở lại
  A->>L: Gửi một lô sự kiện kèm mã phiên
  L->>L: Kiểm tra mã phiên, rồi kiểu và kích thước dữ liệu
  L->>D: Một giao dịch: số thứ tự tiếp theo, sự kiện, dấu đã nhận lô
  L-->>A: Đã nhận, xóa khỏi hàng chờ

  P->>L: Có gì mới sau số 41 không?
  L->>D: Đọc bộ đếm, rồi đọc sự kiện tới số đó
  L-->>P: Các sự kiện của Android
  P->>P: Áp dụng vào dữ liệu trên máy

  Note over R,N: 15 phút một lần, do EventBridge Scheduler gọi
  R->>D: Ai đến giờ, và lần cuối họ học là khi nào?
  alt Hôm nay chưa học
    R->>N: Gửi lời nhắc
    N-->>P: Hiện thông báo
  else Đã học trên máy bất kỳ
    R->>R: Không gửi gì
  end
  R->>D: Dời từng lời nhắc sang ngày mai
```

## Mục tiêu

Mỗi lượt ôn có cả **trắc nghiệm** (nhận ra câu) và **nói** (tự nói được câu), đủ ngắn để làm trong ngày mệt.

## Quyết định chính

### 1. Chỉ phần nói quyết định lịch ôn

Chọn đúng 1 trong 4 dễ hơn nhiều so với tự nói ra. Nếu trắc nghiệm cũng đẩy lịch ra xa, app sẽ tưởng bạn đã nói được.

| kết quả | ảnh hưởng đến lịch FSRS |
| --- | --- |
| Tự chấm sau khi nói: Quên, Khó, Được, Dễ | có, như hiện nay |
| Trắc nghiệm đúng hoặc sai | không, chỉ ghi vào nhật ký ngày |

### 2. Thứ tự trắc nghiệm và nói tùy vào thẻ

| thẻ | thứ tự trong lượt | lý do |
| --- | --- | --- |
| Mới | trắc nghiệm, rồi nói sau vài thẻ khác | chưa biết câu thì chưa nói được |
| Đến hạn | nói trước | trắc nghiệm trước sẽ lộ đáp án, làm sai lịch |
| Đến hạn, chấm Quên hoặc Khó | trắc nghiệm dạng khác, rồi nói lại | học lại bằng đường khác, giống cách MochiVocab hỏi lại từ sai |
| Đến hạn, chấm Được hoặc Dễ | xong | không tốn thêm thời gian |

### 3. Có chế độ chỉ trắc nghiệm

Dùng khi ở chỗ không nói được: 10 câu, không đổi lịch. Thẻ đến hạn vẫn chờ phần nói, và màn kết quả ghi rõ điều này.

### 4. Mỗi lượt có giới hạn

Chọn 5, 10, 20 hoặc 50 thẻ, mặc định 20. Thẻ đến hạn vào trước, còn chỗ mới thêm thẻ mới, tối đa bằng chỉ tiêu trong hồ sơ (0 đến 20 thẻ mới mỗi ngày, mặc định 8 như hiện nay). Màn hình chỉ hiện số thẻ của lượt này, không hiện tổng số thẻ bị dồn.

## Các dạng trắc nghiệm

| mã | đề bài | đáp án | cần dữ liệu mới |
| --- | --- | --- | --- |
| `choose` | tình huống tiếng Việt | 4 câu tiếng Anh | không |
| `listen` | nghe câu tiếng Anh | 4 tình huống tiếng Việt | không |
| `gap` | câu thiếu một cụm | 4 cụm từ | cụm cần giấu |
| `gapAudio` | câu thiếu một cụm | 4 đoạn âm thanh | cụm cần giấu |

- Thẻ mới dùng `choose` hoặc `listen`. Thẻ học lại dùng `gap`, lần sau nữa dùng `gapAudio`.
- Thẻ tự thêm không có cụm cần giấu nên chỉ dùng `choose` và `listen`.
- Đáp án sai lấy từ các thẻ khác. Với `gap`, ưu tiên chủ đề khác để tránh có hai đáp án cùng đúng.
- Máy không có giọng đọc tiếng Anh thì bỏ `listen` và `gapAudio`.
- Luôn có nút "Tôi không nhớ", tính là sai.

## Công nghệ

| lớp | chọn | lý do |
| --- | --- | --- |
| App | Expo, React Native (đang dùng) | chạy iOS, Android và web |
| Lịch ôn | ts-fsrs (đang dùng) | tính riêng cho từng thẻ |
| Lưu trữ | AsyncStorage trên máy (đang dùng) | học được khi không có mạng |
| Ngôn ngữ giao diện | bộ từ điển có kiểu trong `lib/i18n/`, `expo-localization` để đọc ngôn ngữ của máy | hai ngôn ngữ thì không cần thư viện; TypeScript bắt được chỗ thiếu bản dịch |
| Máy chủ | AWS Lambda, Node.js, một hàm `api` có function URL | miễn phí vĩnh viễn; không giới hạn CPU mỗi lần gọi nên băm mật khẩu mạnh được; bản thân URL không tốn tiền |
| Cơ sở dữ liệu | DynamoDB, bảy bảng thường (users, sessions, cards, events, batches, reminders, invites), dung lượng đặt trước (provisioned) | miễn phí vĩnh viễn tới 25 GB, 25 đơn vị đọc và 25 đơn vị ghi; không phải tự quản máy |
| Mật khẩu | `crypto.scrypt` có sẵn trong Node.js | không thêm thư viện; mức cài đặt OWASP khuyên cho scrypt |
| Việc chạy theo lịch | EventBridge Scheduler gọi Lambda `remind` | miễn phí vĩnh viễn tới 14 triệu lần mỗi tháng; app dùng khoảng 2.900 |
| Chứa bản web | S3 đặt sau CloudFront | có HTTPS nên điện thoại dùng được micro |
| Bí mật | SSM Parameter Store, kiểu SecureString | khóa ký thông báo không nằm trong mã nguồn |
| Gợi ý thẻ | Claude Haiku 5.5 qua Amazon Bedrock, hồ sơ suy luận toàn cầu, gọi từ Lambda `api` | viết câu mới theo tiếng Anh lập trình viên cho một từ; khoảng 0,0002 USD mỗi lần; không có khóa API, chỉ cấp quyền IAM |
| Đưa lên mạng | AWS SAM (`template.yaml`) | cả máy chủ mô tả trong một tệp, đưa lên bằng một lệnh |
| Giữ mã phiên trên máy | expo-secure-store (iOS, Android); bộ nhớ trình duyệt trên web | trên điện thoại, mã phiên không nằm trong bộ nhớ thường |
| Giọng đọc | expo-speech (đang dùng) | miễn phí |
| Nhắc ôn trên app Android (APK) | expo-notifications | thông báo đặt ngay trên máy, không cần máy chủ |
| Nhắc ôn trên bản web (PC, Android) | Web Push, do Lambda `remind` gửi | miễn phí, sau này dùng lại được cho iPhone |
| Nhận giọng nói | để sau, xem đợt 5 | cần kiểm tra tương thích |

Máy chủ làm ba việc: xác nhận bạn là ai, chuyển sự kiện giữa các thiết bị, và gửi thông báo nhắc ôn cho bản web. Mọi tính toán lịch ôn vẫn chạy trên thiết bị.

## Dữ liệu

```ts
// data/cards.ts: bộ thẻ có sẵn, nay chỉ là bản sao cho lần mở đầu của thẻ `shared` trên máy chủ
type CardItem = {
  id: string; topic: TopicId; vi: string; en: string; note: string;
  /** Cụm bị giấu trong câu hỏi điền chỗ trống. Phải xuất hiện đúng một lần trong `en`. */
  gap?: string;
  word?: string;                 // từ vựng mà thẻ được tạo cho, nếu có
  owner: 'shared' | string;      // tên đăng nhập nếu là thẻ riêng
  updatedAt: string;             // lần ghi muộn hơn thắng, trên máy và trên máy chủ
  deleted?: true;                // dấu đã xóa từ máy chủ; ẩn đi rồi bỏ hẳn
};

// lib/quiz.ts
type QuizKind = 'choose' | 'listen' | 'gap' | 'gapAudio';
type QuizQuestion = { cardId: string; kind: QuizKind; options: { cardId: string; text: string }[] };

// lib/round.ts
type RoundMode = 'mixed' | 'quizOnly';
type RoundStep = { type: 'quiz'; cardId: string; kind: QuizKind } | { type: 'say'; cardId: string };
type Round = {
  mode: RoundMode;
  steps: RoundStep[];
  results: { cardId: string; type: 'quiz' | 'say'; isRecalled: boolean }[];
};

// lib/i18n/index.ts
type Lang = 'vi' | 'en';
// vi.ts là bản gốc; en.ts có kiểu `typeof vi`, thiếu khóa nào thì `tsc` báo lỗi.
// Mỗi giá trị là chuỗi, hoặc hàm cho câu có số: (n: number) => string.

// lib/profile.ts: lưu trên máy chủ, chép xuống từng máy
type LearningGoal = 'interview' | 'clientCalls' | 'standupReview' | 'dailyChat';
type Profile = {
  displayName: string;           // 1 đến 40 ký tự
  goal: LearningGoal;
  lang: Lang;
  newPerDay: number;             // 0 đến 20, mặc định 8
  roundSize: 5 | 10 | 20 | 50;   // mặc định 20
  updatedAt: string;             // giờ ISO theo UTC; lần sửa muộn hơn thắng
};

// lib/auth.ts
type Session = { username: string; token: string };   // token: '<username>.<secret>'; tên đăng nhập chính là mã người dùng

// lib/store.tsx: thêm vào AppState
type DeviceSettings = {
  reminderAt: string | null;     // '21:00', null là tắt; chỉ ở máy này
  lang: Lang;                    // dùng trước khi đăng nhập; sau đó theo ngôn ngữ trong hồ sơ
};
// paused: Record<cardId, { isPaused: boolean; at: string }>  giữ thời điểm để thay đổi muộn hơn thắng, dù đến theo thứ tự nào

// lib/progress.ts: thêm vào DayLog
// quiz: number      số câu trắc nghiệm đã làm
```

**Giữ dữ liệu cũ:** vẫn dùng khóa `devspeak.v1`. Bản lưu cũ thiếu các trường mới, nên lúc đọc phải điền giá trị mặc định, không được coi là dữ liệu hỏng. Cài đặt `roundSize` của đợt 1 chuyển vào hồ sơ ở lần đăng nhập đầu tiên.

## Tài khoản và hồ sơ

Làm ở đợt 2, cùng với đồng bộ. Trước đó app vẫn dùng được mà không cần tài khoản, như hiện nay.

**Đăng ký:** chỉ bằng mã mời. Chủ app chạy `npm run invite`, lệnh in ra một mã dùng một lần trong 7 ngày, rồi gửi mã qua tin nhắn hoặc đưa tận tay. Không có đăng ký tự do, nên người lạ không tạo được tài khoản trên hóa đơn AWS của chủ app.

| trường | quy định |
| --- | --- |
| Tên đăng nhập | 3 đến 30 ký tự: a đến z, 0 đến 9 và `_`; lưu chữ thường; không đổi được |
| Mật khẩu | 12 đến 128 ký tự, có chữ thường, chữ hoa, chữ số và ký hiệu; không chứa tên đăng nhập; không phải mật khẩu phổ biến (kể cả kiểu `P@ssw0rd`); không có chuỗi như `aaaa` hay `1234`. Chủ app chọn các luật này thay cho khuyến nghị chỉ xét độ dài của OWASP vào 2026-12-21. Lúc đăng ký nhập hai lần; form đánh dấu từng luật khi đạt. Mật khẩu đặt trước thay đổi này vẫn đăng nhập được |
| Tên hiển thị | 1 đến 40 ký tự, chỉ hiện trong app |

**Lưu mật khẩu:** yêu cầu là "mật khẩu được mã hóa". Thực tế mật khẩu được băm (hash), không phải mã hóa: mã băm không đổi ngược lại thành mật khẩu được, nên ngay cả chủ app, dù đọc được cả cơ sở dữ liệu, cũng không xem được mật khẩu.

- `crypto.scrypt` với N = 2^17, r = 8, p = 1 (mức tối thiểu OWASP đưa ra cho scrypt, khoảng 128 MiB bộ nhớ mỗi lần băm), muối (salt) ngẫu nhiên 16 byte cho mỗi người và kết quả 32 byte. Giới hạn bộ nhớ mặc định của Node quá thấp cho mức này, nên đặt `maxmem` 256 MB và cho Lambda 1.024 MB.
- Lưu thành một chuỗi: `scrypt$17$8$1$<salt>$<hash>`, để sau này nâng mức được. Đăng nhập đúng mà mã băm đang ở mức cũ thì băm lại theo mức mới.
- So sánh bằng `crypto.timingSafeEqual`. Tên đăng nhập không tồn tại thì vẫn băm một lần với một giá trị giả cố định, để hai trường hợp tốn thời gian như nhau.
- Mật khẩu được chuẩn hóa Unicode NFC trước khi băm, để cùng một mật khẩu gõ trên hai bàn phím khác nhau vẫn khớp.
- Đo thời gian một lần băm trên Lambda ở đợt 2. Mục tiêu dưới 1 giây; chậm hơn thì tăng bộ nhớ cho hàm, Lambda sẽ cho thêm CPU theo.

**Đăng nhập:**

- Sai tên hay sai mật khẩu đều báo cùng một câu: "Sai tên đăng nhập hoặc mật khẩu".
- Sai liên tiếp 5 lần thì tên đăng nhập đó bị khóa 15 phút. Ai biết tên đăng nhập của bạn có thể làm bạn bị khóa 15 phút; chấp nhận được vì app chỉ dành cho người được mời.
- Đăng nhập đúng thì nhận mã phiên `<username>.<secret>`, trong đó secret là 32 byte ngẫu nhiên. Máy chủ chỉ giữ SHA-256 của secret. Thiết bị giữ cả mã: expo-secure-store trên điện thoại, bộ nhớ trình duyệt trên web.
- Phiên hết hạn sau 180 ngày kể từ lần dùng cuối. "Lần dùng cuối" ghi tối đa một lần mỗi ngày để đỡ tốn lượt ghi.
- Mỗi máy cần mạng một lần để đăng nhập. Sau đó học không cần mạng; phiên hết hạn chỉ làm dừng đồng bộ, không bao giờ xóa dữ liệu trên máy.

**Quên mật khẩu:** không có email. Người dùng hỏi chủ app, chủ app chạy `npm run reset -- <tên đăng nhập>`. Lệnh in ra một mã 12 ký tự, dùng một lần trong 24 giờ. Trong app: "Quên mật khẩu?" → nhập tên đăng nhập, mã, mật khẩu mới hai lần. Nhập sai mã cũng tính là đăng nhập sai, 5 lần thì bị khóa 15 phút. Đặt lại thành công thì mọi phiên khác bị đăng xuất.

**Hồ sơ:**

| trường | giá trị | dùng để |
| --- | --- | --- |
| Tên hiển thị | chữ | lời chào ở tab Hôm nay |
| Mục tiêu học | phỏng vấn, gọi với khách hàng, standup và code review, nói chuyện hằng ngày | thẻ mới thuộc chủ đề hợp mục tiêu được đưa ra trước |
| Ngôn ngữ giao diện | tiếng Việt, tiếng Anh | xem "Ngôn ngữ giao diện" |
| Chỉ tiêu mỗi ngày | số thẻ mới mỗi ngày (0 đến 20, mặc định 8); số thẻ mỗi lượt (5, 10, 20, 50, mặc định 20) | xếp lượt ôn |

- Giờ nhắc ôn không nằm trong hồ sơ: đó là cài đặt riêng của từng máy.
- Sửa hồ sơ thì lưu trên máy ngay và gửi khi có mạng. Máy chủ chỉ nhận nếu `updatedAt` muộn hơn bản đang lưu, nên lần sửa muộn hơn thắng.

**Việc khác với tài khoản, đều ở D05:** đổi mật khẩu (cần mật khẩu hiện tại; đăng xuất các phiên khác), đăng xuất, đăng xuất mọi thiết bị, xóa tài khoản (cần mật khẩu; xóa thông tin đăng nhập, hồ sơ, phiên, sự kiện và lời nhắc), xuất dữ liệu ra tệp.

**Đăng xuất:** gửi nốt các thay đổi chưa gửi. Nếu máy đang mất mạng thì báo số thay đổi sẽ mất. Sau đó xóa mã phiên và dữ liệu học của tài khoản này khỏi máy, để người đăng nhập sau bắt đầu từ trống.

**Chủ app đọc được mọi thứ** trong cơ sở dữ liệu, vì đó là tài khoản AWS của họ. Phải nói trước với người được mời. Nội dung thẻ và tiến độ không phải bí mật, nhưng là thông tin cá nhân.

## Thêm thẻ

Màn Thẻ của tôi hiện nay bắt gõ tay cả câu tiếng Anh, tình huống tiếng Việt và ghi chú. MochiVocab cho gõ một từ rồi tự điền phần còn lại trước khi lưu. DevSpeak làm tương tự cho loại thẻ của mình, chốt ngày 2026-12-18:

1. Gõ một **từ hoặc cụm ngắn** vừa gặp và muốn giữ, ví dụ `deprecate`, `flaky`, `push back on`.
2. Bấm "Gợi ý". Máy chủ nhờ Claude viết **ba câu mới dùng từ đó theo cách lập trình viên hay nói** (trong standup, code review, luồng Slack, cuộc gọi với khách), mỗi câu kèm bản tiếng Việt tự nhiên, cộng một dòng nghĩa của từ bằng tiếng Việt. Câu được viết mới cho lần gọi này, không tra từ điển, không chép từ đâu cả.
3. Chọn một câu. Thẻ được điền: `en` = câu đó, `vi` = bản tiếng Việt, `note` = nghĩa, `word` = từ, `gap` = từ ở dạng xuất hiện trong câu, `topic` = chủ đề gần nhất. Sửa tùy ý rồi lưu.

Quy định cho phần gợi ý:

- Lời nhắc yêu cầu tiếng Anh nói hằng ngày của nhóm phần mềm, 8 đến 18 từ, không câu kiểu sách giáo khoa, không định nghĩa trong câu, chính tả Mỹ, từ ở dạng hợp ngữ cảnh (`deprecated`, `deprecating`). Tiếng Việt là cách một lập trình viên Việt sẽ nói, không dịch từng chữ.
- Mô hình là Claude Haiku 5.5, mô hình nhỏ nhất hiện có: đủ cho một câu, rẻ nhất. Gọi **qua Amazon Bedrock trên cùng tài khoản AWS** (chốt 2026-12-18), dùng hồ sơ suy luận toàn cầu `global.anthropic.claude-haiku-5-5`, vì Singapore không có trong danh sách vùng của mô hình. Không có khóa API: Lambda `api` được cấp quyền IAM gọi đúng một mô hình đó, không gì khác. Lời gọi chạy trong `POST /v1/suggest`, kiểm tra phiên trước. Phương án dự phòng nếu tài khoản bị từ chối truy cập Bedrock: tài khoản Anthropic Console đứng tên chủ app, khóa để trong SSM.
- Giới hạn: từ dài 1 đến 60 ký tự; 30 lần gợi ý mỗi người mỗi ngày, đếm trên dòng `users`; hết giờ sau 10 giây; lỗi gì thì các ô để trống và người dùng gõ tay.
- Chi phí: khoảng 400 token vào và 250 token ra mỗi lần. Theo giá Bedrock đọc ngày 2026-12-18 từ trang bên thứ ba (Haiku 5.5: khoảng 0,11 USD mỗi triệu token vào, 0,55 mỗi triệu token ra), mỗi lần khoảng 0,0002 USD: một người thêm 5 thẻ mỗi ngày tốn 0,03 USD mỗi tháng, 10 người thêm 5 thẻ mỗi ngày tốn 0,27 USD, 10 người dùng hết mức mỗi ngày khoảng 1,60 USD. Tính chung vào hóa đơn AWS; không có mức miễn phí cho phần này. Xác nhận giá trên trang Bedrock trước đợt 2.
- Riêng tư: chỉ từ được gửi tới nhà cung cấp mô hình, không gửi gì khác. Ghi rõ một lần ngay dưới nút.
- Lời gọi: một lần cho cả ba câu; hướng dẫn cố định trong system prompt, chỉ riêng từ nằm trong tin nhắn người dùng; trả về JSON theo khuôn cố định (`{ meaning, sentences: [{ en, vi }] }`), nên câu trả lời sai khuôn thành mã lỗi; `max_tokens` khoảng 400, effort thấp; hết giờ sau 10 giây, không tự thử lại ngoài SDK. Prompt caching và batch API không áp dụng: lời nhắc ngắn hơn mức cache tối thiểu nhiều, và người dùng đang chờ. Nếu dòng Bedrock trên hóa đơn có lúc đáng kể, lưu câu trả lời theo từ viết thường trong 30 ngày; chưa làm ở đợt 2.
- "Gợi ý" chỉ là đường tắt. Các ô vẫn sửa được, lưu được mà không cần gợi ý, mất mạng thì nút mờ đi.

## Ngôn ngữ giao diện

Làm từ đợt 1, cùng lúc với giao diện mới, vì đằng nào cũng sửa mọi màn hình.

- **Hai ngôn ngữ:** tiếng Việt và tiếng Anh.
- **Lần mở đầu tiên:** theo ngôn ngữ đầu tiên của máy, đọc bằng `expo-localization`. Tiếng Việt thì dùng tiếng Việt; còn lại dùng tiếng Anh.
- **Đổi ngôn ngữ:** nút chuyển ở màn đăng nhập (D06) và trường ngôn ngữ trong D05. Đổi ngay, không cần mở lại app. Trước khi đăng nhập thì là cài đặt của máy; sau khi đăng nhập thì lưu trong hồ sơ và theo tài khoản sang mọi máy.
- **Phần đổi theo:** mọi nút, nhãn, thông báo và lỗi; ngày, số và khoảng thời gian như "3 ngày nữa" (in 3 days); thông báo nhắc ôn, vì mỗi lời nhắc lưu kèm ngôn ngữ.
- **Phần vẫn bằng tiếng Việt:** tình huống và ghi chú của thẻ. Đó là đề bài, mà đề bằng tiếng Anh thì lộ luôn đáp án. Ở giao diện tiếng Anh, phía trên mỗi tình huống có nhãn nhỏ "Situation (Vietnamese)".
- **Cách làm:** `lib/i18n/vi.ts` và `en.ts` có cùng các khóa; hook `useT()` trả về `t(key, values)`. Tiếng Anh cần dạng số ít và số nhiều ("1 card", "2 cards"), tiếng Việt thì không. Ngày tháng dùng `Intl.DateTimeFormat` theo ngôn ngữ đã chọn.
- **Máy chủ không gửi câu chữ** để hiện. Máy chủ chỉ gửi mã lỗi như `badLogin`, `locked`, `usernameTaken`, `inviteInvalid`, `resetInvalid`, `weakPassword`, `invalidInput`, `sessionExpired` và `tooLarge`, app tự hiện câu theo ngôn ngữ đã chọn.
- Baloo 2 và Nunito có đủ chữ cho cả hai ngôn ngữ.

## Đồng bộ nhiều thiết bị

### Chọn máy chủ

Giới hạn gói miễn phí đọc từ trang chính thức ngày 2026-12-17 và 2026-12-18.

| lựa chọn | miễn phí gồm | vấn đề với app này |
| --- | --- | --- |
| **AWS: Lambda, DynamoDB, EventBridge, CloudFront (chọn)** | Lambda 1 triệu lượt gọi và 400.000 GB-giây mỗi tháng; DynamoDB 25 GB, 25 đơn vị đọc và 25 đơn vị ghi; EventBridge Scheduler 14 triệu lần mỗi tháng; tất cả miễn phí vĩnh viễn | cần thẻ thanh toán; chỉ mất tiền khi dùng vượt các mức trên, nên đặt cảnh báo ngân sách 1 USD ngay khi tạo |
| Cloudflare Workers + D1 (đã chọn trước 2026-12-18) | 100.000 lượt gọi/ngày; 100.000 dòng ghi/ngày; 500 MB mỗi cơ sở dữ liệu | **mỗi lần gọi chỉ có 10 ms CPU** ở gói miễn phí (gói trả phí 5 phút), quá ít để băm mật khẩu đủ mạnh |
| AWS Cognito cho đăng nhập | 10.000 người dùng mỗi tháng miễn phí ở bậc Lite và Essentials | mật khẩu nằm trong Cognito chứ không trong cơ sở dữ liệu của mình như yêu cầu, và phải thêm SDK cùng màn hình của nó; không chọn |
| Supabase | 500 MB dữ liệu, 2 dự án | **tạm dừng sau 1 tuần không dùng**, phải vào bật lại; không có sao lưu tự động |
| Firebase Firestore | 1 GiB, 20.000 lượt ghi/ngày, không cần thẻ | dùng tốt, nhưng phụ thuộc SDK và cách lưu riêng của Google |
| PocketBase trên Oracle Cloud | 2 nhân Arm, 12 GB RAM | máy nhàn rỗi **có thể bị thu hồi**, mà app một người thì gần như luôn nhàn rỗi; phải tự vá lỗi; PocketBase chưa có bản 1.0 |
| Máy tính ở nhà | chỉ tốn điện | tắt máy là mất đồng bộ; phải mở đường truy cập từ ngoài vào |

Cần biết về mức miễn phí của AWS:

- **Chọn gói Paid khi tạo tài khoản.** Tài khoản tạo từ 2025-07-15 chọn gói Free hoặc gói Paid, cả hai đều được 100 USD tín dụng, cộng thêm tối đa 100 USD khi dùng thử dịch vụ. Tài khoản gói Free bị đóng sau khoảng 6 tháng nếu không nâng cấp. Các mức miễn phí vĩnh viễn ở trên vẫn áp dụng ở gói Paid.
- **Dùng Lambda function URL, không dùng API Gateway.** API Gateway chỉ miễn phí 12 tháng; function URL không tốn gì thêm ngoài chính Lambda.
- **DynamoDB phải dùng dung lượng đặt trước** (lớp bảng Standard). 25 đơn vị miễn phí không áp dụng cho chế độ on-demand. Tắt tự động co giãn để dung lượng không vượt mức miễn phí.
- **CloudFront** miễn phí vĩnh viễn 1 TB dữ liệu ra và 10 triệu lượt gọi mỗi tháng khi tính tiền theo mức dùng. Các gói giá cố định mới hơn có bậc 0 USD, nhưng một hướng dẫn của AWS nói tài khoản gói Free không dùng được gói giá cố định. App không cần gói đó; kiểm tra lúc cài đặt.
- **S3** chứa vài MB tệp bản web; tiền lưu trữ và lượt gọi dưới 0,10 USD mỗi tháng (ước tính).

Nguồn: [câu hỏi về mức miễn phí AWS](https://aws.amazon.com/free/faqs/), [gói miễn phí AWS từ 2025](https://builder.aws.com/content/3Iv9tJEEumjb9aFubl1zmd53SlP/the-aws-free-tier-changed-what-every-new-account-gets-in-2026-and-the-five-things-to-set-up-on-day-one), [giá Lambda](https://aws.amazon.com/lambda/pricing/), [function URL](https://docs.aws.amazon.com/lambda/latest/dg/lambda-urls.html), [giá API Gateway](https://aws.amazon.com/api-gateway/pricing/), [giá DynamoDB](https://aws.amazon.com/dynamodb/pricing/), [giá EventBridge](https://aws.amazon.com/eventbridge/pricing), [gói giá cố định CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html), [giá Cognito](https://aws.amazon.com/cognito/pricing/), [giới hạn Cloudflare Workers](https://developers.cloudflare.com/workers/platform/limits), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Supabase](https://supabase.com/docs/guides/platform/free-project-pausing), [Firebase](https://firebase.google.com/pricing), [Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [PocketBase](https://pocketbase.io/docs/).

### Cách đồng bộ: gửi sự kiện, không gửi cả bản lưu

Nếu mỗi máy gửi nguyên bản lưu và bản mới nhất thắng, thì học 10 thẻ trên điện thoại rồi 5 thẻ trên máy tính sẽ mất một bên. Vì vậy mỗi việc học là một sự kiện nhỏ, và các máy trao đổi sự kiện với nhau.

```
Chấm một thẻ -> lưu trên máy ngay -> thêm vào hàng chờ gửi
Có mạng      -> gửi hàng chờ -> tải sự kiện mới của máy khác -> áp dụng vào máy này
```

| sự kiện | nội dung | khi hai máy cùng sửa |
| --- | --- | --- |
| `grade` | id thẻ, lịch mới của thẻ, ngày, thẻ mới hay cũ | lịch: lần chấm muộn hơn thắng; số thẻ trong ngày: cộng dồn |
| `practice` | ngày, loại bài (gồm trắc nghiệm), số lượng | cộng dồn |
| `pauseCard` | id thẻ, dừng hay học lại | lần sửa muộn hơn thắng |
| `seed` | dữ liệu đã có trên máy trước lần đăng nhập đầu tiên | lịch thẻ: muộn hơn thắng; số bài: cộng dồn |

- Đồng bộ bắt đầu sau khi đăng nhập. Khi nào đồng bộ: lúc mở app, lúc xong một lượt, lúc quay lại app, và khi bấm "Đồng bộ ngay".
- Bỏ các sự kiện `setting`, `addCard` và `removeCard` cũ: cài đặt nằm trong hồ sơ, thẻ nằm trong bảng `cards`, mỗi thứ có đường dẫn riêng. Nhật ký sự kiện chỉ còn tiến độ học.
- Giờ nhắc ôn là cài đặt riêng của từng máy, không đồng bộ sang máy khác.
- Mỗi lần đăng nhập tạo một mã thiết bị mới. Máy cũng tải về sự kiện của chính nó, và bỏ qua những sự kiện mang mã thiết bị hiện tại, vì đã áp dụng lúc chúng xảy ra. Đăng xuất rồi đăng nhập lại thì máy bắt đầu từ trống và áp dụng tất cả, gồm cả những gì nó gửi trước đó.
- Sự kiện được gửi theo **lô**, tối đa 100 sự kiện. Máy đặt id cho mỗi lô và gửi lại đúng lô đó, cùng id, cho tới khi máy chủ xác nhận, nên một lô không bao giờ bị lưu hai lần.
- Lô `seed` được gửi riêng, có id `seed-<deviceId>`, và dấu đã nhận của nó không bao giờ hết hạn, nên tiến độ cũ không bị cộng hai lần.
- **Bản thu âm không đồng bộ.** Chúng nặng và là giọng nói của bạn. Nếu sau này cần thì có thể lưu lên S3.

### API của máy chủ

Cách lưu dữ liệu ở `dynamodb.md`. Mọi đường dẫn nằm trên một Lambda function URL. Mọi yêu cầu và trả lời là JSON, tối đa 64 KB. "Đã đăng nhập" nghĩa là yêu cầu có `Authorization: Bearer <mã phiên>` của một phiên còn hạn; mã người dùng luôn lấy từ mã phiên, không bao giờ lấy từ dữ liệu gửi lên.

| đường dẫn | việc | ai gọi được | vào | ra |
| --- | --- | --- | --- | --- |
| `POST /v1/auth/signup` | tạo tài khoản | ai có mã mời | mã mời, tên đăng nhập, mật khẩu, tên hiển thị, ngôn ngữ, tên thiết bị | mã phiên, hồ sơ |
| `POST /v1/auth/login` | đăng nhập | bất kỳ ai | tên đăng nhập, mật khẩu, tên thiết bị | mã phiên, hồ sơ |
| `POST /v1/auth/logout` | kết thúc phiên này | đã đăng nhập | không | xong |
| `POST /v1/auth/logout-all` | kết thúc mọi phiên của tài khoản | đã đăng nhập | không | xong |
| `POST /v1/auth/password` | đổi mật khẩu | đã đăng nhập | mật khẩu hiện tại, mật khẩu mới | mã phiên mới; các phiên khác bị kết thúc |
| `POST /v1/auth/reset` | đặt mật khẩu mới bằng mã đặt lại | ai có mã đặt lại | tên đăng nhập, mã, mật khẩu mới, tên thiết bị | mã phiên; các phiên khác bị kết thúc |
| `GET /v1/profile` | đọc hồ sơ | đã đăng nhập | không | hồ sơ |
| `PUT /v1/profile` | sửa hồ sơ | đã đăng nhập | cả hồ sơ kèm `updatedAt` | hồ sơ đang lưu |
| `DELETE /v1/account` | xóa tài khoản và mọi dữ liệu | đã đăng nhập | mật khẩu | xong |
| `GET /v1/cards?since=<giờ>` | thẻ chung và thẻ của tôi đổi từ lúc đó | đã đăng nhập | giờ tải gần nhất | các thẻ, gồm cả thẻ đã xóa dưới dạng dấu xóa |
| `PUT /v1/cards/<cardId>` | thêm hoặc sửa một thẻ của tôi | đã đăng nhập | thẻ kèm `updatedAt` | thẻ đang lưu |
| `DELETE /v1/cards/<cardId>` | xóa một thẻ của tôi | đã đăng nhập | không | xong |
| `POST /v1/suggest` | ba câu tiếng Anh lập trình viên cho một từ, kèm tiếng Việt và nghĩa | đã đăng nhập, 30 lần mỗi ngày | từ | các câu, hoặc mã lỗi |
| `POST /v1/events` | nhận một lô sự kiện | đã đăng nhập | id lô, mã thiết bị, tối đa 100 sự kiện | số thứ tự của lô, hoặc "đã nhận rồi" |
| `GET /v1/events?after=<seq>` | trả các lô mới hơn | đã đăng nhập | số thứ tự cuối đã tải | tối đa 50 lô, còn nữa hay không |
| `PUT /v1/reminder` | bật hoặc đổi giờ nhắc | đã đăng nhập | địa chỉ và khóa nhận thông báo, giờ nhắc, độ lệch UTC, ngôn ngữ | đã lưu |
| `DELETE /v1/reminder` | tắt nhắc | đã đăng nhập | địa chỉ nhận thông báo | đã xóa |

Lỗi trả về bằng mã HTTP kèm mã lỗi, ví dụ `{ "error": "badLogin" }`; app đổi mã lỗi thành câu chữ (xem "Ngôn ngữ giao diện").

**Lệnh của chủ app**, chạy trên máy tính của chủ app bằng quyền AWS của họ. Không mở ra internet.

| lệnh | việc |
| --- | --- |
| `npm run invite` | in ra một mã mời mới: dùng một lần, hạn 7 ngày |
| `npm run reset -- <tên đăng nhập>` | in ra mã đặt lại cho người đó: dùng một lần, hạn 24 giờ; thay cho mã cũ nếu có |
| `npm run users` | liệt kê tên đăng nhập, ngày tạo và lần đăng nhập gần nhất |
| `npm run cards -- import <tệp>` | nạp hoặc cập nhật bộ thẻ chung từ tệp TypeScript hoặc JSON; `--export` ghi ngược ra tệp |

**Việc chạy theo lịch:** 15 phút một lần, EventBridge Scheduler gọi Lambda `remind`. Hàm tìm các lời nhắc đã đến giờ, đọc một lượt lần học cuối của những người đó, gửi thông báo cho người hôm nay chưa học, rồi dời mọi lời nhắc sang ngày mai bằng một lần ghi theo lô. Không có lần gọi cơ sở dữ liệu nào lặp theo từng người.

### Nhắc ôn

| máy | cách nhắc | cần mạng lúc nhắc | làm ở đợt |
| --- | --- | --- | --- |
| PC | bản web, Web Push từ máy chủ | có | 3 |
| Android, bản web trong Chrome | Web Push từ máy chủ | có | 3 |
| Android, app cài từ APK | điện thoại tự nhắc | không | 4 |
| iPhone | để dành, xem mục dưới | có | chưa xếp |

Cách làm cho bản web:

- Thêm tệp manifest và một service worker để hiện thông báo.
- Bản web không tự hẹn giờ trên máy được, nên máy chủ phải gửi.
- Thông báo là một lời nhắc cố định, không kèm nội dung thẻ, viết bằng ngôn ngữ lưu kèm lời nhắc. Dữ liệu học không đi qua máy chủ của Google, Microsoft hay Mozilla.
- Service worker cũng lưu sẵn các tệp của app, nên mở được khi mất mạng.
- Xin quyền chỉ khi người dùng bấm "Bật nhắc ôn".
- Lambda `remind` gửi bằng thư viện `web-push`. Khóa ký (VAPID) tạo một lần và giữ trong SSM Parameter Store; nửa công khai của khóa nằm trong app.
- EventBridge Scheduler chạy `rate(15 minutes)`, nên lời nhắc đến muộn nhất 15 phút sau giờ đã chọn ([giá](https://aws.amazon.com/eventbridge/pricing)).
- Mỗi lời nhắc lưu độ lệch UTC của máy. App gửi lại mỗi khi độ lệch đổi, ví dụ khi một nước khác bắt đầu giờ mùa hè.

Điều người dùng cần biết:

- PC: trình duyệt phải đang chạy, kể cả chạy nền. Chrome và Edge có tùy chọn chạy tiếp sau khi đóng cửa sổ. Chế độ Không làm phiền của Windows sẽ ẩn thông báo.
- Android: từ Android 13 phải cho phép thông báo. Một số máy tiết kiệm pin mạnh có thể làm thông báo đến trễ; khi đó tắt tối ưu pin cho app.
- Máy nào bật thì máy đó được nhắc. Trên Android chỉ bật ở một trong hai bản, web hoặc APK.
- App APK chỉ biết bạn đã học trên máy khác sau khi nó được mở và đồng bộ.

### Để sẵn chỗ cho iPhone

Hiện chưa làm. Khi cần thì thêm vào mà không phải sửa máy chủ hay bảng dữ liệu.

**Đã chừa sẵn trong thiết kế:**

- Đồng bộ: iPhone là một thiết bị như mọi thiết bị khác, không cần thêm gì.
- Các mục lời nhắc và danh sách địa chỉ cho phép đã gồm Apple.
- Manifest đặt `display: standalone` và có biểu tượng cỡ Apple ngay từ đợt 3.
- Hàm `reminderSupport()` trả về `ready`, `needsHomeScreen` hoặc `unsupported`. Đợt 3 chỉ dùng `ready` và `unsupported`.
- Trong D05, khi mở trên iPhone thì hiện dòng "Nhắc ôn trên iPhone sẽ có sau" thay cho nút bật.

**Khi bắt đầu làm, chọn một trong hai:**

| cách | chi phí | nhắc ôn | điều kiện |
| --- | --- | --- | --- |
| Bản web trên Màn hình chính | 0 | Web Push, cần mạng | iOS 16.4 trở lên; phải thêm vào Màn hình chính, mở trong tab Safari thì không nhận được ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)) |
| App thật qua TestFlight hoặc App Store | phí Apple Developer Program hằng năm, thường là 99 USD | điện thoại tự nhắc, không cần mạng | đăng ký với Apple |

Việc còn lại cho cách thứ nhất: hướng dẫn thêm vào Màn hình chính, bật trạng thái `needsHomeScreen`, và thử trên iPhone thật, nhất là phần thu âm và giọng đọc.

Không dùng Expo Go cho việc này: tài liệu Expo nói nó chỉ để dùng thử, và cách cài lên iPhone hiện cần tài khoản Apple trả phí ([nguồn](https://docs.expo.dev/get-started/expo-go/)).

### Bảo mật

Mật khẩu, phiên, khóa tạm và các loại mã đã nói ở mục "Tài khoản và hồ sơ". Thêm vào đó:

- **Chỉ HTTPS.** Function URL chỉ trả lời qua HTTPS.
- **Thứ tự kiểm tra:** mã phiên (trừ đăng ký, đăng nhập và đặt lại), rồi kiểu, độ dài và khoảng giá trị của từng trường, bằng các hàm kiểm tra tự viết dùng chung cho app và máy chủ. Sai một chỗ là từ chối cả yêu cầu. Yêu cầu trên 64 KB bị từ chối.
- **Mã người dùng lấy từ phiên**, không bao giờ từ dữ liệu gửi lên. Mọi bảng đều lấy tên đăng nhập làm khóa, và mọi truy vấn API tạo ra đều bắt đầu bằng tên đăng nhập trong phiên, nên người này không chạm được dữ liệu người kia.
- **Mã mời và mã đặt lại** chỉ lưu dạng SHA-256, giống secret của phiên. Lộ cơ sở dữ liệu cũng không lộ mã hay phiên dùng được.
- **Trình duyệt:** CORS của function URL chỉ cho địa chỉ CloudFront của bản web. App điện thoại không phải trình duyệt nên không bị ảnh hưởng.
- **Bản web** giữ mã phiên trong bộ nhớ trình duyệt, nên một đoạn script bị chèn vào trang có thể lấy được. App không bao giờ đưa dữ liệu vào trang dưới dạng HTML, và CloudFront gửi kèm Content Security Policy chặt. Chỉ dùng bản web trên máy của mình.
- **Log:** không bao giờ ghi mật khẩu, mã phiên, các loại mã hay nội dung thẻ. Chỉ ghi đường dẫn, mã trả về, thời gian chạy và mã lỗi. CloudWatch giữ log 14 ngày.
- **Quyền tối thiểu:** Lambda `api` chỉ được đọc ghi bảy bảng của DevSpeak và gọi đúng một mô hình Bedrock; `remind` được thêm quyền đọc đúng một tham số SSM. Không hàm nào làm được việc gì khác trong tài khoản.
- **Tài khoản AWS:** bật MFA cho tài khoản gốc (root), không tạo access key cho root, dùng một người dùng riêng để đưa lên mạng và chạy lệnh của chủ app, đặt cảnh báo ngân sách 1 USD.
- **Mất máy:** từ máy khác bấm đăng xuất mọi thiết bị, hoặc đổi mật khẩu; cả hai đều kết thúc mọi phiên khác.
- **Nếu lộ dữ liệu:** bảng chứa tên đăng nhập, tên hiển thị, lịch sử học và mã băm mật khẩu. Mã băm được thiết kế để khó dò, nhưng vẫn dặn người dùng không dùng lại mật khẩu của chỗ khác.

### App cũ và app mới chạy cùng lúc

Điện thoại và máy tính không cập nhật cùng lúc, nên:

- Mỗi sự kiện có số phiên bản. App gặp sự kiện chưa hiểu thì bỏ qua và nhớ lại điều đó; sau khi cập nhật, app tải lại từ đầu.
- Luôn đưa máy chủ mới lên trước, app sau. Máy chủ mới phải nhận được dữ liệu của app cũ.

### Dung lượng dự kiến

Giả sử 150 sự kiện mỗi ngày, mỗi sự kiện khoảng 400 byte: mỗi người thêm khoảng 22 MB mỗi năm. 25 GB miễn phí chứa được khoảng 1.100 người-năm.

Lượt ghi đáng lo hơn dung lượng, vì mức miễn phí là 25 đơn vị ghi mỗi giây. Một lô 24 sự kiện khoảng 10 KB, ghi trong giao dịch tốn khoảng gấp đôi bình thường, nên lưu một lô tốn khoảng 24 đơn vị ghi: chừng một đơn vị cho mỗi sự kiện. DynamoDB để dành tối đa 5 phút dung lượng chưa dùng cho các đợt cao điểm ngắn, đủ cho một người gửi cả ngày sự kiện cùng lúc. Chi tiết ở `dynamodb.md`.

## Đưa lên mạng (deploy)

Tất cả nằm ở vùng AWS `ap-southeast-1` (Singapore), gần Hà Nội nhất.

| phần | cách làm | chi phí |
| --- | --- | --- |
| Máy chủ | AWS SAM: `template.yaml` mô tả hai Lambda, function URL, bảng, lịch chạy và quyền; `sam deploy` để đưa lên | 0 |
| Kiểm thử | kiểm thử đơn vị với DynamoDB Local trong Docker; sau đó một bản `dev` đầy đủ trên AWS rồi mới tới `prod` | 0 |
| Dung lượng bảng | mỗi bản có bảy bảng; `prod` tổng 18 đơn vị đọc và 18 đơn vị ghi, `dev` 7 và 7: cộng lại đúng 25 miễn phí (chia chi tiết ở `dynamodb.md`) | 0 |
| Đổi cấu trúc dữ liệu | không cần migration: thuộc tính mới đều tùy chọn, mục cũ đọc lên thì điền mặc định | 0 |
| Bản web | `expo export` cho web, tải tệp lên một S3 bucket riêng tư mà chỉ CloudFront đọc được; HTTPS trên địa chỉ CloudFront nên điện thoại dùng được micro | dưới 0,10 USD mỗi tháng, ước tính |
| Log | CloudWatch, giữ 14 ngày | 0 ở mức này |
| Chặn chi phí | AWS Budgets: gửi email cho chủ app khi dự báo chi phí tháng vượt 1 USD | 0 |
| Android | Expo Build tạo tệp APK, cài thẳng vào máy | 0, tối đa 15 bản mỗi tháng |
| PC | mở bản web trong Chrome, Edge hoặc Firefox | 0 |
| iPhone | chưa làm, xem "Để sẵn chỗ cho iPhone" | 0 nếu dùng bản web |
| Cập nhật app | Expo Update đẩy phần JavaScript mới, không cần cài lại | 0, tới 1.000 người dùng mỗi tháng |

- iPhone với tài khoản Apple miễn phí: app hết hạn sau 7 ngày và phải cài lại bằng Xcode trên máy Mac. Không đáng.
- Bản web công khai địa chỉ và bộ thẻ có sẵn. Một số thẻ phỏng vấn nhắc đến mức lương và Expensify, nên chuyển chúng thành thẻ tự thêm trước khi đưa lên.
- Cần kho git riêng cho dự án này trước khi tự động hóa. Hiện thư mục nằm trong kho git của cả ổ E.

### Chi phí AWS mỗi tháng

Tài khoản của chủ app dùng gói Paid (xác nhận 2026-12-18). Ước tính cho vùng Singapore. Giá DynamoDB lấy từ bảng giá AWS năm 2023 cho Singapore (khoảng 0,00074 USD mỗi đơn vị ghi mỗi giờ); giá on-demand và giá đọc suy ra từ giá ở Mỹ. Coi mọi con số là sai lệch được 10 đến 20%, và kiểm tra lại bằng AWS Pricing Calculator trước khi mở rộng.

| mức dùng | Lambda | DynamoDB | S3, CloudFront, log, lịch chạy, SSM | tổng mỗi tháng |
| --- | --- | --- | --- | --- |
| chỉ chủ app | miễn phí | miễn phí (đặt trước 18 + 7 đơn vị) | dưới 0,05 USD; gợi ý qua Bedrock khoảng 0,03 USD | khoảng 0,10 USD |
| tới khoảng 10 người | miễn phí | miễn phí | dưới 0,05 USD; gợi ý 0,30 đến 1,60 USD | dưới 2 USD |
| khoảng 100 người học mỗi ngày | miễn phí | miễn phí | dưới 0,10 USD; gợi ý khoảng 2,70 USD | khoảng 3 USD |
| khoảng 1.000 người học mỗi ngày | miễn phí (khoảng 600.000 lượt gọi) | on-demand: khoảng 4 USD; hoặc đặt trước 50 + 5 đơn vị: khoảng 19 USD | dưới 1 USD; gợi ý khoảng 27 USD | khoảng 30 USD |

Những sai lầm làm mất tiền:

- **Dung lượng đặt trước vượt tổng 25 đơn vị**, tính chung mọi bảng trong vùng: khoảng 0,54 USD mỗi tháng cho mỗi đơn vị ghi thừa và 0,11 USD cho mỗi đơn vị đọc thừa. Cho cả `dev` và `prod` mỗi bảng 20 + 20 sẽ tốn khoảng 10 USD mỗi tháng.
- Bật tự động co giãn hoặc point-in-time recovery cho bảng.
- Đặt Lambda trong VPC có NAT gateway: khoảng 40 USD mỗi tháng. Thiết kế không dùng.
- Tên miền riêng (tùy chọn): Route 53 hosted zone 0,50 USD mỗi tháng, cộng tiền tên miền khoảng 10 đến 15 USD mỗi năm.

Tín dụng của tài khoản trả các khoản này cho tới khi dùng hết hoặc hết hạn; xem ngày hết hạn trong Billing, mục Credits. Cảnh báo ngân sách 1 USD sẽ phát hiện các sai lầm trên trong vài ngày.

## Mẫu thiết kế (pattern)

Tên gọi cho các cấu trúc mà code sẽ theo, để lúc review và viết thêm có chỗ tham chiếu. Chốt 2026-12-18.

| mẫu | ở đâu trong DevSpeak | vì sao |
| --- | --- | --- |
| Lục giác (ports and adapters) | `server/src/domain`, `usecases`, `ports`, `adapters`, `entry` | quy tắc nghiệp vụ không bao giờ import AWS; DynamoDB, Bedrock và HTTP là các cạnh thay được |
| Mỗi đường dẫn một use case, dạng hàm | `usecases/login.ts`, `postEvents.ts`, … | một đầu vào có kiểu, một kết quả có kiểu; kiểm thử gọi thẳng với port giả |
| Repository | `ports/UserStore`, `CardStore`, `SessionStore`, …; hiện thực trong `adapters/dynamodb/` | use case nói cần gì, không nói DynamoDB làm thế nào |
| Tiêm phụ thuộc qua tham số | `login(input, { users, sessions, clock, hasher })` | không có container; điểm vào Lambda tạo port thật một lần, kiểm thử truyền port trong bộ nhớ |
| Event sourcing, dạng nhẹ | bảng `events` và `applyEvent` | tiến độ là nhật ký chỉ thêm; mỗi máy dựng lại trạng thái hiện tại từ đó |
| Ghi muộn hơn thắng, có dấu xóa | `updatedAt` của hồ sơ và thẻ, `deleted` của thẻ | các máy sửa lúc mất mạng vẫn hội tụ, máy chủ không phải gộp |
| Khóa chống lặp (idempotency key) | bảng `batches`, `batchId` | lô gửi lại không bị lưu hai lần |
| Đồng thời lạc quan | điều kiện `seq = n` trong giao dịch ghi lô | hai máy gửi cùng lúc không lấy trùng số |
| Giao dịch xuyên bảng | `TransactWriteItems` trong `appendBatch`, đăng ký, xóa tài khoản | ghi được-cả-hoặc-không mà không cần cơ sở dữ liệu quan hệ |
| Parse, đừng validate | `shared/validate.ts` trả giá trị có kiểu hoặc mã lỗi | qua khỏi biên là làm việc với giá trị có kiểu, không còn chuỗi thô |
| Strategy bằng bảng tra | `applyEvent`: `{ grade: applyGrade, practice: applyPractice, … }[event.type]` | không `switch`; thêm loại sự kiện là thêm một khóa |
| Chống nhiễm ở biên | `entry/http/router.ts` đổi sự kiện function URL thành đầu vào thường, và mã lỗi thành HTTP | use case không bao giờ thấy kiểu Lambda hay HTTP |
| Hỏng thì đóng | đường dẫn lạ, mã phiên sai, trường sai, thân quá cỡ: từ chối trước mọi I/O | không có gì chạy nửa chừng |
| Điểm vào riêng cho lệnh chủ app | `entry/cli/` | cùng use case, adapter khác; không có đường dẫn quản trị trên internet |

Cố ý không dùng: class, decorator, DI container, ORM (bảy kiểu và khoảng mười lăm use case không cần, và quy tắc TypeScript ưu tiên hàm); CQRS với read model riêng, saga, hàng đợi (chưa có gì chậm hay bận đến thế; nếu nhắc ôn cần phát tán thì SQS giữa `remind` và phần gửi push là thứ thêm đầu tiên); nhiều Lambda hơn `api` và `remind`.

## Mở rộng (scale)

Ước tính theo mỗi người học hằng ngày, tạo 150 sự kiện và khoảng 20 lần gọi máy chủ mỗi ngày, mỗi sự kiện tốn khoảng một đơn vị ghi. Đây là số ước tính, cần so lại với số thật trên CloudWatch.

| số người học mỗi ngày | điểm nghẽn | cần làm | chi phí máy chủ |
| --- | --- | --- | --- |
| 1 đến 10 | không có | không gì cả | 0 |
| khoảng 100 | không có; dung lượng đủ khoảng 11 năm | không gì cả | 0 |
| khoảng 1.000 | giờ cao điểm buổi tối vượt 20 đơn vị ghi mỗi giây; Lambda gần chạm 1 triệu lượt gọi mỗi tháng; dung lượng đầy sau khoảng 1 năm | tăng dung lượng bảng hoặc chuyển sang on-demand; gộp sự kiện cũ thành một bản chụp cho mỗi người | vài USD mỗi tháng, ước tính |
| hàng chục nghìn | mọi lời nhắc nằm chung một phân vùng; chi phí tăng theo mức dùng | chia lời nhắc theo phút; tính lại theo số thật | tính lại |

Khi DynamoDB bận quá dung lượng, nó tạm từ chối một số lượt ghi. AWS SDK tự thử lại, còn app giữ lô trong hàng chờ và gửi lại sau, nên không mất gì.

**Chuẩn bị ngay từ đầu, vì rẻ:** mã người dùng trong mọi khóa, số phiên bản sự kiện, tài khoản và phiên, mọi tính toán lịch ôn chạy trên thiết bị.

**Chưa làm, vì chưa cần:** gộp sự kiện, đăng ký tự do, email.

**Không bị khóa vào AWS:** máy chủ có khoảng 13 đường dẫn, một việc chạy theo lịch và bảy bảng. Phần xử lý là hàm Node.js thường, bọc một lớp mỏng cho Lambda, dữ liệu xuất ra JSON được, nên chuyển được sang nơi khác và cơ sở dữ liệu khác.

### Khi phát hành cho người khác

Phần khó không phải máy chủ mà là:

- Đăng ký tự do và đặt lại mật khẩu qua email (cần Amazon SES và tên miền), chính sách dữ liệu cá nhân, điều khoản sử dụng. Đăng nhập, xóa tài khoản và hồ sơ đã có thiết kế.
- Google Play: phí 25 USD một lần. Tài khoản cá nhân mới cần 12 người thử liên tục 14 ngày.
- App Store: phí hằng năm và kiểm duyệt.
- Gợi ý thẻ đã tốn tiền theo từng lần gọi; nhận giọng nói trên máy chủ cũng vậy. Cả hai tăng theo số người dùng, khác hẳn phần đồng bộ.

Nguồn: [giá Lambda](https://aws.amazon.com/lambda/pricing/), [giá DynamoDB](https://aws.amazon.com/dynamodb/pricing/), [giao dịch DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html), [giá Expo](https://expo.dev/pricing), [tài khoản Apple](https://developer.apple.com/support/compare-memberships/), [phí Google Play](https://support.google.com/googleplay/android-developer/answer/6112435), [yêu cầu thử nghiệm của Google Play](https://support.google.com/googleplay/android-developer/answer/14151465).

## Hàm chính

Tất cả là hàm thuần, kiểm thử được mà không cần mở app.

| hàm | việc | luồng |
| --- | --- | --- |
| `buildRound(deck, srs, now, size, newLeft)` | chọn thẻ và xếp bước cho lượt | F01 |
| `nextSteps(round, outcome)` | thêm bước học lại khi quên | F01 |
| `buildQuestion(card, kind, deck, seed)` | tạo câu hỏi và 4 đáp án không trùng nhau | F01, F02 |
| `roundSummary(round)` | đếm kết quả, liệt kê thẻ cần nói lại | F01, F02 |
| `strengthGroups(deck, srs)` | chia thẻ theo độ bền trí nhớ | F04 |
| `applyEvent(state, event)` | áp dụng một sự kiện, kể cả khi đến sai thứ tự | F05 |
| `reminderSupport(environment)` | máy này nhắc ôn được không, và cần làm gì | F03 |
| `t(key, values)` qua `useT()` | trả câu chữ theo ngôn ngữ đã chọn | mọi luồng |
| `startLang(locales)` | tiếng Việt nếu ngôn ngữ đầu tiên của máy là tiếng Việt, còn lại tiếng Anh | F08 |
| `checkUsername(text)`, `checkPassword(text)`, `checkProfile(value)` | cùng một bộ quy định nhập liệu, dùng chung cho app và máy chủ | F05 đến F09 |
| `newerProfile(stored, incoming)` | giữ hồ sơ có `updatedAt` muộn hơn | F09 |
| `mergeCards(local, downloaded)` | `updatedAt` muộn hơn thắng; dấu xóa làm mất thẻ | F11 |

Hàm phía máy chủ, cũng kiểm thử được mà không cần AWS:

| hàm | việc |
| --- | --- |
| `hashPassword(password)`, `verifyPassword(password, stored)` | scrypt với muối ngẫu nhiên; so sánh thời gian không đổi; báo khi mã băm đang ở mức cũ |
| `newToken(username)`, `readToken(header)` | tạo và tách `<username>.<secret>`; chỉ lưu SHA-256 của secret |
| `appendBatch(username, batch)` | một giao dịch: số thứ tự tiếp theo, sự kiện, dấu đã nhận lô |
| `dueReminders(now)` | các lời nhắc cần gửi lúc này và các lượt ghi để dời chúng sang ngày mai |

## Giao diện

Phong cách **đất nặn (claymorphism), màu thiên hà, bố cục lấy ý từ Duolingo, MochiVocab và ELSA**. Người dùng chốt ngày 2026-12-17. [Xem bản vẽ](https://claude.ai/artifact/6SrohwWfHtHMZwD8zzVZ6R), hai hàng trên cùng: nền sáng và nền tối. Đã áp dụng ở M0.

**Chủ đề màu (thêm 2026-12-18 theo yêu cầu người dùng).** Cài đặt có thẻ "Giao diện" với hai lựa chọn, lưu riêng từng máy trong `DeviceSettings`:
- sáng hay tối: theo máy (mặc định), luôn sáng, luôn tối;
- màu: Thiên hà (mặc định, bản gốc), Đại dương, Rừng, Hoàng hôn, mỗi màu có bản sáng và bản tối.

Ba chủ đề mới là Thiên hà xoay sang sắc khác, mỗi màu giữ nguyên độ sáng tương đối (luminance), nên mọi cặp chữ giữ độ tương phản của Thiên hà; `palette.test.ts` kiểm cả tám bộ màu. Chỉ đổi màu thương hiệu: màu san hô (micro), xanh cho đúng và đỏ cho sai giữ nguyên ở mọi chủ đề để không đổi nghĩa. Hành tinh và màu của chép chính tả, cặp âm, luyện nói cũng giữ nguyên.

Chỉ lấy ý tưởng bố cục. Không dùng linh vật, logo, hình, âm thanh hay chữ của ba app đó. Nhân vật của DevSpeak là một hành tinh hồng có vành, do mình tự vẽ.

### Bố cục từng màn

| màn | bố cục | ý từ | đợt |
| --- | --- | --- | --- |
| Hôm nay | đường học gồm 4 nút tròn lớn; nút nên làm tiếp có vòng bao quanh và nhãn "Học tiếp"; phần đã xong có dấu tích. Bấm phần nào trước cũng được | Duolingo | 4 |
| Thẻ (D01) | một nút lớn "Bắt đầu 20 thẻ", bên dưới là "Chỉ 5 thẻ" | MochiVocab | 1 |
| Thẻ (D01) | biểu đồ 4 cột theo thời gian nhớ được, nút "Chỉ trắc nghiệm" | MochiVocab | 4 |
| Trắc nghiệm (D02, D03) | 4 đáp án; trả lời xong thì bảng xanh hoặc đỏ trượt lên từ cuối màn, có lời giải ngắn và nút "Tiếp tục" | cả Duolingo và MochiVocab | 1 |
| Nói (D02) | tình huống ở giữa, nút micro rất lớn, sóng âm chạy theo giọng, nút "Lật thẻ" | ELSA | 1 |
| So giọng và tự chấm (D02) | câu tiếng Anh cỡ lớn, hàng "Mẫu" có nút nghe và "Nghe chậm", hàng "Giọng tôi" có nút nghe và sóng âm, 4 nút tự chấm ở cuối | ELSA | 1 |

- Tab "Hôm nay" giữ danh sách hiện có, chỉ đổi màu và phông, cho tới khi làm đường học ở đợt 4.
- **Sóng âm phải là thật.** Giọng của bạn: lấy mức âm từ micro (`isMeteringEnabled` của expo-audio, có cả trên web). Giọng mẫu: expo-speech không cho dữ liệu âm thanh, nên không vẽ sóng.
- **Không hiện điểm phát âm.** App chưa chấm được từng âm. Người dùng tự nghe và tự chấm.
- Không thu âm vẫn lật thẻ được; khi đó bỏ hàng "Giọng tôi".

### Màu

Thay các giá trị trong `lib/theme.ts`. App theo chế độ sáng hoặc tối của máy, như hiện nay.

| tên | sáng | tối | dùng cho |
| --- | --- | --- | --- |
| `bg` | `#F3F0FF` | `#0F0B26` | nền màn hình |
| `card` | `#FFFFFF` | `#1F1947` | nền thẻ, nút phụ, đáp án |
| `text` | `#1F1845` | `#F1EDFF` | chữ chính |
| `muted` | `#5A5282` | `#B9B0DE` | chữ phụ |
| `line` | `#D6CCF7` | `#3B3273` | viền thẻ, chấm nối đường học, ngày chưa học |
| `control` | `#8572CC` | `#8577C9` | viền nút phụ và thanh tiến độ |
| `primary` | `#6A48D7` | `#B8A1FF` | nút chính, tiến độ, ngày đã học |
| `onPrimary` | `#FFFFFF` | `#1D1147` | chữ và biểu tượng trên `primary` |
| `primaryText` | `#5F3FCB` | `#CDBBFF` | câu tiếng Anh, chủ đề, tab đang mở (mới) |
| `primaryEdge` | `#43289C` | `#6C52C4` | cạnh dưới của nút chính (mới) |
| `edge` | `#CFC3F5` | `#070416` | cạnh dưới của thẻ và nút phụ (mới) |
| `tint` | `#E9E2FF` | `#33296B` | nền nhạt để nhấn |
| `onTint` | `#4B2FA8` | `#D9CCFF` | chữ và biểu tượng trên `tint` |
| `accent` | `#FFB4A2` | `#FFB4A2` | nút micro |
| `onAccent` | `#5A1A12` | `#5A1A12` | biểu tượng trên `accent` |
| `accentEdge` | `#CF7460` | `#CF7460` | cạnh dưới của nút micro (mới) |
| `good` | `#0F6A50` | `#7DE8C3` | đúng: viền, dấu tích, nút trong bảng phản hồi |
| `goodBg` | `#D3F5E8` | `#153F45` | nền câu đúng và bảng phản hồi |
| `onGood` | `#FFFFFF` | `#05291D` | chữ trên nút màu `good` (mới) |
| `goodEdge` | `#084534` | `#3FA985` | cạnh dưới của nút màu `good` (mới) |
| `bad` | `#B3234B` | `#FF9DB0` | sai và báo lỗi: viền, dấu nhân, nút trong bảng phản hồi |
| `badBg` | `#FFE3EA` | `#4C1B3F` | nền câu sai và bảng phản hồi |
| `onBad` | `#FFFFFF` | `#3D0A1A` | chữ trên nút màu `bad` (mới) |
| `badEdge` | `#7A1432` | `#C9637A` | cạnh dưới của nút màu `bad` (mới) |

Mỗi phần học có một màu riêng. Màu nền giống nhau ở cả hai chế độ, riêng Ôn thẻ dùng `primary`.

| phần | nền | chữ trên nền | cạnh dưới | chữ màu, nền sáng | chữ màu, nền tối |
| --- | --- | --- | --- | --- | --- |
| Ôn thẻ | `primary` | `onPrimary` | `primaryEdge` | `primaryText` | `primaryText` |
| Nghe chép | `#FF8FD0` | `#3D0A2B` | `#C4579A` | `#9C1F6B` | `#FFA6DC` |
| Âm dễ lẫn | `#6FDBFA` | `#06303F` | `#3499BA` | `#0B5C7C` | `#86E4FF` |
| Nói | `#FFC06A` | `#3D2204` | `#C98330` | `#7F4A05` | `#FFCF8A` |

- Biểu đồ mức nhớ dùng lại bốn màu nền này theo thứ tự trên, và luôn ghi số trên mỗi cột.
- Xanh lá chỉ có nghĩa là đúng. Đúng sai luôn kèm dấu tích hoặc dấu nhân, không chỉ dùng màu.
- Vòng quanh micro: `#FFE9E3` và `#FFD3C8` ở nền sáng, `#3A1D38` và `#57264A` ở nền tối.
- Sao chỉ có ở nền tối, không đặt gần chữ vì dễ nhìn nhầm thành dấu tiếng Việt.

### Chữ, hình khối, chuyển động

| phần | quy định |
| --- | --- |
| Tiêu đề, câu tiếng Anh | Baloo 2, đậm 700 |
| Chữ thường, nút, số | Nunito, 500, 700 và 800. Cả hai phông có đủ dấu tiếng Việt |
| Cỡ chữ | tiêu đề màn 32, câu ở phần nói 27, câu hỏi trắc nghiệm 24, tên phần 20, chữ thường 15 đến 16, nhỏ nhất 12 |
| Bo góc | thẻ 22, nút và đáp án 18, bảng phản hồi 26 ở hai góc trên |
| Viền | 3 px; thanh tiến độ 2 px |
| Cạnh dưới | bóng cứng, không nhòe (`boxShadow`): nút tròn 8 px, thẻ 5 px, nút và đáp án 4 đến 5 px |
| Khi bấm nút | nút lún xuống và cạnh dưới thu lại, khoảng 120 ms, không đẩy phần xung quanh |
| Bảng phản hồi | trượt lên khoảng 200 ms. Mọi chuyển động tắt khi máy bật giảm chuyển động |
| Nút tròn | micro 132, phần học 84 (phần nên làm tiếp 96), nghe 56 |
| Vùng bấm | ít nhất 48 x 48 |
| Vị trí nút | nút tự chấm và "Tiếp tục" ở cuối màn hình, vừa tầm ngón cái |
| Biểu tượng | Feather như hiện nay, không dùng emoji |

Khi code:

- Thay Be Vietnam Pro và JetBrains Mono bằng Baloo 2 và Nunito.
- Sửa trong `components/ui.tsx` để mọi màn đổi theo.
- Hành tinh cần thêm thư viện `react-native-svg`. Các phần còn lại vẽ bằng `View`.

## Màn hình và luồng

| ID | màn hình | đường dẫn | nội dung |
| --- | --- | --- | --- |
| D01 | Thẻ (sửa) | `/cards` | nút "Bắt đầu 20 thẻ", "Chỉ 5 thẻ", "Chỉ trắc nghiệm", biểu đồ mức nhớ |
| D02 | Lượt ôn (mới) | `/round` | thanh tiến độ, câu trắc nghiệm hoặc phần nói |
| D03 | Phản hồi (mới) | trong D02 | bảng trượt lên: đúng hay sai, câu đầy đủ, ghi chú, nút nghe |
| D04 | Kết quả (mới) | trong D02 | số câu nhận ra, số câu nói được, thẻ cần nói lại |
| D05 | Hồ sơ và cài đặt (mới) | `/settings` | hồ sơ: tên hiển thị, mục tiêu học, ngôn ngữ, số thẻ mới mỗi ngày, số thẻ mỗi lượt; máy này: giờ nhắc; đồng bộ: lần đồng bộ gần nhất, nút "Đồng bộ ngay"; tài khoản: đổi mật khẩu, đăng xuất, đăng xuất mọi thiết bị, xóa tài khoản; xuất dữ liệu |
| D06 | Đăng nhập (mới, đợt 2) | `/login` | nút đổi ngôn ngữ, tên đăng nhập, mật khẩu, nút "Đăng nhập", liên kết "Quên mật khẩu?" và "Có mã mời?" |
| D07 | Đăng ký (mới, đợt 2) | `/signup` | mã mời, tên đăng nhập, tên hiển thị, mật khẩu hai lần |
| D08 | Đặt lại mật khẩu (mới, đợt 2) | `/reset` | nơi lấy mã, tên đăng nhập, mã đặt lại, mật khẩu mới hai lần |
| D09 | Thẻ của tôi (sửa, đợt 2) | `/my-cards` | ô gõ từ và nút "Gợi ý"; ba câu để chọn, mỗi câu kèm tiếng Việt; câu được chọn điền vào các ô câu, tình huống, ghi chú, cụm cần giấu, đều sửa được; lưu; danh sách thẻ của tôi có sửa, nghe, xóa |

D06 đến D08 theo cùng phong cách giao diện với phần còn lại, có hành tinh phía trên ô nhập. Chưa có bản vẽ cho ba màn này. Mỗi ô có nhãn luôn hiện, lỗi hiện ngay dưới ô bằng màu `bad`; ô mật khẩu có nút hiện hoặc ẩn.

```
F01 Lượt trộn
    D01 -> D02 -> D03 -> ... -> D04
    thoát giữa chừng: các thẻ đã chấm vẫn được lưu

F02 Chỉ trắc nghiệm
    D01 -> D02 -> D03 -> ... -> D04 (ghi rõ số thẻ còn chờ nói)

F03 Nhắc ôn
    bật: D05 -> chọn giờ -> bấm bật -> cho phép thông báo
    nhắc: đến giờ, hôm nay chưa học -> thông báo -> D01
    bị từ chối quyền: giải thích cách bật lại trong cài đặt trình duyệt hoặc điện thoại

F04 Xem trí nhớ
    D01: thẻ chia 4 nhóm theo độ bền: mới học, dưới 1 tuần, 1 tuần đến 1 tháng, trên 1 tháng

F05 Đăng nhập trên một máy
    D06 -> tên đăng nhập và mật khẩu -> gửi tiến độ sẵn có trên máy dưới dạng `seed` -> tải hồ sơ và sự kiện -> D01
    sai tên hoặc mật khẩu: một câu báo chung; dữ liệu trên máy giữ nguyên
    sai 5 lần: khóa 15 phút, câu báo ghi rõ lúc nào thử lại được
    không có mạng: báo lần đăng nhập đầu cần có mạng
    phiên kết thúc về sau (hết hạn, đổi mật khẩu ở máy khác): vẫn học được, đồng bộ tạm dừng, mở D06 với tên đăng nhập điền sẵn

F06 Đăng ký
    D06 -> "Có mã mời?" -> D07 -> mã mời, tên đăng nhập, tên hiển thị, mật khẩu hai lần -> đã đăng nhập -> D05 để chọn mục tiêu học -> D01
    mã mời sai, đã dùng hoặc hết hạn: báo rõ, xin chủ app mã mới
    tên đăng nhập đã có người dùng: báo rõ, giữ các ô khác

F07 Quên mật khẩu
    D06 -> "Quên mật khẩu?" -> D08 giải thích: xin chủ app mã đặt lại -> tên đăng nhập, mã, mật khẩu mới hai lần -> đã đăng nhập; các máy khác bị đăng xuất

F08 Đổi ngôn ngữ
    nút ở D06, hoặc trường ngôn ngữ ở D05 -> mọi màn đổi ngay -> sau khi đăng nhập thì lưu vào hồ sơ, máy khác đổi theo ở lần đồng bộ sau

F09 Sửa hồ sơ
    D05 -> sửa một trường -> lưu trên máy ngay -> gửi khi có mạng; lần sửa muộn hơn thắng

F11 Thêm thẻ
    D09 -> gõ một từ -> "Gợi ý" -> ba câu kèm tiếng Việt -> chọn một -> các ô được điền -> sửa -> lưu -> thẻ có ngay trên máy, gửi khi có mạng -> máy khác nhận ở lần đồng bộ sau
    mất mạng, hết lượt trong ngày, hoặc mô hình lỗi: nút "Gợi ý" mờ đi hoặc báo lý do; người dùng tự điền như hiện nay
    cả ba câu đều không hợp: "Gợi ý lại" xin ba câu khác, tính vào giới hạn ngày
    sửa: bấm vào thẻ trong danh sách -> cùng biểu mẫu -> lưu; xóa để lại dấu xóa để máy khác cũng bỏ

F10 Đăng xuất hoặc xóa tài khoản
    đăng xuất: D05 -> gửi nốt thay đổi chưa gửi (mất mạng: báo số thay đổi sẽ mất) -> xóa mã phiên và dữ liệu học khỏi máy -> D06
    xóa: D05 -> nhập mật khẩu để xác nhận -> máy chủ xóa mọi thứ -> xóa dữ liệu trên máy -> D06
```

Phần nói giữ như hiện nay: nhìn tình huống, nói hoặc thu âm, lật thẻ, nghe mẫu, tự chấm.

## Chỗ dễ sai

- **Hai đáp án cùng đúng:** nhiều cụm có thể vừa một chỗ trống. Phải đọc lại từng cụm, và kiểm thử rằng mỗi `gap` xuất hiện đúng một lần trong câu.
- **Trắc nghiệm làm sai lịch:** cần kiểm thử rằng trả lời trắc nghiệm không đổi `srs`.
- **Đáp án nhảy chỗ khi vẽ lại:** câu hỏi tạo một lần cho mỗi bước, không tạo lại theo từng lần render.
- **Lượt kéo dài mãi:** mỗi thẻ chỉ học lại tối đa 2 lần trong một lượt, sau đó để lịch lo.
- **Thẻ học dở lúc hết lượt:** FSRS hẹn lại sau vài phút. Thẻ đó vào lượt sau, không kéo dài lượt này.
- **App APK vẫn nhắc dù đã học:** đặt sẵn lịch cho 7 ngày tới, và đặt lại sau mỗi lượt để bỏ thông báo của hôm nay.
- **Địa chỉ nhận thông báo hết hạn:** máy chủ gửi bị báo lỗi 404 hoặc 410 thì xóa lời nhắc đó, và app đăng ký lại ở lần mở sau.
- **Địa chỉ nhận thông báo giả:** chỉ chấp nhận địa chỉ của Apple, Google, Mozilla và Microsoft, để không ai dùng máy chủ gọi tới chỗ khác.
- **Học lúc mất mạng:** máy chủ chưa biết nên vẫn có thể nhắc.
- **Gửi trùng:** mạng rớt sau khi máy chủ đã nhận một lô thì máy gửi lại lô đó với cùng id. Máy chủ thấy dấu đã nhận và trả lời "đã nhận rồi", nên không bị cộng hai lần.
- **Gửi tiến độ cũ hai lần:** lô `seed` có id cố định cho mỗi lần đăng nhập trên máy, và dấu đã nhận của nó không bao giờ hết hạn, nên gửi lại sẽ bị bỏ qua.
- **Đồng hồ máy chạy sai:** một lần chấm hoặc một lần sửa hồ sơ ghi nhầm ngày tương lai sẽ thắng mãi. Máy chủ từ chối thời gian vượt quá hiện tại 5 phút và app báo chỉnh lại giờ.
- **Hai máy gửi cùng lúc:** cả hai đọc cùng một số thứ tự. Điều kiện trong giao dịch chỉ cho một bên thắng; bên kia thử lại với số tiếp theo, tối đa 3 lần.
- **Đọc sự kiện trong lúc máy khác đang ghi:** đọc bộ đếm trước, rồi đọc sự kiện tới số đó, cả hai đều đọc nhất quán mạnh (strongly consistent). Mỗi mục sự kiện được ghi trong cùng giao dịch với bộ đếm, nên không thể thiếu mục nào dưới số của bộ đếm.
- **Mục đã hết hạn mà vẫn còn:** TTL của DynamoDB xóa phiên và mã hết hạn khá trễ, có khi vài ngày. Mã nguồn luôn tự kiểm tra thời hạn.
- **Người khác đăng nhập trên máy đang có dữ liệu:** đăng xuất đã xóa dữ liệu trên máy, nên dữ liệu không bị trộn. Máy có dữ liệu học mà chưa từng đăng nhập (từ trước đợt 2) thì lần đăng nhập đầu gửi dữ liệu đó thành `seed` của tài khoản ấy; D06 phải nói rõ điều này.
- **Thời gian trả lời khi đăng nhập:** tên đăng nhập không tồn tại vẫn băm một lần, nên thời gian trả lời không để lộ tên nào có thật.
- **Xóa tài khoản có nhiều dữ liệu:** xóa thông tin đăng nhập, hồ sơ, phiên và lời nhắc trước, trong một bước, nên tài khoản mất ngay. Sau đó xóa sự kiện theo lô 25 mục; hết thời gian thì để lại dấu, lần chạy theo lịch kế tiếp làm nốt.
- **Thiếu bản dịch:** `en.ts` có kiểu của `vi.ts`, thiếu khóa thì `tsc` báo lỗi. Ngoài ra xem từng màn ở cả hai ngôn ngữ với bề rộng 360 px, vì nhãn tiếng Anh thường dài hơn.
- **Số ít, số nhiều tiếng Anh:** "1 card", "2 cards". Câu nào có số đều là hàm, không bao giờ nối chuỗi với số.
- **Lệnh của chủ app chạy nhầm bản:** lệnh bắt buộc có `--stage dev` hoặc `--stage prod`, không có mặc định.
- **Sửa thẻ chung khi có người đang học:** tiến độ gắn với `cardId`, nên sửa câu vẫn giữ lịch ôn. Xóa thẻ chung sẽ ẩn thẻ và lịch của nó ở mọi nơi; nên sửa thay vì xóa.
- **Một thẻ sửa trên hai máy lúc mất mạng:** `updatedAt` muộn hơn thắng, bản kia mất. Chấp nhận được với thẻ riêng của một người; app báo "đã cập nhật từ máy khác" một lần.
- **Sự kiện đến sai thứ tự:** kiểm thử rằng đảo thứ tự các sự kiện vẫn ra cùng một kết quả.
- **Hàng chờ phình to:** chỉ ghi hàng chờ sau khi đã đăng nhập, và xóa khi máy chủ xác nhận.
- **Nhật ký sự kiện không phải bản sao lưu:** thêm nút xuất dữ liệu ra tệp trong D05.
- **Quyền thông báo:** chỉ hỏi khi người dùng bật nhắc ôn, không hỏi lúc mở app.

## Thứ tự làm

1. **Giao diện mới, hai ngôn ngữ và lượt trộn chạy từ đầu đến cuối:** trước hết đổi màu, phông và nút cho cả app theo mục "Giao diện", và khi sửa màn nào thì chuyển câu chữ của màn đó vào `lib/i18n/vi.ts` và `en.ts`; thêm nút đổi ngôn ngữ trong D05 như một cài đặt của máy. Sau đó `round.ts`, `quiz.ts`, D01 đến D04, dạng `choose` và `listen`, lượt 5 hoặc 20 thẻ, kèm kiểm thử. Xong đợt này là đã có cả trắc nghiệm và nói, bằng tiếng Việt hoặc tiếng Anh.
2. **Máy chủ AWS, tài khoản, thẻ và đồng bộ:** `template.yaml`, các bảng, Lambda `api` với đăng ký, đăng nhập, phiên, hồ sơ, thẻ và sự kiện; nạp bộ thẻ chung từ `data/cards.ts`; D09 có gợi ý; các lệnh của chủ app; D05 đến D08; đưa mọi thay đổi trong `store.tsx` qua `applyEvent`. Thử trước với DynamoDB Local, rồi bản `dev`, rồi mới tới `prod`.
3. **Nhắc ôn trên bản web (PC và Android):** manifest, service worker, Lambda `remind` với EventBridge Scheduler, Web Push, mở được khi mất mạng. Thử trên Windows và Android thật. Để sẵn chỗ cho iPhone như mục trên.
4. **App Android và quản lý thẻ:** tệp APK có nhắc ôn không cần mạng; chọn cụm cần giấu cho 72 thẻ, thêm `gap` và `gapAudio`, chế độ chỉ trắc nghiệm, tạm dừng thẻ, biểu đồ mức nhớ, đường học ở tab Hôm nay.
5. **App nghe và so câu bạn nói (tùy chọn):** nhận giọng nói rồi so từng từ bằng `lib/diff.ts` đã có, chỉ gợi ý mức chấm, bạn vẫn là người quyết định. Cần kiểm tra trước: thư viện có chạy với Expo SDK 58 không, có cần bản build riêng thay cho Expo Go không, và giọng nói có bị gửi lên máy chủ của Google hoặc Apple không.

Trước khi đưa bản web lên mạng ở đợt 2:

- [ ] Tách kho git riêng cho dự án.
- [ ] Chuyển các thẻ nhắc đến mức lương và Expensify thành thẻ tự thêm.
- [x] Người dùng tạo tài khoản AWS gói Paid (đã xong trước 2026-12-18).
- [ ] Trên tài khoản đó: bật MFA cho root, không tạo access key cho root, một người dùng riêng để đưa lên mạng, cảnh báo ngân sách 1 USD.
- [ ] Kiểm tra trên tài khoản rằng mức miễn phí vĩnh viễn của CloudFront có áp dụng.
- [ ] Đo thời gian một lần băm mật khẩu trên Lambda; quá 1 giây thì chỉnh bộ nhớ.
- [ ] Nói với người được mời rằng chủ app đọc được dữ liệu học của họ.

## Chưa làm

- iPhone: đã để sẵn chỗ, làm khi cần.
- Xếp hạng, cộng đồng, khu vườn: chỉ có vài người được mời.
- Dạng gõ lại cả câu: phần Nghe chép đã có.
- Đồng bộ bản thu âm.
- Đăng ký tự do, email, đặt lại mật khẩu qua email, đăng nhập bằng Google hoặc Apple.
- Nội dung thẻ bằng tiếng Anh, và ngôn ngữ khác ngoài tiếng Việt và tiếng Anh.
