# icut

지인용 사진보정 웹앱. 보정은 브라우저(WebGL)에서 처리하고, 서버는 로그인·저장만 담당한다.

## 로컬 실행

```bash
npm install
npm start
# http://localhost:3000
```

같은 와이파이의 폰에서 테스트하려면 PC의 로컬 IP로 접속한다 (`http://<PC IP>:3000`). `ipconfig`(Windows) / `ifconfig`(Mac)로 IP 확인.

## 데이터 저장 위치

- `data/users.json` - 계정 (아이디/비밀번호 평문, 첫 가입자가 관리자)
- `data/sessions.json` - 로그인 세션
- `data/uploads/<아이디>/` - 사용자별 보정 완료 사진 (JPG, 1600px 이하)

백업은 `data` 폴더만 복사하면 된다.

## 배포 (네이버클라우드 예시)

1. 서버에 프로젝트 전체 업로드 후 `npm install --production`
2. pm2로 상시 실행
   ```bash
   npm install -g pm2
   pm2 start server.js --name icut
   pm2 save
   pm2 startup   # 안내되는 명령어 실행하면 재부팅 시 자동 시작
   ```
3. nginx 리버스 프록시 (예: `pic.example.com`)
   ```nginx
   server {
     listen 80;
     server_name pic.example.com;
     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
     }
   }
   ```
4. 인증서(certbot 등)로 HTTPS 적용 - 카메라/PWA 설치는 HTTPS에서만 완전히 동작

## 아이콘 재생성

`scripts/gen-icons.js`가 `public/icons/`에 PNG를 순수 JS로 직접 생성한다 (외부 이미지 라이브러리 불필요).

```bash
node scripts/gen-icons.js
```

## 관리자 지정 변경

`data/users.json`을 열어 원하는 계정의 `isAdmin`을 `true`로, 기존 관리자를 `false`로 바꾸면 된다.
