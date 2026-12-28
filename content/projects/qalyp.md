---
name: "Qalyp"
tagline: { ru: "Проверяет студенческую работу до сдачи: оформление по методичке вуза, источники и законы Казахстана", en: "Checks a student paper before it is handed in: formatting by the university's guideline, sources and laws of Kazakhstan" }
event: { ru: "Пилот в Кокшетауском университете имени Абая Мырзахметова", en: "Pilot at Abai Myrzakhmetov Kokshetau University" }
date: 2026-12-02
period: { ru: "сентябрь–декабрь 2026", en: "September–December 2026" }
status: { ru: "Бесплатный пилот в университете до 30 июня 2027", en: "Free pilot at a university until 30 June 2027" }
result: { ru: "Победа на AI Pizza Pitch", en: "Won AI Pizza Pitch" }
team: { ru: "Геннадий, вместе с ИИ-агентом Claude Code, который написал почти весь код", en: "Gennadiy, with the Claude Code AI agent, which wrote almost all of the code" }
problem: { ru: "Работу часто возвращают из-за полей, списка источников или закона, который уже не действует. У каждого вуза своя методичка, и проверяют по ней вручную. Чат-бот при этом может уверенно назвать источник или статью закона, которых нет.", en: "Papers are often sent back because of margins, the reference list or a law that is no longer in force. Every university has its own guideline, and staff compare papers with it by hand. A chatbot, meanwhile, can confidently name a source or an article of law that does not exist." }
did:
  ru: |
    - Оформление проверяет обычный код прямо в браузере: студент открывает .docx, выбирает правила вуза и сразу видит замечания, у большинства указан пункт методички. Поля, шрифт, интервалы, отступы и подписи можно исправить автоматически и сохранить новую копию.
    - ИИ читает методичку вуза один раз и выписывает правила с цитатами. Человек может их проверить.
    - Законы: ссылки на нормы сверяются с 333 актами Казахстана и их датами. Если акт утратил силу, программа называет действующий.
    - Источники: отдельная проверка ищет записи в Crossref, OpenAlex и собственном индексе из 195 756 казахстанских записей.
    - С согласия студента ИИ читает введение, заключение и список источников и даёт подсказки. Они помечены как подсказки ИИ, решение принимает человек.
  en: |
    - Plain code checks the formatting right in the browser: the student opens a .docx, chooses the university's rules and sees the remarks at once, most of them with a clause of the guideline. Margins, fonts, spacing, indents and captions can be corrected automatically and saved as a new copy.
    - AI reads a university's guideline once and writes out the rules with quotes. A person can check them.
    - Laws: legal citations are compared with 333 acts of Kazakhstan and their dates. If an act is no longer in force, the program names the one that is.
    - Sources: a separate check looks for the records in Crossref, OpenAlex and its own index of 195,756 records from Kazakhstan.
    - If the student agrees, AI reads the introduction, the conclusion and the reference list and gives hints. They are marked as AI hints, and a person decides.
outcome: { ru: "Со 2 декабря 2026 года Qalyp открыт в учебной системе Кокшетауского университета имени Абая Мырзахметова, это бесплатный пилот. С 3 по 17 декабря было 19 проверок; сколько людей ими воспользовалось, неизвестно. Результаты замеров открыты вместе с промахами: поддельный источник программа пока замечает чуть чаще чем в половине случаев.", en: "Since 2 December 2026 Qalyp has been open in the learning system of Abai Myrzakhmetov Kokshetau University as a free pilot. There were 19 checks from 3 to 17 December; the number of people is unknown. The test results are public together with the misses: so far the program notices a fake source only slightly more than half of the time." }
stack: [ "JavaScript", "Node.js", "Express", "Claude API", "OOXML (.docx)", "Crossref API", "OpenAlex API", "Railway", "Claude Code" ]
metrics:
  - { value: "164/166", label: { ru: "ошибочных ссылок на закон замечено, на 686 верных ни одной красной пометки (тот же набор, на котором код поправляли)", en: "faulty legal citations noticed, no red mark on 686 correct ones (the same set the code was corrected on)" } }
  - { value: "54/98", label: { ru: "поддельных источников замечено; из 56 тревог верны 54", en: "fake sources noticed; 54 of 56 alarms were right" } }
  - { value: "61/68", label: { ru: "параметров оформления ИИ нашёл в 7 методичках, ошибочных нет", en: "formatting values AI found in 7 guidelines, none of them wrong" } }
  - { value: "333", label: { ru: "закона Казахстана с датами, 31 352 статьи", en: "acts of Kazakhstan with their dates, 31,352 articles" } }
links:
  - { label: { ru: "Открыть Qalyp", en: "Open Qalyp" }, url: "https://qalyp.up.railway.app", kind: demo }
  - { label: { ru: "Проверить ответ ИИ: действует ли закон", en: "Citation Desk: is this law still in force?" }, url: "https://qalyp.up.railway.app/agent/", kind: demo }
  - { label: { ru: "Замеры вместе с промахами", en: "Test results, misses included" }, url: "https://qalyp.up.railway.app/proof", kind: link }
  - { label: { ru: "Видео, 2:36, на английском", en: "Video, 2:36" }, url: "https://youtu.be/cqhUfmyHU1k", kind: video }
cover: ./media/qalyp/cover.webp
coverAlt: { ru: "Главная страница Qalyp: пример фразы со ссылкой на Налоговый кодекс 2017 года и ответ «Утратил силу»", en: "Qalyp home page in Russian: a sentence that cites the 2017 Tax Code and the answer ‘No longer in force’" }
gallery:
  - { src: ./media/qalyp/2.webp, caption: { ru: "Citation Desk: вставляешь ответ чат-бота и видишь, какие законы в нём уже не действуют", en: "Citation Desk: paste a chatbot answer and see which laws in it are no longer in force" } }
  - { src: ./media/qalyp/3.webp, caption: { ru: "Замена из базы: старая и действующая статья рядом, принимает или отклоняет человек", en: "A replacement from the database: the old and the current article side by side; a person accepts or dismisses it" } }
  - { src: ./media/qalyp/1.webp, caption: { ru: "Открытые замеры: что измерено, на каких данных и чего числа не говорят", en: "Open test results: what was measured, on which data, and what the numbers do not say" } }
size: xl
order: 1
featured: true
achievements: []
---
