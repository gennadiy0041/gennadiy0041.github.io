---
name: "Let Me Finish"
tagline: { ru: "Находит в записи звонка места, где телефонный бот принял паузу за конец фразы и перебил человека", en: "Finds the moments in a call when a phone bot took a pause for the end of a sentence and talked over the caller" }
event: { ru: "Innovate for Inclusion 2", en: "Innovate for Inclusion 2" }
date: 2026-12-26
period: { ru: "декабрь 2026", en: "December 2026" }
status: { ru: "Работает онлайн, код открыт", en: "Live, open source" }
result: { ru: "", en: "" }
team: { ru: "Геннадий, вместе с ИИ-агентом Claude, который написал большую часть кода и текстов", en: "Gennadiy, with the Claude AI agent, which wrote most of the code and the texts" }
problem: { ru: "Телефонные боты считают короткую тишину концом фразы. Для людей, которые заикаются, это значит, что их не дослушают: в исследовании 2023 года голосовой помощник обрывал в среднем 23,8% их фраз при цели 3%.", en: "Phone bots treat a short silence as the end of a sentence. For people who stutter it means not being heard: in a 2023 study a voice assistant cut off 23.8% of their utterances on average, against a target of 3%." }
did:
  ru: |
    - Страница разбирает двухканальную запись звонка, отмечает каждое вступление бота и показывает, сколько до этого молчал человек и что дало бы более долгое ожидание.
    - Правило работает по звуку, без расшифровки и без ИИ, поэтому одинаковый звонок всегда даёт одинаковый ответ.
    - Запись не уходит из браузера, в конце получается отчёт, который можно распечатать.
    - План замера и цель записаны заранее, все результаты открыты.
  en: |
    - The page reads a two-channel recording of a call, marks every start of the bot, and shows how long the caller had been silent and what a longer wait would change.
    - The rule works from the sound alone, without a transcript and without AI, so the same call always gives the same answer.
    - The recording stays in the browser, and the result is a report that can be printed.
    - The measurement plan and the target were written down first, and all results are public.
outcome: { ru: "На 140 тестовых звонках правило нашло 120 перебиваний, 7 из 127 тревог ошибочны. Цель 0,95 не достигнута, поэтому страница названа экспериментальной. Люди с нарушениями речи её ещё не проверяли.", en: "On 140 test calls the rule found 120 of the cut-ins, and 7 of its 127 alarms were wrong. That misses the target of 0.95, so the page calls itself experimental. No person with a speech disability has tested it yet." }
stack: [ "JavaScript", "Web Audio API", "Node.js", "Python", "Claude Code" ]
metrics:
  - { value: "120/140", label: { ru: "перебиваний найдено в тестовых звонках на пяти языках", en: "cut-ins found in test calls in five languages" } }
  - { value: "7/127", label: { ru: "тревог оказались ошибочными", en: "alarms were wrong" } }
links:
  - { label: { ru: "Открыть страницу", en: "Open the page" }, url: "https://gennadiy0041.github.io/let-me-finish/", kind: demo }
  - { label: { ru: "Код на GitHub", en: "Code on GitHub" }, url: "https://github.com/gennadiy0041/let-me-finish", kind: repo }
  - { label: { ru: "Видео, 4 минуты, на английском", en: "Video, 4 minutes" }, url: "https://youtu.be/8ab_8c7XRfE", kind: video }
cover: ./media/let-me-finish/cover.webp
coverAlt: { ru: "Плакат «Who interrupted whom?»: человек делает паузу перед номером, и бот вступает раньше времени", en: "Poster ‘Who interrupted whom?’: the caller pauses before a number and the bot starts too early" }
size: sm
order: 3
featured: true
achievements: []
---
