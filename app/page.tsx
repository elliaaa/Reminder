'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type MenuKey = 'dashboard' | 'schedules' | 'reminders' | 'forms' | 'tracks' | 'history' | 'settings';
type Track = { id: string; name: string; cohort: string; is_active: boolean; created_at: string };
type Student = { id: string; track_id: string; name: string; email: string | null; slack_user_id: string | null; is_active: boolean };
type Schedule = { id: string; track_id: string; title: string; description: string | null; category: 'general' | 'submission'; starts_at: string | null; deadline_at: string | null; location: string | null; created_at: string };

const menus: { key: MenuKey; label: string; icon: string }[] = [
  { key: 'dashboard', label: '대시보드', icon: '▦' },
  { key: 'schedules', label: '일정 관리', icon: '▤' },
  { key: 'reminders', label: '리마인더', icon: '◷' },
  { key: 'forms', label: 'Google Form 추적', icon: '☷' },
  { key: 'tracks', label: '트랙 관리', icon: '♙' },
  { key: 'history', label: '발송 내역', icon: '↗' },
];
const pageTitles: Record<MenuKey, string> = {
  dashboard: '대시보드', schedules: '일정 관리', reminders: '리마인더', forms: 'Google Form 추적', tracks: '트랙 관리', history: '발송 내역', settings: '설정',
};

