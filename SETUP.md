# 설정 가이드

## 1단계: Cloudflare 계정 설정

### R2 버킷 생성
1. [Cloudflare Dashboard](https://dash.cloudflare.com) 접속
2. 왼쪽 메뉴에서 **R2** 선택
3. **Create bucket** 클릭
4. 버킷 이름: `file-share-bucket`
5. 리전 선택 (가장 가까운 곳 선택)
6. **Create bucket** 클릭

### D1 데이터베이스 생성
1. Cloudflare Dashboard에서 **D1** 선택
2. **Create database** 클릭
3. 데이터베이스 이름: `file-share-db`
4. **Create** 클릭
5. 생성된 데이터베이스의 **ID** 복사 (나중에 필요)

### D1 스키마 실행
방법 1: Wrangler CLI 사용
```bash
cd backend
wrangler d1 execute file-share-db --file=./schema.sql
```

방법 2: Dashboard에서 직접 실행
1. D1 데이터베이스 선택
2. **Console** 탭 클릭
3. `schema.sql` 파일 내용 복사하여 실행

## 2단계: Workers 설정 업데이트

`backend/wrangler.jsonc` 파일을 열고 다음을 수정:

1. D1 데이터베이스 ID를 실제 ID로 변경:
```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "file-share-db",
    "database_id": "실제_D1_데이터베이스_ID"  // 여기 수정
  }
]
```

2. R2 버킷 이름 확인 (이미 올바르게 설정되어 있음):
```jsonc
"r2_buckets": [
  {
    "binding": "BUCKET",
    "bucket_name": "file-share-bucket"  // R2에서 생성한 버킷 이름과 일치해야 함
  }
]
```

## 3단계: Workers 배포

```bash
cd backend
npm run deploy
```

배포가 완료되면 Workers URL이 표시됩니다:
```
https://file-share-api.your-subdomain.workers.dev
```

이 URL을 복사해두세요.

## 4단계: 프론트엔드 설정

### 환경 변수 설정

`frontend/.env` 파일 생성:
```env
VITE_API_URL=https://file-share-api.your-subdomain.workers.dev
```

또는 `frontend/src/App.tsx` 파일에서 직접 수정:
```typescript
const API_URL = 'https://file-share-api.your-subdomain.workers.dev';
```

## 5단계: 프론트엔드 배포

### Vercel 사용 (추천)

1. [Vercel](https://vercel.com) 계정 생성 (GitHub 연동)
2. 새 프로젝트 생성
3. `frontend` 디렉토리 선택
4. 빌드 설정:
   - Framework Preset: Vite
   - Build Command: `npm run build`
   - Output Directory: `dist`
5. 환경 변수 추가:
   - `VITE_API_URL`: Workers URL
6. **Deploy** 클릭

### Cloudflare Pages 사용

```bash
cd frontend
npm run build
npx wrangler pages deploy dist --project-name=file-share-frontend
```

## 6단계: Cron Trigger 확인

Cron Trigger는 `wrangler.jsonc`에 이미 설정되어 있습니다:
```jsonc
"triggers": {
  "crons": ["0 * * * *"]  // 매 시간마다 실행
}
```

배포 시 자동으로 활성화됩니다.

## ✅ 완료!

이제 파일 공유 서비스가 작동합니다!

### 테스트 방법

1. 프론트엔드 URL 접속
2. 파일 드래그 앤 드롭 또는 클릭하여 업로드
3. 공유 링크 복사
4. 새 탭에서 링크 열어 다운로드 테스트

### 문제 해결

**R2 버킷을 찾을 수 없음**
- `wrangler.jsonc`의 버킷 이름이 실제 버킷 이름과 일치하는지 확인

**D1 데이터베이스 오류**
- D1 데이터베이스 ID가 올바른지 확인
- 스키마가 제대로 실행되었는지 확인

**CORS 오류**
- Workers 코드의 CORS 헤더 확인
- 프론트엔드 URL이 올바른지 확인

**파일 업로드 실패**
- Workers 로그 확인: `wrangler tail`
- 파일 크기가 5GB 이하인지 확인

