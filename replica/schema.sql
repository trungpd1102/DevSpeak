-- ĐÃ THAY THẾ (2026-12-18): máy chủ chuyển sang AWS, dữ liệu nằm trong DynamoDB.
-- Thiết kế hiện tại ở dynamodb.md. Tệp này chỉ giữ để tham khảo, không dùng để chạy.
--
-- Máy chủ đồng bộ của DevSpeak, chạy trên Cloudflare D1 (SQLite).
-- Hiện chỉ có một người dùng. Vẫn có user_id để sau này thêm người mà không phải chuyển dữ liệu.
-- Worker tự điền user_id từ khóa đồng bộ, không bao giờ lấy từ dữ liệu thiết bị gửi lên.

-- Nhật ký sự kiện, chỉ thêm, không sửa và không xóa.
create table events (
  -- Thứ tự máy chủ nhận được. Thiết bị dùng số này để biết mình đã tải đến đâu.
  seq integer primary key autoincrement,
  user_id text not null,
  -- Thiết bị tự tạo id. Gửi lại cùng một sự kiện sẽ bị bỏ qua.
  id text not null check (length(id) between 8 and 80),
  device_id text not null check (length(device_id) between 8 and 80),
  type text not null check (type in ('seed', 'grade', 'practice', 'addCard', 'removeCard', 'pauseCard', 'setting')),
  -- Phiên bản cấu trúc của payload, để app cũ nhận ra sự kiện nó chưa hiểu.
  version integer not null default 1 check (version > 0),
  -- Lúc việc xảy ra trên thiết bị, ISO 8601 theo UTC.
  happened_at text not null check (happened_at like '____-__-__T__:__:__%Z'),
  payload text not null check (json_valid(payload)),
  received_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  unique (user_id, id)
);

create index events_by_user on events (user_id, seq);

-- Nơi nhận thông báo nhắc ôn. Mỗi thiết bị bật nhắc là một dòng.
create table reminders (
  -- Địa chỉ nhận thông báo do trình duyệt cấp. Worker chỉ nhận địa chỉ của Apple, Google, Mozilla và Microsoft.
  endpoint text primary key check (endpoint like 'https://%'),
  user_id text not null,
  device_id text not null,
  -- Lần nhắc tiếp theo, giờ UTC. Nhắc xong thì cộng thêm một ngày.
  next_at text not null check (next_at like '____-__-__T__:__:__Z'),
  -- Số phút lệch so với UTC, ví dụ Hà Nội là 420. Dùng để biết "hôm nay" bắt đầu lúc nào.
  utc_offset_minutes integer not null check (utc_offset_minutes between -840 and 840)
);

create index reminders_by_time on reminders (next_at);
create index events_by_time on events (user_id, happened_at);

-- Nhận sự kiện: một câu lệnh cho cả lô, vì D1 miễn phí chỉ cho 50 truy vấn mỗi lần gọi Worker.
-- ?1 là user_id lấy từ khóa, ?2 là mảng JSON đã được Worker kiểm tra.
--
--   insert or ignore into events (user_id, id, device_id, type, version, happened_at, payload)
--   select ?1, value ->> 'id', value ->> 'deviceId', value ->> 'type', value ->> 'version', value ->> 'at', value -> 'payload'
--   from json_each(?2);
--
-- Trả sự kiện: dùng chỉ mục events_by_user.
--
--   select seq, id, device_id, type, version, happened_at, payload
--   from events where user_id = ?1 and seq > ?2 order by seq limit ?3;

-- Cần nhắc ai lúc này: đến giờ và hôm nay chưa học.
--
--   select endpoint from reminders r
--   where next_at <= ?1 and not exists (
--     select 1 from events e
--     where e.user_id = r.user_id and e.type in ('grade', 'practice')
--       and e.happened_at >= strftime('%Y-%m-%dT%H:%M:%SZ', ?1, r.utc_offset_minutes || ' minutes', 'start of day', -r.utc_offset_minutes || ' minutes')
--   );
