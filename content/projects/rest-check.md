---
name: "Rest Check"
tagline: { ru: "Сколько очков стоит день отдыха в американском футболе: 7 192 матча с 1999 года", en: "What is an NFL rest day worth? 7,192 games since 1999" }
event: { ru: "Анализ открытых данных", en: "Open data analysis" }
date: 2026-12-25
period: { ru: "декабрь 2026", en: "December 2026" }
status: { ru: "Работает онлайн, код открыт", en: "Live, open source" }
result: { ru: "", en: "" }
team: { ru: "Геннадий поставил задачу, почти весь код и текст написал ИИ-агент Claude", en: "Gennadiy set the task; the Claude AI agent wrote almost all of the code and text" }
problem: { ru: "Когда выходит расписание НФЛ, болельщики складывают дни отдыха и спорят, кого обидели. Но сумма дней не говорит, сколько этот отдых стоит в очках.", en: "When the NFL schedule comes out, people add up rest days and argue about who was treated unfairly. A day total does not say what the rest is worth in points." }
did:
  ru: |
    - Модель объясняет разницу в счёте силой команд, домашним полем и отдыхом перед матчем.
    - Для каждой команды и сезона с 1999 года страница показывает, сколько стоил отдых, и насколько неточна оценка.
    - Метод проверен перемешиванием дней отдыха и сверен с опубликованным исследованием 2024 года.
  en: |
    - The model explains the final margin by team strength, home field and rest before the game.
    - For every team and season since 1999 the page shows what the rest was worth and how uncertain that is.
    - The method was checked by shuffling the rest days and compared with a study published in 2024.
outcome: { ru: "До 2011 года неделя без игры давала около 2,2 очка. С 2011 года оценка 0,6, и данные не отличают её от нуля.", en: "Before 2011 a bye week was worth about 2.2 points. Since 2011 the estimate is 0.6, and the data cannot tell it from zero." }
stack: [ "Python", "pandas", "SciPy", "JavaScript", "SVG", "Claude Code" ]
metrics:
  - { value: "2.2 → 0.6", label: { ru: "очка за неделю отдыха до и после 2011 года", en: "points for a bye week before and since 2011" } }
links:
  - { label: { ru: "Открыть Rest Check", en: "Open Rest Check" }, url: "https://gennadiy0041.github.io/rest-check/", kind: demo }
  - { label: { ru: "Код на GitHub", en: "Code on GitHub" }, url: "https://github.com/gennadiy0041/rest-check", kind: repo }
cover: ./media/rest-check/cover.webp
coverAlt: { ru: "Rest Check: разница в днях отдыха по каждому матчу одной команды", en: "Rest Check: the difference in rest days for every game of one team" }
gallery:
  - { src: ./media/rest-check/1.webp, caption: { ru: "Сколько очков даёт отдых до и после 2011 года", en: "Points gained from rest before and since 2011" } }
size: sm
order: 7
featured: false
achievements: []
---
