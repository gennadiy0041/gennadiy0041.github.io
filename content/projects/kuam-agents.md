---
name: "KUAM agents"
tagline: { ru: "Проверяют приказы, договоры, расписание и сроки университета, показывают доказательство и готовят черновик", en: "Check a university's orders, contracts, timetables and deadlines, show the evidence and prepare a draft" }
event: { ru: "ForgeHacks и другие онлайн-хакатоны", en: "ForgeHacks and other online hackathons" }
date: 2026-12-23
period: { ru: "декабрь 2026", en: "December 2026" }
status: { ru: "Демо онлайн, код открыт", en: "Live demo, open source" }
result: { ru: "", en: "" }
team: { ru: "Геннадий, вместе с ИИ-агентом Claude Code", en: "Gennadiy, with the Claude Code AI agent" }
problem: { ru: "В университете документы должны сходиться между собой: число людей в приказе со списком, сумма договора с таблицей, расписание с аудиториями. Всё это сверяют вручную, и уставший человек пропускает строку.", en: "University documents must agree with each other: the number of people in an order with the list, the sum of a contract with its table, the timetable with the rooms. Staff compare them by hand, and a tired person misses a line." }
did:
  ru: |
    - 16 агентов на одном ядре: каждый читает обычную выгрузку Excel, Word или PDF и проверяет её по правилам.
    - У каждого замечания есть файл, место в нём и доказательство: значение, цитата или расчёт.
    - Агент готовит письмо, задание или отчёт и останавливается. Правит, утверждает или отклоняет человек.
    - Если документы противоречат друг другу, агент не отвечает, а просит исправить документы.
  en: |
    - 16 agents on one core: each reads an ordinary Excel, Word or PDF export and checks it by rules.
    - Every finding has a file, a place in it and the evidence: a value, a quote or a calculation.
    - The agent prepares a letter, a task or a report and stops. A person edits, approves or rejects it.
    - When two documents disagree, the agent gives no answer and asks the office to fix the documents.
outcome: { ru: "Это самостоятельный проект студента, не официальный сервис университета. Все данные в демо выдуманы, на настоящих документах вуза агенты ещё не работали.", en: "This is an independent student project, not an official service of the university. All data in the demo is invented, and the agents have not worked on real university documents yet." }
stack: [ "Python", "FastAPI", "openpyxl", "python-docx", "SQLite", "pytest", "Claude Code" ]
metrics:
  - { value: "16", label: { ru: "агентов на одном ядре", en: "agents on one core" } }
  - { value: "936", label: { ru: "автотестов в репозитории", en: "automated tests in the repository" } }
links:
  - { label: { ru: "Живое демо", en: "Live demo" }, url: "https://gennadiy0041.github.io/kuam-agents/demo/", kind: demo }
  - { label: { ru: "Код на GitHub", en: "Code on GitHub" }, url: "https://github.com/gennadiy0041/kuam-agents", kind: repo }
  - { label: { ru: "Видео, 2 минуты, на английском", en: "Video, 2 minutes" }, url: "https://youtu.be/ShqtCKGZazw", kind: video }
cover: ./media/kuam-agents/cover.webp
coverAlt: { ru: "Проверка расписания: агент нашёл накладки и предложил свободное время", en: "Timetable check: the agent found clashes and suggests a free slot" }
gallery:
  - { src: ./media/kuam-agents/1.webp, caption: { ru: "Ответы по правилам: 18 из 36 вопросов с точной цитатой, 7 остановлены из-за противоречия документов", en: "Answers by the rules: 18 of 36 questions with an exact quote, 7 stopped because two documents disagree" } }
  - { src: ./media/kuam-agents/2.webp, caption: { ru: "Черновик письма утверждает или отклоняет человек", en: "A person approves or rejects the draft letter" } }
  - { src: ./media/kuam-agents/3.webp, caption: { ru: "Проверка договоров: сумма цифрами не равна сумме прописью", en: "Contract check: the amount in figures differs from the amount in words" } }
size: sm
order: 4
featured: true
achievements: []
---
