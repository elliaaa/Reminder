'use client';

import { FormEvent, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage('');

    try {
      const supabase = createClient();
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.href = '/';
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) throw error;
        setMessage('가입 확인 메일을 보냈습니다. 이메일 인증을 완료한 뒤 로그인해 주세요. 신규 계정은 운영자 승인 후 이용할 수 있습니다.');
        setMode('login');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '요청을 처리하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="brand login-brand"><span className="brand-mark">R</span><div><strong>Reminder</strong><small>OPERATIONS HUB</small></div></div>
        <p className="eyebrow">WELCOME BACK</p>
        <h1>{mode === 'login' ? '로그인' : '운영자 계정 신청'}</h1>
        <p className="login-description">트랙 운영 일정과 리마인더를 관리하는 공간입니다.</p>
        <form onSubmit={handleSubmit} className="login-form">
          <label htmlFor="email">이메일</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="name@example.com" />
          <label htmlFor="password">비밀번호</label>
          <input id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="8자 이상 입력해 주세요" />
          {message && <p className="login-message" role="status">{message}</p>}
          <button className="primary-button full" disabled={loading}>{loading ? '처리 중...' : mode === 'login' ? '로그인' : '계정 신청'}</button>
        </form>
        <button className="login-switch" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMessage(''); }}>
          {mode === 'login' ? '처음 사용하시나요? 운영자 계정 신청' : '이미 계정이 있나요? 로그인'}
        </button>
        <p className="login-footnote">신규 계정은 이메일 인증과 운영자 승인이 필요합니다.</p>
      </section>
    </main>
  );
}
