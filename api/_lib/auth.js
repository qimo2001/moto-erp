// 서버 전용 공통 모듈 (파일명이 _ 로 시작하는 폴더는 Vercel이 API 경로로 노출하지 않음)
// - Firebase 로그인 토큰 검증
// - Supabase를 service_role 키로 호출 (키는 Vercel 환경변수에만 존재)
import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'ds-motorsport-erp';
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://zunzruhwhypfiayaiytl.supabase.co';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function sbHeaders(extra = {}) {
  if (!SERVICE_KEY) throw new HttpError(500, '서버 설정 오류: SUPABASE_SERVICE_ROLE_KEY 환경변수가 없습니다.');
  const h = { apikey: SERVICE_KEY, 'Content-Type': 'application/json', ...extra };
  // 기존 JWT 형식 키(eyJ...)만 Authorization 헤더에도 넣음. 새 형식(sb_secret_...)은 apikey 헤더만 사용.
  if (SERVICE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SERVICE_KEY;
  return h;
}

export function sbUrl(path) {
  return `${SUPABASE_URL}/rest/v1/${path}`;
}

// Firebase ID 토큰 검증 → erp_users에서 활성 사용자 확인 → 권한 행 반환
export async function requireUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, '로그인이 필요합니다.');

  let payload;
  try {
    ({ payload } = await jwtVerify(token, GOOGLE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    }));
  } catch {
    throw new HttpError(401, '로그인 정보가 만료되었거나 올바르지 않습니다. 다시 로그인해 주세요.');
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new HttpError(403, '이메일 인증이 확인되지 않은 계정입니다.');
  }

  const res = await fetch(
    sbUrl(`erp_users?email=eq.${encodeURIComponent(payload.email)}&select=*`),
    { headers: sbHeaders() }
  );
  if (!res.ok) throw new HttpError(502, '권한 정보를 불러오지 못했습니다.');
  const rows = await res.json();
  const perm = rows.find(r => r.role !== 'system');
  if (!perm || !perm.is_active) throw new HttpError(403, '접근 권한이 없는 계정입니다. 관리자에게 문의하세요.');
  return perm;
}

export function sendError(res, e) {
  const status = e instanceof HttpError ? e.status : 500;
  if (status === 500) console.error('[api] 내부 오류:', e?.message);
  res.status(status).json({ error: e instanceof HttpError ? e.message : '서버 오류가 발생했습니다.' });
}
