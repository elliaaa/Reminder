'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

type Track = { id: string; name: string; cohort: string };
type Workspace = { id: string; name: string; bot_token_env_key: string; announcement_channel_id: string | null; operations_channel_id: string | null };

export default function SlackSettingsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [name, setName] = useState('');
  const [envKey, setEnvKey] = useState('SLACK_BOT_TOKEN_2026');
  const [announcement, setAnnouncement] = useState('');
  const [operations, setOperations] = useState('');
  const [trackId, setTrackId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { window.location.href = '/login'; return; }
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (!profile || !['admin', 'manager'].includes(profile.role)) {
      setError('Slack 설정은 관리자 또는 매니저만 이용할 수 있어요.');
      return;
    }
    const [trackResult, workspaceResult] = await Promise.all([
      supabase.from('tracks').select('id,name,cohort').eq('is_active', true).order('created_at', { ascending: false }),
      supabase.from('slack_workspaces').select('id,name,bot_token_env_key,announcement_channel_id,operations_channel_id').order('created_at', { ascending: false }),
    ]);
    if (trackResult.error) setError(trackResult.error.message);
    else { setTracks(trackResult.data || []); setTrackId(trackResult.data?.[0]?.id || ''); }
    if (workspaceResult.error) setError(workspaceResult.error.message);
    else setWorkspaces(workspaceResult.data || []);
  }

  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^SLACK_BOT_TOKEN_[A-Z0-9_]+$/.test(envKey.trim().toUpperCase())) {
      setError('환경변수 이름은 SLACK_BOT_TOKEN_으로 시작해야 합니다.'); return;
    }
    setBusy(true); setError(''); setMessage('');
    const { data, error: saveError } = await supabase.from('slack_workspaces').insert({
      name: name.trim(), bot_token_env_key: envKey.trim().toUpperCase(),
      announcement_channel_id: announcement.trim() || null,
      operations_channel_id: operations.trim() || null,
    }).select('id,name,bot_token_env_key,announcement_channel_id,operations_channel_id').single();
    if (saveError) setError(saveError.message);
    else {
      setWorkspaces((current) => [data as Workspace, ...current]);
      setName(''); setAnnouncement(''); setOperations('');
      setMessage('워크스페이스를 저장했습니다. 아래 안내대로 Vercel에 봇 토큰을 등록해 주세요.');
    }
    setBusy(false);
  }

  async function sync() {
    if (!trackId) { setError('먼저 트랙을 등록해 주세요.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const { data: result, error: invokeError } = await supabase.functions.invoke('sync-slack-members', { body: { track_id: trackId } });
      if (invokeError) throw new Error(invokeError.message || 'Slack 연결 실패');
      if (result?.error) throw new Error(result.error);
      setMessage(result.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Slack 연결 실패'); }
    setBusy(false);
  }

  return <main className="login-shell"><section className="settings-page">
    <div className="settings-top"><div><p className="eyebrow">REMINDER · INTEGRATIONS</p><h1>Slack 연결 설정</h1><p className="login-description">봇 토큰은 화면에 입력하지 않고 Vercel 환경변수로 안전하게 관리합니다.</p></div><Link href="/" className="outline-button">대시보드로</Link></div>
    {error && <p className="feedback error-feedback">{error}</p>}
    {message && <p className="feedback success-feedback">{message}</p>}
    <section className="panel settings-card"><div className="panel-heading"><div><h2>워크스페이스 등록</h2><p>트랙에서 사용할 Slack 봇 연결 정보를 등록합니다.</p></div></div>
      <form className="data-form settings-form" onSubmit={save}>
        <label>워크스페이스 표시 이름<input value={name} onChange={e => setName(e.target.value)} placeholder="예: 교육 운영 워크스페이스" required /></label>
        <label>토큰 환경변수 이름<input value={envKey} onChange={e => setEnvKey(e.target.value.toUpperCase())} required /><small className="form-help">실제 토큰 값이 아닌 Vercel 변수 이름입니다.</small></label>
        <label>공지 채널 ID (선택)<input value={announcement} onChange={e => setAnnouncement(e.target.value)} placeholder="C0123456789" /></label>
        <label>운영 채널 ID (선택)<input value={operations} onChange={e => setOperations(e.target.value)} placeholder="C0987654321" /></label>
        <button className="primary-button full" disabled={busy}>{busy ? '저장 중...' : '워크스페이스 저장'}</button>
      </form>
    </section>
    <section className="panel settings-card"><div className="panel-heading"><div><h2>등록된 워크스페이스</h2><p>{workspaces.length}개 등록됨</p></div></div>
      {workspaces.length ? workspaces.map(w => <div className="simple-list-row" key={w.id}><strong>{w.name}</strong><span>{w.bot_token_env_key}</span></div>) : <div className="table-empty">등록된 워크스페이스가 없습니다.</div>}
    </section>
    <section className="panel settings-card"><div className="panel-heading"><div><h2>Vercel에 봇 토큰 등록</h2></div></div>
      <div className="settings-note"><p>Supabase → Project Settings → Edge Functions → Secrets에서 위 변수 이름과 Slack의 Bot User OAuth Token (xoxb-...)을 등록해 주세요. 저장하면 Edge Function에서 바로 사용할 수 있어요.</p><p>Slack 앱에 필요한 Bot Token Scopes: <code>users:read</code>, <code>users:read.email</code>, <code>chat:write</code>, <code>im:write</code>. 봇을 공지 채널과 운영 채널에 초대해 주세요.</p><p>토큰 값은 이 페이지나 채팅에 붙여 넣지 마세요. 같은 토큰 환경변수 이름을 Vercel이 아니라 Supabase Edge Function Secrets에 등록하면 돼요.</p><p><strong>자동 발송 보안 키도 등록해 주세요.</strong> Supabase SQL Editor에서 <code>select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret';</code>를 실행해 값을 복사한 뒤, Edge Function Secrets에 이름 <code>CRON_SECRET</code>으로 저장해 주세요. 이 키가 등록되기 전까지 예약 발송 요청은 보안상 차단돼요.</p></div>
    </section>
    <section className="panel settings-card"><div className="panel-heading"><div><h2>교육생 Slack 계정 매칭</h2><p>이메일 우선, 없으면 정확한 이름으로 자동 매칭합니다.</p></div></div>
      <div className="data-form settings-form"><label>대상 트랙<select value={trackId} onChange={e => setTrackId(e.target.value)}>{tracks.map(t => <option key={t.id} value={t.id}>{t.name} · {t.cohort}</option>)}</select></label><button className="primary-button full" onClick={() => void sync()} disabled={busy || !workspaces.length || !tracks.length}>{busy ? 'Slack 연결 확인 중...' : 'Slack 연결 테스트 및 멤버 매칭'}</button><p className="form-help">이메일 또는 이름이 중복되는 구성원은 자동 연결하지 않습니다. Slack에서 이메일 조회를 허용하려면 users:read.email 권한이 필요합니다.</p></div>
    </section>
  </section></main>;
}
