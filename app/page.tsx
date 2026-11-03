'use client';

import { useState } from 'react';

type MenuKey = 'dashboard' | 'schedules' | 'reminders' | 'forms' | 'tracks' | 'history' | 'settings';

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
  const [active, setActive] = useState<MenuKey>('dashboard');
  const [showCreate, setShowCreate] = useState(false);
  const [scheduleType, setScheduleType] = useState<'general' | 'submission'>('general');

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">R</span><div><strong>Reminder</strong><small>OPERATIONS HUB</small></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="주 메뉴">
          {menus.map((item) => <button key={item.key} className={`nav-item ${active === item.key ? 'active' : ''}`} onClick={() => setActive(item.key)}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}
        </nav>
        <div className="sidebar-bottom"><button className={`nav-item ${active === 'settings' ? 'active' : ''}`} onClick={() => setActive('settings')}><span className="nav-icon">⚙</span>설정</button><div className="profile"><div className="avatar">운</div><div><strong>운영 담당자</strong><small>내 계정</small></div><span className="profile-more">···</span></div></div>
      </aside>

      <section className="main-area">
        <header className="topbar"><div className="breadcrumb">Reminder <span>/</span> {pageTitles[active]}</div><div className="top-actions"><span className="connection-dot" /> 연결 설정 필요 <button className="icon-button" aria-label="알림">♧</button></div></header>
        <div className="content">
          <div className="page-heading"><div><p className="eyebrow">OPERATIONS OVERVIEW</p><h1>{pageTitles[active]}</h1><p className="subheading">트랙 운영 일정과 리마인더를 한곳에서 관리하세요.</p></div><button className="primary-button" onClick={() => setShowCreate(true)}>＋ 일정 등록</button></div>

          {active === 'dashboard' ? <>
            <div className="stat-grid">
              <div className="stat-card"><span>오늘의 일정</span><strong>0</strong><small>오늘 예정된 일정</small></div>
              <div className="stat-card"><span>예정된 리마인더</span><strong>0</strong><small>발송 대기 중</small></div>
              <div className="stat-card"><span>진행 중인 제출</span><strong>0</strong><small>마감 전 제출 추적</small></div>
              <div className="stat-card"><span>관리 중인 트랙</span><strong>0</strong><small>등록된 트랙 기준</small></div>
            </div>
            <div className="dashboard-grid">
              <section className="panel"><div className="panel-heading"><div><h2>오늘의 일정</h2><p>오늘 진행되는 주요 운영 일정</p></div><button className="text-button" onClick={() => setActive('schedules')}>전체 보기 →</button></div><div className="empty-state"><div className="empty-icon">▤</div><strong>등록된 일정이 없습니다</strong><p>OT, 특강, 팀 편성, 프로젝트 마일스톤 등을 등록해 보세요.</p><button className="outline-button" onClick={() => setShowCreate(true)}>첫 일정 등록하기</button></div></section>
              <section className="panel"><div className="panel-heading"><div><h2>제출 현황</h2><p>마감이 예정된 제출 항목</p></div><button className="text-button" onClick={() => setActive('forms')}>전체 보기 →</button></div><div className="empty-state compact"><div className="empty-icon">☷</div><strong>추적 중인 제출 항목이 없습니다</strong><p>Google Form이나 과제를 연결하면 제출 현황을 확인할 수 있어요.</p><button className="outline-button" onClick={() => setActive('forms')}>제출 항목 연결하기</button></div></section>
            </div>
            <section className="panel upcoming-panel"><div className="panel-heading"><div><h2>다가오는 일정</h2><p>예정된 운영 일정과 자동 발송</p></div><button className="text-button" onClick={() => setActive('reminders')}>리마인더 관리 →</button></div><div className="table-empty">아직 예정된 일정이 없습니다.</div></section>
          </> : <section className="panel section-empty"><div className="empty-state"><div className="empty-icon">{menus.find(m => m.key === active)?.icon ?? '⚙'}</div><strong>{active === 'settings' ? '연동 및 계정 설정' : `${pageTitles[active]} 준비 중`}</strong><p>{active === 'settings' ? 'Slack, Google 계정과 운영자 권한을 설정할 수 있도록 준비하고 있습니다.' : '이 화면은 실제 데이터베이스와 연결하면서 기능을 순서대로 구현할 예정입니다.'}</p>{active === 'schedules' && <button className="outline-button" onClick={() => setShowCreate(true)}>일정 등록하기</button>}{active === 'forms' && <button className="outline-button" onClick={() => setShowCreate(true)}>제출 항목 등록하기</button>}</div></section>}
        </div>
      </section>

      {showCreate && <div className="modal-backdrop" onClick={() => setShowCreate(false)}><section className="modal" onClick={(e) => e.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">NEW ITEM</p><h2>일정 등록</h2></div><button className="icon-button" onClick={() => setShowCreate(false)} aria-label="닫기">×</button></div><p className="modal-description">어떤 종류의 일정을 등록할까요?</p><div className="type-choice"><button className={scheduleType === 'general' ? 'selected' : ''} onClick={() => setScheduleType('general')}><strong>일반 일정</strong><span>OT, 특강, 팀 편성, 발표 등</span></button><button className={scheduleType === 'submission' ? 'selected' : ''} onClick={() => setScheduleType('submission')}><strong>제출 관리</strong><span>설문, Google Form, 과제 등</span></button></div><div className="notice-box">현재는 화면 구성 단계입니다. 실제 등록과 Slack 발송은 데이터베이스 및 계정 연동을 마친 뒤 활성화됩니다.</div><button className="primary-button full" onClick={() => setShowCreate(false)}>확인</button></section></div>}
    </main>
  );
}
