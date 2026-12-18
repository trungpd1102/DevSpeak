export type SpeakingTopic = {
  id: string;
  title: string;
  vi: string;
  /** Three guiding questions; each gets a third of the round. */
  questions: [string, string, string];
  starters: string[];
};

const ENGINEERING: SpeakingTopic['questions'] = [
  'What was the problem?',
  'Why did you solve it this way?',
  'What could go wrong?',
];

export const SPEAKING_TOPICS: SpeakingTopic[] = [
  { id: 'today', title: 'Something you worked on today', vi: 'Một việc bạn làm hôm nay', questions: ENGINEERING, starters: ['Today I worked on...', 'The tricky part was...', 'If I had more time, I would...'] },
  { id: 'receipt', title: 'The receipt photo that cropped wrong', vi: 'Lỗi ảnh hóa đơn bị cắt sai', questions: ENGINEERING, starters: ['Users were taking photos of receipts, and...', 'The root cause was...', 'To be sure it was fixed, I...'] },
  { id: 'intro', title: 'Introduce yourself to a new client', vi: 'Giới thiệu bản thân với khách mới', questions: ['Who are you and what do you do?', 'What have you built that matters to them?', 'How do you like to work?'], starters: ["I'm a full-stack developer based in...", 'Most recently, I...', 'You can expect me to...'] },
  { id: 'approver', title: 'Approvals that broke when someone left', vi: 'Quy trình duyệt hỏng khi người duyệt bị xóa', questions: ENGINEERING, starters: ['In an expense app, every report needs...', 'What we missed was...', 'To be safe, I also tested...'] },
  { id: 'ai', title: 'How you check code that AI wrote', vi: 'Cách bạn kiểm tra code do AI viết', questions: ['What do you let AI do?', 'What do you always check yourself?', 'When was it wrong, and how did you notice?'], starters: ['I usually let it...', 'The first thing I look at is...', 'One time, it looked fine, but...'] },
  { id: 'delay', title: 'Tell a client you will be late', vi: 'Báo khách là sẽ trễ', questions: ["What's late, and by how much?", 'Why did it happen?', 'What are their options now?'], starters: ['I wanted to let you know early that...', 'What I underestimated was...', 'We can either... or...'] },
  { id: 'weekend', title: 'Your last weekend', vi: 'Cuối tuần vừa rồi của bạn', questions: ['What did you do?', 'What was the best part?', 'What are you doing next weekend?'], starters: ['Nothing too crazy, I just...', 'The best part was probably...', "I'm thinking about..."] },
  { id: 'refactor', title: 'A refactor that was worth it', vi: 'Một lần refactor đáng công', questions: ['What was painful about the old code?', 'How did you change it safely?', 'How do you know it was worth it?'], starters: ['Every time we touched it...', 'I split it into...', 'Since then, ...'] },
  { id: 'scope', title: 'A client asks for "one small extra thing"', vi: 'Khách xin thêm "một việc nhỏ"', questions: ['What are they asking for?', 'What does it really cost?', 'What do you suggest instead?'], starters: ['I get why you want this...', 'It looks small, but...', 'What I would suggest is...'] },
  { id: 'duplicate', title: 'Catching duplicate expenses', vi: 'Phát hiện khoản chi trùng', questions: ['Why do duplicates happen?', 'How should the app show them?', 'What if it flags the wrong one?'], starters: ['It usually happens when...', 'I would rather show... than...', 'A false alarm is annoying because...'] },
  { id: 'hanoi', title: 'Show a visitor around Hanoi', vi: 'Dẫn bạn nước ngoài đi Hà Nội', questions: ['Where would you take them first?', 'What should they eat?', 'What might surprise them?'], starters: ['First, I would take you to...', 'You have to try...', 'Crossing the street is...'] },
  { id: 'disagree', title: 'A time you disagreed with a teammate', vi: 'Một lần bạn không đồng ý với đồng nghiệp', questions: ['What did you disagree about?', 'How did you talk it through?', 'What would you do differently?'], starters: ['We had two ideas about...', 'I could see their point, because...', 'Looking back, ...'] },
];
