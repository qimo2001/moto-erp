-- moto-erp 보안 수정 2단계: 모든 테이블 RLS 활성화
-- ⚠️ 반드시 /api/db 버전이 운영(moto-erp.vercel.app)에 배포되고 정상 동작을 확인한 뒤 실행하세요.
--    먼저 실행하면 기존 버전 프로그램이 데이터를 불러오지 못합니다.
--
-- 효과: 정책(policy)이 없으므로 anon 키(페이지에 공개되었던 키)로는 아무것도 읽거나 쓸 수 없습니다.
--       서버(/api/db)가 쓰는 service_role 키는 RLS를 우회하므로 프로그램은 계속 동작합니다.

alter table public.accidents        enable row level security;
alter table public.audit_logs       enable row level security;
alter table public.customers        enable row level security;
alter table public.erp_users        enable row level security;
alter table public.id_cards         enable row level security;
alter table public.lease_maint_logs enable row level security;
alter table public.lease_vehicles   enable row level security;
alter table public.leases           enable row level security;
alter table public.maint_logs       enable row level security;
alter table public.parts_stock      enable row level security;
alter table public.purchase_orders  enable row level security;
alter table public.rent_vehicles    enable row level security;
alter table public.rentals          enable row level security;
alter table public.repairs          enable row level security;
alter table public.sales            enable row level security;
alter table public.service_prices   enable row level security;
alter table public.vehicle_stock    enable row level security;
alter table public.work_tasks       enable row level security;

-- 기존에 anon/public에 열어 둔 정책이 있으면 RLS를 켜도 열려 있으므로 모두 제거
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- 확인: 모두 rowsecurity = true, 정책 0개여야 함
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename;
select count(*) as remaining_policies from pg_policies where schemaname = 'public';
