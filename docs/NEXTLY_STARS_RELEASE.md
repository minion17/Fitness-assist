# NEXTLY PRO: подготовка платежей Telegram Stars (27.12.2026)

**Статус: production-оплата отключена.** Ядро, журнал и изолированная тестовая интеграция реализованы; обычный `GET /api/subscription` возвращает `checkout_available: false`. Тестовые обработчики/счёт доступны лишь при отдельном тестовом окружении, двух отключённых по умолчанию флагах, тестовой БД и явных тестовых ценах. Боевые цены не назначены, реальные платежи не совершаются. См. дополнение о тестовом контуре ниже.

## Что готово

- Цифровой доступ в Telegram — только XTR (Stars). Модель первой версии: разовая предоплата за 30 или 365 суток, **не автоматическое продление**. Стоимость каждой позиции назначает оператор; нулевая/некорректная цена означает недоступное предложение. Клиенту нельзя передать цену или длительность.
- Случайный непрозрачный payload (без персональных данных), серверные сумма/валюта/срок действия заказа. Один незавершенный заказ на аккаунт: повторное создание той же заявки возвращает ее же; до pre-checkout можно отменить, после — только сверка с провайдером.
- Срок заявки до pre-checkout — 15 минут. Сервис проверяет владельца, сумму, валюту, payload и уникальный ID pre-checkout. Сама проверка не дает Pro.
- Только подтвержденный `successful_payment`, не callback Mini App об открытии/закрытии счета, дает доступ. Уникальный Telegram charge ID и блокировки строк защищают от дублей и одновременных запросов. Изменение срока Pro и запись чека проходят одной транзакцией. Повтор того же чека не продлевает срок; повтор чужого чека не дает доступ. Событие после разрешенного pre-checkout не теряется лишь потому, что TTL заказа закончился. Смена даты на телефоне не влияет.
- Полный возврат: принятие **подтвержденного события** возврата связывается с исходным чеком, суммой и владельцем. Снимается конкретное предоставленное право; при пересечении с независимым административным продлением требуется сверка вместо удаления чужого права. Повтор событий оплаты/возврата не меняет результат. При отключении новых чеков уже полученные подтверждения обрабатываются внутренним сервисом. Реального вызова возврата Telegram нет.
- Помощники для aiogram распознают настоящие схемы pre-checkout, successful/refunded payment; они **не должны принимать JSON от клиента**. Повторная оплата с рекуррентными полями отвергается.
- Реквизиты чека отделяются от аккаунта при удалении последнего, чтобы старый charge ID не мог быть повторно использован. Срок законного хранения финансовых записей, политика обработки возврата после удаления аккаунта и согласия — блокер правового ревью. Записи платежей могут создаваться только в специально настроенном тестовом контуре; в production продажи отключены.
- Схема создается штатным `Base.metadata.create_all` проекта. Никаких изменений существующих колонок пользователя.

## Что обязательно закрыть перед реальной продажей

1. Утвердить точные цены, валюту себестоимости AI, лимиты, наименование товара, срок и отсутствие авто-продления, условия продажи, возврата, обработку персональных/финансовых данных и налоговый/кассовый порядок с профильным специалистом. Не обещать ежемесячный автоматический платеж: Telegram поддерживает регулярный период 30 суток, это отдельная задача и отдельное согласие. Не принимать крипту/СБП вместо Stars **внутри** Telegram для этой цифровой услуги.
2. Создать **тестовый** бот и тестовый платежный контур. Привязать invoice link и frontend к серверной цене/авторизованной учетной записи и документам, запретить продажу администраторам с бесплатным доступом. Проверять, что в счет не передаются доставка/персональные поля, provider token не требуется для XTR. Не выдавать Pro по клиентскому результату оплаты.
3. Подключить pre-checkout/receipt/refund обработчики **до** общего обработчика текста и проверить middleware согласий, polling после рестарта, время ответа Telegram ≤10 с, отказ, потерянные/повторные/переставленные события, отключение сети, закрытие invoice popup. Нужен долговечный inbox для входящих неподтвержденных/несопоставленных событий и очередь сверки с `getStarTransactions`, чтобы сбой сети, удаление аккаунта, возврат раньше успешной оплаты, просроченный pre-checkout или неправильный контракт не оставили деньги без товара.
4. Создать управление просроченными предварительно одобренными заказами: не разрешать второй invoice до сверки фактического списания, подтвержденного отсутствия списания или возврата. Включить админские алерты на конфликт, /paysupport, идентификатор чека, процедуру полного возврата через официальный `refundStarPayment` с защитой от двойного возврата и журналом действий. Сам возврат пока не реализован.
5. Интеграционный тест на тестовом Telegram: 30/365 дней, неверные суммы, оба клиента, недоступная сеть/рестарт, неуспех, возврат, истечение, сверка Stars/доступа. Проверить тестовую БД, восстановление из резервной копии и отсутствие секретов в логах.
6. Только после этого контролируемо включать production checkout, отдельно согласованный релиз и ограниченная первая группа.

Источники: [официальный алгоритм Stars](https://core.telegram.org/bots/payments-stars), [Bot API](https://core.telegram.org/bots/api) (PreCheckoutQuery, SuccessfulPayment, RefundedPayment, answerPreCheckoutQuery, getStarTransactions, refundStarPayment). Это технический план, не юридическое заключение.

## Test-only Telegram transport (night candidate)

The production checkout remains unavailable: no production sales flag exists. Both
`STARS_TEST_NETWORK=false` and `STARS_TEST_CHECKOUT=false` by default. Explicitly
configured test checkout requires a separate database named *_stars_test, no
dev authentication/old bot, current legal documents/consent, an allowlist
`STARS_TEST_USERS` (comma-separated Telegram test IDs), and positive
`STARS_MONTHLY_PRICE`/`STARS_YEARLY_PRICE` test amounts. There are no default
prices. The bot and invoice API use the dedicated Telegram /test/ endpoints.
Use a dedicated test bot token, test accounts and an isolated deployment;
never set these flags on production.

The Mini App can open only an explicitly marked test invoice with server-provided
price. A paid/pending client callback only reloads server-owned status; no
entitlement is granted by the frontend. Provider updates bind to an approved
order under lock. A normalized test receipt inbox persists valid typed events
before capture/refund, retries pending records each minute, and never persists
raw messages or Telegram payer ID (nullable user FK). The ledger makes a crash
between capture and inbox completion safe to replay. Support is independent
of consent and does not expose personal content.

Still **not ready for real payments**: authenticated live webhook or robust
polling ingestion that does not acknowledge failed persistence, provider-side
transaction reconciliation for approved/abandoned orders and unmatched/deleted
payer receipts, monitored alert/dead-letter workflow for permanent failures,
refund initiation and operator procedures, payment retention and legal review,
prices and real dedicated Telegram sandbox device acceptance. Sequential
test-mode polling reduces the acknowledgement window but cannot guarantee
receipt recovery after DB/network outages; a slow unrelated update can delay
precheckout, so benchmark real test bot before any rollout. No API calls or
real purchases were made by the automated tests. Sources:
https://core.telegram.org/bots/payments-stars and https://core.telegram.org/bots/webapps#using-bots-in-the-test-environment.
