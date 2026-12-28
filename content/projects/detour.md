---
name: "Detour"
tagline: { ru: "Студент в США бросил предмет: страница показывает, что будет с кредитом, грантом и сроком выпуска, и ищет самый дешёвый путь назад", en: "Dropped a class at a U.S. college? See what it does to your loan, grant and graduation, and the cheapest way back" }
event: { ru: "Cosmo Hacks 2026 и другие онлайн-хакатоны", en: "Cosmo Hacks 2026 and other online hackathons" }
date: 2026-12-24
period: { ru: "декабрь 2026", en: "December 2026" }
status: { ru: "Работает онлайн, код открыт", en: "Live, open source" }
result: { ru: "", en: "" }
team: { ru: "Геннадий, вместе с ИИ-агентом Claude Code, который сделал большую часть работы", en: "Gennadiy, with the Claude Code AI agent, which did most of the work" }
problem: { ru: "С 1 июля 2026 года студент в США, который учится не полный год, получает меньший федеральный кредит. Один брошенный предмет может уменьшить кредит, задеть грант и сдвинуть выпуск. Каждое правило описано на своей странице, а складывать их студенту приходится самому, обычно за несколько дней до срока.", en: "Since July 1, 2026, U.S. students who take less than a full-time year get a smaller federal loan. One dropped class can shrink the loan, put part of a grant at risk and move graduation. Each rule is explained on its own page, and the student has to add it all up alone, usually a few days before the deadline." }
did:
  ru: |
    - Правила федеральной помощи записаны формулами в целых числах, источники указаны в репозитории.
    - Поиск перебирает нагрузку по семестрам до выпуска и оставляет маршруты, которые никто не обходит сразу по цене, сроку, нагрузке и потере кредита.
    - Расчёт сверен с 20 опубликованными примерами Министерства образования США и университета Джеймса Мэдисона.
    - Вторая программа, написанная отдельно на Python, перебирает все маршруты: на 2 000 случайных студентов лучшие ответы совпали.
  en: |
    - The federal aid rules are written as whole-number formulas, with sources in the repository.
    - The search goes through the credit loads of every term up to graduation and keeps the routes that no other route beats on cost, finish date, workload and lost loan at once.
    - The arithmetic is checked against 20 published examples from the U.S. Department of Education and James Madison University.
    - A second program, written separately in Python, tries every route: on 2,000 random students the best answers match.
outcome: { ru: "Страница и код открыты, внутри нет моделей ИИ: все суммы считает обычная арифметика. Студенты и отделы помощи в США её ещё не проверяли.", en: "The page and the code are public. No AI model runs inside: every amount is ordinary arithmetic. No U.S. student or aid office has tested it yet." }
stack: [ "JavaScript", "SVG", "Python", "Node.js", "GitHub Actions", "GradBuddy API", "Claude Code" ]
metrics:
  - { value: "20/20", label: { ru: "опубликованных примеров сходятся", en: "published examples match" } }
  - { value: "2 000", label: { ru: "случайных студентов проверены второй программой", en: "random students checked by a second program" } }
links:
  - { label: { ru: "Открыть Detour", en: "Open Detour" }, url: "https://gennadiy0041.github.io/detour/", kind: demo }
  - { label: { ru: "Код на GitHub", en: "Code on GitHub" }, url: "https://github.com/gennadiy0041/detour", kind: repo }
  - { label: { ru: "Видео, 2:30, на английском", en: "Video, 2:30" }, url: "https://youtu.be/NcttRH4BY_0", kind: video }
cover: ./media/detour/cover.webp
coverAlt: { ru: "Detour: студентка бросила органическую химию, четыре таблички показывают кредит, грант, темп и дату выпуска", en: "Detour: a student dropped Organic Chemistry; four road signs show the loan, the grant, the pace and the graduation date" }
gallery:
  - { src: ./media/detour/1.webp, caption: { ru: "Пути назад: самый дешёвый, самый быстрый и самый лёгкий", en: "Ways back: cheapest, fastest and lightest" } }
  - { src: ./media/detour/2.webp, caption: { ru: "20 опубликованных примеров считаются прямо в браузере", en: "20 published examples run right in the browser" } }
size: lg
order: 2
featured: true
achievements: []
---
