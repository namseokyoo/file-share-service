# 파일 공유 서비스 구축 계획서

## 📋 프로젝트 개요
Send Anywhere와 유사한 임시 파일 공유 서비스 구축
- **목적**: 개인 사용을 위한 파일 공유 서비스
- **트래픽 예상**: 월 100GB (업로드 50GB + 다운로드 50GB)
- **요구사항**: 완전히 무료로 운영

## 🎯 핵심 요구사항
1. 파일 업로드 및 다운로드
2. 특정 시간 동안만 파일 유지 (자동 삭제)
3. 공유 링크 생성 (비밀번호 옵션)
4. 무료 인프라 활용

## 💡 무료 솔루션 전략

### ⚠️ 현실적인 제약사항
**100GB 트래픽을 완전히 무료로 처리하는 것은 매우 어렵습니다.** 대부분의 무료 티어는 다음과 같은 제한이 있습니다:

- **Cloudflare R2**: 무료 10GB 저장, 무제한 egress (하지만 저장 용량 제한)
- **AWS S3**: 무료 5GB 저장, 100GB egress (12개월 무료 티어)
- **Vercel Blob**: 무료 1GB 저장, 제한적 대역폭
- **Supabase Storage**: 무료 1GB 저장, 2GB 대역폭

### 🏆 추천 솔루션 1: Cloudflare R2 + Workers + D1 + Vercel (가장 간단 ⭐⭐⭐)

**완전히 Cloudflare 생태계로 해결하는 방법:**
- ✅ **Cloudflare R2**: 무료 10GB 저장, **무제한 egress** (다운로드 트래픽)
- ✅ **Cloudflare Workers**: 무료 10만 요청/일
- ✅ **Cloudflare D1**: 무료 SQLite 데이터베이스
- ✅ **Vercel 또는 Cloudflare Pages**: 프론트엔드 배포
- ✅ **설정이 매우 간단**: VM 관리 불필요, 서버리스 아키텍처

**핵심 전략**: 
- R2의 10GB 제한은 **임시 파일**이므로 자동 삭제로 관리 가능
- 동시에 존재하는 파일이 10GB 이하만 유지하면 됨
- 무제한 egress로 100GB 다운로드 트래픽 처리 가능 ✅

### 🏆 추천 솔루션 2: Oracle Cloud Free Tier (대용량 저장 필요 시)

**Oracle Cloud Always Free Tier**는 가장 관대한 무료 티어입니다:
- ✅ **10TB 월간 egress** (다운로드 트래픽)
- ✅ **200GB 블록 스토리지**
- ✅ **2개 VM 인스턴스** (각 1GB RAM, 1 OCPU)
- ✅ **무제한 기간** (AWS와 달리 영구 무료)
- ⚠️ **단점**: 설정이 복잡하고 VM 관리 필요

## 🛠️ 기술 스택 추천

### 옵션 1: Cloudflare R2 + Workers + D1 + Vercel (가장 간단 ⭐⭐⭐)

**아키텍처:**
```
사용자 → Vercel/Cloudflare Pages (프론트엔드)
         ↓
      Cloudflare Workers (API)
         ↓
      Cloudflare R2 (파일 저장) + D1 (메타데이터)
```

**기술 스택:**
- **프론트엔드**: 
  - React + TypeScript + Vite
  - TailwindCSS (스타일링)
  - React Dropzone (파일 업로드)
  - **배포**: Vercel 또는 Cloudflare Pages
  
- **백엔드**:
  - Cloudflare Workers (서버리스 API)
  - Cloudflare R2 (S3 호환 오브젝트 스토리지)
  - Cloudflare D1 (SQLite 데이터베이스)
  
- **인프라**:
  - Cloudflare R2 (무료 10GB 저장, 무제한 egress)
  - Cloudflare Workers (무료 10만 요청/일)
  - Cloudflare D1 (무료 SQLite)
  - Vercel 또는 Cloudflare Pages (프론트엔드 배포)

**비용**: 완전 무료 ✅

**장점**:
- ✅ **설정이 매우 간단** (VM 관리 불필요)
- ✅ **서버리스 아키텍처** (확장성 자동)
- ✅ **무제한 egress** (100GB 다운로드 가능)
- ✅ **빠른 전송 속도** (Cloudflare 글로벌 네트워크)
- ✅ **자동 SSL/TLS**
- ✅ **코드만 작성하면 바로 배포 가능**

**단점**:
- ⚠️ R2 저장 용량 10GB 제한 (하지만 임시 파일이므로 문제없음)
- ⚠️ Workers 실행 시간 제한 (하지만 파일 업로드/다운로드는 충분)

