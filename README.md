# 오토파일럿 (Autopilot) — 자동화 운영 구독 MVP

n8n 자동화를 **대신 돌려 주고, 5분마다 감시하고, 매달 성과 리포트를 보내는** 월 구독 상품의 운영 도구입니다.
고객은 읽기 전용 포털에서 "잘 돌고 있는지"만 보고, 운영자는 한 화면에서 모든 고객의 자동화 상태를 봅니다.

- **스택**: Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres) · Vercel
- **알림**: 텔레그램 봇 + 이메일(Resend)
- **감시**: 외부 cron(예: cron-job.org) → `/api/cron/check-heartbeats` (5분)
- **리포트**: `/api/reports/{clientId}/{YYYY-MM}` 인쇄용 HTML → 브라우저에서 PDF 저장

> n8n 라이선스 주의: 고객에게 n8n 에디터 로그인이나 워크플로 JSON 편집 기능을 주면 라이선스 위반입니다.
> 그래서 이 앱의 고객 포털은 **실행 결과 조회 전용**이며, 핑 토큰·워크플로 정보는 관리자 화면에만 나옵니다.

---

## 1. 10분 배포 가이드

### 준비물

- GitHub 계정, Vercel 계정(무료), Supabase 계정(무료)
- 텔레그램 계정 (알림용, 선택이지만 강력 권장)

### 1-1. Supabase (약 2분)

1. https://supabase.com/dashboard → **New project** (리전: `Northeast Asia (Seoul)` 권장)
2. 프로젝트가 뜨면 좌측 **SQL Editor** → `supabase/migrations/001_init.sql` 내용을 전부 붙여넣고 **Run**
3. 좌측 **Project Settings → API** 에서 두 값을 복사
   - `Project URL` → `SUPABASE_URL`
   - `service_role` (secret) → `SUPABASE_SERVICE_ROLE_KEY`
   > service_role 키는 RLS를 우회합니다. 브라우저에 절대 노출하지 마세요. 이 앱은 서버 라우트에서만 씁니다.

### 1-2. 텔레그램 봇 (약 2분)

1. 텔레그램에서 `@BotFather` → `/newbot` → 이름/아이디 입력 → **토큰**을 받습니다 → `TELEGRAM_BOT_TOKEN`
2. 방금 만든 봇과 대화를 시작하고 아무 메시지나 보냅니다.
3. 브라우저에서 아래를 열어 `"chat":{"id": 숫자 }` 를 확인 → 고객 등록 시 `telegram_chat_id` 로 넣습니다.

```bash
curl "https://api.telegram.org/bot<TOKEN>/getUpdates"
```

> 고객 알림을 고객 텔레그램으로 보내려면, 고객도 그 봇과 대화를 시작해야 chat_id가 생깁니다.
> 초기에는 운영자 본인 chat_id로 테스트하고, 고객에게는 이메일 알림을 쓰는 편이 간단합니다.

### 1-3. Vercel (약 3분)

1. 이 저장소를 GitHub에 올린 뒤 https://vercel.com/new 에서 **Import**
2. **Environment Variables** 에 아래를 넣습니다 (`.env.example` 참고)

| 변수 | 필수 | 설명 |
|---|---|---|
| `SUPABASE_URL` | ✅ | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase service_role 키 |
| `ADMIN_PASSWORD` | ✅ | 관리자 로그인 비밀번호 (20자 이상 권장) |
| `CRON_SECRET` | ✅ | cron 호출 보호용 임의 문자열 (`openssl rand -hex 24`) |
| `TELEGRAM_BOT_TOKEN` | – | 텔레그램 봇 토큰 |
| `RESEND_API_KEY` | – | 이메일 알림 (Resend) |
| `ALERT_EMAIL_FROM` | – | 보내는 사람 (Resend에서 인증한 도메인 주소) |
| `APP_BASE_URL` | – | 배포 도메인. 비우면 요청 헤더에서 자동 유추 |

3. **Deploy** → 완료되면 `https://<프로젝트>.vercel.app/login` 접속 → `ADMIN_PASSWORD` 로 로그인

### 1-4. 5분 감시 cron 켜기 (중요)

이 저장소에는 `vercel.json` cron 설정이 **없습니다**(무료 Hobby 플랜은 `*/5` 주기를 허용하지 않습니다).
그래서 5분 감시는 외부 cron 서비스로 돌립니다.

