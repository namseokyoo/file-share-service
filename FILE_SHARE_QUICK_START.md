# 파일 공유 서비스 - 빠른 시작 가이드

## 🚀 빠른 시작 (Cloudflare + Vercel 버전 - 추천! ⭐)

### 1. 프로젝트 생성

```bash
# 프론트엔드
npm create vite@latest file-share-frontend -- --template react-ts
cd file-share-frontend
npm install react-dropzone axios

# 백엔드 (Cloudflare Workers)
npm create cloudflare@latest file-share-api
cd file-share-api
npm install @aws-sdk/client-s3 zod uuid bcryptjs
npm install -D @types/uuid @types/bcryptjs
```

### 2. 환경 변수 설정

**백엔드 `.env`**
```env
# 서버 설정
PORT=3000
NODE_ENV=production

# PostgreSQL
DATABASE_URL=postgresql://user:password@localhost:5432/fileshare

# Oracle Cloud 설정
OCI_REGION=us-ashburn-1
OCI_NAMESPACE=your-namespace
OCI_BUCKET_NAME=file-share-bucket
OCI_CONFIG_FILE=~/.oci/config

# 보안
JWT_SECRET=your-secret-key-here
BCRYPT_ROUNDS=10

# 파일 설정
MAX_FILE_SIZE=5368709120  # 5GB
DEFAULT_EXPIRY_HOURS=24
UPLOAD_DIR=./uploads
```

### 3. 데이터베이스 스키마

**`backend/database/schema.sql`**
```sql
-- 파일 메타데이터 테이블
CREATE TABLE IF NOT EXISTS files (
  id VARCHAR(255) PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  size BIGINT NOT NULL,
  mime_type VARCHAR(100),
  storage_key VARCHAR(255) NOT NULL,
  storage_provider VARCHAR(50) DEFAULT 'oracle',
  expires_at TIMESTAMP NOT NULL,
  password_hash VARCHAR(255),
  download_count INT DEFAULT 0,
  max_downloads INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_expires_at ON files(expires_at);
CREATE INDEX IF NOT EXISTS idx_storage_key ON files(storage_key);
CREATE INDEX IF NOT EXISTS idx_created_at ON files(created_at);

-- 만료된 파일 자동 삭제를 위한 함수 (선택사항)
CREATE OR REPLACE FUNCTION cleanup_expired_files()
RETURNS void AS $$
BEGIN
  DELETE FROM files WHERE expires_at < NOW();
END;
$$ LANGUAGE plpgsql;
```

### 4. 핵심 백엔드 코드 구조

**`backend/src/config/oracle.ts`** - Oracle Cloud 설정
```typescript
import * as oci from '@oracle/oci-sdk';
import * as fs from 'fs';
import * as path from 'path';

export function getObjectStorageClient(): oci.objectstorage.ObjectStorageClient {
  const provider = new oci.common.ConfigFileAuthenticationDetailsProvider();
  return new oci.objectstorage.ObjectStorageClient({
    authenticationDetailsProvider: provider
  });
}

export async function uploadToOracle(
  bucketName: string,
  objectName: string,
  filePath: string
): Promise<string> {
  const client = getObjectStorageClient();
  const namespace = await getNamespace();
  
  const putObjectRequest: oci.objectstorage.requests.PutObjectRequest = {
    namespaceName: namespace,
    bucketName: bucketName,
    putObjectBody: fs.createReadStream(filePath),
    objectName: objectName,
    contentLength: fs.statSync(filePath).size
  };

  await client.putObject(putObjectRequest);
  return objectName;
}

export async function downloadFromOracle(
  bucketName: string,
  objectName: string
): Promise<NodeJS.ReadableStream> {
  const client = getObjectStorageClient();
  const namespace = await getNamespace();
  
  const getObjectRequest: oci.objectstorage.requests.GetObjectRequest = {
    namespaceName: namespace,
    bucketName: bucketName,
    objectName: objectName
  };

  const response = await client.getObject(getObjectRequest);
  return response.value;
}

async function getNamespace(): Promise<string> {
  const client = getObjectStorageClient();
  const request: oci.objectstorage.requests.GetNamespaceRequest = {};
  const response = await client.getNamespace(request);
  return response.value;
}
```

