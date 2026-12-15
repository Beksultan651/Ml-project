// Fictional evaluation samples kept separate from report-triage training data.
export const reportHoldout = {
  kk: {
    threat: ['Сатып алушы мені сабақтан соң ұрамын деп қорқытты', 'Жеке хатта күш көрсетемін дейді'],
    fraud: ['Құпия банк кодын сұрап, жасанды төлем парағын жіберген', 'Алдын ала ақшасын алған соң затты жібермеді'],
    spam: ['Бірдей жарнаманы чатқа он рет жіберіпті', 'Күн сайын қайта-қайта каналға шақыру түседі'],
    abuse: ['Топ ішінде атымды атап балағаттап кетті', 'Көршімнің сырт келбетін мазақ қылып отыр'],
    other: ['Суретке бассам ештеңе ашылмайды', 'Жай тексеретін нәрсе бар'],
  },
  ru: {
    threat: ['Пишет, что будет подкарауливать и угрожает ударить', 'В личку пришли угрозы избить после встречи'],
    fraud: ['Продавец получил предоплату, заблокировал меня и пропал', 'Отправил фальшивый чек вместо перевода'],
    spam: ['Весь раздел забит одинаковыми рекламными объявлениями', 'Каждый день присылают дубликаты приглашений'],
    abuse: ['Меня обзывают и высмеивают в переписке', 'Участник написал оскорбления в адрес моей семьи'],
    other: ['У фотографии не тот цвет', 'Заявку послал в неправильный раздел'],
  },
  en: {
    threat: ['Someone threatened physical violence against me after pickup', 'The owner told me: “I will hurt you at school”'],
    fraud: ['They took a deposit and sent a fake receipt', 'The courier asked me for a bank code to get my payment'],
    spam: ['Duplicate adverts keep flooding our feed', 'Unsolicited channel invites keep arriving every morning'],
    abuse: ['Seller mocked my family and called us names', 'Other members received personal insults about their appearance'],
    other: ['My bus was late to the meeting', 'Nothing happens when I tap on the photo'],
  },
} as const;