- **Vercel Pro**: `vercel.json` 에 아래를 추가하면 Vercel이 직접 호출합니다. (`CRON_SECRET` 을 설정하면 Vercel이 `Authorization: Bearer …` 를 자동으로 붙입니다.)

```json
{ "crons": [{ "path": "/api/cron/check-heartbeats", "schedule": "*/5 * * * *" }] }
```

- **Vercel Hobby(무료, 현재 배포 상태)**: https://cron-job.org 같은 무료 외부 cron에 아래 URL을 5분마다 호출하도록 등록하세요.

```
https://autopilot-mvp-kneb3.vercel.app/api/cron/check-heartbeats?secret=<CRON_SECRET>
```

수동으로 한 번 돌려 확인:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<프로젝트>.vercel.app/api/cron/check-heartbeats
# 또는
curl "https://<프로젝트>.vercel.app/api/cron/check-heartbeats?secret=$CRON_SECRET"
```

---

## 2. 로컬 실행

Node.js 20 이상이 필요합니다.

```bash
git clone <repo-url> autopilot-mvp
cd autopilot-mvp
npm install
cp .env.example .env.local   # 값 채우기
npm run dev                  # http://localhost:3000
```

- 타입 검사: `npm run typecheck` (`next dev`/`build` 를 한 번 실행해 `next-env.d.ts` 가 생성된 뒤 실행)
- 프로덕션 빌드 확인: `npm run build && npm start`

---

## 3. 10분 테스트 (curl로 전체 흐름 확인)

`BASE=http://localhost:3000` (배포 후에는 실제 도메인)로 두고 순서대로 실행합니다.

### 3-1. 관리자 로그인 → 쿠키 저장

```bash
curl -i -c cookies.txt -X POST "$BASE/api/admin/login" \
  -H "content-type: application/json" \
  -d '{"password":"<ADMIN_PASSWORD>"}'
```

쿠키 없이 API를 부르면 401이 납니다. 헤더로도 가능합니다:

```bash
curl -H "x-admin-password: <ADMIN_PASSWORD>" "$BASE/api/clients"
```

### 3-2. 고객 등록

```bash
curl -b cookies.txt -X POST "$BASE/api/clients" \
  -H "content-type: application/json" \
  -d '{
    "name": "테스트스토어",
    "plan": "autopilot",
    "monthly_fee": 49000,
    "telegram_chat_id": "<내 chat_id>",
    "email": "owner@example.com"
  }'
```

응답의 `client.id` (uuid)를 다음 단계에서 씁니다.

### 3-3. 자동화 등록 → 핑 URL 발급

```bash
curl -b cookies.txt -X POST "$BASE/api/automations" \
  -H "content-type: application/json" \
  -d '{
    "client_id": "<client.id>",
    "name": "문의 → 분류 → 담당자 알림",
    "schedule_cron": "*/10 * * * *",
    "grace_min": 10,
    "expected_min_items": 1,
    "saved_minutes_per_run": 3
  }'
```

응답:

```json
{
  "ok": true,
  "automation": { "id": "…", "ping_token": "…", "…": "…" },
  "ping_url": "https://<도메인>/api/ping/9f3c…"
}
```

### 3-4. 성공 핑 (로그 1건 + 알림 없음)

```bash
curl -X POST "$BASE/api/ping/<ping_token>" \
  -H "content-type: application/json" \
  -d '{"status":"success","items":5,"duration_ms":1230}'
```

### 3-5. 실패 핑 (인시던트 생성 + 텔레그램/메일 알림)

```bash
curl -X POST "$BASE/api/ping/<ping_token>" \
  -H "content-type: application/json" \
  -d '{"status":"error","items":0,"message":"Google Sheets 권한 만료"}'
```

- 대시보드 상단에 **열린 인시던트**가 뜹니다.
- 같은 자동화에 실패 핑을 또 보내도 알림은 반복되지 않습니다(열린 인시던트 1건 유지).
- 이어서 성공 핑을 보내면 인시던트가 닫히고 **복구 알림**이 갑니다.

### 3-6. 조용한 멈춤(미수신) 테스트

1. 자동화 `schedule_cron` 을 `*/2 * * * *`, `grace_min` 을 `1` 로 등록
2. 핑을 한 번 보낸 뒤 **4분 이상** 아무 핑도 보내지 않음
3. cron 호출

