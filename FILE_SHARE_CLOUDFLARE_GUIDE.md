# Cloudflare + Vercel 빠른 시작 가이드

## 🎯 Cloudflare R2 + Workers + D1 + Vercel 구성

이 가이드는 Oracle Cloud 없이 **완전히 무료**로 파일 공유 서비스를 만드는 방법입니다.

## 📋 사전 준비

1. Cloudflare 계정 생성 (무료)
2. Vercel 계정 생성 (무료, GitHub 연동)
3. Node.js 18+ 설치

## 🚀 1단계: Cloudflare 설정 (10분)

### 1.1 R2 버킷 생성
1. Cloudflare Dashboard → R2 → Create bucket
2. 버킷 이름: `file-share-bucket`
3. 리전 선택 (가까운 곳 선택)

### 1.2 D1 데이터베이스 생성
1. Cloudflare Dashboard → D1 → Create database
2. 데이터베이스 이름: `file-share-db`
3. SQL 스키마 실행:

```sql
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  mime_type TEXT,
  storage_key TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  password_hash TEXT,
  download_count INTEGER DEFAULT 0,
  max_downloads INTEGER,
  created_at INTEGER DEFAULT (unixepoch())
);

CREATE INDEX idx_expires_at ON files(expires_at);
CREATE INDEX idx_storage_key ON files(storage_key);
```

### 1.3 Workers 서비스 생성
1. Cloudflare Dashboard → Workers & Pages → Create application
2. Create Worker 선택
3. 서비스 이름: `file-share-api`

## 🔧 2단계: Workers 코드 작성

### 2.1 프로젝트 구조
```
file-share-api/
├── src/
│   └── index.ts          # 메인 Workers 코드
├── wrangler.toml         # Workers 설정
└── package.json
```

### 2.2 `wrangler.toml` 설정

```toml
name = "file-share-api"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "file-share-bucket"

[[d1_databases]]
binding = "DB"
database_name = "file-share-db"
database_id = "your-database-id"  # D1에서 확인

[triggers]
crons = ["0 * * * *"]  # 매 시간마다 실행
```

### 2.3 핵심 Workers 코드 (`src/index.ts`)

```typescript
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';

// R2는 S3 호환 API 사용
const R2_ENDPOINT = `https://${ACCOUNT_ID}.r2.cloudflarestorage.com`;

const s3Client = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
});

interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  ACCOUNT_ID: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS 헤더
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // 파일 업로드
    if (path === '/api/upload' && request.method === 'POST') {
      return handleUpload(request, env, corsHeaders);
    }

    // 파일 다운로드
    if (path.startsWith('/api/download/') && request.method === 'GET') {
      const id = path.split('/')[3];
      return handleDownload(id, request, env, corsHeaders);
    }

    // 파일 정보 조회
    if (path.startsWith('/api/info/') && request.method === 'GET') {
      const id = path.split('/')[3];
      return handleInfo(id, env, corsHeaders);
    }

    // 만료 파일 정리 (Cron에서 호출)
    if (path === '/api/cleanup' && request.method === 'POST') {
      return handleCleanup(env);
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  },

  // Cron Trigger 핸들러
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleCleanup(env));
  },
};

