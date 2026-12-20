# 보안 수정: DB 직접 접근 차단 (SEC-01)

## 무엇이 문제였나

- 브라우저가 페이지에 들어 있는 공개 키(anon)로 Supabase에 직접 접속했고, 18개 중 17개 테이블의 RLS가 꺼져 있었습니다.
  → 사이트 주소만 알면 누구나 고객·신분증·계약·매출 데이터를 조회·수정·삭제할 수 있었습니다.
- `/api/ocr`는 로그인 확인 없이 누구나 호출할 수 있어, 외부인이 Anthropic API 키를 사용할 수 있었습니다. 로그에는 키 앞 10자리가 기록되었습니다.
- 권한(메뉴·최고관리자) 검사가 화면에서만 이뤄졌고, `erp_users`의 권한 값을 외부에서 바꿀 수 있었습니다.

## 무엇을 바꿨나

| 파일 | 변경 |
|---|---|
| `api/db.js` (신규) | 모든 DB 요청을 받는 서버 함수. Firebase 로그인 토큰 검증 → `erp_users`의 활성 직원 확인 → service_role 키로 Supabase 호출. 허용 테이블 18개만, 직원 계정 변경은 최고관리자만, 작업 로그는 추가만 |
| `api/_lib/auth.js` (신규) | 토큰 검증·Supabase 호출 공통 모듈 (API 경로로 노출되지 않음) |
| `api/ocr.js` | 로그인한 활성 직원만 호출 가능, 키 로그 출력 제거, 외부 사이트 호출(CORS *) 제거 |
| `index.html` | Supabase 주소·키 제거. `dbLoad/dbInsert/dbUpdate/dbDelete`, 로그인 권한 조회, 사용자 관리, 담당 기술자 저장, OCR 호출이 모두 서버 경유 |
| `supabase.js` | 삭제 (사용하지 않던 파일, 키 포함) |
| `supabase/enable_rls.sql` | 2단계에서 실행할 RLS 활성화 SQL |

화면과 기능은 바뀌지 않습니다.

## 적용 순서 (순서를 지켜야 프로그램이 멈추지 않습니다)

### 1단계 — Vercel 환경변수 추가 (대표님)
Vercel → 프로젝트 `moto-erp` → Settings → Environment Variables에 추가 (Production, Preview 모두 체크):

| 이름 | 값 |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → **service_role** 키 (또는 새 형식 **secret** 키) |
| `SUPABASE_URL` | `https://zunzruhwhypfiayaiytl.supabase.co` (생략 가능) |
| `FIREBASE_PROJECT_ID` | `ds-motorsport-erp` (생략 가능) |

⚠️ service_role 키는 DB 전체 권한입니다. Vercel 환경변수에만 넣고, 코드·채팅·메신저에 붙여 넣지 마세요.

### 2단계 — 미리보기에서 확인
이 브랜치의 Vercel 미리보기 주소에서 로그인 → 각 메뉴 조회 → 고객 1건 등록·수정·삭제 → OCR 1회 → 작업 로그 확인.
(미리보기 주소에서 Google 로그인이 막히면 Firebase 콘솔 → Authentication → Settings → 승인된 도메인에 미리보기 주소를 추가)

### 3단계 — 운영 반영
`main`에 병합 → moto-erp.vercel.app 자동 배포 → 2단계와 같은 확인.

### 4단계 — DB 잠그기 (반드시 3단계 확인 후)
Supabase → SQL Editor에서 `supabase/enable_rls.sql` 실행 → 마지막 결과가 모두 `true`, 정책 0개인지 확인 → 운영 사이트에서 다시 한 번 조회·저장 확인.

### 5단계 — 마무리 (권장)
- 기존에 페이지에 노출되었던 anon 키는 4단계 후에는 아무 권한이 없어 그대로 두어도 됩니다.
- 저장소를 비공개(private)로 전환: GitHub → Settings → Danger Zone → Change visibility.
- Firebase 콘솔에서 웹 API 키의 사용 도메인을 `moto-erp.vercel.app`으로 제한.
- Supabase → Logs → API에서 외부 접근 흔적 확인 (신분증 데이터 포함 여부에 따라 개인정보 유출 신고 의무 검토).

## 기존 Vercel 계정에 로그인할 수 없는 경우 (2026-12 실제 진행 경로)

기존 계정 대신 **새 Vercel 계정**에 새 프로젝트로 배포하고, 예전 주소는 DB를 잠가서 무력화합니다.

0. (완료) `id_cards`만 먼저 RLS 활성화 — 주민등록번호 보호
1. 새 Vercel 계정 생성 → Add New → Project → GitHub `qimo2001/moto-erp` 가져오기
2. 새 프로젝트 환경변수: `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`(**새로 발급한 키**) — Production·Preview 모두
3. 새 프로젝트에서 이 브랜치의 미리보기 배포 확인 (Firebase 승인 도메인에 새 주소 추가)
4. 브랜치를 `main`에 병합 → 새 프로젝트 운영 주소 확인
   - 예전 프로젝트도 `main`을 따라 새 코드로 배포되지만, 서버 키가 없어 데이터를 불러오지 못함 (의도한 결과)
5. `supabase/enable_rls.sql` 실행 → 전 테이블 잠금 → 예전 주소는 데이터 없는 빈 화면
6. Anthropic 콘솔에서 **예전 API 키 삭제** → 예전 프로젝트의 OCR도 차단
7. 직원에게 새 주소 안내

## 되돌리기
문제가 생기면 Vercel → Deployments에서 이전 배포를 **Promote to Production**. 단, 4단계를 이미 실행했다면 이전 버전은 데이터를 못 불러오므로 Supabase SQL Editor에서 RLS를 다시 끄거나(`alter table ... disable row level security`), 새 버전으로 되돌려야 합니다.

## 남은 한계
- 메뉴별 등록·수정·삭제 권한(`can_add/can_edit/can_delete`)은 아직 화면에서만 검사합니다. 이번 수정으로 **외부인은 완전히 차단**되지만, 로그인한 직원은 서버에 직접 요청해 자기 메뉴 밖의 데이터도 바꿀 수 있습니다. 직원 2명 환경에서는 위험이 낮아 후속 작업으로 남깁니다.
- 사진(Cloudinary)은 이번 수정 범위 밖입니다. 업로드 방식과 신분증 사진 공개 여부를 별도로 점검해야 합니다.
- `/api/chat`(AI 채팅)은 운영 사이트에 없는 경로라 현재 동작하지 않습니다(기존부터).