```bash
curl "http://localhost:3000/api/cron/check-heartbeats?secret=$CRON_SECRET"
```

응답 예시:

```json
{ "ok": true, "checked": 1, "late": 1, "created": 1,
  "notifications": [{ "automation": "문의 → 분류 → 담당자 알림", "telegram": true, "email": false }] }
```

### 3-7. 월간 리포트 (인쇄용 HTML)

브라우저에서 엽니다.

```
$BASE/api/reports/<client.id>/2026-12
```

`인쇄 / PDF로 저장` 버튼 → Chrome 인쇄 → PDF 저장. (서버 PDF 생성 라이브러리 없이 브라우저 인쇄를 씁니다.)

### 3-8. 고객 포털

```
$BASE/portal/<client.id>
```

로그인 없이 열리는 **읽기 전용** 화면입니다. `client.id`(uuid)를 아는 사람만 접근할 수 있으므로,
링크를 고객에게 그대로 보내면 됩니다. (추측 불가능한 링크 = 접근 키)

---

## 4. n8n 연결 방법

### 4-1. 성공 핑

워크플로우 **마지막 노드 뒤에 HTTP Request 노드**를 추가합니다.

| 항목 | 값 |
|---|---|
| Method | `POST` |
| URL | 대시보드에서 복사한 핑 URL (`https://…/api/ping/<token>`) |
| Send Body | ON |
| Body Content Type | `JSON` |
| Specify Body | Using JSON |
| JSON | 아래 참고 |

```json
{
  "status": "success",
  "items": {{ $items().length }},
  "duration_ms": 1840
}
```

- `items` 는 그 실행이 처리한 건수입니다. 이 값이 `expected_min_items` 보다 적으면 "건수 부족" 인시던트가 생깁니다.
- `payload` 에 원본을 넣어 두면 디버깅에 좋습니다. (예: `"payload": {{ JSON.stringify($json) }}`)

### 4-2. 실패 핑

n8n은 실패를 기본으로 알려주지 않습니다. 워크플로우 **Settings → Error Workflow** 에
아래만 하는 워크플로우를 지정하세요.

| 항목 | 값 |
|---|---|
| Method | `POST` |
| URL | 같은 핑 URL |
| JSON | `{"status":"error","message":"{{ $json.error?.message ?? '실행 실패' }}"}` |

이렇게 하면 실패 즉시 인시던트 + 텔레그램 알림이 가고,
다음 정상 실행 때 자동으로 "복구" 알림이 갑니다.

### 4-3. 스케줄 표기

`schedule_cron` 은 표준 5필드 cron이며 **한국 시간(Asia/Seoul)** 기준으로 해석합니다.

| 예시 | 의미 |
|---|---|
| `*/10 * * * *` | 10분마다 |
| `0 * * * *` | 매시 정각 |
| `0 9 * * *` | 매일 09:00 |
| `0 9 * * 1-5` | 평일 09:00 |
| `0 9 1 * *` | 매월 1일 09:00 |

---

## 5. 화면 구성

| 경로 | 대상 | 내용 |
|---|---|---|
| `/login` | 운영자 | `ADMIN_PASSWORD` 로그인 |
| `/` | 운영자 | 고객·자동화 상태 요약, 열린 인시던트, 최근 실행 로그, 고객/자동화 등록, 핑 URL 복사, n8n 연결 안내 |
| `/portal/{clientId}` | 고객 | 가동률, 자동화별 상태, 최근 실행, 리포트 링크 (읽기 전용) |
| `/api/reports/{clientId}/{YYYY-MM}` | 고객·운영자 | 인쇄용 월간 리포트 HTML |

### 상태 판정 규칙

| 상태 | 조건 |
|---|---|
| 정상 | 최근 예정 시각 + 유예(grace_min) 안에 실행 기록이 있음 |
| 지연 | 최근 예정 시각 + 유예가 지났는데 그 이후 실행 기록이 없음 (조용한 멈춤) |
| 오류 | 가장 최근 실행이 `status: "error"` |
| 건수 부족 | 성공했지만 `items` < `expected_min_items` |
| 일시정지 | 자동화 `active = false` |

---

## 6. API 요약