async function handleUpload(request: Request, env: Env, corsHeaders: Record<string, string>): Promise<Response> {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const password = formData.get('password') as string | null;
    const expiryHours = parseInt(formData.get('expiryHours') as string) || 24;

    if (!file) {
      return new Response(JSON.stringify({ error: 'No file provided' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 파일 크기 제한 (5GB)
    const MAX_SIZE = 5 * 1024 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return new Response(JSON.stringify({ error: 'File too large' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const fileId = uuidv4();
    const storageKey = `files/${fileId}/${file.name}`;
    const expiresAt = Math.floor(Date.now() / 1000) + expiryHours * 3600;

    // R2에 파일 업로드
    await env.BUCKET.put(storageKey, file.stream(), {
      httpMetadata: {
        contentType: file.type,
      },
    });

    // 비밀번호 해싱
    let passwordHash = null;
    if (password) {
      passwordHash = await bcrypt.hash(password, 10);
    }

    // D1에 메타데이터 저장
    await env.DB.prepare(
      `INSERT INTO files (id, filename, original_filename, size, mime_type, storage_key, expires_at, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      fileId,
      file.name,
      file.name,
      file.size,
      file.type,
      storageKey,
      expiresAt,
      passwordHash
    ).run();

    return new Response(
      JSON.stringify({
        id: fileId,
        downloadUrl: `${new URL(request.url).origin}/api/download/${fileId}`,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        size: file.size,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Upload error:', error);
    return new Response(JSON.stringify({ error: 'Upload failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

async function handleDownload(
  id: string,
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const password = url.searchParams.get('password');

    // 파일 정보 조회
    const result = await env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(id).first<{
      id: string;
      original_filename: string;
      mime_type: string;
      storage_key: string;
      expires_at: number;
      password_hash: string | null;
      download_count: number;
      max_downloads: number | null;
    }>();

    if (!result) {
      return new Response(JSON.stringify({ error: 'File not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 만료 확인
    if (result.expires_at < Math.floor(Date.now() / 1000)) {
      return new Response(JSON.stringify({ error: 'File has expired' }), {
        status: 410,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 비밀번호 확인
    if (result.password_hash) {
      if (!password) {
        return new Response(JSON.stringify({ error: 'Password required' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const isValid = await bcrypt.compare(password, result.password_hash);
      if (!isValid) {
        return new Response(JSON.stringify({ error: 'Invalid password' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // 다운로드 횟수 확인
    if (result.max_downloads && result.download_count >= result.max_downloads) {
      return new Response(JSON.stringify({ error: 'Download limit reached' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 다운로드 횟수 증가
    await env.DB.prepare('UPDATE files SET download_count = download_count + 1 WHERE id = ?')
      .bind(id)
      .run();

    // R2에서 파일 가져오기
    const object = await env.BUCKET.get(result.storage_key);
    if (!object) {
      return new Response(JSON.stringify({ error: 'File not found in storage' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(object.body, {
      headers: {
        ...corsHeaders,
        'Content-Type': result.mime_type || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(result.original_filename)}"`,
      },
    });
  } catch (error) {
    console.error('Download error:', error);
    return new Response(JSON.stringify({ error: 'Download failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

async function handleInfo(id: string, env: Env, corsHeaders: Record<string, string>): Promise<Response> {
  try {
    const result = await env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(id).first();

    if (!result) {
      return new Response(JSON.stringify({ error: 'File not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      id: result.id,
      filename: result.original_filename,
      size: result.size,
      expiresAt: new Date(result.expires_at * 1000).toISOString(),
      downloadCount: result.download_count,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Info error:', error);
    return new Response(JSON.stringify({ error: 'Failed to get file info' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

async function handleCleanup(env: Env): Promise<Response> {
  try {
    const now = Math.floor(Date.now() / 1000);
    const expiredFiles = await env.DB.prepare(
      'SELECT id, storage_key FROM files WHERE expires_at < ?'
    ).bind(now).all<{ id: string; storage_key: string }>();

    let deletedCount = 0;
    for (const file of expiredFiles.results || []) {
      try {
        // R2에서 파일 삭제
        await env.BUCKET.delete(file.storage_key);
        // D1에서 레코드 삭제
        await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(file.id).run();
        deletedCount++;
      } catch (error) {
        console.error(`Error deleting file ${file.id}:`, error);
      }
    }

    return new Response(JSON.stringify({ deleted: deletedCount }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Cleanup error:', error);
    return new Response(JSON.stringify({ error: 'Cleanup failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
```

### 2.4 환경 변수 설정

Cloudflare Dashboard → Workers → file-share-api → Settings → Variables에서 설정:

- `R2_ACCESS_KEY_ID`: R2 API 키
- `R2_SECRET_ACCESS_KEY`: R2 시크릿 키
- `ACCOUNT_ID`: Cloudflare 계정 ID

## 🎨 3단계: 프론트엔드 개발

### 3.1 `FileUpload.tsx` 컴포넌트

```typescript
import { useState } from 'react';
import { useDropzone } from 'react-dropzone';

const API_URL = 'https://file-share-api.your-subdomain.workers.dev';

export function FileUpload() {
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [password, setPassword] = useState('');
  const [expiryHours, setExpiryHours] = useState(24);

  const onDrop = async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;

    const file = acceptedFiles[0];
    setUploading(true);

    const formData = new FormData();
    formData.append('file', file);
    if (password) {
      formData.append('password', password);
    }
    formData.append('expiryHours', expiryHours.toString());

    try {
      const response = await fetch(`${API_URL}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      const data = await response.json();
      setResult(data);
    } catch (error) {
      console.error('Upload error:', error);
      alert('업로드 실패');
    } finally {
      setUploading(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
  });

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors ${
          isDragActive ? 'border-cyan-400 bg-cyan-900/20' : 'border-gray-600'
        }`}
      >
        <input {...getInputProps()} />
        {uploading ? (
          <p>업로드 중...</p>
        ) : (
          <div>
            <p className="text-lg mb-4">
              {isDragActive ? '파일을 여기에 놓으세요' : '파일을 드래그하거나 클릭하여 업로드'}
            </p>
            <p className="text-sm text-gray-400">최대 5GB</p>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-4">
        <div>
          <label className="block text-sm mb-2">만료 시간 (시간)</label>
          <input
            type="number"
            value={expiryHours}
            onChange={(e) => setExpiryHours(parseInt(e.target.value))}
            className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2"
            min="1"
            max="168"
          />
        </div>

        <div>
          <label className="block text-sm mb-2">비밀번호 (선택사항)</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2"
            placeholder="비밀번호를 입력하세요"
          />
        </div>
      </div>

      {result && (
        <div className="mt-6 p-4 bg-gray-800 rounded-lg">
          <p className="text-sm text-gray-400 mb-2">공유 링크:</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={result.downloadUrl}
              readOnly
              className="flex-1 bg-gray-700 border border-gray-600 rounded px-3 py-2 text-sm"
            />
            <button
              onClick={() => {
                navigator.clipboard.writeText(result.downloadUrl);
                alert('링크가 복사되었습니다');
              }}
              className="px-4 py-2 bg-cyan-600 text-white rounded hover:bg-cyan-700"
            >
              복사
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            만료 시간: {new Date(result.expiresAt).toLocaleString()}
          </p>
        </div>
      )}
    </div>
  );
}
```

## 🚀 4단계: 배포

### 4.1 Workers 배포
```bash
cd file-share-api
npm run deploy
```

### 4.2 프론트엔드 배포 (Vercel)
```bash
cd file-share-frontend
npm run build
vercel deploy
```

또는 Cloudflare Pages 사용:
```bash
npx wrangler pages deploy dist
```

## ✅ 완료!

이제 완전히 무료로 파일 공유 서비스가 작동합니다!

**주요 특징:**
- ✅ 무제한 다운로드 트래픽 (R2 egress)
- ✅ 자동 파일 삭제 (Cron Trigger)
- ✅ 비밀번호 보호 옵션
- ✅ 서버리스 아키텍처 (VM 관리 불필요)
- ✅ 완전히 무료!

**참고:**
- R2 저장 용량 10GB 제한 (임시 파일이므로 자동 삭제로 관리)
- Workers 요청 제한: 10만 요청/일 (개인 사용에는 충분)

