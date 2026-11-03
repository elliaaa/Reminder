import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

type SlackMember = {
  id: string;
  name?: string;
  real_name?: string;
  profile?: { real_name?: string; display_name?: string; email?: string };
  deleted?: boolean;
  is_bot?: boolean;
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (!profile || !['admin', 'manager'].includes(profile.role)) {
      return NextResponse.json({ error: '관리자 또는 매니저 권한이 필요합니다.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const trackId = typeof body.track_id === 'string' ? body.track_id : '';
    if (!trackId) return NextResponse.json({ error: '동기화할 트랙을 선택해 주세요.' }, { status: 400 });

    const { data: track } = await supabase.from('tracks').select('id,slack_workspace_id').eq('id', trackId).single();
    if (!track) return NextResponse.json({ error: '트랙을 찾을 수 없습니다.' }, { status: 404 });

    const workspaceQuery = supabase.from('slack_workspaces').select('id,name,bot_token_env_key');
    const { data: workspace, error: workspaceError } = track.slack_workspace_id
      ? await workspaceQuery.eq('id', track.slack_workspace_id).single()
      : await workspaceQuery.order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (workspaceError) throw workspaceError;
    if (!workspace) return NextResponse.json({ error: '먼저 설정에서 Slack 워크스페이스를 등록해 주세요.' }, { status: 400 });

    const envKey = workspace.bot_token_env_key;
    if (!/^SLACK_BOT_TOKEN_[A-Z0-9_]+$/.test(envKey)) {
      return NextResponse.json({ error: '토큰 환경변수 이름은 SLACK_BOT_TOKEN_으로 시작해야 합니다.' }, { status: 400 });
    }
    const token = process.env[envKey];
    if (!token) return NextResponse.json({ error: 'Vercel 환경변수 ' + envKey + '가 아직 등록되지 않았습니다.' }, { status: 424 });

    const slackRequest = async (url: string) => {
      const response = await fetch('https://slack.com/api/' + url, {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Slack API HTTP ' + response.status);
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || 'Slack API 요청에 실패했습니다.');
      return result;
    };

    const auth = await slackRequest('auth.test');
    const members: SlackMember[] = [];
    let cursor = '';
    do {
      const page = await slackRequest('users.list?limit=200' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      members.push(...(page.members || []));
      cursor = page.response_metadata?.next_cursor || '';
    } while (cursor);

    const eligible = members.filter((member) => !member.deleted && !member.is_bot && member.id);
    const { data: students, error: studentError } = await supabase
      .from('students').select('id,name,email,slack_user_id,is_active').eq('track_id', trackId).eq('is_active', true);
    if (studentError) throw studentError;

    let matched = 0;
    let ambiguous = 0;
    let unmatched = 0;
    for (const student of students || []) {
      const email = (student.email || '').trim().toLowerCase();
      const name = student.name.trim().toLocaleLowerCase();
      let candidates = email
        ? eligible.filter((member) => (member.profile?.email || '').trim().toLowerCase() === email)
        : [];
      if (candidates.length === 0) {
        candidates = eligible.filter((member) => {
          const names = [member.real_name, member.profile?.real_name, member.profile?.display_name, member.name]
            .filter(Boolean).map((value) => value!.trim().toLocaleLowerCase());
          return names.includes(name);
        });
      }
      if (candidates.length === 1) {
        const { error: updateError } = await supabase.from('students').update({ slack_user_id: candidates[0].id }).eq('id', student.id);
        if (updateError) throw updateError;
        matched++;
      } else if (candidates.length > 1) {
        ambiguous++;
      } else {
        unmatched++;
      }
    }

    const { error: trackUpdateError } = await supabase.from('tracks').update({ slack_workspace_id: workspace.id }).eq('id', trackId);
    if (trackUpdateError) throw trackUpdateError;

    return NextResponse.json({
      ok: true, team: auth.team, member_count: eligible.length,
      matched, ambiguous, unmatched,
      message: '워크스페이스 ' + auth.team + ' 연결 확인. 교육생 ' + matched + '명 자동 매칭 완료, ' + ambiguous + '명은 중복 확인 필요, ' + unmatched + '명은 미매칭입니다.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Slack 동기화 중 오류가 발생했습니다.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
