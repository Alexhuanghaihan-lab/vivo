// ============================================================================
// 简记 · 可选：定时推送 Edge Function（真·后台通知）
// ----------------------------------------------------------------------------
// 作用：每分钟由 pg_cron 触发一次，扫描到点的提醒并发送 Web Push，
//       即使手机/电脑没有打开本应用，也能在锁屏弹出通知。
// 部署：见项目 README「可选：开启真·后台推送」章节（supabase functions deploy push-reminders）
// 需要设置的环境变量：
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT
//   （SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY 由平台自动注入，无需手动配置）
// ============================================================================

import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  // 只允许携带 service_role key 的调用方触发（pg_cron 里已带上）
  const auth = req.headers.get('Authorization') ?? '';
  if (!SERVICE_ROLE_KEY || !auth.includes(SERVICE_ROLE_KEY)) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return json({ ok: false, error: '缺少 VAPID 环境变量' }, 500);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const nowIso = new Date().toISOString();

  // 1) 找出所有到点且未触发的提醒
  const { data: due, error } = await supabase
    .from('notes')
    .select('id,user_key,remind_at,remind_title')
    .eq('remind_fired', false)
    .eq('deleted', false)
    .not('remind_at', 'is', null)
    .lte('remind_at', nowIso)
    .order('remind_at', { ascending: true })
    .limit(100);

  if (error) return json({ ok: false, error: error.message }, 500);

  let sent = 0;
  let removed = 0;

  for (const note of due ?? []) {
    // 2) 取该同步码下所有设备的推送订阅
    const { data: subs } = await supabase
      .from('push_subscriptions')
      .select('id,endpoint,p256dh,auth')
      .eq('user_key', note.user_key);

    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title: note.remind_title || '笔记提醒',
            body: '你设置的提醒时间到了，点开查看详情',
            id: note.id,
            tag: note.id,
            remind_at: note.remind_at,
            url: './index.html',
          }),
        );
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        // 404 / 410 表示订阅已失效，直接清理
        if (status === 404 || status === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', sub.id);
          removed++;
        }
      }
    }

    // 3) 标记已触发（同时更新 updated_at，让各端同步到「已提醒」状态）
    await supabase
      .from('notes')
      .update({ remind_fired: true, updated_at: new Date().toISOString() })
      .eq('id', note.id);
  }

  return json({ ok: true, due: due?.length ?? 0, sent, removed });
});
