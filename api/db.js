// 브라우저 → (Firebase 토큰) → 이 함수 → (service_role) → Supabase
// 브라우저는 더 이상 Supabase에 직접 접근하지 않음. 모든 테이블은 RLS로 anon 접근 차단.
import { requireUser, sbHeaders, sbUrl, sendError, HttpError } from './_lib/auth.js';

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } };

// 앱이 사용하는 테이블만 허용
const TABLES = new Set([
  'accidents', 'audit_logs', 'customers', 'erp_users', 'id_cards', 'lease_maint_logs',
  'lease_vehicles', 'leases', 'maint_logs', 'parts_stock', 'purchase_orders',
  'rent_vehicles', 'rentals', 'repairs', 'sales', 'service_prices', 'vehicle_stock', 'work_tasks',
]);

function assertWriteAllowed(perm, op, table) {
  const admin = perm.role === 'admin';
  // 직원 계정·권한 변경은 최고관리자만
  if (table === 'erp_users' && op !== 'load' && !admin) {
    throw new HttpError(403, '사용자 관리 권한이 없습니다.');
  }
  // 작업 로그는 추가만 가능 (수정·삭제는 최고관리자만)
  if (table === 'audit_logs' && (op === 'update' || op === 'delete') && !admin) {
    throw new HttpError(403, '작업 로그는 수정하거나 삭제할 수 없습니다.');
  }
}

function idFilter(id) {
  if (id === undefined || id === null || id === '') throw new HttpError(400, 'id가 필요합니다.');
  return `id=eq.${encodeURIComponent(String(id))}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 허용됩니다.' });
  try {
    const perm = await requireUser(req);
    const { op, table, id, row } = req.body || {};

    if (op === 'me') return res.status(200).json(perm);

    if (!TABLES.has(table)) throw new HttpError(400, '허용되지 않은 테이블입니다.');
    assertWriteAllowed(perm, op, table);

    let r;
    if (op === 'load') {
      r = await fetch(sbUrl(`${table}?select=*&order=created_at.desc`), { headers: sbHeaders() });
      if (!r.ok) throw new HttpError(502, `불러오기 실패 (${table}): ${(await r.text()).slice(0, 200)}`);
      return res.status(200).json(await r.json());
    }
    if (op === 'insert') {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new HttpError(400, '저장할 데이터가 없습니다.');
      r = await fetch(sbUrl(table), {
        method: 'POST', headers: sbHeaders({ Prefer: 'return=minimal' }), body: JSON.stringify(row),
      });
    } else if (op === 'update') {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new HttpError(400, '수정할 데이터가 없습니다.');
      const { id: _ignored, ...patch } = row; // id 변경 방지
      r = await fetch(sbUrl(`${table}?${idFilter(id)}`), {
        method: 'PATCH', headers: sbHeaders({ Prefer: 'return=minimal' }), body: JSON.stringify(patch),
      });
    } else if (op === 'delete') {
      r = await fetch(sbUrl(`${table}?${idFilter(id)}`), { method: 'DELETE', headers: sbHeaders() });
    } else {
      throw new HttpError(400, '알 수 없는 요청입니다.');
    }
    if (!r.ok) throw new HttpError(502, `${op} 실패 (${table}): ${(await r.text()).slice(0, 200)}`);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return sendError(res, e);
  }
}
