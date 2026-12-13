-- ============================================================================
-- 简记 · 可选：后台推送定时任务（pg_cron + pg_net）
-- ----------------------------------------------------------------------------
-- 前提：
--   1. 已执行 supabase/schema.sql
--   2. 已部署 Edge Function：supabase functions deploy push-reminders
--   3. 已为该函数配置 VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT 环境变量
--   4. 已在前端 script.js 的 CONFIG 中填写 VAPID_PUBLIC_KEY
-- 作用：每分钟调用一次 push-reminders 函数，扫描到点的提醒并推送通知。
-- 使用：把下面 <项目ID> 与 <SERVICE_ROLE_KEY> 两个占位符替换后，整体执行一次。
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 如果之前建过同名任务，先移除（可重复执行）
select cron.unschedule('jianji-push-reminders')
where exists (select 1 from cron.job where jobname = 'jianji-push-reminders');

select cron.schedule(
  'jianji-push-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url     := 'https://<项目ID>.supabase.co/functions/v1/push-reminders',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);

-- 查看任务列表与最近执行记录
-- select jobid, jobname, schedule, active from cron.job;
-- select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
