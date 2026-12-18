# Spike: #120 átviteli réteg (csak írások)

**Dátum:** 2025-12-18  
**Issue:** [#120](https://github.com/pitiboy/curr/issues/120)  
**Kapcsolódó:** [#93](https://github.com/pitiboy/curr/issues/93), [#94](https://github.com/pitiboy/curr/pull/94), [#62](https://github.com/pitiboy/curr/issues/62), [#63](https://github.com/pitiboy/curr/issues/63), [#118](https://github.com/pitiboy/curr/issues/118)

## Összefoglaló (max 10 mondat)

A KÖR content-backoffice jelenleg közvetlenül a cPanel/Passenger alatt futó Strapi Content API-t hívja Users & Permissions JWT-vel; hidegindításkor az írások timeoutolnak vagy 502/503/504-et kapnak, miközben a wake UX (#62, #118) főleg böngészős olvasási útvonalakat segít. A termék döntés szerint az új átviteli réteg **kizárólag mutációkat** (POST/PUT/PATCH/DELETE és egyedi író végpontok) fogad gyorsan; **olvasások továbbra is közvetlenül** a Strapi felé mennek (szükség esetén meglévő wake/interstitial UX-szel). Ajánlott MVP: **Cloudflare Workers + Queues + D1** (`--jurisdiction eu`), ahol egy ingest Worker 202-t ad vissza, a jobot D1-ben és a sorban tárolja, a consumer pedig wake + továbbítás Strapi felé a kliens JWT-jével és idempotencia-kulccsal. A böngészős **#93 outbox** párhuzamosan hasznos marad: transit elérhetetlenség, offline, tab bezárás utáni retry, és upload folyamatok — nem helyettesíti teljesen egymást. Az `entered_key` részleges unique index már véd draft create duplikáció ellen; publish/convert/upload további kulcsokat igényel. A spike **nem** implementál kódot; a következő lépés egy vékony POC egy tranzakció-draft `POST` útvonalra.

## Ajánlás (MVP + roadmap)

### MVP (1–2 iteráció)

| Elem             | Döntés                                                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Platform         | **Cloudflare Workers** (ingyenes tier: 100k kérés/nap) + **Queues** (2026-tól free: 10k művelet/nap, 24h retention; kis forgalomra elég; nagyobb forgalomra **Workers Paid ~$5/hó** + 1M queue művelet/hó) |
| Perzisztencia    | **D1** adatbázis **`--jurisdiction eu`** — job meta, állapot, titkosított JWT-hivatkozás, idempotencia-kulcs                                                                                               |
| API forma        | Egy **`POST /v1/write-jobs`** (vagy path-alapú proxy: `/v1/forward/api/transactions?…`) — body: cél URL relatív path, HTTP metódus, JSON body (multipart később)                                           |
| Válasz           | **202 Accepted** + `{ jobId, status: "queued", idempotencyKey? }` — a react-admin / custom helper ezt kezeli „elfogadva, feldolgozás alatt”                                                                |
| Consumer         | Queue consumer Worker: `GET /api/wake/ready` poll → ha 200, **sorrendben** (FIFO user vagy user+resource kulcs) Strapi hívás ugyanazzal `Authorization: Bearer <stored JWT>`                               |
| Auth             | **JWT továbbítás** — a transit csak validálja (aláírás + lejárat a fogadáskor), titkosítva tárolja; lejárat előtt consumer újraküldi                                                                       |
| Idempotencia     | Kötelező **`Idempotency-Key`** (UUID) header minden acceptált jobnál; D1 unique + Strapi oldali `entered_key` create-nél                                                                                   |
| Scope (első kör) | `POST /api/transactions?status=draft`, `PUT …/transactions/{id}?status=draft`, `POST …/actions/publish` — a `dataProvider` és toolbar helperök ezekre épülnek                                              |
| Olvasás          | **Nincs** átviteli réteg — `getList`, `getOne`, riport fetch-ek maradnak `STRAPI_URL` / `window.location.origin` felé                                                                                      |

### Roadmap (spike után)

1. **Multipart / upload** — `POST /api/upload` + receipt csatolás két lépcső (upload, majd receipt draft); külön job-típus vagy chunked meta.
2. **`POST /api/transaction-workflows/convert`** — nagyobb payload, több létrehozott sor; erős idempotencia + DLQ.
3. **Állapot lekérdezés** — `GET /v1/write-jobs/{id}` + opcionális SSE/short poll a UI-nak (#93 állapotokkal összehangolva).
4. **JWT refresh** — ha a sorban várakozó job JWT-je lejár, push értesítés a kliensnek (re-login), vagy rövid élettartamú „queue delegation” token (Strapi oldali bővítés nélkül nehezebb).
5. **Metrikák** — queue depth, delivery latency, DLQ, wake→első sikeres deliver idő.

### Nem ajánlott (rövid indok)

| Opció                                                   | Indok                                                                                                                         |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Olvasások proxyzása / cache az átviteli rétegben**    | Termék szerint ki van zárva; komplex konzisztencia, dupla adatforrás.                                                         |
| **Self-hosted BullMQ + „mini VPS”**                     | Ugyanaz az alvó/költség probléma, üzemeltetési teher; nem „always-on” garantia olcsón.                                        |
| **AWS SQS + Lambda (csak free tier)**                   | 12 hó után költség, EU adat + cold start összetett; jó skálán, de túl nehéz MVP KÖR forgalomra.                               |
| **Transit helyett csak #93 kliens outbox**              | Tab bezárás / más eszköz / transit nélküli megbízhatóság gyengébb; #120 célja közzétett, gyors accept.                        |
| **Strapi Admin JWT vagy API token minden user helyett** | Megsérti a publish-guard / entered_by személyes auditot; role scope nem user-szintű.                                          |
| **QStash-only, titkos JWT nélkül a sorban**             | QStash jó HTTP retry, de a payload perzisztencia + GDPR + nagy body korlát (1 MB free) miatt D1/Worker páros jobb első lépés. |

## Architektúra vázlatok (2–3)

### A) Ajánlott — Cloudflare ingest + Queue + D1 consumer

```mermaid
sequenceDiagram
  participant UI as Content backoffice
  participant TW as Transit Worker (EU)
  participant D1 as D1 (jurisdiction eu)
  participant Q as Cloudflare Queue
  participant CW as Consumer Worker
  participant S as Strapi (cPanel)

  UI->>TW: POST /v1/write-jobs + Bearer JWT + Idempotency-Key
  TW->>TW: JWT exp check, méret limit
  TW->>D1: INSERT job queued (encrypt JWT ref)
  TW->>Q: enqueue jobId
  TW-->>UI: 202 { jobId, status: queued }

  Note over UI,S: Olvasások közvetlenül UI->>S (wake UX opcionális)

  loop Consumer batch
    CW->>S: GET /api/wake/ready
    alt not ready
      CW->>CW: visibility timeout / retry
    else ready
      CW->>D1: LOAD job + JWT
      CW->>S: Forward HTTP (pl. POST /api/transactions?status=draft)
      alt 2xx
        CW->>D1: status delivered
      else 4xx (non-retry)
        CW->>D1: status failed_permanent
      else 5xx / timeout
        CW->>Q: retry + attemptCount
      end
    end
  end

  UI->>TW: GET /v1/write-jobs/{id} (opcionális)
  TW-->>UI: status delivered | failed
```

### B) Hibrid — Transit + #93 kliens outbox (fallback)

```mermaid
flowchart LR
  subgraph writes [Írási útvonal]
    W[dataProvider / custom helpers]
    W -->|elsődleges| T[Transit 202]
    W -->|transit hiba / offline| O[#93 IndexedDB outbox]
  end
  T --> Q[Queue]
  Q --> S[Strapi]
  O -->|percenként / online| T
  O -->|transit down hosszan| S
  subgraph reads [Olvasás - scope-on kívül]
    R[Lists / reports / getOne] --> S
  end
```

### C) Alternatíva — Upstash QStash mint delivery motor

```mermaid
sequenceDiagram
  participant UI as Backoffice
  participant TW as Small ingest Worker
  participant QS as QStash
  participant S as Strapi

  UI->>TW: POST job (JWT + target + body)
  TW->>QS: Publish callback URL = Strapi path (signed)
  TW-->>UI: 202
  QS->>S: HTTP POST retry backoff (free 1000 msg/day)
  Note over TW: Job meta: Upstash Redis vagy D1 külön
```

QStash egyszerűbb retry, de a **fogadás** és **állapot** szerver oldali tárolása így is kell (Worker + D1/Redis); a free **1000 üzenet/nap** és **1 MB** limit szűk lehet convert + receipt meta mellett.

## Döntési mátrix

| Opció                                  | Költség (kis forgalom) | Komplexitás              | Auth (JWT forward)         | Idempotencia    | Write-only fit                | Fit #93-hoz           | Ops teher | Lock-in      |
| -------------------------------------- | ---------------------- | ------------------------ | -------------------------- | --------------- | ----------------------------- | --------------------- | --------- | ------------ |
| **CF Workers + Queues + D1 (EU)**      | Free–$5/hó             | Közepes                  | Jó (titok tárolás)         | D1 + header     | Kiváló                        | Kiegészíti (fallback) | Alacsony  | Közepes (CF) |
| **Upstash QStash + Redis**             | $0, 1k msg/nap         | Alacsony–közepes         | Jó (signed callback)       | Kulcs Redis-ben | Jó                            | Kiegészíti            | Alacsony  | Közepes      |
| **Inngest Cloud**                      | $0, 50k exec/hó        | Közepes                  | App endpoint hív Strapi-t  | Event ID        | Jó                            | Kiegészíti            | Alacsony  | Magasabb     |
| **Trigger.dev**                        | Hasonló Inngest-hez    | Közepes                  | Hasonló                    | Van             | Jó                            | Kiegészíti            | Alacsony  | Magasabb     |
| **Vercel Edge + külső queue**          | Edge free, queue külön | Magas (kétféle stack)    | Változó                    | Változó         | Jó                            | Kiegészíti            | Közepes   | Vegyes       |
| **GCP Cloud Tasks + CF worker**        | Minimal free           | Magas                    | Service account ≠ user JWT | Task name       | Jó                            | Gyengébb              | Közepes   | Google       |
| **Supabase Edge Functions + pg queue** | Free tier              | Közepes                  | JWT tárolás DB-ben         | DB unique       | Jó                            | Kiegészíti            | Közepes   | Supabase     |
| **Self-hosted BullMQ**                 | VPS nem alszik         | Magas                    | Jó                         | Redis           | Jó                            | Párhuzamos            | **Magas** | Alacsony     |
| **Csak #93 (nincs #120)**              | $0                     | Alacsony (már tervezett) | Natív JWT                  | Részleges       | Írás igen, accept nem instant | **Önmaga**            | Alacsony  | Nincs        |

## Nyitott kérdésekre: opciók

### 1. Szolgáltatás választás

1. **Cloudflare Workers + Queues + D1 (ajánlott)** — always-on edge, EU jurisdiction D1/KV-re (2025–11 óta), queue consumer automatikus indul; free tier 2026-tól queue-ra is; cold start nincs érdemi értelemben.
2. **Upstash QStash** — managed HTTP retry Strapi felé; ingest Worker vagy közvetlen publish korlátozott titokkezeléssel; jó második fázis vagy ha már Upstash Redis van.
3. **Inngest / Trigger.dev** — erős step retry és megfigyelhetőség; a Strapi felé továbbítást egy „deliver to Strapi” function lépésben; event size limit (256 KiB free Inngest) convert payloadnál szűk lehet.
4. **Vercel serverless + Upstash/CF queue** — ha a frontend már Vercelen lenne; jelenleg static `/backoffice/` cPanelen, extra hop.
5. **AWS SQS + Lambda** — skálázható, de IAM, VPC, EU adat és minimum költség MVP-hez túl.
6. **Google Cloud Tasks** — hasonló; jó ha GCP stack.
7. **Supabase** — Postgres-alapú job tábla + edge; plusz egy új adatbázis-szolgáltató.
8. **Self-hosted BullMQ** — teljes kontroll, de nem oldja meg az „ingyenes always-on” követelményt.

### 2. Írás / olvasás hatókör

**Rögzített termék döntés (spike nem nyitja újra):** csak **írások** mennek az átviteli rétegen.

- **Olvasások ki vannak zárva** — `getList`, `getOne`, riport `fetch`, workflow lista, asset picker stb. továbbra is közvetlenül a Strapi Content API-ra (`apps/content-backoffice/src/data/dataProvider.ts`, közvetlen `httpClient` hívások).
- Hidegindítás olvasásnál továbbra is érvényes lehet: statikus wake (#62), bootstrap interstitial (`src/wake/`), #118 visszatérés — ez **nem** helyettesíti az írási gyors acceptet.
- Írási scope a repóban (teljes transit lista POC után):
  - `dataProvider` `create` / `update` / `delete` (transactions, assets, egyéb resource).
  - Dedikált helperök: `publishTransaction`, `discardTransaction`, `saveTransactionDraft`, `deleteTransaction`, `purgeExpansion`, `convertTransactionToWorkflow`, receipt `attachTransactionReceipt`, `POST /api/upload` (multipart).

### 3. Auth

1. **Bearer JWT továbbítás (MVP)** — ugyanaz a Users & Permissions JWT, mint ma (`strapi_jwt` / `ra-strapi`); transit AES-GCM-mel tárolja D1-ben; consumer `Authorization` headerrel küldi. **Kockázat:** lejárat a sorban (Strapi JWT tipikusan napok/ hetek — ellenőrizni kell `jwt` plugin config).
2. **Fogadáskori JWT kötelező érvényesség** — lejárt tokent azonnal 401, nem queue; UI re-login (#93 401 nem dobja el az outbox itemet — ugyanaz a szabály).
3. **Rövid élettartamú „delegation token”** — Strapi plugin: transit HMAC-jel kiállított, scope-olt token; **backend változás**, v2.
4. **Közös service account + `X-Acting-User` meta** — publish-guard és `entered_by` mezők miatt **nem** megfelelő v1-ben.
5. **QStash signing** — Strapi oldalon csak aláírt QStash IP/range + shared secret; user context külön headerben; keveredik a biztonsági modell.

### 4. Idempotencia

1. **Kliens `Idempotency-Key` (UUID)** — transit D1 unique `(userId, key)`; dupla accept → ugyanaz a `jobId` / 409.
2. **At-least-once delivery + Strapi dedupe** — consumer retry; tranzakció **create**-nél `entered_key` meglévő partial unique index (`src/transaction-import-key.ts`); convert service már keres `entered_key` ütközést (`src/transaction-workflow/convert-service.ts`).
3. **Exactly-once** — gyakorlatilag nem elérhető HTTP-n keresztül; cél: **effective once** (dedupe + conflict → 409 / reuse draft).
4. **Outbox pattern a consumeren** — D1: `processing` → `delivered` állapotgép; queue visibility timeout.
5. **#93 FIFO ugyanazon rekordon** — kliens oldali sorrend megőrzés; transit **per-user FIFO** összhangban.
6. **Publish / convert** — külön kulcs: `(operation, documentId, payloadHash)` vagy szerver oldali „publish token” — spike után issue.

### 5. UX / állapot

1. **202 + optimista UI** — react-admin `notify`: „Mentés sorban”; opcionális badge „szinkronizálás…”.
2. **`GET /v1/write-jobs/{id}` poll** — állapot: `queued` | `delivering` | `delivered` | `failed_permanent`; hibánál Strapi üzenet.
3. **#93 állapotok összevonása** — transit `queued` ≈ outbox `pending`; `delivering` ≈ `syncing`; közös magyar szövegek (`hu.ts`).
4. **Siker után invalidation** — mint #93: érintett resource refetch (`transactions` lista).
5. **Dupla jelzés elkerülése** — ha transit acceptált, ne enqueue-oljon #93 is; policy: csak transit **network error** esetén outbox.
6. **Wake UX írásnál** — részben **helyettesíthető**: user nem vár wake-re, mert 202 azonnali; olvasásnál wake továbbra is kell.

## Kapcsolat #93 / #94 outbox-szal

| Szempont              | #120 Transit (szerver)                          | #93 Outbox (kliens)                                           |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------- |
| Cél                   | Gyors **accept** + durable queue Strapi előtt   | Helyi megőrzés ha **sem** Strapi **sem** transit nem elérhető |
| Perzisztencia         | D1 / Queue (24h–14 nap)                         | IndexedDB / localStorage                                      |
| Tab bezárás           | Job folytatódik                                 | Outbox megmarad, retry ha app nyitva                          |
| Más eszköz            | Nem látja a jobot (unless user-scoped poll API) | Eszközönként külön                                            |
| Dupla retry           | Transit + outbox policy szükséges               | Percenkénti + online                                          |
| Implementáció main-en | Nincs (spike)                                   | Nincs merged (#94 PR tervezet)                                |

**Párosítás:** elsődleges írás → transit; **fallback** → #93 (transit timeout, CORS, 5xx a transit felé). #93 **nem** duplikálja a transit queue-t, ha a kérés már 202-vel acceptálódott (tárolt `jobId`). Upload: transit először meta JSON, fájl lehet #93-ban maradni MVP-ben.

## Kockázatok és mit nem tudunk spike nélkül

- **JWT élettartam** a queue max várakozási idejéhez képest — config olvasás nélkül biztosítatlan.
- **Multipart upload** méret és CF Worker limit (100 MB request) vs receipt fotók.
- **Convert** válasz több `documentId` — UI hogyan frissül deliver után (egy job → több erőforrás invalidation).
- **Publish-guard** 403 — nem retry-képes; helyes `failed_permanent` besorolás.
- **Sorrend** publish előtt draft update — per-`documentId` FIFO kötelező.
- **GDPR** — JWT + payload D1-ben; titkosítás kulcs rotáció Worker Secret-ben.
- **Free tier queue 24h retention** — hosszú Strapi leállás után job lejár; monitoring kell.
- **Valós forgalom** — napi írások száma vs 10k queue op/nap (2026 free).
- **cPanel Strapi** wake ready vs tényleges API készültség eltérés (race).

## Források (linkek)

- [Cloudflare Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) — free 10k ops/day (2026-02 changelog), paid $5 Workers minimum.
- [Cloudflare Queues free plan changelog (2026-02-04)](https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/)
- [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Cloudflare D1 data location / jurisdiction `eu`](https://developers.cloudflare.com/d1/configuration/data-location/)
- [Cloudflare KV jurisdiction](https://developers.cloudflare.com/kv/reference/data-location/)
- [Upstash QStash pricing](https://upstash.com/pricing/qstash)
- [Upstash QStash GA / free 1000 msg/day (2025-10)](https://upstash.com/blog/qstash-qa)
- [Inngest pricing](https://www.inngest.com/pricing/)
- [Inngest limits](https://www.inngest.com/docs/usage-limits)
- Repo: [wake-page.md](../deploy/cpanel/wake-page.md), [content-backoffice-oauth.md](../content-backoffice-oauth.md)
- Repo kód: `apps/content-backoffice/src/data/dataProvider.ts`, `transactionWorkflow.ts`, `src/wake/`

## Javasolt következő lépések (issue címek szinten)

1. **POC: Cloudflare transit Worker + D1 séma + egy write endpoint (`POST` tranzakció draft)** — acceptance: 202, consumer deliver hideg Strapi mellett szimulált 503→200.
2. **Backoffice: írási útvonal átirányítás transit-re (feature flag `transit-writes`)** — csak draft create/update; olvasás változatlan.
3. **Idempotency-Key + D1 dedupe + `entered_key` összhang create-nél** — dokumentált residual risk publish/convert-re.
4. **JWT tárolás titkosítás + lejárat policy** — spike a Strapi JWT TTL config alapján.
5. **#93 outbox integráció: transit-primary, outbox-fallback** — dupla küldés elkerülése.
6. **Convert + publish + discard transit scope bővítés** — külön DLQ és állapotok.
7. **Upload / receipt két fázisú job** — multipart limit spike.
8. **Megfigyelhetőség: queue depth, deliver latency, alert** — Cloudflare analytics + egyszerű health dashboard.
9. **Dokumentáció: deploy (wrangler), EU jurisdiction, titkok** — `docs/deploy/transit-layer.md`.