**10GB 제한 해결책**:
- 자동 삭제로 만료된 파일 즉시 제거
- 동시에 존재하는 파일이 10GB 이하만 유지
- 개인 사용 목적이므로 충분히 가능

### 옵션 2: Oracle Cloud + Cloudflare (대용량 저장 필요 시)

**아키텍처:**
```
사용자 → Cloudflare (CDN/프록시) → Oracle Cloud VM → Object Storage
```

**기술 스택:**
- **프론트엔드**: 
  - React + TypeScript + Vite
  - TailwindCSS (스타일링)
  - React Dropzone (파일 업로드)
  
- **백엔드**:
  - Node.js + Express (또는 Fastify)
  - Oracle Cloud Object Storage (S3 호환 API)
  - PostgreSQL (메타데이터 저장)
  
- **인프라**:
  - Oracle Cloud VM (Always Free Tier)
  - Oracle Cloud Object Storage (무료 20GB)
  - Cloudflare (무료 CDN, 프록시)
  - Cloudflare Workers (선택사항, 파일 메타데이터 관리)

**비용**: 완전 무료 ✅

**장점**:
- Oracle Cloud의 관대한 무료 티어
- Cloudflare를 통한 빠른 전송 속도
- S3 호환 API로 마이그레이션 용이

**단점**:
- Oracle Cloud 설정이 다소 복잡할 수 있음
- VM 관리 필요

### 옵션 3: 하이브리드 접근 (복합 솔루션)

**전략**:
- 작은 파일 (<100MB): Cloudflare R2
- 큰 파일 (>100MB): Oracle Cloud Object Storage
- Cloudflare Workers로 라우팅

**비용**: 완전 무료 ✅

## 📐 상세 구현 계획 (Cloudflare + Vercel 버전)

### Phase 1: 인프라 설정 (30분 - 매우 간단! ⚡)

#### 1.1 Cloudflare 설정
```bash
# 1. Cloudflare 계정 생성 (무료)
# 2. R2 버킷 생성
#    - Cloudflare Dashboard → R2 → Create bucket
#    - 버킷 이름: file-share-bucket
# 3. D1 데이터베이스 생성
#    - Cloudflare Dashboard → D1 → Create database
#    - 데이터베이스 이름: file-share-db
# 4. Workers 생성
#    - Cloudflare Dashboard → Workers → Create service
#    - 서비스 이름: file-share-api
```

#### 1.2 Vercel 설정 (또는 Cloudflare Pages)
```bash
# Vercel 계정 생성 (GitHub 연동)
# 프로젝트 연결 및 배포 설정
# 또는 Cloudflare Pages 사용 가능
```

### Phase 2: 백엔드 개발 (1주)

#### 2.1 API 설계 (Cloudflare Workers)
```
POST /api/upload          # 파일 업로드
GET  /api/download/:id    # 파일 다운로드
GET  /api/info/:id        # 파일 정보 조회
DELETE /api/delete/:id   # 파일 삭제 (수동)
POST /api/cleanup        # 만료 파일 정리 (Cron Trigger)
```

#### 2.2 데이터베이스 스키마 (Cloudflare D1)
```sql
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  mime_type TEXT,
  storage_key TEXT NOT NULL,
  expires_at INTEGER NOT NULL,  -- Unix timestamp
  password_hash TEXT,
  download_count INTEGER DEFAULT 0,
  max_downloads INTEGER,
  created_at INTEGER DEFAULT (unixepoch())
);

CREATE INDEX idx_expires_at ON files(expires_at);
CREATE INDEX idx_storage_key ON files(storage_key);
```

#### 2.3 파일 업로드 로직 (Cloudflare Workers)
```javascript
// 의사코드
1. 파일 수신 및 검증 (크기, 타입)
2. 고유 ID 생성 (UUID)
3. Cloudflare R2에 업로드 (S3 호환 API)
4. 메타데이터를 D1에 저장
5. 만료 시간 설정 (기본 24시간)
6. 공유 링크 반환
```

#### 2.4 자동 삭제 작업 (Cloudflare Cron Triggers)
```javascript
// Cloudflare Cron Triggers 사용 (매 시간마다 자동 실행)
// 또는 Workers의 scheduled event 사용
1. expires_at이 지난 파일 조회 (D1 쿼리)
2. R2에서 파일 삭제
3. D1에서 레코드 삭제
```

### Phase 3: 프론트엔드 개발 (1주)