**`backend/src/routes/upload.ts`** - 파일 업로드 라우트
```typescript
import express from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { uploadToOracle } from '../config/oracle';
import { db } from '../config/database';
import bcrypt from 'bcrypt';

const router = express.Router();
const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE || '5368709120') // 5GB
  }
});

router.post('/', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileId = uuidv4();
    const expiresAt = new Date();
    expiresAt.setHours(
      expiresAt.getHours() + 
      parseInt(process.env.DEFAULT_EXPIRY_HOURS || '24')
    );

    // 비밀번호 해싱 (있는 경우)
    let passwordHash = null;
    if (req.body.password) {
      passwordHash = await bcrypt.hash(req.body.password, 10);
    }

    // Oracle Cloud에 업로드
    const storageKey = `files/${fileId}/${req.file.originalname}`;
    await uploadToOracle(
      process.env.OCI_BUCKET_NAME!,
      storageKey,
      req.file.path
    );

    // 데이터베이스에 메타데이터 저장
    await db.query(
      `INSERT INTO files (id, filename, original_filename, size, mime_type, storage_key, expires_at, password_hash, max_downloads)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        fileId,
        req.file.filename,
        req.file.originalname,
        req.file.size,
        req.file.mimetype,
        storageKey,
        expiresAt,
        passwordHash,
        req.body.maxDownloads || null
      ]
    );

    // 임시 파일 삭제
    const fs = require('fs');
    fs.unlinkSync(req.file.path);

    res.json({
      id: fileId,
      downloadUrl: `${process.env.FRONTEND_URL}/download/${fileId}`,
      expiresAt: expiresAt.toISOString(),
      size: req.file.size
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Upload failed' });
  }
});

export default router;
```

**`backend/src/routes/download.ts`** - 파일 다운로드 라우트
```typescript
import express from 'express';
import { downloadFromOracle } from '../config/oracle';
import { db } from '../config/database';
import bcrypt from 'bcrypt';

const router = express.Router();

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.query;

    // 파일 정보 조회
    const result = await db.query(
      'SELECT * FROM files WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }

    const file = result.rows[0];

    // 만료 확인
    if (new Date(file.expires_at) < new Date()) {
      return res.status(410).json({ error: 'File has expired' });
    }

    // 비밀번호 확인
    if (file.password_hash) {
      if (!password) {
        return res.status(401).json({ error: 'Password required' });
      }
      const isValid = await bcrypt.compare(password as string, file.password_hash);
      if (!isValid) {
        return res.status(403).json({ error: 'Invalid password' });
      }
    }

    // 다운로드 횟수 확인
    if (file.max_downloads && file.download_count >= file.max_downloads) {
      return res.status(403).json({ error: 'Download limit reached' });
    }

    // 다운로드 횟수 증가
    await db.query(
      'UPDATE files SET download_count = download_count + 1 WHERE id = $1',
      [id]
    );

    // Oracle Cloud에서 파일 다운로드
    const stream = await downloadFromOracle(
      process.env.OCI_BUCKET_NAME!,
      file.storage_key
    );

    res.setHeader('Content-Type', file.mime_type);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(file.original_filename)}"`
    );
    res.setHeader('Content-Length', file.size);

    stream.pipe(res);
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({ error: 'Download failed' });
  }
});

export default router;
```

**`backend/src/jobs/cleanup.ts`** - 자동 삭제 작업
```typescript
import cron from 'node-cron';
import { db } from '../config/database';
import { getObjectStorageClient } from '../config/oracle';
import * as oci from '@oracle/oci-sdk';

