-- 애창곡 노트: 서버 표 만들기
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여 넣고 Run 을 한 번 누르면 됩니다. 여러 번 실행해도 안전합니다.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nick text not null default '',
  cl int, ch int, ll int, lh int,          -- 직접 잰 음역 (MIDI 번호): 편한 최저/최고, 한계 최저/최고
  is_public boolean not null default true, -- 내 리스트를 가입한 사람들에게 공개
  updated_at timestamptz not null default now()
);

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  artist text not null default '',
  tj text not null default '',
  ky text not null default '',
  rating text not null default '' check (rating in ('', 'easy', 'ok', 'hard')),
  lo int, hi int,                           -- 곡 최저음/최고음 (원키 기준, MIDI 번호)
  sus boolean not null default false,       -- 고음이 계속 이어지는 곡
  my_key int, my_oct int not null default 0,-- 내가 부르는 키
  updated_at timestamptz not null default now()
);
create index if not exists songs_user_idx on public.songs (user_id);

alter table public.profiles enable row level security;
alter table public.songs enable row level security;

grant select, insert, update, delete on public.profiles, public.songs to authenticated;

-- 프로필: 로그인한 사람은 공개 프로필과 자기 것을 보고, 자기 것만 고친다
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (is_public or id = (select auth.uid()));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 곡: 자기 곡은 모두 가능, 남의 곡은 그 사람이 공개일 때만 읽기
drop policy if exists songs_read on public.songs;
create policy songs_read on public.songs for select to authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.profiles p where p.id = songs.user_id and p.is_public));
drop policy if exists songs_insert on public.songs;
create policy songs_insert on public.songs for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists songs_update on public.songs;
create policy songs_update on public.songs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists songs_delete on public.songs;
create policy songs_delete on public.songs for delete to authenticated
  using (user_id = (select auth.uid()));
