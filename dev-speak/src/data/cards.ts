import { SHARED_OWNER, type Card, type TopicId } from '../shared/types.ts';

export type { TopicId };
export type CardItem = Card;

type Row = [vi: string, en: string, note: string];

type DeckTopic = Exclude<TopicId, 'mine'>;

const DECK_TOPICS: DeckTopic[] = ['client', 'standup', 'review', 'explain', 'fintech', 'casual', 'daily', 'interview'];

const ROWS: Record<DeckTopic, Row[]> = {
  client: [
    ['Mở đầu cuộc gọi, hỏi khách muốn giải quyết gì trước', "Before we get into the details, what's the main problem you're trying to solve?", 'Hỏi vấn đề trước, giải pháp sau. Nhấn vào "main problem".'],
    ['Bạn chưa nghe rõ, nhờ khách nói lại phần cuối', 'Sorry, I missed the last part. Could you say that again?', 'Chỉ rõ phần bị lỡ nghe chuyên nghiệp hơn là chỉ nói "Sorry?".'],
    ['Tóm lại để chắc là hiểu đúng', "Let me make sure I've got this right: the export fails only for large files?", '"I\'ve got this right" = tôi hiểu đúng.'],
    ['Xin vài giây suy nghĩ', 'Good question. Give me a second to think about that.', 'Dùng câu này thay cho im lặng hoặc "ờ...".'],
    ['Chưa biết câu trả lời, hẹn phản hồi trong ngày', "I don't know off the top of my head, but I'll get back to you by end of day.", '"Off the top of my head" = nói ngay mà không cần tra.'],
    ['Báo tin xấu: sẽ trễ hai ngày', "Heads up: this is going to take two more days. Here's why.", 'Báo sớm, nói con số, rồi đưa lý do.'],
    ['Khách thêm việc ngoài phạm vi, bạn từ chối khéo', "I'm happy to do that, but it's outside what we agreed on. Want me to quote it separately?", '"Quote" ở đây là báo giá.'],
    ['Đề nghị làm phần nhỏ trước', 'How about we start with the smallest version and go from there?', '"Go from there" = rồi tính tiếp từ đó.'],
    ['Hỏi khách cái gì gấp nhất', 'If you could only fix one thing this week, what would it be?', 'Câu hỏi rất tốt để tìm ưu tiên thật.'],
    ['Kết thúc cuộc gọi, chốt việc tiếp theo', "So, next steps: I'll send a short plan tomorrow, and you'll share the logs. Sound good?", '"Sound good?" là cách chốt tự nhiên.'],
  ],
  standup: [
    ['Hôm qua xong phần đăng nhập, hôm nay viết test', "Yesterday I wrapped up the login flow. Today I'm writing tests for it.", '"Wrap up" = hoàn tất.'],
    ['Đang kẹt vì chờ API', "I'm blocked on the API. I need the new endpoint before I can move forward.", '"Blocked on" + thứ mình đang chờ.'],
    ['Việc lâu hơn dự kiến', 'This is taking longer than I expected, mostly because of the date handling.', 'Thêm lý do ngắn để người nghe không phải hỏi.'],
    ['Gần xong, chỉ còn chỗ lặt vặt', "I'm almost done. Just tying up a few loose ends.", '"Loose ends" = mấy việc nhỏ còn sót.'],
    ['Không có gì cản trở', 'No blockers on my end.', '"On my end" = phía tôi.'],
    ['Nhờ ai đó xem PR hôm nay', "Could someone take a look at my PR today? It's a small one.", 'Nói rõ PR nhỏ sẽ dễ được nhận hơn.'],
    ['Muốn bàn riêng sau họp', "Let's take this offline. I'll ping you after standup.", '"Take it offline" = bàn riêng sau.'],
    ['Đang điều tra lỗi, chưa rõ nguyên nhân', "I'm still digging into the crash. I can reproduce it, but I don't have a root cause yet.", '"Dig into" = đào sâu tìm hiểu.'],
    ['Đổi ưu tiên vì có lỗi trên production', 'I had to switch gears yesterday because of a production issue.', '"Switch gears" = chuyển sang việc khác.'],
  ],
  review: [
    ['Góp ý nhỏ, không bắt buộc sửa', 'Nit: could we rename this to make the intent clearer?', '"Nit" báo rằng góp ý này không chặn merge.'],
    ['Hỏi lý do chọn cách này', "What's the reasoning behind doing this in the component instead of the hook?", 'Nhẹ hơn "Why did you do this?".'],
    ['Lo code lỗi khi danh sách rỗng', 'What happens here if the list is empty?', 'Hỏi bằng câu hỏi để tác giả tự thấy lỗi.'],
    ['Duyệt PR', 'Looks good to me. Nice cleanup!', 'Viết tắt trong chat: LGTM.'],
    ['Đồng ý và sẽ sửa', "Good catch. I'll fix that.", '"Good catch" = bạn tinh mắt đấy.'],
    ['Không đồng ý một cách lịch sự', "I see where you're coming from, but I'd rather keep them separate. Here's my thinking.", 'Thừa nhận trước, rồi mới phản biện.'],
    ['Đề nghị để lại làm PR sau', "That's a fair point, but it's out of scope for this PR. I'll open a follow-up.", '"Follow-up" = việc hoặc PR tiếp theo.'],
    ['Có thể làm vỡ chỗ khác', "I'm worried this could break the offline flow. Did we test that?", '"We" nghe cùng phe hơn "you".'],
    ['Phần này khó đọc', 'I had a hard time following this part. Could we split it up?', 'Nói về trải nghiệm của mình, không chê tác giả.'],
  ],
  explain: [
    ['Nói nguyên nhân gốc của lỗi', "The root cause is that we're reading the size before the image finishes loading.", 'Cấu trúc gọn: The root cause is that...'],
    ['Nêu cái được và mất', "The trade-off is that it's faster, but it uses more memory.", '"Trade-off" là từ cần dùng thành phản xạ.'],
    ['Đưa khuyến nghị giữa hai cách', "We have two options. I'd go with the first one because it's easier to roll back.", '"I\'d go with" = tôi sẽ chọn.'],
    ['Giải thích bằng lời đơn giản', 'In plain English, the app is asking the same question fifty times.', 'Hợp khi nói với người không làm kỹ thuật.'],
    ['Nói về trường hợp hiếm', "It's an edge case, but when it happens, people lose their data.", 'Nêu hậu quả, không chỉ nêu độ hiếm.'],
    ['Đây chỉ là cách tạm', 'This is a band-aid. It stops the bleeding, but we still need a real fix.', '"Band-aid" = miếng vá tạm.'],
    ['Không đáng làm lúc này', "It's doable, but I don't think it's worth it right now.", '"Doable" = làm được.'],
    ['Nói mức độ chắc chắn', "I'm about eighty percent sure. I'd like to confirm it with a quick test.", 'Nói mức tự tin giúp khách tin bạn hơn.'],
    ['AI viết code này và bạn đã kiểm tra', 'I used AI for the first draft, then I reviewed it and tested the edge cases myself.', 'Nói thẳng, kèm việc bạn chịu trách nhiệm.'],
  ],
  fintech: [
    ['Khoản chi bị gửi hai lần', 'The same expense was submitted twice, so it got flagged as a duplicate.', '"Flag" = đánh dấu để xem lại.'],
    ['Người duyệt bị xóa làm quy trình kẹt', 'When an approver leaves the workspace, their reports get stuck.', '"Get stuck" = bị kẹt.'],
    ['Hỏi ai là người duyệt cuối', 'Who has the final say on reports over a thousand dollars?', '"Have the final say" = có quyền quyết định cuối.'],
    ['Số tiền không khớp', "The totals don't match. We're off by one cent because of rounding.", '"Off by" = lệch một khoảng.'],
    ['Cần lưu lại ai đã đổi gì', 'We need an audit trail, so we can see who changed what and when.', '"Audit trail" = lịch sử thay đổi để kiểm tra.'],
    ['Hoàn tiền cho nhân viên', 'Once the report is approved, the employee gets reimbursed.', 'Phát âm: ree-im-BURST.'],
    ['Tránh trừ tiền hai lần khi gọi lại', "If the request is retried, we have to make sure we don't charge them twice.", 'Đây là ý của "idempotent" nói bằng lời thường.'],
    ['Hóa đơn bị mờ, không đọc được', 'The receipt is too blurry to read, so someone has to enter it by hand.', 'receipt: chữ p câm, đọc là rih-SEET.'],
  ],
  casual: [
    ['Rủ ai đó xem lỗi cùng', 'Got a minute? This bug is driving me nuts.', '"Drive me nuts" = làm tôi phát điên. Thân mật.'],
    ['Nó tự nhiên chạy được', "It just works now. No idea why, and I'm scared to touch it.", 'Câu đùa quen thuộc của dân lập trình.'],
    ['Chê code cũ rối', 'This file is a hot mess. Whoever wrote it... oh wait, it was me.', '"Hot mess" = một mớ hỗn độn. Chỉ dùng khi thân.'],
    ['Đưa thẳng lên, không chờ nữa', "Screw it, let's ship it and see what breaks.", 'Suồng sã. Không dùng với khách.'],
    ['Mất cả chiều cho một lỗi vặt', 'I spent all afternoon on a typo. Classic.', '"Classic" = đúng kiểu thường gặp.'],
    ['Đồng tình mạnh', 'Yeah, hard agree. That API is a pain to work with.', '"A pain" = rất phiền.'],
    ['Nói thật lòng trong chat', "To be honest, I'd just rewrite it.", 'Trong chat viết TBH. Hay gặp thêm: IMO, AFAIK, FWIW.'],
    ['Bàn chuyện vặt quá lâu', "I think we're bikeshedding. Let's just pick one and move on.", '"Bikeshedding" = tranh cãi chuyện nhỏ nhặt.'],
    ['Khen giải pháp hay', "Oh, that's slick. I'm totally stealing that.", '"Slick" = gọn và hay.'],
    ['Lỗi chỉ có trên máy người khác', 'Weird, it works on my machine.', 'Câu meme kinh điển, thường nói đùa.'],
  ],
  daily: [
    ['Đáp lại "How\'s it going?"', "Pretty good, can't complain. How about you?", 'Đây là câu chào, không cần kể chi tiết.'],
    ['Hỏi cuối tuần của đồng nghiệp', 'Did you do anything fun over the weekend?', 'Câu mở chuyện quen thuộc đầu tuần.'],
    ['Kể cuối tuần ở nhà nghỉ', 'Not much. I mostly stayed in and caught up on sleep.', '"Catch up on sleep" = ngủ bù.'],
    ['Nói về trời nóng ở Hà Nội', "It's crazy hot in Hanoi right now. I'm basically living next to the fan.", '"Crazy hot" = nóng kinh khủng.'],
    ['Xin lỗi vì vào họp muộn', "Sorry I'm late, my last call ran over.", '"Run over" = kéo dài quá giờ.'],
    ['Phải đi bây giờ', "I've got to run. Talk to you tomorrow!", '"Got to" đọc nhanh thành "gotta".'],
    ['Âm thanh bị ngắt quãng', "You're breaking up a little. Can you hear me okay?", '"Break up" ở đây là mất tiếng.'],
    ['Giới thiệu Tết với người nước ngoài', 'Next week is Tet, our Lunar New Year. Pretty much the whole country shuts down.', '"Shut down" = đóng cửa, nghỉ hết.'],
  ],
  interview: [
    ['Giới thiệu bản thân trong một câu', "I'm a full-stack developer with six years of experience, mostly in React and React Native.", 'Nói ngắn, rồi dừng để họ hỏi.'],
    ['Kể việc tự hào nhất', "The one I'm most proud of is a bug that nobody could reproduce at first.", 'Mở đầu tạo tò mò trước khi kể.'],
    ['Nói về đóng góp Expensify', "I've been contributing to Expensify's open-source app since 2024, with over a hundred pull requests merged.", 'Nói "contributing to", không nói "working at".'],
    ['Kể một lần bạn sai', 'I got that one wrong at first. What I learned was to check the assumption before writing code.', 'Nhận lỗi, rồi nói bài học cụ thể.'],
    ['Cần thêm thông tin trước khi trả lời', 'Can I ask a couple of questions before I jump in?', '"Jump in" = bắt tay vào làm.'],
    ['Vừa nghĩ vừa nói', 'Let me think out loud for a moment.', 'Người phỏng vấn muốn nghe cách bạn nghĩ.'],
    ['Hỏi lại về nhóm', 'What does a good first three months look like in this role?', 'Câu hỏi ngược tốt cho cuối buổi.'],
    ['Nói về mức lương mong muốn', "I'm looking for something around three thousand a month, depending on the scope.", 'Nói con số rồi dừng lại.'],
    ['Nói về múi giờ', "I'm in Hanoi, so I can overlap with your mornings, but I don't work nights.", 'Đổi "mornings" theo múi giờ của khách.'],
  ],
};

/** The server's copy is newer than this once the owner edits a shared card, so the download wins. */
export const BUILT_IN_AT = '2026-12-18T00:00:00.000Z';

const byTopic = DECK_TOPICS.map((topic) =>
  ROWS[topic].map(
    ([vi, en, note], i): CardItem => ({ id: `${topic}-${i + 1}`, topic, vi, en, note, owner: SHARED_OWNER, updatedAt: BUILT_IN_AT }),
  ),
);

/**
 * The first-start copy of the server's shared cards. Interleaved across topics,
 * so consecutive new cards never drill one situation in a block.
 */
export const DECK: CardItem[] = Array.from(
  { length: Math.max(...byTopic.map((list) => list.length)) },
  (_, i) => byTopic.flatMap((list) => list.slice(i, i + 1)),
).flat();