| Method | Path | 인증 | 설명 |
|---|---|---|---|
| `POST` | `/api/ping/{token}` | 토큰 | n8n 실행 결과 수신, 인시던트 생성/복구 |
| `GET` | `/api/cron/check-heartbeats` | `CRON_SECRET` | 미수신 탐지 + 알림 |
| `GET` | `/api/clients` | 관리자 | 고객 목록 |
| `POST` | `/api/clients` | 관리자 | 고객 등록 |
| `POST` | `/api/automations` | 관리자 | 자동화 등록 + 핑 토큰 발급 |
| `GET` | `/api/reports/{clientId}/{YYYY-MM}` | clientId(uuid) | 월간 리포트 HTML |
| `POST` | `/api/admin/login` · `/api/admin/logout` | – | 관리자 세션 쿠키 |

관리자 인증은 **`x-admin-password` 헤더** 또는 로그인 시 발급되는 **`autopilot_admin` 쿠키**(httpOnly)입니다.
쿠키에는 비밀번호 원문이 아니라 sha256 값이 들어갑니다.

---

## 7. 데이터 모델

```
clients(id, name, plan, monthly_fee, telegram_chat_id, email, started_at, status)
automations(id, client_id, name, schedule_cron, grace_min, expected_min_items,
            ping_token, saved_minutes_per_run, active)
runs(id, automation_id, status, items, duration_ms, started_at, finished_at, payload)
incidents(id, automation_id, client_id, type, message, opened_at, closed_at, notified_at)
reports(id, client_id, month, pdf_url, sent_at, open_count)
invoices(id, client_id, month, amount, paid_at, note)
```

- `incidents` 에는 **자동화당 열린 인시던트 1건**만 남도록 부분 unique 인덱스가 걸려 있습니다.
- RLS는 모든 테이블에서 **기본 거부**입니다. 앱은 서버에서만 `service_role` 키로 접근합니다.
- 아낀 시간 = `Σ (automation.saved_minutes_per_run × 성공 실행의 items)` → 시급 20,000원으로 환산.

---

## 8. 운영 · 보안 체크리스트

- [ ] `ADMIN_PASSWORD` 는 20자 이상, 다른 곳과 겹치지 않게
- [ ] `SUPABASE_SERVICE_ROLE_KEY` 는 Vercel 환경변수에만 (git에 커밋 금지 — `.env*` 는 gitignore 처리됨)
- [ ] `CRON_SECRET` 은 임의 문자열, 외부 cron을 쓸 때 URL에 노출되지 않도록 관리
- [ ] 고객 포털 링크는 uuid 기반. 고객이 바뀌면 새 링크를 발급(고객 재등록)하는 편이 안전
- [ ] n8n 에디터 주소·로그인·워크플로 JSON은 고객에게 절대 전달하지 않기 (라이선스)
- [ ] 고객 자격증명은 고객 명의로 발급, 운영자는 최소 권한만
- [ ] 텔레그램 알림이 안 오면: 봇과 대화 시작 여부, `chat_id` 숫자, `TELEGRAM_BOT_TOKEN` 확인

### 자주 막히는 곳

| 증상 | 원인 / 해결 |
|---|---|
| 대시보드에 "아직 데이터베이스에 연결되지 않았습니다" | `001_init.sql` 미실행 또는 Supabase 환경변수 오류 |
| 핑이 404 | 핑 토큰 오타, 또는 다른 프로젝트 DB를 보고 있음 |
| 핑은 200인데 알림이 없음 | `TELEGRAM_BOT_TOKEN`/`chat_id` 없음, Resend 키/발신 도메인 미인증 → 인시던트는 정상 생성됨 |
| cron이 401 | `CRON_SECRET` 불일치. Vercel Cron은 Bearer, 외부 cron은 `?secret=` 사용 |
| 감시가 계속 "지연" | `schedule_cron` 이 실제 n8n 스케줄과 다르거나, 핑 노드가 실행되지 않음 |
| Supabase 무료 프로젝트가 잠김 | 일정 기간 미사용 시 일시정지됨. 대시보드에서 Restore |

---

## 9. 다음 단계 (이 MVP에 없는 것)

- 고객 로그인(매직링크)과 화이트라벨(로고·색)
- 리포트 자동 발송(매월 1일 메일) + `reports` 테이블 기록
- 인보이스 발행·입금 체크 UI (`invoices` 테이블은 준비됨)
- 토스페이먼츠 빌링 연동 (MRR 70만원 이후)