export function startCleanupJob() {
  // 매 시간마다 실행
  cron.schedule('0 * * * *', async () => {
    console.log('Starting cleanup job...');
    
    try {
      // 만료된 파일 조회
      const expiredFiles = await db.query(
        'SELECT id, storage_key FROM files WHERE expires_at < NOW()'
      );

      if (expiredFiles.rows.length === 0) {
        console.log('No expired files to clean up');
        return;
      }

      const client = getObjectStorageClient();
      const namespace = await getNamespace();

      // 각 파일 삭제
      for (const file of expiredFiles.rows) {
        try {
          // Oracle Cloud에서 파일 삭제
          const deleteRequest: oci.objectstorage.requests.DeleteObjectRequest = {
            namespaceName: namespace,
            bucketName: process.env.OCI_BUCKET_NAME!,
            objectName: file.storage_key
          };
          await client.deleteObject(deleteRequest);

          // 데이터베이스에서 레코드 삭제
          await db.query('DELETE FROM files WHERE id = $1', [file.id]);
          
          console.log(`Deleted file: ${file.id}`);
        } catch (error) {
          console.error(`Error deleting file ${file.id}:`, error);
        }
      }

      console.log(`Cleanup completed. Deleted ${expiredFiles.rows.length} files.`);
    } catch (error) {
      console.error('Cleanup job error:', error);
    }
  });
}

async function getNamespace(): Promise<string> {
  const client = getObjectStorageClient();
  const request: oci.objectstorage.requests.GetNamespaceRequest = {};
  const response = await client.getNamespace(request);
  return response.value;
}
```

### 5. 프론트엔드 핵심 컴포넌트

**`frontend/src/components/FileUpload.tsx`**
```typescript
import { useState } from 'react';
import { useDropzone } from 'react-dropzone';

interface UploadResult {
  id: string;
  downloadUrl: string;
  expiresAt: string;
  size: number;
}

export function FileUpload() {
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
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
      const response = await fetch('http://localhost:3000/api/upload', {
        method: 'POST',
        body: formData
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
    maxFiles: 1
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

## 📦 배포 체크리스트

### Oracle Cloud 설정
- [ ] Oracle Cloud 계정 생성
- [ ] Always Free Tier 활성화
- [ ] VM 인스턴스 생성 (Ubuntu 22.04)
- [ ] Object Storage 버킷 생성
- [ ] API 키 생성 및 다운로드
- [ ] 보안 리스트 규칙 설정 (포트 22, 80, 443 열기)

### 서버 설정
- [ ] SSH로 VM 접속
- [ ] Node.js 20+ 설치
- [ ] PostgreSQL 설치 및 데이터베이스 생성
- [ ] Nginx 설치 및 설정
- [ ] SSL 인증서 설정 (Let's Encrypt)
- [ ] PM2 설치 및 프로세스 관리 설정

### Cloudflare 설정
- [ ] 도메인 추가 (또는 Cloudflare Pages 사용)
- [ ] DNS 레코드 설정
- [ ] SSL/TLS 모드: Full
- [ ] 프록시 활성화
- [ ] Page Rules 설정 (캐싱 제외)

### 모니터링 설정
- [ ] 로그 파일 위치 확인
- [ ] 디스크 사용량 모니터링 스크립트
- [ ] 데이터베이스 백업 스크립트

## 🔍 트러블슈팅

### 일반적인 문제

1. **Oracle Cloud 연결 실패**
   - API 키 파일 경로 확인
   - 권한 설정 확인
   - 리전 설정 확인

2. **대용량 파일 업로드 실패**
   - Nginx `client_max_body_size` 설정
   - Node.js 메모리 제한 확인
   - 청크 업로드 구현 고려

3. **자동 삭제가 작동하지 않음**
   - Cron 작업 실행 확인
   - 데이터베이스 연결 확인
   - 로그 확인

## 📚 추가 리소스

- [Oracle Cloud 문서](https://docs.oracle.com/en-us/iaas/Content/home.htm)
- [Cloudflare Workers 문서](https://developers.cloudflare.com/workers/)
- [Oracle Object Storage SDK](https://docs.oracle.com/en-us/iaas/tools/typescript/latest/)

