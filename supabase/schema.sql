-- ============================================================================
-- 简记 · 跨端记事本 —— Supabase 建表脚本（必需）
-- 使用步骤：
--   1. 打开 Supabase 控制台 → 左侧 SQL Editor → New query
--   2. 把本文件全部内容粘贴进去 → 点击 Run
--   3. 到 Settings → API 复制 Project URL 与 anon public key，填进 script.js 顶部的 CONFIG
-- 说明：
--   表中只保存「密文」（cipher 字段），服务端无法解密正文；同步码相当于端到端加密的密钥。
--   为支持后台定时推送，remind_at / remind_title 为明文（仅提醒时间与标题前 60 字）。
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1) 笔记表
-- ---------------------------------------------------------------------------
create table if not exists public.notes (
  id            uuid        primary key,                      -- 客户端生成的笔记 ID
  user_key      text        not null,                         -- 同步码的 SHA-256，用于隔离不同同步码的数据
  cipher        text        not null default '',              -- 正文密文：base64(iv).base64(AES-GCM密文)
  remind_at     timestamptz,                                  -- 提醒时间（明文，后台推送需要）
  remind_title  text,                                         -- 提醒通知标题（明文，仅标题前 60 字）
  remind_fired  boolean     not null default false,           -- 是否已触发提醒
  deleted       boolean     not null default false,           -- 删除墓碑，保证两端同步删除
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()            -- 客户端写入，用于「最后修改者胜出」的合并
);

create index if not exists notes_user_updated_idx on public.notes (user_key, updated_at desc);
create index if not exists notes_due_idx
  on public.notes (remind_at)
  where remind_fired = false and deleted = false;

-- ---------------------------------------------------------------------------
-- 2) 推送订阅表（可选，仅开启「后台推送」时需要）
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id         uuid        primary key default gen_random_uuid(),
  user_key   text        not null,
  endpoint   text        not null unique,
  p256dh     text        not null default '',
  auth       text        not null default '',
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists push_subs_user_idx on public.push_subscriptions (user_key);

-- ---------------------------------------------------------------------------
-- 3) 行级安全（RLS）：允许 anon key 读写
--    数据靠 user_key 隔离 + 客户端 AES-GCM 加密，未配置同步码的人拿不到明文
-- ---------------------------------------------------------------------------
alter table public.notes              enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists notes_anon_all on public.notes;
create policy notes_anon_all on public.notes
  for all to anon using (true) with check (true);

drop policy if exists subs_anon_all on public.push_subscriptions;
create policy subs_anon_all on public.push_subscriptions
  for all to anon using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 4) 自检：执行下面两句应各返回一行，且 rowsecurity = true
-- ---------------------------------------------------------------------------
-- select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('notes','push_subscriptions');
-- select count(*) from public.notes;

-- ---------------------------------------------------------------------------
-- 5) 可选：自动清理 90 天前已删除的墓碑（需要 pg_cron，Supabase 免费版已内置）
-- ---------------------------------------------------------------------------
-- create extension if not exists pg_cron;
-- select cron.schedule('jianji-purge', '0 4 * * *',
--   $$ delete from public.notes where deleted and updated_at < now() - interval '90 days' $$);
