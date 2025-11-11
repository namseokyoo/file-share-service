import { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import axios from 'axios';

// API URL - 배포 후 실제 Workers URL로 변경
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8787';

interface UploadResult {
  id: string;
  downloadUrl: string;
  expiresAt: string;
  size: number;
}

function App() {
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [password, setPassword] = useState('');
  const [expiryHours, setExpiryHours] = useState(24);
  const [error, setError] = useState<string | null>(null);

  const onDrop = async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) {
      return;
    }

    const file = acceptedFiles[0];
    setUploading(true);
    setUploadProgress(0);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append('file', file);
    if (password) {
      formData.append('password', password);
    }
    formData.append('expiryHours', expiryHours.toString());

    try {
      const response = await axios.post(`${API_URL}/api/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(percentCompleted);
          }
        },
      });

      setResult(response.data);
      setUploadProgress(100);
    } catch (err: any) {
      console.error('Upload error:', err);
      setError(err.response?.data?.error || '업로드 실패');
      setUploadProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
    disabled: uploading,
  });

  return (
    <main className="flex min-h-screen justify-center bg-slate-950 px-4 py-12 text-slate-100">
      <div className="w-full max-w-xl space-y-6">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-6">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold">파일 공유</h1>
            <p className="text-sm text-slate-400">필요한 만큼만 나누세요.</p>
          </header>

          <div
            {...getRootProps()}
            className={`flex h-40 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed transition ${
              isDragActive
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-slate-700 hover:border-cyan-400 hover:bg-slate-900/70'
            } ${uploading ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
            aria-label="파일 업로드"
          >
            <input {...getInputProps({ 'aria-label': '업로드할 파일을 선택하세요' })} />
            {uploading ? (
              <div className="flex w-full flex-col items-center gap-3 px-4">
                <div className="w-full space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>업로드 중...</span>
                    <span className="font-medium">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-400 transition-all duration-300 ease-out"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 text-center">
                <svg
                  className="h-10 w-10 text-cyan-300"
                  stroke="currentColor"
                  fill="none"
                  viewBox="0 0 48 48"
                  aria-hidden
                >
                  <path
                    d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-sm font-medium">파일을 드래그하거나 클릭하세요.</span>
                <span className="text-xs text-slate-400">단일 파일 최대 5GB 업로드.</span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2" aria-label="업로드 옵션">
            <label className="flex flex-col gap-2 text-sm">
              <span className="text-slate-300">만료 시간</span>
              <input
                type="number"
                value={expiryHours}
                onChange={(e) => setExpiryHours(parseInt(e.target.value, 10) || 24)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                min={1}
                max={168}
                disabled={uploading}
              />
            </label>
            <label className="flex flex-col gap-2 text-sm">
              <span className="text-slate-300">비밀번호</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                placeholder="선택 입력"
                disabled={uploading}
              />
            </label>
          </div>

          <p className="text-right text-xs text-slate-500">만료 후 파일은 즉시 삭제됩니다.</p>

          {result && (
            <div className="rounded-xl border border-slate-800/70 bg-slate-900/80 p-4 space-y-4">
              <div className="flex flex-col gap-3 md:flex-row">
                <input
                  type="text"
                  value={result.downloadUrl}
                  readOnly
                  className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  aria-label="공유 링크"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(result.downloadUrl);
                    alert('공유 링크가 복사되었습니다.');
                  }}
                  className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-900 transition hover:bg-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  복사
                </button>
              </div>
              <div className="grid gap-2 text-xs text-slate-400 md:grid-cols-2">
                <span>파일 크기: {(result.size / 1024 / 1024).toFixed(2)} MB</span>
                <span>만료 시간: {new Date(result.expiresAt).toLocaleString('ko-KR')}</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default App;