#### 3.1 주요 기능
- 파일 드래그 앤 드롭 업로드
- 업로드 진행률 표시
- 공유 링크 생성 및 복사
- 다운로드 페이지 (비밀번호 입력)
- 파일 정보 표시 (크기, 만료 시간)

#### 3.2 UI/UX
- 깔끔하고 직관적인 인터페이스
- 모바일 반응형 디자인
- 다크 모드 지원

### Phase 4: 보안 및 최적화 (1주)

#### 4.1 보안 기능
- 파일 크기 제한 (예: 5GB)
- 파일 타입 검증
- Rate limiting (업로드 제한)
- 비밀번호 보호 옵션
- HTTPS 강제

#### 4.2 성능 최적화
- Cloudflare CDN 캐싱
- 청크 업로드 (대용량 파일)
- 압축 (선택사항)
- 병렬 다운로드 (선택사항)

## 🔧 기술 스택 상세 (Cloudflare + Vercel 버전)

### 백엔드 스택 (Cloudflare Workers)
```json
{
  "runtime": "Cloudflare Workers (V8 Isolate)",
  "framework": "Hono 또는 기본 Workers API",
  "database": "Cloudflare D1 (SQLite)",
  "storage": "Cloudflare R2 (S3 호환)",
  "sdk": "@aws-sdk/client-s3 (R2 호환)",
  "validation": "Zod",
  "auth": "간단한 토큰 또는 JWT",
  "cron": "Cloudflare Cron Triggers"
}
```

### 프론트엔드 스택
```json
{
  "framework": "React 18+",
  "language": "TypeScript",
  "build": "Vite",
  "styling": "TailwindCSS",
  "ui": "shadcn/ui 또는 Radix UI",
  "file-upload": "react-dropzone",
  "http": "axios 또는 fetch",
  "state": "Zustand 또는 React Query"
}
```

### 인프라 스택 (Cloudflare + Vercel)
```yaml
Compute:
  - Cloudflare Workers (서버리스)
  - 자동 스케일링, VM 관리 불필요

Storage:
  - Cloudflare R2
  - 무료 10GB 저장
  - 무제한 egress (다운로드 트래픽)

Database:
  - Cloudflare D1 (SQLite)
  - 무료 티어 제공

Frontend Hosting:
  - Vercel (무료)
  - 또는 Cloudflare Pages (무료)

CDN/Proxy:
  - Cloudflare (자동 포함)
  - SSL/TLS 자동 설정

Monitoring:
  - Cloudflare Analytics (무료)
  - Workers 로그 (무료)
```

## 📊 예상 비용 분석 (Cloudflare + Vercel)

### Cloudflare 무료 티어
- ✅ **R2**: 무료 10GB 저장, **무제한 egress** (다운로드 트래픽)
- ✅ **Workers**: 무료 10만 요청/일
- ✅ **D1**: 무료 SQLite 데이터베이스
- ✅ **CDN**: 무료 (자동 포함)
- ✅ **SSL/TLS**: 무료 (자동)
- ✅ **Cron Triggers**: 무료
- ✅ 총 비용: **$0/월**

### Vercel 무료 티어
- ✅ 프론트엔드 호스팅: 무료
- ✅ 대역폭: 무료 (제한적이지만 프론트엔드만)
- ✅ 총 비용: **$0/월**

### Cloudflare Pages (Vercel 대안)
- ✅ 프론트엔드 호스팅: 무료
- ✅ 무제한 대역폭
- ✅ 총 비용: **$0/월**

### 도메인 (선택사항)
- Cloudflare Registrar: 약 $10/년 (최저가)
- 또는 무료 서브도메인 사용 가능 (예: `*.pages.dev`)

**총 예상 비용: $0-10/년** ✅

**100GB 트래픽 처리 가능 여부:**
- ✅ 업로드 50GB: R2 무료 10GB 저장 (임시 파일이므로 자동 삭제로 관리)
- ✅ 다운로드 50GB: R2 무제한 egress로 가능
- ✅ **결론: 완전히 무료로 가능!**

## 🚀 배포 계획 (Cloudflare + Vercel - 매우 간단!)

### 1단계: 개발 환경 구축 (5분)
```bash
# 프론트엔드 프로젝트 초기화
npm create vite@latest file-share-frontend -- --template react-ts
cd file-share-frontend
npm install

# Workers 프로젝트 초기화
npm create cloudflare@latest file-share-api
cd file-share-api
npm install @aws-sdk/client-s3 zod
```

### 2단계: Cloudflare 설정 (10분)
1. Cloudflare 계정 생성 (무료)
2. R2 버킷 생성
   - Dashboard → R2 → Create bucket
   - 버킷 이름: `file-share-bucket`
