import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const maxDuration = 60;

type SlackResult = { ok: boolean; error?: string; ts?: string; channel?: { id?: string } };

async function slack(token: string, method: string, body: Record<string, unknown>): Promise<SlackResult> {
  const response = await fetch('https://slack.com/api/' + method, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Slack API HTTP ' + response.status);
  const result = await response.json() as SlackResult;
  if (!result.ok) throw new Error(result.error || 'Slack 메시지 발송 실패');
  return result;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Supabase server environment is missing.' }, { status: 500 });

  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const now = new Date().toISOString();
  const { data: due, error: dueError } = await db.from('reminders')
    .select('id,schedule_id,channel_announcement,direct_message,offset_minutes,message_template,scheduled_for')
    .eq('status', 'pending').lte('scheduled_for', now).order('scheduled_for').limit(20);
  if (dueError) return NextResponse.json({ error: dueError.message }, { status: 500 });

  const summary = { claimed: 0, sent: 0, failed: 0, skipped: 0 };
  for (const reminder of due || []) {
    const { data: claimed } = await db.from('reminders').update({ status: 'processing' })
      .eq('id', reminder.id).eq('status', 'pending').select('id').maybeSingle();
    if (!claimed) continue;
    summary.claimed++;

    try {
      const { data: schedule, error: scheduleError } = await db.from('schedules')
        .select('id,title,category,starts_at,deadline_at,track_id,tracks(id,name,cohort,slack_workspace_id)')
        .eq('id', reminder.schedule_id).single();
      if (scheduleError || !schedule) throw new Error('연결된 일정을 찾을 수 없습니다.');
      const track = Array.isArray(schedule.tracks) ? schedule.tracks[0] : schedule.tracks;
      if (!track) throw new Error('트랙 정보를 찾을 수 없습니다.');

      let workspace = null as { id: string; bot_token_env_key: string; announcement_channel_id: string | null; operations_channel_id: string | null } | null;
      if (track.slack_workspace_id) {
        const result = await db.from('slack_workspaces').select('id,bot_token_env_key,announcement_channel_id,operations_channel_id').eq('id', track.slack_workspace_id).single();
        workspace = result.data;
      } else {
        const result = await db.from('slack_workspaces').select('id,bot_token_env_key,announcement_channel_id,operations_channel_id').order('created_at', { ascending: false }).limit(1).maybeSingle();
        workspace = result.data;
      }
      if (!workspace) throw new Error('연결된 Slack 워크스페이스가 없습니다.');
      const token = process.env[workspace.bot_token_env_key];
      if (!token) throw new Error('Slack 토큰 환경변수 ' + workspace.bot_token_env_key + '가 등록되지 않았습니다.');

      const { data: students, error: studentsError } = await db.from('students')
        .select('id,name,email,slack_user_id').eq('track_id', track.id).eq('is_active', true);
      if (studentsError) throw studentsError;
      let targets = students || [];

      if (schedule.category === 'submission') {
        const { data: form } = await db.from('form_trackings').select('id').eq('schedule_id', schedule.id).maybeSingle();
        if (form) {
          const { data: submitted, error: submissionError } = await db.from('form_submissions')
            .select('student_id').eq('form_tracking_id', form.id).eq('match_status', 'matched');
          if (submissionError) throw submissionError;
          const submittedIds = new Set((submitted || []).map((item) => item.student_id).filter(Boolean));
          targets = targets.filter((student) => !submittedIds.has(student.id));
        }
      }

      const anchor = schedule.category === 'submission' ? schedule.deadline_at : schedule.starts_at;
      const dateText = anchor ? new Date(anchor).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '';
      const render = (studentName: string) => reminder.message_template
        .replaceAll('{이름}', studentName)
        .replaceAll('{트랙/기수}', track.name + ' ' + track.cohort)
        .replaceAll('{폼 제목}', schedule.title)
        .replaceAll('{마감일}', dateText)
        .replaceAll('{폼URL}', '');

      let successes = 0;
      let failures = 0;
      if (reminder.direct_message) {
        for (const student of targets) {
          if (!student.slack_user_id) {
            await db.from('send_logs').insert({ reminder_id: reminder.id, student_id: student.id, message_type: 'dm', status: 'skipped', error_message: 'Slack 사용자 ID 미연결' });
            summary.skipped++;
            continue;
          }
          try {
            const opened = await slack(token, 'conversations.open', { users: student.slack_user_id });
            const channelId = opened.channel?.id;
            if (!channelId) throw new Error('DM 채널을 열 수 없습니다.');
            const sent = await slack(token, 'chat.postMessage', { channel: channelId, text: render(student.name) });
            await db.from('send_logs').insert({ reminder_id: reminder.id, student_id: student.id, message_type: 'dm', destination_id: channelId, status: 'sent', slack_message_ts: sent.ts || null });
            successes++; summary.sent++;
          } catch (error) {
            const message = error instanceof Error ? error.message : 'DM 발송 실패';
            await db.from('send_logs').insert({ reminder_id: reminder.id, student_id: student.id, message_type: 'dm', status: 'failed', error_message: message });
            failures++; summary.failed++;
          }
        }
      }

      if (reminder.channel_announcement) {
        const channel = workspace.announcement_channel_id;
        if (!channel) throw new Error('공지 채널 ID가 설정되지 않았습니다.');
        const mentions = targets.filter((student) => student.slack_user_id).map((student) => '<@' + student.slack_user_id + '>');
        const text = schedule.category === 'submission'
          ? '제출 미완료자 안내: ' + (mentions.join(', ') || '미제출 대상이 없습니다.') + '\n' + render('교육생')
          : render('여러분');
        try {
          const sent = await slack(token, 'chat.postMessage', { channel, text });
          await db.from('send_logs').insert({ reminder_id: reminder.id, message_type: 'channel', destination_id: channel, status: 'sent', slack_message_ts: sent.ts || null });
          successes++; summary.sent++;
        } catch (error) {
          const message = error instanceof Error ? error.message : '채널 발송 실패';
          await db.from('send_logs').insert({ reminder_id: reminder.id, message_type: 'channel', destination_id: channel, status: 'failed', error_message: message });
          failures++; summary.failed++;
        }
      }

      await db.from('reminders').update({ status: failures > 0 && successes === 0 ? 'failed' : 'sent' }).eq('id', reminder.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : '리마인더 처리 실패';
      await db.from('send_logs').insert({ reminder_id: reminder.id, message_type: 'operations', status: 'failed', error_message: message });
      await db.from('reminders').update({ status: 'failed' }).eq('id', reminder.id);
      summary.failed++;
    }
  }
  return NextResponse.json({ ok: true, checked_at: now, ...summary });
}
