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

async function slackCall<T>(method: string, token: string): Promise<T> {
  const response = await fetch(`https://slack.com/api/${method}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Slack API HTTP ${response.status}`);
  const result = await response.json();
  if (!result.ok) throw new Error(result.error || 'Slack API 요청에 실패했습니다.');
  return result as T;
}

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (!profile || !['admin', 'manager'].includes(profile.role)) {
      return NextResponse.json({ error: '관리자 또는 매니저 권한이 필요합니다.' }, { status: 403 });
    }

    const { data: workspace, error } = await supabase
      .from('slack_workspaces')
      .select('id,name,bot_token_env_key')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!workspace) return NextResponse.json({ error: '먼저 설정에서 Slack 워크스페이스를 등록해 주세요.' }, { status: 400 });

    const envKey = workspace.bot_token_env_key;
    if (!/^SLACK_BOT_TOKEN_[A-Z0-9_]+$/.test(envKey)) {
      return NextResponse.json({ error: '토큰 환경변수 이름은 SLACK_BOT_TOKEN_으로 시작해야 합니다.' }, { status: 400 });
    }
    const token = process.env[envKey];
    if (!token) {
      return NextResponse.json({ error: `Vercel 환경변수 ${envKey}가 아직 등록되지 않았습니다.` }, { status: 424 });
    }

    const auth = await slackCall<{ team: string; team_id: string; user: string }>('auth.test', token);
    const memberResult = await slackCall<{ members: SlackMember[]; response_metadata?: { next_cursor?: string } }>('users.list?limit=200', token);
    const members = (memberResult.members || [])
      .filter((member) => !member.deleted && !member.is_bot && member.id)
      .map((member) => ({
        id: member.id,
        name: member.name || '',
        real_name: member.profile?.real_name || member.real_name || '',
        display_name: member.profile?.display_name || '',
        email: member.profile?.email || '',
      }));

    return NextResponse.json({
      ok: true,
      team: auth.team,
      team_id: auth.team_id,
      bot_user: auth.user,
      member_count: members.length,
      members,
      note: '첫 페이지 기준입니다. 구성원이 200명을 넘으면 페이지네이션을 추가로 진행해야 합니다.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Slack 연결 확인 중 오류가 발생했습니다.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
