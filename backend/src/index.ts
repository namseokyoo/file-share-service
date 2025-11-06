/**
 * File Share Service - Cloudflare Workers Backend
 * 
 * API Endpoints:
 * - POST /api/upload - 파일 업로드
 * - GET /api/download/:id - 파일 다운로드
 * - GET /api/info/:id - 파일 정보 조회
 * - POST /api/cleanup - 만료 파일 정리 (Cron)
 */

import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';

interface FileRecord {
	id: string;
	filename: string;
	original_filename: string;
	size: number;
	mime_type: string | null;
	storage_key: string;
	expires_at: number;
	password_hash: string | null;
	download_count: number;
	max_downloads: number | null;
	created_at: number;
}

interface Env {
	BUCKET: R2Bucket;
	DB: D1Database;
}

// CORS 헤더
const corsHeaders = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
	'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;

		// CORS preflight 처리
		if (request.method === 'OPTIONS') {
			return new Response(null, { headers: corsHeaders });
		}

		try {
			// 파일 업로드
			if (path === '/api/upload' && request.method === 'POST') {
				return await handleUpload(request, env);
			}

			// 파일 다운로드
			if (path.startsWith('/api/download/') && request.method === 'GET') {
				const id = path.split('/')[3];
				return await handleDownload(id, request, env);
			}

			// 파일 정보 조회
			if (path.startsWith('/api/info/') && request.method === 'GET') {
				const id = path.split('/')[3];
				return await handleInfo(id, env);
			}

			// 만료 파일 정리 (Cron에서 호출)
			if (path === '/api/cleanup' && request.method === 'POST') {
				return await handleCleanup(env);
			}

			return new Response(JSON.stringify({ error: 'Not Found' }), {
				status: 404,
				headers: { ...corsHeaders, 'Content-Type': 'application/json' },
			});
		} catch (error) {
			console.error('Error:', error);
			return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
				status: 500,
				headers: { ...corsHeaders, 'Content-Type': 'application/json' },
			});
		}
	},

	// Cron Trigger 핸들러
	async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
		ctx.waitUntil(handleCleanup(env));
	},
} satisfies ExportedHandler<Env>;

async function handleUpload(request: Request, env: Env): Promise<Response> {
	try {
		const formData = await request.formData();
		const file = formData.get('file') as File | null;
		const password = formData.get('password') as string | null;
		const expiryHours = parseInt(formData.get('expiryHours') as string) || 24;

		if (!file) {
			return jsonResponse({ error: 'No file provided' }, 400);
		}

		// 파일 크기 제한 (5GB)
		const MAX_SIZE = 5 * 1024 * 1024 * 1024;
		if (file.size > MAX_SIZE) {
			return jsonResponse({ error: 'File too large (max 5GB)' }, 400);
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
		let passwordHash: string | null = null;
		if (password) {
			passwordHash = await bcrypt.hash(password, 10);
		}

		// D1에 메타데이터 저장
		await env.DB.prepare(
			`INSERT INTO files (id, filename, original_filename, size, mime_type, storage_key, expires_at, password_hash)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		)
			.bind(fileId, file.name, file.name, file.size, file.type || null, storageKey, expiresAt, passwordHash)
			.run();

		return jsonResponse({
			id: fileId,
			downloadUrl: `${new URL(request.url).origin}/api/download/${fileId}`,
			expiresAt: new Date(expiresAt * 1000).toISOString(),
			size: file.size,
		});
	} catch (error) {
		console.error('Upload error:', error);
		return jsonResponse({ error: 'Upload failed' }, 500);
	}
}

async function handleDownload(id: string, request: Request, env: Env): Promise<Response> {
	try {
		const url = new URL(request.url);
		const password = url.searchParams.get('password');

		// 파일 정보 조회
		const result = await env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(id).first<FileRecord>();

		if (!result) {
			return jsonResponse({ error: 'File not found' }, 404);
		}

		// 만료 확인
		if (result.expires_at < Math.floor(Date.now() / 1000)) {
			return jsonResponse({ error: 'File has expired' }, 410);
		}

		// 비밀번호 확인
		if (result.password_hash) {
			if (!password) {
				return jsonResponse({ error: 'Password required' }, 401);
			}
			const isValid = await bcrypt.compare(password, result.password_hash);
			if (!isValid) {
				return jsonResponse({ error: 'Invalid password' }, 403);
			}
		}

		// 다운로드 횟수 확인
		if (result.max_downloads && result.download_count >= result.max_downloads) {
			return jsonResponse({ error: 'Download limit reached' }, 403);
		}

		// 다운로드 횟수 증가
		await env.DB.prepare('UPDATE files SET download_count = download_count + 1 WHERE id = ?').bind(id).run();

		// R2에서 파일 가져오기
		const object = await env.BUCKET.get(result.storage_key);
		if (!object) {
			return jsonResponse({ error: 'File not found in storage' }, 404);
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
		return jsonResponse({ error: 'Download failed' }, 500);
	}
}

async function handleInfo(id: string, env: Env): Promise<Response> {
	try {
		const result = await env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(id).first<FileRecord>();

		if (!result) {
			return jsonResponse({ error: 'File not found' }, 404);
		}

		return jsonResponse({
			id: result.id,
			filename: result.original_filename,
			size: result.size,
			expiresAt: new Date(result.expires_at * 1000).toISOString(),
			downloadCount: result.download_count,
			hasPassword: !!result.password_hash,
		});
	} catch (error) {
		console.error('Info error:', error);
		return jsonResponse({ error: 'Failed to get file info' }, 500);
	}
}

async function handleCleanup(env: Env): Promise<Response> {
	try {
		const now = Math.floor(Date.now() / 1000);
		const expiredFiles = await env.DB.prepare('SELECT id, storage_key FROM files WHERE expires_at < ?')
			.bind(now)
			.all<{ id: string; storage_key: string }>();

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

		return jsonResponse({ deleted: deletedCount });
	} catch (error) {
		console.error('Cleanup error:', error);
		return jsonResponse({ error: 'Cleanup failed' }, 500);
	}
}

function jsonResponse(data: any, status: number = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { ...corsHeaders, 'Content-Type': 'application/json' },
	});
}
