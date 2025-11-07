# 파일 공유 서비스 (File Share Service)

Send Anywhere와 유사한 임시 파일 공유 서비스입니다. Cloudflare R2 + Workers + D1 + Vercel을 사용하여 완전히 무료로 운영됩니다.

## 🚀 기능

- ✅ 파일 업로드 (최대 5GB)
- ✅ 공유 링크 생성
- ✅ 비밀번호 보호 옵션
- ✅ 만료 시간 설정 (기본 24시간)
- ✅ 자동 파일 삭제 (Cron Trigger)
- ✅ 무제한 다운로드 트래픽 (R2 무제한 egress)

## 📋 사전 요구사항

1. Cloudflare 계정 (무료)
2. Vercel 계정 (무료, GitHub 연동)
3. Node.js 18+

## 🛠️ 설치 및 설정

### 1. Cloudflare 설정

#### 1.1 R2 버킷 생성
1. Cloudflare Dashboard → R2 → Create bucket
2. 버킷 이름: `file-share-bucket`
3. 리전 선택 (가까운 곳 선택)

#### 1.2 D1 데이터베이스 생성
1. Cloudflare Dashboard → D1 → Create database
2. 데이터베이스 이름: `file-share-db`
3. SQL 스키마 실행:
   ```bash
   cd backend
   wrangler d1 execute file-share-db --file=./schema.sql
   ```
   또는 Dashboard에서 직접 `schema.sql` 내용 실행

#### 1.3 wrangler.jsonc 업데이트
`backend/wrangler.jsonc` 파일에서 D1 데이터베이스 ID를 실제 ID로 변경:
```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "file-share-db",
    "database_id": "YOUR_D1_DATABASE_ID"  // 여기를 실제 ID로 변경
  }
]
```

### 2. 백엔드 배포

```bash
cd backend
npm run deploy
```

배포 후 Workers URL을 확인하세요 (예: `https://file-share-api.your-subdomain.workers.dev`)

### 3. 프론트엔드 설정

`.env` 파일 생성:
```bash
cd frontend
echo "VITE_API_URL=https://file-share-api.your-subdomain.workers.dev" > .env
```

또는 `src/App.tsx`에서 직접 API_URL을 수정하세요.

### 4. 프론트엔드 배포

#### Vercel 사용 (추천):
1. GitHub 저장소를 Vercel에 연결
2. 프로젝트 설정:
   - Root Directory: `frontend` (또는 루트에 `vercel.json` 사용)
   - Build Command: `cd frontend && npm run build`
   - Output Directory: `frontend/dist`
3. 환경 변수 추가: `VITE_API_URL` (Cloudflare Workers URL)
4. 자동 배포 완료

또는 CLI 사용:
```bash
vercel
```

#### Cloudflare Pages 사용:
```bash
cd frontend
npm run build
npx wrangler pages deploy dist
```

## 📁 프로젝트 구조

```
file-share-service/
├── backend/              # Cloudflare Workers 백엔드
│   ├── src/
│   │   └── index.ts     # Workers 메인 코드
│   ├── schema.sql       # D1 데이터베이스 스키마
│   └── wrangler.jsonc   # Workers 설정
├── frontend/            # React + Vite 프론트엔드
│   ├── src/
│   │   ├── App.tsx      # 메인 컴포넌트
│   │   └── index.css    # 스타일
│   └── vite.config.ts
├── vercel.json          # Vercel 배포 설정
└── README.md
```

## 🔧 개발

### 백엔드 개발 서버 실행
```bash
cd backend
npm run dev
```

### 프론트엔드 개발 서버 실행
```bash
cd frontend
npm run dev
```

## 📊 API 엔드포인트

- `POST /api/upload` - 파일 업로드
- `GET /api/download/:id` - 파일 다운로드
- `GET /api/info/:id` - 파일 정보 조회
- `POST /api/cleanup` - 만료 파일 정리 (Cron)

## 💰 비용

- Cloudflare R2: $0/월 (무료 10GB 저장, 무제한 egress)
- Cloudflare Workers: $0/월 (무료 10만 요청/일)
- Cloudflare D1: $0/월 (무료 SQLite)
- Vercel/Cloudflare Pages: $0/월
- **총 비용: $0-10/년** ✅

## 🔒 보안

- 파일 크기 제한: 5GB
- 비밀번호 해싱: bcrypt
- HTTPS 강제
- CORS 설정
- 자동 만료 및 삭제

## 📝 라이선스

MIT

