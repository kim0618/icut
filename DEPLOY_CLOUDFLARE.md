# icut → Cloudflare Pages 배포 가이드

프론트(public/)는 정적, 백엔드(functions/)는 Pages Functions, 저장은 KV.
아래는 **본인 터미널(로그인된 wrangler)** 에서 실행합니다. (러브타로 배포하던 그 터미널)

## 1. KV 네임스페이스 생성 (최초 1회)

```bash
cd ~/icut
npx wrangler kv namespace create ICUT_KV
```

출력 예:
```
[[kv_namespaces]]
binding = "ICUT_KV"
id = "abcd1234........."
```

→ 여기 나온 **id**를 `wrangler.toml`의 `REPLACE_WITH_KV_ID` 자리에 붙여넣기.

## 2. Pages 프로젝트 최초 배포

```bash
cd ~/icut
npx wrangler pages deploy public --project-name=icut
```

- 처음이면 "Create a new project?" → yes, 프로덕션 브랜치 `main`.
- 배포 후 `https://icut.pages.dev` (또는 `https://icut-xxx.pages.dev`) 주소가 나옵니다.

> functions/ 폴더는 자동 감지돼 API로 배포됩니다. wrangler.toml의 KV 바인딩도 함께 적용돼요.
> 만약 대시보드에서 KV 바인딩이 안 붙으면: Pages 프로젝트 → Settings → Functions → KV namespace bindings 에서 `ICUT_KV` = 위 네임스페이스로 연결.

## 3. 관리자 계정 만들기

배포된 사이트에서 **처음 회원가입하는 사람이 자동 관리자**입니다.
(새 비번정책: 영문+숫자+특수문자 8자 이상 → 예: `Icut2026!`)

admin/1234 같은 약한 비번을 그대로 쓰려면 KV에 직접 넣기:
```bash
npx wrangler kv key put --binding=ICUT_KV "user:admin" \
  '{"username":"admin","password":"1234","name":"관리자","gender":"","isAdmin":true,"createdAt":"2026-07-13T00:00:00.000Z"}' --remote
```

## 4. 이후 수정 배포 (매번)

```bash
cd ~/icut
npx wrangler pages deploy public --project-name=icut
```

이 명령 한 줄이면 프론트+백엔드 전부 재배포됩니다.

## 로컬에서 테스트하려면
```bash
npx wrangler pages dev public --kv ICUT_KV
# http://127.0.0.1:8788
```
(로컬은 Miniflare가 임시 KV를 만들어 실제 계정과 분리됩니다)

---

## 참고
- **HTTPS·PWA·아이폰 저장** 전부 자동으로 됩니다 (`*.pages.dev`는 기본 HTTPS).
- 커스텀 도메인 원하면: Pages → Custom domains → `pic.jptcalc.kr` 등 추가 (CNAME 자동 안내).
- 사진은 KV에 저장(사진 <1MB, KV 값 25MB까지). R2 권한 추가하면 R2로 옮길 수 있음.
- 기존 네이버클라우드 server.js는 이제 안 씀 (로컬 개발용으로만 남겨둠).