3. D1 데이터베이스 생성
   - Dashboard → D1 → Create database
   - 데이터베이스 이름: `file-share-db`
   - SQL 스키마 실행
4. Workers 서비스 생성
   - Dashboard → Workers → Create service
   - 서비스 이름: `file-share-api`

### 3단계: 코드 작성 및 배포 (1시간)
```bash
# Workers 배포
cd file-share-api
npm run deploy

# 프론트엔드 배포 (Vercel)
cd file-share-frontend
vercel deploy

# 또는 Cloudflare Pages 사용
npx wrangler pages deploy dist
```

### 4단계: Cron Trigger 설정 (5분)
- Cloudflare Dashboard → Workers → file-share-api → Triggers
- Cron Trigger 추가: `0 * * * *` (매 시간마다)

**총 소요 시간: 약 1시간 20분** ⚡

## 📝 구현 우선순위

### MVP (Minimum Viable Product)
1. ✅ 파일 업로드
2. ✅ 공유 링크 생성
3. ✅ 파일 다운로드
4. ✅ 자동 삭제 (24시간)

### Phase 2
1. 비밀번호 보호
2. 다운로드 횟수 제한
3. 사용자 지정 만료 시간
4. 파일 미리보기 (이미지, PDF)

### Phase 3
1. 대용량 파일 청크 업로드
2. 진행률 표시
3. 다중 파일 업로드
4. ZIP 다운로드

## 🔒 보안 고려사항

1. **파일 검증**
   - 파일 크기 제한
   - MIME 타입 검증
   - 바이러스 스캔 (선택사항)

2. **Rate Limiting**
   - IP 기반 제한
   - Cloudflare Rate Limiting 활용

3. **데이터 보호**
   - HTTPS 강제
   - 파일 암호화 저장 (선택사항)
   - 비밀번호 해싱 (bcrypt)

4. **자동 삭제**
   - Cron 작업으로 정기적 정리
   - 만료된 파일 즉시 삭제

## 📈 모니터링 및 유지보수

1. **로깅**
   - 파일 업로드/다운로드 로그
   - 에러 로그
   - 성능 메트릭

2. **알림**
   - 스토리지 용량 경고
   - 에러 알림 (선택사항)

3. **백업**
   - 데이터베이스 정기 백업
   - 설정 파일 백업

## 🎯 대안 솔루션 (Oracle Cloud 사용 불가 시)

### 대안 1: Railway + Cloudflare R2
- Railway: 무료 $5 크레딧/월
- Cloudflare R2: 무료 10GB
- **제한**: 저장 용량이 작음

### 대안 2: Fly.io + Cloudflare R2
- Fly.io: 무료 티어 (제한적)
- Cloudflare R2: 무료 10GB
- **제한**: 트래픽 제한

### 대안 3: Vercel + Cloudflare R2
- Vercel: 무료 (제한적)
- Cloudflare R2: 무료 10GB
- **제한**: 서버리스 함수 제한

## ✅ 결론 및 추천

### 🏆 최종 추천: Cloudflare R2 + Workers + D1 + Vercel ⭐⭐⭐

**왜 이 조합인가?**
1. ✅ **설정이 매우 간단** - VM 관리 불필요, 서버리스 아키텍처
2. ✅ **100GB 트래픽 처리 가능** - R2 무제한 egress
3. ✅ **완전히 무료** - 모든 서비스 무료 티어로 가능
4. ✅ **빠른 배포** - 코드만 작성하면 바로 배포
5. ✅ **자동 스케일링** - 트래픽 증가 시 자동 처리

**10GB 저장 제한 해결책:**
- 임시 파일이므로 자동 삭제로 관리
- 동시에 존재하는 파일이 10GB 이하만 유지
- 개인 사용 목적이므로 충분히 가능

**다음 단계:**
1. Cloudflare 계정 생성 (5분)
2. R2 버킷 및 D1 데이터베이스 생성 (10분)
3. Workers 프로젝트 생성 및 코드 작성 (1시간)
4. 프론트엔드 개발 및 Vercel 배포 (1시간)
5. Cron Trigger 설정 (5분)

**총 소요 시간: 약 2-3시간** ⚡

**주의사항:**
- R2 저장 용량 10GB 제한 (임시 파일이므로 문제없음)
- Workers 실행 시간 제한 (하지만 파일 업로드/다운로드는 충분)
- 정기적으로 사용량을 모니터링하여 무료 티어 범위 내에서 운영하세요