export default function Home() {
  const supabase = useMemo(() => createClient(), []);
  const [active, setActive] = useState<MenuKey>('dashboard');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [showTrackForm, setShowTrackForm] = useState(false);
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleDescription, setScheduleDescription] = useState('');
  const [scheduleCategory, setScheduleCategory] = useState<'general' | 'submission'>('general');
  const [scheduleStart, setScheduleStart] = useState('');
  const [scheduleDeadline, setScheduleDeadline] = useState('');
  const [scheduleLocation, setScheduleLocation] = useState('');
  const [scheduleTrack, setScheduleTrack] = useState('');
  const [trackName, setTrackName] = useState('');
  const [cohort, setCohort] = useState('');
  const [selectedTrack, setSelectedTrack] = useState('');
  const [studentNames, setStudentNames] = useState('');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setError('로그인 정보를 확인할 수 없습니다. 다시 로그인해 주세요.');
      setLoading(false);
      return;
    }
    setUserEmail(user.email ?? '');
    const { data: profile, error: profileError } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (profileError) {
      setError('운영자 권한을 확인하지 못했습니다. 새로고침해 주세요.');
      setLoading(false);
      return;
    }
    setRole(profile.role);
    if (!['admin', 'manager', 'viewer'].includes(profile.role)) {
      setLoading(false);
      return;
    }
    const [trackResult, studentResult, scheduleResult] = await Promise.all([
      supabase.from('tracks').select('id,name,cohort,is_active,created_at').order('created_at', { ascending: false }),
      supabase.from('students').select('id,track_id,name,email,slack_user_id,is_active').order('name'),
      supabase.from('schedules').select('id,track_id,title,description,category,starts_at,deadline_at,location,created_at').order('starts_at', { ascending: true, nullsFirst: false }),
    ]);
    if (trackResult.error) setError('트랙 정보를 불러오지 못했습니다: ' + trackResult.error.message);
    else setTracks((trackResult.data ?? []) as Track[]);
    if (studentResult.error) setError('교육생 정보를 불러오지 못했습니다: ' + studentResult.error.message);
    else setStudents((studentResult.data ?? []) as Student[]);
    if (scheduleResult.error) setError('일정 정보를 불러오지 못했습니다: ' + scheduleResult.error.message);
    else setSchedules((scheduleResult.data ?? []) as Schedule[]);
    if (!selectedTrack && trackResult.data?.[0]) setSelectedTrack(trackResult.data[0].id);
    setLoading(false);
  }, [supabase, selectedTrack]);

  useEffect(() => { void loadData(); }, [loadData]);

  const createTrack = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trackName.trim() || !cohort.trim()) return;
    setSaving(true); setError(''); setNotice('');
    const { data, error: insertError } = await supabase.from('tracks').insert({ name: trackName.trim(), cohort: cohort.trim() }).select('id,name,cohort,is_active,created_at').single();
    if (insertError) setError('트랙 등록 실패: ' + insertError.message);
    else {
      setTracks((current) => [data as Track, ...current]);
      setSelectedTrack(data.id);
      setTrackName(''); setCohort(''); setShowTrackForm(false);
      setNotice('트랙이 등록됐어.');
    }
    setSaving(false);
  };

  const createStudents = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTrack) { setError('교육생을 등록할 트랙을 먼저 선택해 주세요.'); return; }
    const names = [...new Set(studentNames.split(/\r?\n/).map((name) => name.trim()).filter(Boolean))];
    if (!names.length) return;
    setSaving(true); setError(''); setNotice('');
    const existing = new Set(students.filter((s) => s.track_id === selectedTrack).map((s) => s.name.trim().toLowerCase()));
    const newNames = names.filter((name) => !existing.has(name.toLowerCase()));
    if (!newNames.length) {
      setNotice('입력한 이름은 이미 해당 트랙에 등록되어 있어.');
      setSaving(false); return;
    }
    const { data, error: insertError } = await supabase.from('students').insert(newNames.map((name) => ({ track_id: selectedTrack, name }))).select('id,track_id,name,email,slack_user_id,is_active');
    if (insertError) setError('교육생 등록 실패: ' + insertError.message);
    else {
      setStudents((current) => [...current, ...((data ?? []) as Student[])]);
      setStudentNames(''); setShowStudentForm(false);
      setNotice(`${data?.length ?? 0}명의 교육생을 등록했어.`);
    }
    setSaving(false);
  };

  const createSchedule = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trackId = scheduleTrack || selectedTrack || tracks[0]?.id;
    if (!trackId || !scheduleTitle.trim() || !scheduleStart) { setError('트랙, 일정명, 시작 일시를 입력해 주세요.'); return; }
    setSaving(true); setError(''); setNotice('');
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error: insertError } = await supabase.from('schedules').insert({ track_id: trackId, title: scheduleTitle.trim(), description: scheduleDescription.trim() || null, category: scheduleCategory, starts_at: new Date(scheduleStart).toISOString(), deadline_at: scheduleDeadline ? new Date(scheduleDeadline).toISOString() : null, location: scheduleLocation.trim() || null, created_by: user?.id }).select('id,track_id,title,description,category,starts_at,deadline_at,location,created_at').single();
    if (insertError) setError('일정 등록 실패: ' + insertError.message);
    else { setSchedules((current) => [...current, data as Schedule].sort((a,b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))); setScheduleTitle(''); setScheduleDescription(''); setScheduleStart(''); setScheduleDeadline(''); setScheduleLocation(''); setShowScheduleForm(false); setNotice('일정을 등록했어.'); }
    setSaving(false);
  };

  const deleteSchedule = async (schedule: Schedule) => {
    if (!window.confirm('이 일정을 삭제할까?')) return;
    const { error: deleteError } = await supabase.from('schedules').delete().eq('id', schedule.id);
    if (deleteError) setError('일정 삭제 실패: ' + deleteError.message);
    else { setSchedules((current) => current.filter((item) => item.id !== schedule.id)); setNotice('일정을 삭제했어.'); }
  };

  const toggleStudent = async (student: Student) => {
    const { error: updateError } = await supabase.from('students').update({ is_active: !student.is_active, updated_at: new Date().toISOString() }).eq('id', student.id);
    if (updateError) setError('상태 변경 실패: ' + updateError.message);
    else setStudents((current) => current.map((item) => item.id === student.id ? { ...item, is_active: !item.is_active } : item));
  };

  const activeStudents = students.filter((student) => student.is_active);
  const filteredStudents = students.filter((student) => student.track_id === selectedTrack && (student.name.includes(search) || (student.email ?? '').includes(search)));
  const selectedTrackInfo = tracks.find((track) => track.id === selectedTrack);
  const todayKey = new Date().toLocaleDateString('en-CA');
  const todaySchedules = schedules.filter((item) => item.starts_at && new Date(item.starts_at).toLocaleDateString('en-CA') === todayKey);
  const upcomingSchedules = schedules.filter((item) => item.starts_at && new Date(item.starts_at).getTime() >= Date.now()).slice(0, 6);
  const trackLabel = (id: string) => { const track = tracks.find((item) => item.id === id); return track ? `${track.name} · ${track.cohort}` : '알 수 없는 트랙'; };
  const formatDateTime = (value: string | null) => value ? new Date(value).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '일시 미정';

  const signOut = async () => { await supabase.auth.signOut(); window.location.href = '/login'; };

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">R</span><div><strong>Reminder</strong><small>OPERATIONS HUB</small></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="주 메뉴">
          {menus.map((item) => <button key={item.key} className={`nav-item ${active === item.key ? 'active' : ''}`} onClick={() => { setActive(item.key); setError(''); setNotice(''); }}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}
        </nav>
        <div className="sidebar-bottom"><button className={`nav-item ${active === 'settings' ? 'active' : ''}`} onClick={() => setActive('settings')}><span className="nav-icon">⚙</span>설정</button><div className="profile"><div className="avatar">운</div><div className="profile-text"><strong>운영 담당자</strong><small>{userEmail || '내 계정'}</small></div><button className="logout-button" onClick={signOut}>로그아웃</button></div></div>
      </aside>

      <section className="main-area">
        <header className="topbar"><div className="breadcrumb">Reminder <span>/</span> {pageTitles[active]}</div><div className="top-actions"><span className="connection-dot" /> Supabase 연결됨</div></header>
        <div className="content">
          <div className="page-heading"><div><p className="eyebrow">OPERATIONS OVERVIEW</p><h1>{pageTitles[active]}</h1><p className="subheading">트랙 운영 일정과 리마인더를 한곳에서 관리하세요.</p></div>{active === 'tracks' && <div className="heading-actions"><button className="outline-button" onClick={() => setShowStudentForm(true)} disabled={!tracks.length}>＋ 교육생 등록</button><button className="primary-button" onClick={() => setShowTrackForm(true)}>＋ 트랙 등록</button></div>}</div>

          {error && <div className="feedback error-feedback">{error}</div>}
          {notice && <div className="feedback success-feedback">{notice}</div>}
          {loading ? <section className="panel loading-panel">데이터를 불러오는 중이야...</section> : role === 'pending' || role === null ? <section className="panel section-empty"><div className="empty-state"><div className="empty-icon">⌁</div><strong>운영자 승인 대기 중</strong><p>계정에 운영 권한이 아직 적용되지 않았어. 관리자에게 승인을 요청해 주세요.</p></div></section> : <>
            {active === 'dashboard' && <>
              <div className="stat-grid">
                <div className="stat-card"><span>오늘의 일정</span><strong>{todaySchedules.length}</strong><small>오늘 예정된 일정</small></div>
                <div className="stat-card"><span>예정된 리마인더</span><strong>0</strong><small>발송 대기 중</small></div>
                <div className="stat-card"><span>활성 교육생</span><strong>{activeStudents.length}</strong><small>등록된 활성 교육생</small></div>
                <div className="stat-card"><span>관리 중인 트랙</span><strong>{tracks.filter((track) => track.is_active).length}</strong><small>등록된 활성 트랙</small></div>
              </div>
              <div className="dashboard-grid">
                <section className="panel"><div className="panel-heading"><div><h2>오늘의 일정</h2><p>오늘 진행되는 주요 운영 일정</p></div><button className="text-button" onClick={() => setActive('schedules')}>전체 보기 →</button></div>{todaySchedules.length ? <div className="simple-list">{todaySchedules.map((item) => <div className="simple-list-row" key={item.id}><strong>{item.title}</strong><span>{formatDateTime(item.starts_at)}</span><small>{trackLabel(item.track_id)}</small></div>)}</div> : <div className="empty-state"><div className="empty-icon">▤</div><strong>오늘 등록된 일정이 없습니다</strong><p>OT, 특강, 팀 편성, 프로젝트 마일스톤 등을 등록해 보세요.</p><button className="outline-button" onClick={() => setActive('schedules')}>일정 관리로 이동</button></div>}</section>
                <section className="panel"><div className="panel-heading"><div><h2>제출 현황</h2><p>마감이 예정된 제출 항목</p></div><button className="text-button" onClick={() => setActive('forms')}>전체 보기 →</button></div><div className="empty-state compact"><div className="empty-icon">☷</div><strong>추적 중인 제출 항목이 없습니다</strong><p>Google Form이나 과제를 연결하면 제출 현황을 확인할 수 있어요.</p><button className="outline-button" onClick={() => setActive('forms')}>제출 항목 연결하기</button></div></section>
              </div>
              <section className="panel upcoming-panel"><div className="panel-heading"><div><h2>등록된 트랙</h2><p>현재 Reminder에서 관리하는 트랙</p></div><button className="text-button" onClick={() => setActive('tracks')}>트랙 관리 →</button></div>{tracks.length ? <div className="simple-list">{tracks.slice(0, 5).map((track) => <div className="simple-list-row" key={track.id}><strong>{track.name}</strong><span>{track.cohort}</span><small>{students.filter((student) => student.track_id === track.id && student.is_active).length}명</small></div>)}</div> : <div className="table-empty">아직 등록된 트랙이 없습니다.</div>}</section>
            </>}

            {active === 'schedules' && <section className="panel tracks-panel"><div className="panel-heading"><div><h2>전체 일정</h2><p>트랙별 주요 운영 일정을 등록하고 관리해요.</p></div><button className="primary-button" onClick={() => { setScheduleTrack(selectedTrack || tracks[0]?.id || ''); setShowScheduleForm(true); }} disabled={!tracks.length}>＋ 일정 등록</button></div>{schedules.length ? <div className="student-table-wrap"><table className="student-table"><thead><tr><th>일정</th><th>트랙</th><th>구분</th><th>시작</th><th>마감</th><th>장소</th><th></th></tr></thead><tbody>{schedules.map((item) => <tr key={item.id}><td><strong>{item.title}</strong>{item.description && <div className="schedule-description">{item.description}</div>}</td><td>{trackLabel(item.track_id)}</td><td>{item.category === 'submission' ? '제출/설문' : '일반 일정'}</td><td>{formatDateTime(item.starts_at)}</td><td>{formatDateTime(item.deadline_at)}</td><td>{item.location || '—'}</td><td><button className="text-button danger-text" onClick={() => void deleteSchedule(item)}>삭제</button></td></tr>)}</tbody></table></div> : <div className="empty-state"><div className="empty-icon">▤</div><strong>등록된 일정이 없습니다</strong><p>OT, 특강, 팀 편성, 프로젝트 마일스톤 등을 등록해 보세요.</p>{!tracks.length ? <p>일정을 등록하려면 먼저 트랙을 만들어야 해요.</p> : <button className="primary-button" onClick={() => { setScheduleTrack(tracks[0].id); setShowScheduleForm(true); }}>첫 일정 등록하기</button>}</div>}</section>}

            {active === 'tracks' && <section className="panel tracks-panel">
              <div className="panel-heading"><div><h2>트랙 및 교육생</h2><p>트랙을 선택해 소속 교육생을 관리할 수 있어요.</p></div><span className="count-label">{tracks.length}개 트랙 · {students.length}명</span></div>
              {!tracks.length ? <div className="empty-state"><div className="empty-icon">♙</div><strong>등록된 트랙이 없습니다</strong><p>먼저 트랙명과 기수를 등록해 주세요.</p><button className="primary-button" onClick={() => setShowTrackForm(true)}>첫 트랙 등록하기</button></div> : <>
                <div className="track-toolbar"><div className="track-tabs">{tracks.map((track) => <button key={track.id} className={selectedTrack === track.id ? 'track-tab selected' : 'track-tab'} onClick={() => { setSelectedTrack(track.id); setSearch(''); }}>{track.name}<span>{track.cohort}</span></button>)}</div><div className="track-search"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="교육생 검색" /></div></div>
                {selectedTrackInfo && <div className="track-summary"><div><strong>{selectedTrackInfo.name}</strong><span>{selectedTrackInfo.cohort}</span></div><small>활성 {students.filter((student) => student.track_id === selectedTrack && student.is_active).length}명 / 전체 {students.filter((student) => student.track_id === selectedTrack).length}명</small></div>}
                {filteredStudents.length ? <div className="student-table-wrap"><table className="student-table"><thead><tr><th>이름</th><th>이메일</th><th>Slack 연결</th><th>상태</th><th></th></tr></thead><tbody>{filteredStudents.map((student) => <tr key={student.id}><td><strong>{student.name}</strong></td><td>{student.email || '—'}</td><td>{student.slack_user_id ? <span className="connected-label">연결됨</span> : <span className="muted-label">미연결</span>}</td><td><span className={student.is_active ? 'status-active' : 'status-inactive'}>{student.is_active ? '활성' : '비활성'}</span></td><td><button className="text-button" onClick={() => void toggleStudent(student)}>{student.is_active ? '비활성화' : '활성화'}</button></td></tr>)}</tbody></table></div> : <div className="table-empty">등록된 교육생이 없어요. 이름을 붙여 넣어 한 번에 등록해 보세요.<div className="empty-action"><button className="outline-button" onClick={() => setShowStudentForm(true)}>교육생 등록하기</button></div></div>}
              </>}
            </section>}

            {active !== 'dashboard' && active !== 'tracks' && active !== 'schedules' && <section className="panel section-empty"><div className="empty-state"><div className="empty-icon">{menus.find((m) => m.key === active)?.icon ?? '⚙'}</div><strong>{active === 'settings' ? '연동 및 계정 설정' : `${pageTitles[active]} 준비 중`}</strong><p>{active === 'settings' ? 'Slack, Google 계정과 운영자 권한을 설정할 수 있도록 준비하고 있습니다.' : '이 화면은 다음 단계에서 실제 데이터베이스와 연결할 예정입니다.'}</p></div></section>}
          </>}
        </div>
      </section>

      {showScheduleForm && <div className="modal-backdrop" onClick={() => setShowScheduleForm(false)}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">NEW SCHEDULE</p><h2>일정 등록</h2></div><button className="icon-button" onClick={() => setShowScheduleForm(false)} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createSchedule}><label>대상 트랙<select value={scheduleTrack} onChange={(event) => setScheduleTrack(event.target.value)} required>{tracks.map((track) => <option key={track.id} value={track.id}>{track.name} · {track.cohort}</option>)}</select></label><label>일정명<input value={scheduleTitle} onChange={(event) => setScheduleTitle(event.target.value)} placeholder="예: 최종 프로젝트 발표" required /></label><label>일정 구분<select value={scheduleCategory} onChange={(event) => setScheduleCategory(event.target.value as 'general' | 'submission')}><option value="general">일반 일정</option><option value="submission">제출 / 설문</option></select></label><label>시작 일시<input type="datetime-local" value={scheduleStart} onChange={(event) => setScheduleStart(event.target.value)} required /></label><label>마감 일시 (선택)<input type="datetime-local" value={scheduleDeadline} onChange={(event) => setScheduleDeadline(event.target.value)} /></label><label>장소 / 링크 (선택)<input value={scheduleLocation} onChange={(event) => setScheduleLocation(event.target.value)} placeholder="예: Zoom 또는 강의실" /></label><label>메모 (선택)<textarea value={scheduleDescription} onChange={(event) => setScheduleDescription(event.target.value)} rows={3} placeholder="일정 관련 안내 사항" /></label><p className="form-help">일정 저장 기능이며, Slack 공지나 리마인더 발송은 다음 단계에서 연결할게요.</p><button className="primary-button full" type="submit" disabled={saving}>{saving ? '등록 중...' : '일정 등록'}</button></form></section></div>}

      {showTrackForm && <div className="modal-backdrop" onClick={() => setShowTrackForm(false)}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">NEW TRACK</p><h2>트랙 등록</h2></div><button className="icon-button" onClick={() => setShowTrackForm(false)} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createTrack}><label>트랙명<input value={trackName} onChange={(event) => setTrackName(event.target.value)} placeholder="예: 백엔드 개발자" required /></label><label>기수<input value={cohort} onChange={(event) => setCohort(event.target.value)} placeholder="예: 단기심화 10기" required /></label><p className="form-help">Slack 연동은 트랙을 등록한 뒤 설정 단계에서 연결할 수 있어요.</p><button className="primary-button full" type="submit" disabled={saving}>{saving ? '등록 중...' : '트랙 등록'}</button></form></section></div>}

      {showStudentForm && <div className="modal-backdrop" onClick={() => setShowStudentForm(false)}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">ADD STUDENTS</p><h2>교육생 일괄 등록</h2></div><button className="icon-button" onClick={() => setShowStudentForm(false)} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createStudents}><label>등록할 트랙<select value={selectedTrack} onChange={(event) => setSelectedTrack(event.target.value)} required>{tracks.map((track) => <option key={track.id} value={track.id}>{track.name} · {track.cohort}</option>)}</select></label><label>교육생 이름<textarea value={studentNames} onChange={(event) => setStudentNames(event.target.value)} placeholder={'김민수\n이서연\n박지훈'} rows={8} required /></label><p className="form-help">한 줄에 한 명씩 입력해 주세요. 같은 트랙에 이미 등록된 이름은 자동으로 제외해요.</p><button className="primary-button full" type="submit" disabled={saving}>{saving ? '등록 중...' : '교육생 등록'}</button></form></section></div>}
    </main>
  );
}
