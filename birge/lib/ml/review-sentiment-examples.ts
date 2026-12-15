export type ReviewSentiment = 'positive' | 'neutral' | 'negative';
export type ReviewSentimentExample = { text: string; sentiment: ReviewSentiment };

export const reviewSentimentExamples: readonly ReviewSentimentExample[] = [
  // Kazakh — positive
  { text: 'Өте жауапты адам, уақытында келіп көмектесті, рахмет', sentiment: 'positive' },
  { text: 'Тамаша қызмет, бәрі ұқыпты және тез орындалды, ұсынамын', sentiment: 'positive' },
  { text: 'Сенімді көрші, уәдесінде тұрады, байланысқа жылдам шығады', sentiment: 'positive' },
  { text: 'Кітаптар таза, келіскен уақытта алмастырдық, көп рахмет', sentiment: 'positive' },
  { text: 'Сыпайы әрі адал сатушы, бәрі ойдағыдай өтті', sentiment: 'positive' },
  { text: 'Тапсырманы сапалы орындады, бағасы да әділ, ризамын', sentiment: 'positive' },
  { text: 'Жақсы түсіндіреді, сабақ өте пайдалы болды, алғысым шексіз', sentiment: 'positive' },
  { text: 'Көмегі қатты тиді, шын жүректен рахмет айтамын', sentiment: 'positive' },
  { text: 'Керемет адам, бірден жауап берді және мәселені шешіп берді', sentiment: 'positive' },
  { text: 'Бәрі таза, нақты және жылдам, тағы да хабарласамын', sentiment: 'positive' },
  { text: 'Өте сыпайы, келісім бойынша бәрін дәл орындады', sentiment: 'positive' },
  { text: 'Сенуге болатын пайдаланушы, жұмысы өте ұнады', sentiment: 'positive' },
  { text: 'Уақытылы жеткізді, жақсы қарым-қатынас, 5 жұлдыз', sentiment: 'positive' },

  // Russian — positive
  { text: 'Очень ответственный человек, пришёл вовремя и отлично помог, спасибо', sentiment: 'positive' },
  { text: 'Надёжный пользователь, всё честно и быстро, рекомендую', sentiment: 'positive' },
  { text: 'Вежливое общение, договорились за пару минут, всё прошло супер', sentiment: 'positive' },
  { text: 'Качественно выполнил задание, аккуратно и в срок, доволен результатом', sentiment: 'positive' },
  { text: 'Отличный сосед, выручил с покупками, большое спасибо', sentiment: 'positive' },
  { text: 'Вещь в отличном состоянии, соответствует описанию, приятно иметь дело', sentiment: 'positive' },
  { text: 'Быстро отвечает, пунктуальный и доброжелательный, советую всем', sentiment: 'positive' },
  { text: 'Помог разобраться с задачей, всё понятно объяснил, благодарен', sentiment: 'positive' },
  { text: 'Прекрасный опыт обмена, честный и порядочный человек', sentiment: 'positive' },
  { text: 'Всё выполнено идеально, без задержек, обязательно обращусь снова', sentiment: 'positive' },
  { text: 'Замечательный исполнитель, аккуратный и внимательный к деталям', sentiment: 'positive' },
  { text: 'Рекомендую к сотрудничеству, надёжно и спокойно', sentiment: 'positive' },
  { text: 'Спасибо огромное за помощь, очень отзывчивый и добрый человек', sentiment: 'positive' },

  // English — positive
  { text: 'Very reliable and punctual, helped on time, thank you so much', sentiment: 'positive' },
  { text: 'Great communication, honest and polite, highly recommend', sentiment: 'positive' },
  { text: 'Completed the task quickly and accurately, awesome experience', sentiment: 'positive' },
  { text: 'Friendly neighbor, item matched description perfectly, trustworthy', sentiment: 'positive' },
  { text: 'Fast response and smooth exchange, would definitely collaborate again', sentiment: 'positive' },
  { text: 'Helpful, respectful, and delivered exactly as promised', sentiment: 'positive' },
  { text: 'Excellent tutor, clear explanations and patient attitude', sentiment: 'positive' },
  { text: 'Super kind and dependable person, five stars', sentiment: 'positive' },
  { text: 'Everything went smoothly and safely, great member of the community', sentiment: 'positive' },
  { text: 'Really appreciated the quick help, very professional and honest', sentiment: 'positive' },

  // Kazakh — negative
  { text: 'Алдап кетті, алдын ала ақша алып жауап бермей қойды', sentiment: 'negative' },
  { text: 'Уәдесін орындамады, кездесуге келмеді және хабарсыз кетті', sentiment: 'negative' },
  { text: 'Өте дөрекі сөйлесті, сыпайылық жоқ, ұсынбаймын', sentiment: 'negative' },
  { text: 'Қатты кешікті, жұмысы нашар әрі сапасыз орындалды', sentiment: 'negative' },
  { text: 'Өтірік ақпарат жазған, зат бүлінген болып шықты', sentiment: 'negative' },
  { text: 'Сенімсіз адам, бірнеше күн жауап бермеді, уақытымды босқа алды', sentiment: 'negative' },
  { text: 'Алаяқтық белгісі бар, ақшаны қайтармады, сақ болыңыздар', sentiment: 'negative' },
  { text: 'Келісімді бұзды, бағаны соңғы сәтте көтеріп жіберді', sentiment: 'negative' },
  { text: 'Мүлде көмектеспеді, жауапкершілігі жоқ екен', sentiment: 'negative' },
  { text: 'Нашар тәжірибе, хаттарды оқып үнсіз қалады', sentiment: 'negative' },
  { text: 'Спам жіберіп мазалады, пайдасыз хабарламалар', sentiment: 'negative' },
  { text: 'Қорлады және қоқан-лоқы көрсетті, өте жаман адам', sentiment: 'negative' },
  { text: 'Тапсырманы аяқтамай тастап кетті, көңілім қалды', sentiment: 'negative' },

  // Russian — negative
  { text: 'Обманул, взял предоплату и перестал отвечать, мошенник', sentiment: 'negative' },
  { text: 'Не пришёл на встречу, подвёл в последний момент, ненадёжный', sentiment: 'negative' },
  { text: 'Очень грубый и хамский тон, неприятно общаться, не рекомендую', sentiment: 'negative' },
  { text: 'Сильно опоздал, работу сделал плохо и неаккуратно', sentiment: 'negative' },
  { text: 'Товар оказался сломанным, описание не соответствует правде', sentiment: 'negative' },
  { text: 'Пропал после договорённости, игнорирует сообщения, потратил время зря', sentiment: 'negative' },
  { text: 'Кинул с оплатой, нарушил условия, будьте осторожны', sentiment: 'negative' },
  { text: 'Ужасный опыт, безответственный исполнитель, полное разочарование', sentiment: 'negative' },
  { text: 'Навязывает спам и постороннюю рекламу вместо помощи', sentiment: 'negative' },
  { text: 'Оскорблял в чате и угрожал, категорически не советую', sentiment: 'negative' },
  { text: 'Задачу не выполнил, деньги возвращать отказался', sentiment: 'negative' },
  { text: 'Не отвечает сутками, срывает сроки, очень плохо', sentiment: 'negative' },
  { text: 'Обман и пустые обещания, доверять нельзя', sentiment: 'negative' },

  // English — negative
  { text: 'Scammed me, took prepayment and blocked my messages', sentiment: 'negative' },
  { text: 'Never showed up to the meeting, completely unreliable and ghosted', sentiment: 'negative' },
  { text: 'Very rude and disrespectful behavior, do not recommend', sentiment: 'negative' },
  { text: 'Arrived very late and did a terrible sloppy job', sentiment: 'negative' },
  { text: 'Item was broken and fake, misleading description', sentiment: 'negative' },
  { text: 'Ignored messages for days and wasted my time, disappointed', sentiment: 'negative' },
  { text: 'Broke our agreement and demanded extra money at the end', sentiment: 'negative' },
  { text: 'Harassed and threatened me in chat, unsafe user', sentiment: 'negative' },
  { text: 'Sent spam links instead of helping, awful experience', sentiment: 'negative' },
  { text: 'Did not finish the work and refused to cooperate, bad attitude', sentiment: 'negative' },

  // Kazakh — neutral
  { text: 'Қалыпты өтті, ерекше мәселе де, артықшылық та байқамадым', sentiment: 'neutral' },
  { text: 'Орташа деңгейде, аздап кешікті бірақ бәрі бітті', sentiment: 'neutral' },
  { text: 'Жаман емес, әдеттегідей сөйлестік', sentiment: 'neutral' },
  { text: 'Келісім орындалды, жалпы қалыпты тәжірибе', sentiment: 'neutral' },
  { text: 'Кейбір сәттерде баяу жауап берді, бірақ нәтижесі орташа', sentiment: 'neutral' },
  { text: 'Әдеттегі алмасу болды, айтарлықтай ештеңе жоқ', sentiment: 'neutral' },

  // Russian — neutral
  { text: 'Прошло нормально, без особых плюсов и минусов', sentiment: 'neutral' },
  { text: 'Средний опыт, немного задержались, но в итоге договорились', sentiment: 'neutral' },
  { text: 'В целом всё ок, обычное общение и стандартный результат', sentiment: 'neutral' },
  { text: 'Неплохо, но можно было отвечать чуть быстрее', sentiment: 'neutral' },
  { text: 'Сделка состоялась, ничего особенного, обычно', sentiment: 'neutral' },
  { text: 'Нормально сработали, есть мелкие нюансы, но терпимо', sentiment: 'neutral' },

  // English — neutral
  { text: 'Everything was okay, average experience overall', sentiment: 'neutral' },
  { text: 'Standard exchange, nothing special to highlight', sentiment: 'neutral' },
  { text: 'Slightly slow reply, but the deal went through fine', sentiment: 'neutral' },
  { text: 'Normal interaction, neither great nor bad', sentiment: 'neutral' },
  { text: 'Decent enough, met basic expectations', sentiment: 'neutral' },
  { text: 'Fairly routine transaction, went as expected', sentiment: 'neutral' },
];
