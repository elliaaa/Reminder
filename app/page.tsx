'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type MenuKey = 'dashboard' | 'schedules' | 'announcements' | 'reminders' | 'forms' | 'students' | 'tracks' | 'history' | 'settings';
type Track = { id: string; name: string; cohort: string; start_date: string | null; end_date: string | null; announcement_channel_id: string | null; operations_channel_id: string | null; slack_workspace_id: string | null; is_active: boolean; created_at: string };
type SlackWorkspace = { id: string; name: string; announcement_channel_id: string | null; operations_channel_id: string | null };
type Student = { id: string; track_id: string; name: string; email: string | null; team_name: string | null; slack_user_id: string | null; slack_mapping_status: 'unmapped' | 'matched' | 'ambiguous' | 'unmatched' | 'error'; slack_display_name: string | null; slack_mapping_error: string | null; is_active: boolean };
type ScheduleCategory = 'lecture' | 'operation' | 'project' | 'survey';
type Schedule = { id: string; track_id: string; title: string; description: string | null; category: ScheduleCategory; starts_at: string | null; deadline_at: string | null; location: string | null; created_at: string };
type Reminder = { id: string; schedule_id: string; channel_announcement: boolean; direct_message: boolean; offset_minutes: number; message_template: string; auto_generated: boolean; scheduled_for: string; status: 'pending' | 'processing' | 'sent' | 'failed' | 'cancelled'; created_at: string };
type SendLog = { id: string; reminder_id: string | null; student_id: string | null; message_type: 'channel' | 'dm' | 'operations'; destination_id: string | null; status: 'sent' | 'failed' | 'skipped'; slack_message_ts: string | null; error_message: string | null; sent_at: string };
type FormSubmissionMode = 'individual' | 'team';
type FormQuestion = { id: string; title: string; type: string };
type FormReminderTiming = { id: string; direction: 'before' | 'after' | 'at'; amount: string; unit: 'minutes' | 'hours' | 'days' };
type FormTracking = { id: string; schedule_id: string; form_url: string; google_form_id: string | null; form_title: string | null; response_sheet_id: string | null; name_column: string | null; email_column: string | null; email_auto_collected: boolean; submission_mode: FormSubmissionMode; team_count: number | null; team_question_id: string | null; team_question_title: string | null; reminder_offsets_minutes: number[]; last_synced_at: string | null };
type FormSubmission = { id: string; form_tracking_id: string; student_id: string | null; responder_name: string | null; responder_email: string | null; submitted_at: string | null; match_status: 'matched' | 'ambiguous' | 'unmatched' | 'excluded'; raw_response: any };

function responseTeamNumber(submission: FormSubmission, questionId: string | null): number | null {
  if (!questionId) return null;
  const answers = submission.raw_response?.answers?.[questionId]?.textAnswers?.answers;
  if (!Array.isArray(answers) || answers.length === 0) return null;
  const value = answers.map((answer: any) => String(answer.value ?? '')).join(' ').normalize('NFKC').replace(/\s+/g, '').trim();
  const match = value.match(/^(\d+)(?:조|팀)?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
function reminderTimingOffsetMinutes(timing: FormReminderTiming): number | null {
  if (timing.direction === 'at') return 0;
  const amount = Number(timing.amount);
  if (!Number.isSafeInteger(amount) || amount < 1) return null;
  const multiplier = timing.unit === 'days' ? 1440 : timing.unit === 'hours' ? 60 : 1;
  const offset = (timing.direction === 'before' ? 1 : -1) * amount * multiplier;
  return Math.abs(offset) <= 525600 ? offset : null;
}

function reminderTimingFromOffset(offsetMinutes: number, id: string): FormReminderTiming {
  if (offsetMinutes === 0) return { id, direction: 'at', amount: '0', unit: 'minutes' };
  const absolute = Math.abs(offsetMinutes);
  const unit = absolute % 1440 === 0 ? 'days' : absolute % 60 === 0 ? 'hours' : 'minutes';
  const divisor = unit === 'days' ? 1440 : unit === 'hours' ? 60 : 1;
  return { id, direction: offsetMinutes > 0 ? 'before' : 'after', amount: String(absolute / divisor), unit };
}

type RecurringAnnouncement = { id: string; track_id: string; title: string; message_template: string; repeat_type: 'daily' | 'weekdays' | 'weekly' | 'custom'; weekdays: number[]; send_time: string; starts_on: string; ends_on: string | null; channel_id: string | null; is_active: boolean; created_at: string };

const menus: { key: MenuKey; label: string; icon: string }[] = [
  { key: 'dashboard', label: '대시보드', icon: '▦' },
  { key: 'schedules', label: '일정 관리', icon: '▤' },
  { key: 'announcements', label: '자동 공지', icon: '◷' },
  { key: 'forms', label: 'Google Form 추적', icon: '☷' },
  { key: 'students', label: '수강생 관리', icon: '♙' },
  { key: 'history', label: '발송 내역', icon: '↗' },
];
const pageTitles: Record<MenuKey, string> = {
  dashboard: '대시보드', schedules: '일정 관리', announcements: '자동 공지', reminders: '리마인더', forms: 'Google Form 추적', students: '수강생 관리', tracks: '트랙 선택', history: '발송 내역', settings: '설정',
};

export default function Home() {
  const supabase = useMemo(() => createClient(), []);
  const [active, setActive] = useState<MenuKey>('tracks');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [workspaces, setWorkspaces] = useState<SlackWorkspace[]>([]);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trackStartDate, setTrackStartDate] = useState('');
  const [trackEndDate, setTrackEndDate] = useState('');
  const [trackWorkspaceId, setTrackWorkspaceId] = useState('');
  const [trackAnnouncementChannel, setTrackAnnouncementChannel] = useState('');
  const [trackOperationsChannel, setTrackOperationsChannel] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [sendLogs, setSendLogs] = useState<SendLog[]>([]);
  const [formTrackings, setFormTrackings] = useState<FormTracking[]>([]);
  const [formSubmissions, setFormSubmissions] = useState<FormSubmission[]>([]);
  const [recurringAnnouncements, setRecurringAnnouncements] = useState<RecurringAnnouncement[]>([]);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementRepeat, setAnnouncementRepeat] = useState<'daily' | 'weekdays' | 'weekly' | 'custom'>('weekdays');
  const [announcementWeekdays, setAnnouncementWeekdays] = useState<number[]>([1,2,3,4,5]);
  const [announcementTime, setAnnouncementTime] = useState('09:00');
  const [announcementStartDate, setAnnouncementStartDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));
  const [announcementChannelId, setAnnouncementChannelId] = useState('');
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null);
  const [showFormSetup, setShowFormSetup] = useState(false);
  const [editingFormId, setEditingFormId] = useState<string | null>(null);
  const [formScheduleId, setFormScheduleId] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formSubmissionMode, setFormSubmissionMode] = useState<FormSubmissionMode>('individual');
  const [formReminderTimings, setFormReminderTimings] = useState<FormReminderTiming[]>([{ id: 'deadline-default', direction: 'at', amount: '0', unit: 'minutes' }]);
  const [formTeamCount, setFormTeamCount] = useState('');
  const [formTeamQuestionId, setFormTeamQuestionId] = useState('');
  const [formQuestions, setFormQuestions] = useState<FormQuestion[]>([]);
  const [formQuestionsLoading, setFormQuestionsLoading] = useState(false);
  const [formQuestionsLoadedFor, setFormQuestionsLoadedFor] = useState('');
  const [googleConnectedEmail, setGoogleConnectedEmail] = useState('');
  const [googleConnectBusy, setGoogleConnectBusy] = useState(false);
  const [syncingFormId, setSyncingFormId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [showTrackForm, setShowTrackForm] = useState(false);
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleDescription, setScheduleDescription] = useState('');
  const [scheduleCategory, setScheduleCategory] = useState<ScheduleCategory>('lecture');
  const [scheduleStart, setScheduleStart] = useState('');
  const [scheduleDeadline, setScheduleDeadline] = useState('');
  const [scheduleLocation, setScheduleLocation] = useState('');
  const [scheduleTrack, setScheduleTrack] = useState('');
  const [showReminderForm, setShowReminderForm] = useState(false);
  const [reminderSchedule, setReminderSchedule] = useState('');
  const [reminderAt, setReminderAt] = useState('');
  const [trackName, setTrackName] = useState('');
  const [cohort, setCohort] = useState('');
  const [selectedTrack, setSelectedTrack] = useState('');
  const [studentNames, setStudentNames] = useState('');
  const [studentAnnouncementChannel, setStudentAnnouncementChannel] = useState('');
  const [mappingBusy, setMappingBusy] = useState(false);
  const [mappingResult, setMappingResult] = useState<any>(null);
  const [studentEmailDrafts, setStudentEmailDrafts] = useState<Record<string,string>>({});
  const [teamUploadBusy, setTeamUploadBusy] = useState(false);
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
    const { data: googleStatus } = await supabase.functions.invoke('google-form-oauth', { body: { action: 'status' } });
    setGoogleConnectedEmail(googleStatus?.email || '');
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
    const { data: trackRows, error: trackError } = await supabase.from('tracks').select('id,name,cohort,start_date,end_date,announcement_channel_id,operations_channel_id,slack_workspace_id,is_active,created_at').order('created_at', { ascending: false });
    if (trackError) { setError('트랙 정보를 불러오지 못했습니다: ' + trackError.message); setLoading(false); return; }
    const trackList = (trackRows ?? []) as Track[];
    setTracks(trackList);
    const { data: workspaceRows } = await supabase.from('slack_workspaces').select('id,name,announcement_channel_id,operations_channel_id').order('created_at', { ascending: false });
    setWorkspaces((workspaceRows ?? []) as SlackWorkspace[]);
    if (!selectedTrack || !trackList.some((track) => track.id === selectedTrack)) {
      setStudents([]); setSchedules([]); setReminders([]); setSendLogs([]); setFormTrackings([]); setFormSubmissions([]); setRecurringAnnouncements([]);
      setLoading(false); return;
    }
    const [studentResult, scheduleResult] = await Promise.all([
      supabase.from('students').select('id,track_id,name,email,slack_user_id,slack_mapping_status,slack_display_name,slack_mapping_error,is_active').eq('track_id', selectedTrack).order('name'),
      supabase.from('schedules').select('id,track_id,title,description,category,starts_at,deadline_at,location,created_at').eq('track_id', selectedTrack).order('starts_at', { ascending: true, nullsFirst: false }),
    ]);
    if (studentResult.error) setError('교육생 정보를 불러오지 못했습니다: ' + studentResult.error.message); else setStudents((studentResult.data ?? []) as Student[]);
    if (scheduleResult.error) setError('일정 정보를 불러오지 못했습니다: ' + scheduleResult.error.message); else setSchedules((scheduleResult.data ?? []) as Schedule[]);
    const announcementResult = await supabase.from('recurring_announcements').select('id,track_id,title,message_template,repeat_type,weekdays,send_time,starts_on,ends_on,channel_id,is_active,created_at').eq('track_id', selectedTrack).order('created_at', { ascending: false });
    if (announcementResult.error) setError('자동 공지 정보를 불러오지 못했습니다: ' + announcementResult.error.message); else setRecurringAnnouncements((announcementResult.data ?? []) as RecurringAnnouncement[]);
    const scheduleIds = (scheduleResult.data ?? []).map((item) => item.id);
    const reminderResult = scheduleIds.length ? await supabase.from('reminders').select('id,schedule_id,channel_announcement,direct_message,offset_minutes,message_template,auto_generated,scheduled_for,status,created_at').in('schedule_id', scheduleIds).order('scheduled_for', { ascending: true }) : { data: [], error: null };
    if (reminderResult.error) setError('리마인더 정보를 불러오지 못했습니다: ' + reminderResult.error.message); else setReminders((reminderResult.data ?? []) as Reminder[]);
    const reminderIds = (reminderResult.data ?? []).map((item) => item.id);
    const formResult = scheduleIds.length ? await supabase.from('form_trackings').select('id,schedule_id,form_url,google_form_id,form_title,response_sheet_id,name_column,email_column,email_auto_collected,submission_mode,team_count,team_question_id,team_question_title,reminder_offsets_minutes,last_synced_at').in('schedule_id', scheduleIds).order('created_at', { ascending: false }) : { data: [], error: null };
    if (formResult.error) setError('Google Form 설정을 불러오지 못했습니다: ' + formResult.error.message); else setFormTrackings((formResult.data ?? []) as FormTracking[]);
    const formIds = (formResult.data ?? []).map((item) => item.id);
    const submissionResult = formIds.length ? await supabase.from('form_submissions').select('id,form_tracking_id,student_id,responder_name,responder_email,submitted_at,match_status,raw_response').in('form_tracking_id', formIds).order('submitted_at', { ascending: false }).limit(5000) : { data: [], error: null };
    if (submissionResult.error) setError('제출 현황을 불러오지 못했습니다: ' + submissionResult.error.message); else setFormSubmissions((submissionResult.data ?? []) as FormSubmission[]);
    const logResult = reminderIds.length ? await supabase.from('send_logs').select('id,reminder_id,student_id,message_type,destination_id,status,slack_message_ts,error_message,sent_at').in('reminder_id', reminderIds).order('sent_at', { ascending: false }).limit(200) : { data: [], error: null };
    if (logResult.error) setError('발송 내역을 불러오지 못했습니다: ' + logResult.error.message); else setSendLogs((logResult.data ?? []) as SendLog[]);
    setLoading(false);
  }, [supabase, selectedTrack]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('google_connection');
    if (!result) return;
    if (result === 'success') setNotice('Google 계정 연결이 완료됐어.');
    else {
      const messages: Record<string, string> = {
        denied: 'Google 계정 연결이 취소됐어.',
        config_missing: 'Google OAuth 인증 정보가 설정되지 않았어. Supabase Secrets를 확인해 줘.',
        token_error: 'Google 인증 토큰을 발급하지 못했어. OAuth 클라이언트 설정을 확인해 줘.',
        profile_error: 'Google 계정 정보를 확인하지 못했어. 다시 연결해 줘.',
        refresh_token_missing: 'Google 새로고침 토큰을 받지 못했어. Google 계정 권한을 다시 승인해 줘.',
        save_error: 'Google 계정 연결 정보를 저장하지 못했어. 잠시 후 다시 시도해 줘.',
      };
      setError(messages[result] || 'Google 계정 연결에 실패했어. 다시 시도해 줘.');
    }
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  const createTrack = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trackName.trim() || !cohort.trim()) return;
    setSaving(true); setError(''); setNotice('');
    const payload = { name: trackName.trim(), cohort: cohort.trim(), start_date: trackStartDate || null, end_date: trackEndDate || null, slack_workspace_id: trackWorkspaceId || null, announcement_channel_id: trackAnnouncementChannel.trim() || null, operations_channel_id: trackOperationsChannel.trim() || null };
    const query = editingTrackId ? supabase.from('tracks').update(payload).eq('id', editingTrackId) : supabase.from('tracks').insert(payload);
    const { data, error: insertError } = await query.select('id,name,cohort,start_date,end_date,announcement_channel_id,operations_channel_id,slack_workspace_id,is_active,created_at').single();
    if (insertError) setError('트랙 등록 실패: ' + insertError.message);
    else {
      setTracks((current) => editingTrackId ? current.map((item) => item.id === data.id ? data as Track : item) : [data as Track, ...current]);
      setSelectedTrack(data.id); setActive('dashboard');
      setTrackName(''); setCohort(''); setTrackStartDate(''); setTrackEndDate(''); setTrackWorkspaceId(''); setTrackAnnouncementChannel(''); setTrackOperationsChannel(''); setEditingTrackId(null); setShowTrackForm(false);
      setNotice(editingTrackId ? '트랙 정보를 수정했어.' : '트랙이 등록됐어.');
    }
    setSaving(false);
  };

  const deleteTrack = async (track: Track) => {
    const [{ count: trackStudents, error: studentCountError }, { count: trackSchedules, error: scheduleCountError }] = await Promise.all([
      supabase.from('students').select('id', { count: 'exact', head: true }).eq('track_id', track.id),
      supabase.from('schedules').select('id', { count: 'exact', head: true }).eq('track_id', track.id),
    ]);
    if (studentCountError || scheduleCountError) {
      setError('트랙에 연결된 데이터를 확인하지 못했어. 잠시 후 다시 시도해 줘.');
      return;
    }
    if ((trackStudents ?? 0) || (trackSchedules ?? 0)) {
      setError(`이 트랙에는 교육생 ${trackStudents ?? 0}명, 일정 ${trackSchedules ?? 0}개가 연결되어 있어 바로 삭제할 수 없어. 연결된 데이터를 먼저 정리해 줘.`);
      return;
    }
    if (!window.confirm(`'${track.name} ${track.cohort}' 트랙을 삭제할까? 삭제한 트랙은 복구할 수 없어.`)) return;
    setSaving(true); setError(''); setNotice('');
    const { error: deleteError } = await supabase.from('tracks').delete().eq('id', track.id);
    if (deleteError) setError('트랙 삭제 실패: ' + deleteError.message);
    else {
      const remaining = tracks.filter((item) => item.id !== track.id);
      setTracks(remaining);
      if (selectedTrack === track.id) { setSelectedTrack(''); setActive('tracks'); }
      setNotice('트랙을 삭제했어.');
    }
    setSaving(false);
  };

  const createStudents = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTrack) { setError('교육생을 등록할 트랙을 먼저 선택해 주세요.'); return; }
    const names = [...new Set(studentNames.split(/\r?\n/).map((name) => name.trim()).filter(Boolean))];
    if (!names.length) return;
    const mappingRows = mappingResult?.results ?? [];
    const allNamesMapped = Boolean(mappingResult?.ok)
      && mappingRows.length === names.length
      && names.every((name) => mappingRows.some((row: any) => row.name === name && row.status === 'matched' && row.slack_user_id));
    if (!allNamesMapped) {
      setError('Slack 자동 매핑을 먼저 실행하고, 입력한 모든 수강생이 매핑 성공한 경우에만 등록할 수 있어.');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    const existing = new Set(students.filter((s) => s.track_id === selectedTrack).map((s) => s.name.trim().toLowerCase()));
    const newNames = names.filter((name) => !existing.has(name.toLowerCase()));
    if (!newNames.length) {
      setNotice('입력한 이름은 이미 해당 트랙에 등록되어 있어.');
      setSaving(false); return;
    }
    const mappingByName = new Map<string, any>((mappingResult?.results ?? []).map((item: any) => [item.name, item]));
    const payload = newNames.map((name) => {
      const mapped = mappingByName.get(name);
      return {
        track_id: selectedTrack,
        name,
        slack_user_id: mapped?.status === 'matched' ? mapped.slack_user_id : null,
        slack_mapping_status: mapped?.status ?? 'unmapped',
        slack_display_name: mapped?.slack_display_name ?? null,
        slack_mapping_error: mapped?.status === 'unmatched' ? '공지 채널에서 정확히 일치하는 Slack 표시명을 찾지 못했습니다.' : mapped?.status === 'ambiguous' ? '동일한 표시명의 Slack 멤버가 여러 명입니다.' : null,
      };
    });
    const { error: channelError } = await supabase.from('tracks').update({ announcement_channel_id: studentAnnouncementChannel.trim() || null }).eq('id', selectedTrack);
    if (channelError) { setError('공지 채널 ID 저장 실패: ' + channelError.message); setSaving(false); return; }
    const { data, error: insertError } = await supabase.from('students').insert(payload).select('id,track_id,name,email,slack_user_id,slack_mapping_status,slack_display_name,slack_mapping_error,is_active');
    if (insertError) setError('교육생 등록 실패: ' + insertError.message);
    else {
      setStudents((current) => [...current, ...((data ?? []) as Student[])]);
      setStudentNames(''); setStudentAnnouncementChannel(''); setMappingResult(null); setShowStudentForm(false);
      setNotice(`${data?.length ?? 0}명의 교육생을 등록했어. Slack ID가 연결된 교육생은 개별 DM 발송 대상에 포함할 수 있어.`);
      await loadData();
    }
    setSaving(false);
  };

  const loadFormQuestions = async (targetUrl = formUrl) => {
    if (!targetUrl.trim()) { setError('먼저 Google Form 링크를 입력해 주세요.'); return; }
    setFormQuestionsLoading(true); setError('');
    const { data, error: inspectError } = await supabase.functions.invoke('google-form-tracking', {
      body: { action: 'inspect', form_url: targetUrl.trim() },
    });
    if (inspectError || data?.error) {
      setFormQuestions([]);
      setFormQuestionsLoadedFor('');
      setError(data?.error || inspectError?.message || 'Google Form 질문을 불러오지 못했습니다.');
    } else {
      setFormQuestions((data.questions || []) as FormQuestion[]);
      setFormQuestionsLoadedFor(targetUrl.trim());
      setNotice('Google Form 질문을 불러왔어. 제출 기준에 맞는 질문을 선택해 줘.');
    }
    setFormQuestionsLoading(false);
  };

  const openNewFormSetup = () => {
    setEditingFormId(null);
    setFormScheduleId(schedules.find((item) => item.category === 'survey' && !formTrackings.some((form) => form.schedule_id === item.id))?.id || '');
    setFormUrl('');
    setFormSubmissionMode('individual');
    setFormReminderTimings([{ id: 'deadline-default', direction: 'at', amount: '0', unit: 'minutes' }]);
    setFormTeamCount('');
    setFormTeamQuestionId('');
    setFormQuestions([]);
    setFormQuestionsLoadedFor('');
    setError(''); setNotice(''); setShowFormSetup(true);
  };

  const openFormEditor = (form: FormTracking) => {
    setEditingFormId(form.id);
    setFormScheduleId(form.schedule_id);
    setFormUrl(form.form_url);
    setFormSubmissionMode(form.submission_mode || 'individual');
    setFormReminderTimings((form.reminder_offsets_minutes || [0]).map((offset, index) => reminderTimingFromOffset(offset, `existing-${index}`)));
    setFormTeamCount(form.team_count ? String(form.team_count) : '');
    setFormTeamQuestionId(form.team_question_id || '');
    setFormQuestions([]);
    setFormQuestionsLoadedFor('');
    setError(''); setNotice(''); setShowFormSetup(true);
    void loadFormQuestions(form.form_url);
  };

  const deleteFormTracking = async (form: FormTracking) => {
    const title = form.form_title || '이 Google Form';
    if (!window.confirm('"' + title + '" 추적 정보를 삭제할까?\n\n제출 응답 기록도 함께 삭제돼. Google Form 원본과 응답 시트는 삭제되지 않아.')) return;
    setSaving(true); setError(''); setNotice('');
    const { error: submissionError } = await supabase.from('form_submissions').delete().eq('form_tracking_id', form.id);
    if (submissionError) {
      setError('제출 응답 기록 삭제 실패: ' + submissionError.message);
      setSaving(false); return;
    }
    const { error: trackingError } = await supabase.from('form_trackings').delete().eq('id', form.id);
    if (trackingError) {
      setError('폼 추적 정보 삭제 실패: ' + trackingError.message);
      setSaving(false); return;
    }

    const otherForms = formTrackings.filter((item) => item.id !== form.id && item.schedule_id === form.schedule_id);
    if (otherForms.length === 0) {
      const { error: reminderError } = await supabase.from('reminders').update({ status: 'cancelled' })
        .eq('schedule_id', form.schedule_id).eq('status', 'pending').eq('auto_generated', false).eq('direct_message', true);
      if (reminderError) setNotice('폼 추적 정보는 삭제했지만 예약된 DM을 취소하지 못했어: ' + reminderError.message);
    }
    setNotice((current) => current || '폼 추적 정보와 제출 응답 기록을 삭제했어. Google Form 원본은 그대로 유지돼.');
    await loadData();
    setSaving(false);
  };

  const saveFormTracking = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formScheduleId || !formUrl.trim()) { setError('연결할 일정과 Google Form 링크를 입력해 주세요.'); return; }

    const parsedTeamCount = formSubmissionMode === 'team' ? Number(formTeamCount) : null;
    const reminderOffsets = formSubmissionMode === 'individual'
      ? Array.from(new Set(formReminderTimings.map(reminderTimingOffsetMinutes).filter((offset): offset is number => offset !== null)))
      : [];
    if (formSubmissionMode === 'individual' && formReminderTimings.some((timing) => reminderTimingOffsetMinutes(timing) === null)) {
      setError('각 리마인드의 간격을 1 이상의 숫자로 입력해 주세요.');
      return;
    }
    if (formSubmissionMode === 'team') {
      if (!Number.isInteger(parsedTeamCount) || !parsedTeamCount || parsedTeamCount < 1 || parsedTeamCount > 300) {
        setError('전체 조 수를 1개 이상 300개 이하의 숫자로 입력해 주세요.');
        return;
      }
      if (!formTeamQuestionId) {
        setError('Google Form의 조/팀 구분 질문을 선택해 주세요.');
        return;
      }
    }

    setSaving(true); setError(''); setNotice('');
    const { data: inspected, error: inspectError } = await supabase.functions.invoke('google-form-tracking', {
      body: { action: 'inspect', form_url: formUrl.trim() },
    });
    if (inspectError || inspected?.error) {
      setError(inspected?.error || inspectError?.message || 'Google Form 연결에 실패했습니다.');
      setSaving(false); return;
    }

    const questions = (inspected.questions || []) as FormQuestion[];
    const nameQuestion = questions.find((q) => /이름|성명|성함|수강생|참여자|신청자|응답자|name/i.test(q.title));
    const emailQuestion = questions.find((q) => /이메일|전자.?우편|email/i.test(q.title));
    const emailAuto = Boolean(inspected.email_auto_collected);
    const teamQuestion = questions.find((q) => q.id === formTeamQuestionId);
    if (formSubmissionMode === 'team' && !teamQuestion) {
      setError('선택한 조/팀 구분 질문을 현재 Google Form에서 찾지 못했어. 질문을 다시 불러온 뒤 선택해 줘.');
      setSaving(false); return;
    }
    if (formSubmissionMode === 'individual' && !emailAuto && !emailQuestion && !nameQuestion) {
      setError('폼은 확인했지만 수강생을 대조할 이름 또는 이메일 질문을 자동으로 찾지 못했어. 질문 제목을 “이름” 또는 “이메일”로 설정한 뒤 다시 연결해 줘.');
      setSaving(false); return;
    }

    const values = {
      schedule_id: formScheduleId,
      form_url: formUrl.trim(),
      google_form_id: inspected.form_id,
      form_title: inspected.title,
      response_sheet_id: inspected.linked_sheet_id,
      name_column: nameQuestion?.id || null,
      email_column: emailAuto ? null : (emailQuestion?.id || null),
      email_auto_collected: emailAuto,
      submission_mode: formSubmissionMode,
      team_count: formSubmissionMode === 'team' ? parsedTeamCount : null,
      team_question_id: formSubmissionMode === 'team' ? teamQuestion?.id || null : null,
      team_question_title: formSubmissionMode === 'team' ? teamQuestion?.title || null : null,
      reminder_offsets_minutes: reminderOffsets,
    };
    const previousForm = editingFormId ? formTrackings.find((item) => item.id === editingFormId) : null;
    let savedId = editingFormId;
    if (editingFormId) {
      const { error: updateError } = await supabase.from('form_trackings').update(values).eq('id', editingFormId);
      if (updateError) {
        setError('Google Form 수정 실패: ' + updateError.message);
        setSaving(false); return;
      }
    } else {
      const { data, error: insertError } = await supabase.from('form_trackings').insert(values)
        .select('id,schedule_id,form_url,google_form_id,form_title,response_sheet_id,name_column,email_column,email_auto_collected,submission_mode,team_count,team_question_id,team_question_title,reminder_offsets_minutes,last_synced_at').single();
      if (insertError || !data) {
        setError('Google Form 등록 실패: ' + (insertError?.message || '저장 결과를 확인하지 못했습니다.'));
        setSaving(false); return;
      }
      savedId = data.id;
    }

    const linkedSchedule = schedules.find((item) => item.id === formScheduleId);
    let reminderNotice = '';
    const schedulesToClear = Array.from(new Set([previousForm?.schedule_id, formScheduleId].filter((id): id is string => Boolean(id))));
    for (const scheduleId of schedulesToClear) {
      const { error: cancelError } = await supabase.from('reminders').update({ status: 'cancelled' })
        .eq('schedule_id', scheduleId).eq('status', 'pending').eq('auto_generated', false)
        .eq('direct_message', true).ilike('message_template', '%{폼URL}%');
      if (cancelError) reminderNotice += '기존 폼 DM 예약 취소 실패: ' + cancelError.message + ' ';
    }

    if (formSubmissionMode === 'team') {
      reminderNotice += '팀별 제출은 개인 DM을 예약하지 않아. ';
    } else if (linkedSchedule?.deadline_at) {
      const reminderMessage = [
        '안녕하세요, {이름}님!', '',
        '아직 제출이 확인되지 않아 안내드립니다.',
        '「{폼 제목}」 제출 마감은 {마감일}까지입니다.',
        '아래 링크에서 제출 부탁드립니다.', '{폼URL}', '',
        '감사합니다.',
      ].join('\n');
      const deadlineMs = new Date(linkedSchedule.deadline_at).getTime();
      const nowMs = Date.now();
      const rows = reminderOffsets.map((offsetMinutes) => ({
        schedule_id: linkedSchedule.id,
        offset_minutes: offsetMinutes,
        message_template: reminderMessage,
        auto_generated: false,
        scheduled_for: new Date(deadlineMs - offsetMinutes * 60 * 1000).toISOString(),
        channel_announcement: false,
        direct_message: true,
        recipient_mode: 'individual_missing',
        submission_mode: 'individual',
        status: 'pending',
      }));
      const futureRows = rows.filter((row) => new Date(row.scheduled_for).getTime() > nowMs);
      const skippedPastCount = rows.length - futureRows.length;
      if (futureRows.length > 0) {
        const { error: reminderError } = await supabase.from('reminders').insert(futureRows);
        if (reminderError) reminderNotice += '폼은 저장했지만 DM 예약을 만들지 못했어: ' + reminderError.message + ' ';
        else reminderNotice += '미제출자 DM ' + futureRows.length + '회 예약 완료. ';
      } else if (reminderOffsets.length === 0) {
        reminderNotice += '미제출자 DM 발송 시점을 선택하지 않아 자동 DM은 예약하지 않았어. ';
      } else {
        reminderNotice += '선택한 발송 시점이 모두 이미 지나서 DM을 예약하지 않았어. ';
      }
      if (skippedPastCount > 0) reminderNotice += '이미 지난 발송 시점 ' + skippedPastCount + '건은 제외했어. ';
    } else if (reminderOffsets.length > 0) {
      reminderNotice += '일정의 마감 일시가 없어 DM 예약을 만들지 못했어. ';
    } else {
      reminderNotice += '미제출자 DM 발송 시점을 선택하지 않아 자동 DM은 예약하지 않았어. ';
    }

        setShowFormSetup(false); setFormUrl(''); setEditingFormId(null);
    const { data: syncData, error: syncError } = await supabase.functions.invoke('google-form-tracking', {
      body: { action: 'sync', form_tracking_id: savedId },
    });
    await loadData();
    if (syncError || syncData?.error) {
      setError('폼 정보는 저장했지만 제출 현황 동기화에 실패했어: ' + (syncData?.error || syncError?.message || '알 수 없는 오류'));
    } else {
      const modeLabel = formSubmissionMode === 'team' ? '팀별 제출 설정 및 조별 현황 동기화 완료. ' : '개인별 제출 추적 설정 및 동기화 완료. ';
      setNotice([modeLabel, syncData?.message || '', reminderNotice].filter(Boolean).join(' '));
    }
    setFormQuestions([]);
    setFormQuestionsLoadedFor('');
    setFormTeamQuestionId('');
    setFormTeamCount('');
    setFormSubmissionMode('individual');
    setFormReminderTimings([{ id: 'deadline-default', direction: 'at', amount: '0', unit: 'minutes' }]);
    setSaving(false);
  };

    const syncGoogleForm = async (tracking: FormTracking) => {
    setSyncingFormId(tracking.id); setError(''); setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('google-form-tracking', { body: { action: 'sync', form_tracking_id: tracking.id } });
    if (invokeError || data?.error) setError(data?.error || invokeError?.message || '응답 동기화에 실패했습니다.');
    else { setNotice(data.message); await loadData(); }
    setSyncingFormId('');
  };

  const connectGoogleAccount = async () => {
    setGoogleConnectBusy(true); setError(''); setNotice('');
    const { data, error: invokeError } = await supabase.functions.invoke('google-form-oauth', { body: { action: 'start' } });
    if (invokeError || data?.error || !data?.auth_url) {
      setError(data?.error || invokeError?.message || 'Google 계정 연결을 시작하지 못했습니다.');
      setGoogleConnectBusy(false);
      return;
    }
    window.location.href = data.auth_url;
  };

  const disconnectGoogleAccount = async () => {
    if (!window.confirm('연결된 Google 계정을 해제할까? 이후 Google Form 조회를 하려면 다시 연결해야 해.')) return;
    setGoogleConnectBusy(true); setError(''); setNotice('');
    const { error: invokeError } = await supabase.functions.invoke('google-form-oauth', { body: { action: 'disconnect' } });
    if (invokeError) setError('Google 계정 연결 해제 실패: ' + invokeError.message);
    else { setGoogleConnectedEmail(''); setNotice('Google 계정 연결을 해제했어.'); }
    setGoogleConnectBusy(false);
  };

  const resetScheduleForm = () => {
    setEditingScheduleId(null); setScheduleTitle(''); setScheduleDescription('');
    setScheduleCategory('lecture'); setScheduleStart(''); setScheduleDeadline('');
    setScheduleLocation(''); setScheduleTrack(selectedTrack); setShowScheduleForm(false);
  };

  const openScheduleEditor = (schedule: Schedule) => {
    const toLocalInput = (value: string | null) => {
      if (!value) return '';
      const date = new Date(value);
      return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    };
    setEditingScheduleId(schedule.id);
    setScheduleTitle(schedule.title);
    setScheduleDescription(schedule.description || '');
    setScheduleCategory(schedule.category);
    setScheduleStart(toLocalInput(schedule.starts_at));
    setScheduleDeadline(toLocalInput(schedule.deadline_at));
    setScheduleLocation(schedule.location || '');
    setScheduleTrack(schedule.track_id);
    setError(''); setNotice(''); setShowScheduleForm(true);
  };

  const createSchedule = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trackId = selectedTrack;
    const usesStartTime = scheduleCategory === 'lecture' || scheduleCategory === 'operation';
    if (!trackId || !scheduleTitle.trim()) { setError('트랙과 일정명을 입력해 주세요.'); return; }
    if (usesStartTime && !scheduleStart) { setError('특강/세션/발제 및 과정운영 일정은 시작 일시를 입력해 주세요.'); return; }
    if (!usesStartTime && !scheduleDeadline) { setError('프로젝트/과제 및 설문 일정은 마감 일시를 입력해 주세요.'); return; }
    setSaving(true); setError(''); setNotice('');
    const values = {
      title: scheduleTitle.trim(),
      description: scheduleDescription.trim() || null,
      category: scheduleCategory,
      starts_at: scheduleStart ? new Date(scheduleStart).toISOString() : null,
      deadline_at: scheduleDeadline ? new Date(scheduleDeadline).toISOString() : null,
      location: scheduleLocation.trim() || null,
    };
    if (editingScheduleId) {
      const { data, error: updateError } = await supabase.from('schedules').update(values).eq('id', editingScheduleId).eq('track_id', trackId).select('id,track_id,title,description,category,starts_at,deadline_at,location,created_at').single();
      if (updateError) setError('일정 수정 실패: ' + updateError.message);
      else {
        setSchedules((current) => current.map((item) => item.id === editingScheduleId ? data as Schedule : item).sort((a,b) => (a.starts_at ?? a.deadline_at ?? '').localeCompare(b.starts_at ?? b.deadline_at ?? '')));
        resetScheduleForm();
        setNotice('일정을 수정했어. 기존 리마인드의 발송 일시는 이미 예약된 값으로 유지돼. 필요하면 리마인드도 다시 설정해 줘.');
      }
    } else {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error: insertError } = await supabase.from('schedules').insert({ track_id: trackId, ...values, created_by: user?.id }).select('id,track_id,title,description,category,starts_at,deadline_at,location,created_at').single();
      if (insertError) setError('일정 등록 실패: ' + insertError.message);
      else {
        setSchedules((current) => [...current, data as Schedule].sort((a,b) => (a.starts_at ?? a.deadline_at ?? '').localeCompare(b.starts_at ?? b.deadline_at ?? '')));
        resetScheduleForm(); setNotice('일정을 등록했어.');
      }
    }
    setSaving(false);
  };


  const resetAnnouncementForm = () => {
    setEditingAnnouncementId(null);
    setAnnouncementTitle('');
    setAnnouncementMessage('');
    setAnnouncementRepeat('weekdays');
    setAnnouncementWeekdays([1,2,3,4,5]);
    setAnnouncementTime('09:00');
    setAnnouncementStartDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));
    setAnnouncementChannelId('');
  };

  const editRecurringAnnouncement = (item: RecurringAnnouncement) => {
    setEditingAnnouncementId(item.id);
    setAnnouncementTitle(item.title);
    setAnnouncementMessage(item.message_template);
    setAnnouncementRepeat(item.repeat_type);
    setAnnouncementWeekdays(item.weekdays ?? []);
    setAnnouncementTime(item.send_time.slice(0, 5));
    setAnnouncementStartDate(item.starts_on);
    setAnnouncementChannelId(item.channel_id ?? '');
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const createRecurringAnnouncement = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const track = tracks.find((item) => item.id === selectedTrack);
    if (!track || !announcementTitle.trim() || !announcementMessage.trim() || !announcementTime || !announcementStartDate) { setError('공지 이름, 메시지, 시작 날짜, 발송 시간을 입력해 주세요.'); return; }
    if (!track.slack_workspace_id) { setError('먼저 트랙 설정에서 Slack 워크스페이스를 연결해 주세요.'); return; }
    if (!announcementChannelId.trim() && !track.announcement_channel_id) { setError('트랙 기본 공지 채널을 연결하거나 공지별 채널 ID를 입력해 주세요.'); return; }
    if ((announcementRepeat === 'weekly' || announcementRepeat === 'custom') && announcementWeekdays.length === 0) { setError('발송할 요일을 하나 이상 선택해 주세요.'); return; }
    setSaving(true); setError(''); setNotice('');
    const { data: { user } } = await supabase.auth.getUser();
    const weekdays = announcementRepeat === 'daily' ? [1,2,3,4,5,6,7] : announcementRepeat === 'weekdays' ? [1,2,3,4,5] : announcementWeekdays;
    const payload = { title: announcementTitle.trim(), message_template: announcementMessage.trim(), repeat_type: announcementRepeat, weekdays, send_time: announcementTime, starts_on: announcementStartDate, channel_id: announcementChannelId.trim() || null, updated_at: new Date().toISOString() };
    const query = editingAnnouncementId
      ? supabase.from('recurring_announcements').update(payload).eq('id', editingAnnouncementId).eq('track_id', selectedTrack)
      : supabase.from('recurring_announcements').insert({ track_id: selectedTrack, ...payload, created_by: user?.id });
    const { data, error: saveError } = await query.select('id,track_id,title,message_template,repeat_type,weekdays,send_time,starts_on,ends_on,channel_id,is_active,created_at').single();
    if (saveError) setError(`자동 공지 ${editingAnnouncementId ? '수정' : '저장'} 실패: ` + saveError.message);
    else {
      setRecurringAnnouncements((current) => editingAnnouncementId ? current.map((item) => item.id === data.id ? data as RecurringAnnouncement : item) : [data as RecurringAnnouncement, ...current]);
      const wasEditing = Boolean(editingAnnouncementId);
      resetAnnouncementForm();
      setNotice(wasEditing ? '자동 공지를 수정했어.' : '자동 공지를 저장했어. 선택한 시작 날짜부터 설정한 시간에 발송돼.');
    }
    setSaving(false);
  };

  const toggleRecurringAnnouncement = async (item: RecurringAnnouncement) => {
    const { error: updateError } = await supabase.from('recurring_announcements').update({ is_active: !item.is_active, updated_at: new Date().toISOString() }).eq('id', item.id);
    if (updateError) setError('자동 공지 상태 변경 실패: ' + updateError.message);
    else { setRecurringAnnouncements((current) => current.map((row) => row.id === item.id ? { ...row, is_active: !row.is_active } : row)); setNotice(item.is_active ? '자동 공지를 일시 중지했어.' : '자동 공지를 다시 활성화했어.'); }
  };

  const deleteRecurringAnnouncement = async (item: RecurringAnnouncement) => {
    if (!window.confirm('이 자동 공지를 삭제할까?')) return;
    const { error: deleteError } = await supabase.from('recurring_announcements').delete().eq('id', item.id);
    if (deleteError) setError('자동 공지 삭제 실패: ' + deleteError.message);
    else { setRecurringAnnouncements((current) => current.filter((row) => row.id !== item.id)); setNotice('자동 공지를 삭제했어.'); }
  };

  const createReminder = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const schedule = schedules.find((item) => item.id === reminderSchedule);
    if (!schedule) { setError('리마인더를 연결할 일정을 선택해 주세요.'); return; }
    const anchor = schedule.category === 'lecture' || schedule.category === 'operation'
      ? schedule.starts_at
      : schedule.deadline_at;
    if (!anchor) {
      setError(schedule.category === 'lecture' || schedule.category === 'operation'
        ? '이 일정에는 시작 일시가 없어. 일정을 수정해 줘.'
        : '이 일정에는 마감 일시가 없어. 일정을 수정해 줘.');
      return;
    }
    if (!reminderAt) { setError('Slack 리마인드 발송 일시를 선택해 주세요.'); return; }
    const track = tracks.find((item) => item.id === schedule.track_id);
    const workspace = track?.slack_workspace_id
      ? workspaces.find((item) => item.id === track.slack_workspace_id)
      : null;
    if (!track || !workspace) { setError('이 트랙에 연결된 Slack 워크스페이스가 없어. 트랙 설정을 확인해 줘.'); return; }
    if (!track.announcement_channel_id && !workspace.announcement_channel_id) {
      setError('트랙 또는 워크스페이스의 Slack 공지 채널을 먼저 설정해 줘.');
      return;
    }
    const scheduledDate = new Date(`${reminderAt}:00+09:00`);
    if (!Number.isFinite(scheduledDate.getTime())) { setError('리마인드 발송 일시를 올바르게 입력해 줘.'); return; }
    if (scheduledDate.getTime() <= Date.now()) { setError('리마인드 발송 일시는 현재 시각보다 이후로 설정해 줘.'); return; }

    setSaving(true); setError(''); setNotice('');
    const { data, error: insertError } = await supabase.from('reminders').insert({
      schedule_id: schedule.id,
      offset_minutes: 0,
      message_template: '',
      auto_generated: true,
      scheduled_for: scheduledDate.toISOString(),
      channel_announcement: true,
      direct_message: false,
      status: 'pending',
    }).select('id,schedule_id,channel_announcement,direct_message,offset_minutes,message_template,auto_generated,scheduled_for,status,created_at').single();
    if (insertError) setError('리마인더 저장 실패: ' + insertError.message);
    else {
      setReminders((current) => [...current, data as Reminder].sort((a,b) => a.scheduled_for.localeCompare(b.scheduled_for)));
      setShowReminderForm(false);
      setReminderAt('');
      setNotice('Slack 리마인드 예약을 저장했어. 선택한 시간에 봇이 등록된 공지 채널로 자동 발송해.');
    }
    setSaving(false);
  };


  const cancelReminder = async (reminder: Reminder) => {
    const { error: updateError } = await supabase.from('reminders').update({ status: 'cancelled' }).eq('id', reminder.id);
    if (updateError) setError('리마인더 취소 실패: ' + updateError.message);
    else { setReminders((current) => current.map((item) => item.id === reminder.id ? { ...item, status: 'cancelled' } : item)); setNotice('리마인더를 취소했어.'); }
  };

  const deleteSchedule = async (schedule: Schedule) => {
    if (!window.confirm('이 일정을 삭제할까?')) return;
    const { error: deleteError } = await supabase.from('schedules').delete().eq('id', schedule.id);
    if (deleteError) setError('일정 삭제 실패: ' + deleteError.message);
    else { setSchedules((current) => current.filter((item) => item.id !== schedule.id)); setNotice('일정을 삭제했어.'); }
  };

  const uploadTeamExcel = async (file: File) => {
    if (!selectedTrack) return;
    if (!/\\.xlsx?$/i.test(file.name)) { setError('Excel 파일(.xlsx 또는 .xls)만 업로드할 수 있어.'); return; }
    setTeamUploadBusy(true); setError(''); setNotice('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer()); let binary = ''; const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      const result = await supabase.functions.invoke('import-team-roster', { body: { track_id: selectedTrack, file_base64: btoa(binary) } });
      if (result.error || result.data?.error) throw new Error(result.data?.error || result.error?.message || '팀 정보 업로드 실패');
      setNotice('팀 정보 업로드 완료: 수강생 ' + result.data.updated + '명 · ' + result.data.teams + '개 팀'); await loadData();
    } catch (e) { setError(e instanceof Error ? e.message : '팀 정보 업로드 실패'); } finally { setTeamUploadBusy(false); }
  };

  const saveStudentEmail = async (student: Student) => {
    const email = (studentEmailDrafts[student.id] ?? student.email ?? '').trim();
    const { error: e } = await supabase.from('students').update({ email: email || null, updated_at: new Date().toISOString() }).eq('id', student.id);
    if (e) setError('이메일 저장 실패: ' + e.message);
    else { setStudents((rows) => rows.map((row) => row.id === student.id ? { ...row, email: email || null } : row)); setStudentEmailDrafts((rows) => { const next = { ...rows }; delete next[student.id]; return next; }); setNotice('이메일을 저장했어.'); }
  };

  const runSlackMapping = async () => {
    const names = [...new Set(studentNames.split(/\r?\n/).map((name) => name.trim()).filter(Boolean))];
    if (!selectedTrack) { setError('등록할 트랙을 선택해 주세요.'); return; }
    if (!studentAnnouncementChannel.trim()) { setError('Slack 공지 채널 ID를 입력해 주세요.'); return; }
    if (!names.length) { setError('먼저 교육생 이름을 한 줄에 한 명씩 입력해 주세요.'); return; }
    setMappingBusy(true); setError(''); setNotice(''); setMappingResult(null);
    const { data, error: e } = await supabase.functions.invoke('sync-slack-members', { body: { track_id: selectedTrack, announcement_channel_id: studentAnnouncementChannel.trim(), student_names: names } });
    if (e || data?.error) setError(data?.error || e?.message || 'Slack 자동 매핑에 실패했어.');
    else { setMappingResult(data); setNotice(data.message); }
    setMappingBusy(false);
  };

  const toggleStudent = async (student: Student) => {
    const { error: updateError } = await supabase.from('students').update({ is_active: !student.is_active, updated_at: new Date().toISOString() }).eq('id', student.id);
    if (updateError) setError('상태 변경 실패: ' + updateError.message);
    else setStudents((current) => current.map((item) => item.id === student.id ? { ...item, is_active: !item.is_active } : item));
  };

  const deleteStudent = async (student: Student) => {
    if (!window.confirm(`'${student.name}' 수강생을 삭제할까요? 제출 및 발송 기록은 보존되고 수강생 연결만 해제돼요.`)) return;
    setError('');
    const { error: deleteError } = await supabase.from('students').delete().eq('id', student.id).eq('track_id', selectedTrack);
    if (deleteError) setError('수강생 삭제 실패: ' + deleteError.message);
    else {
      setStudents((current) => current.filter((item) => item.id !== student.id));
      setStudentEmailDrafts((current) => { const next = { ...current }; delete next[student.id]; return next; });
      setNotice(`'${student.name}' 수강생을 삭제했어.`);
    }
  };

  const activeStudents = students.filter((student) => student.track_id === selectedTrack && student.is_active);
  const filteredStudents = students.filter((student) => student.track_id === selectedTrack && student.name.includes(search));
  const selectedTrackInfo = tracks.find((track) => track.id === selectedTrack);
  const chooseTrack = (trackId: string) => { setSelectedTrack(trackId); setActive('dashboard'); setError(''); setNotice(''); setSearch(''); };
  const returnToTracks = () => { setSelectedTrack(''); setActive('tracks'); setError(''); setNotice(''); };
  const todayKey = new Date().toLocaleDateString('en-CA');
  const todaySchedules = schedules.filter((item) => item.track_id === selectedTrack && item.starts_at && new Date(item.starts_at).toLocaleDateString('en-CA') === todayKey);
  const upcomingSchedules = schedules.filter((item) => item.track_id === selectedTrack && item.starts_at && new Date(item.starts_at).getTime() >= Date.now()).slice(0, 6);
  const studentLabel = (id: string | null) => id ? students.find((item) => item.id === id)?.name ?? '알 수 없는 교육생' : '전체 대상';
  const reminderScheduleLabel = (id: string) => schedules.find((item) => item.id === id)?.title ?? '삭제된 일정';
  const categoryLabel = (category: ScheduleCategory) => ({ lecture: '특강 / 세션 / 발제', operation: '과정운영 (발표회, 수료식, 밍글데이 등)', project: '프로젝트 / 과제', survey: '설문' })[category];
  const isStartBased = (category: ScheduleCategory) => category === 'lecture' || category === 'operation';
  const scheduleAnchor = (schedule: Schedule) => isStartBased(schedule.category) ? schedule.starts_at : schedule.deadline_at;
  const scheduleAnchorLabel = (category: ScheduleCategory) => isStartBased(category) ? '시작일시' : '마감일시';
  const formatSlackDateTime = (value: string) => {
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(value));
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return `${part('month')}월 ${part('day')}일 ${part('dayPeriod')} ${part('hour')}시${part('minute') !== '00' ? ` ${part('minute')}분` : ''}`;
  };
  const buildReminderPreview = (schedule: Schedule) => {
    const anchor = scheduleAnchor(schedule);
    if (!anchor) return '';
    const location = schedule.location?.trim();
    return [
      `[${schedule.title} 리마인드]`,
      `${scheduleAnchorLabel(schedule.category)} : ${formatSlackDateTime(anchor)}`,
      location ? `장소/링크 : ${location}` : '',
    ].filter(Boolean).join('\n');
  };
  const trackLabel = (id: string) => { const track = tracks.find((item) => item.id === id); return track ? `${track.name} · ${track.cohort}` : '알 수 없는 트랙'; };
  const formatDateTime = (value: string | null) => value ? new Date(value).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '일시 미정';

  const signOut = async () => { await supabase.auth.signOut(); window.location.href = '/login'; };

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">R</span><div><strong>Reminder</strong><small>OPERATIONS HUB</small></div></div>
        <div className="workspace-label">WORKSPACE</div>
        {selectedTrackInfo && <div className="sidebar-track"><span>선택된 트랙</span><strong>{selectedTrackInfo.name}</strong><small>{selectedTrackInfo.cohort}</small></div>}
        {selectedTrackInfo && <nav className="nav-list" aria-label="주 메뉴">
          {menus.filter((item) => item.key !== 'tracks').map((item) => <button key={item.key} className={`nav-item ${active === item.key ? 'active' : ''}`} onClick={() => { setActive(item.key); setError(''); setNotice(''); }}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}
        </nav>}
        <button className="nav-item track-switch" onClick={returnToTracks}><span className="nav-icon">↩</span>{selectedTrackInfo ? '트랙 변경' : '트랙 목록'}</button>
        <div className="sidebar-bottom"><button className={`nav-item ${active === 'settings' ? 'active' : ''}`} onClick={() => { window.location.href = '/settings/slack'; }}><span className="nav-icon">⚙</span>설정</button><div className="profile"><div className="avatar">운</div><div className="profile-text"><strong>운영 담당자</strong><small>{userEmail || '내 계정'}</small></div><button className="logout-button" onClick={signOut}>로그아웃</button></div></div>
      </aside>

      <section className="main-area">
        <header className="topbar"><div className="breadcrumb">Reminder <span>/</span> {selectedTrackInfo ? `${selectedTrackInfo.name} ${selectedTrackInfo.cohort} / ${pageTitles[active]}` : pageTitles[active]}</div><div className="top-actions"><span className="connection-dot" /> Supabase 연결됨</div></header>
        <div className="content">
          <div className="page-heading"><div><p className="eyebrow">{selectedTrackInfo ? 'TRACK OPERATIONS' : 'OPERATIONS HUB'}</p><h1>{selectedTrackInfo ? `${selectedTrackInfo.name} ${selectedTrackInfo.cohort} · ${pageTitles[active]}` : '운영할 트랙을 선택해 주세요'}</h1><p className="subheading">{selectedTrackInfo ? '선택한 트랙의 운영 정보만 관리합니다.' : '트랙을 선택하면 해당 트랙의 대시보드와 운영 메뉴가 열립니다.'}</p></div>{active === 'tracks' && <div className="heading-actions"><button className="primary-button" onClick={() => { setEditingTrackId(null); setTrackName(''); setCohort(''); setTrackStartDate(''); setTrackEndDate(''); setTrackWorkspaceId(''); setTrackAnnouncementChannel(''); setTrackOperationsChannel(''); setShowTrackForm(true); }}>＋ 트랙 등록</button></div>}</div>

          {error && <div className="feedback error-feedback">{error}</div>}
          {notice && <div className="feedback success-feedback">{notice}</div>}
          {loading ? <section className="panel loading-panel">데이터를 불러오는 중이야...</section> : role === 'pending' || role === null ? <section className="panel section-empty"><div className="empty-state"><div className="empty-icon">⌁</div><strong>운영자 승인 대기 중</strong><p>계정에 운영 권한이 아직 적용되지 않았어. 관리자에게 승인을 요청해 주세요.</p></div></section> : <>
            {active === 'dashboard' && <>
              <div className="stat-grid">
                <div className="stat-card"><span>오늘의 일정</span><strong>{todaySchedules.length}</strong><small>오늘 예정된 일정</small></div>
                <div className="stat-card"><span>예정된 리마인더</span><strong>{reminders.filter((item) => item.status === 'pending' && new Date(item.scheduled_for).getTime() >= Date.now()).length}</strong><small>발송 설정 대기 중</small></div>
                <div className="stat-card"><span>활성 교육생</span><strong>{activeStudents.length}</strong><small>등록된 활성 교육생</small></div>
                <div className="stat-card"><span>등록된 일정</span><strong>{schedules.length}</strong><small>선택한 트랙의 전체 일정</small></div>
              </div>
              <div className="dashboard-grid">
                <section className="panel"><div className="panel-heading"><div><h2>오늘의 일정</h2><p>오늘 진행되는 주요 운영 일정</p></div><button className="text-button" onClick={() => setActive('schedules')}>전체 보기 →</button></div>{todaySchedules.length ? <div className="simple-list">{todaySchedules.map((item) => <div className="simple-list-row" key={item.id}><strong>{item.title}</strong><span>{formatDateTime(item.starts_at)}</span><small>{trackLabel(item.track_id)}</small></div>)}</div> : <div className="empty-state"><div className="empty-icon">▤</div><strong>오늘 등록된 일정이 없습니다</strong><p>OT, 특강, 팀 편성, 프로젝트 마일스톤 등을 등록해 보세요.</p><button className="outline-button" onClick={() => setActive('schedules')}>일정 관리로 이동</button></div>}</section>
                <section className="panel"><div className="panel-heading"><div><h2>제출 현황</h2><p>마감이 예정된 제출 항목</p></div><button className="text-button" onClick={() => setActive('forms')}>전체 보기 →</button></div>{formTrackings.length ? <div className="simple-list">{formTrackings.slice(0, 4).map((form) => { const schedule = schedules.find((item) => item.id === form.schedule_id); const submitted = new Set(formSubmissions.filter((row) => row.form_tracking_id === form.id && row.match_status === 'matched' && row.student_id).map((row) => row.student_id)); const total = students.filter((student) => student.track_id === schedule?.track_id && student.is_active).length; return <div className="simple-list-row" key={form.id}><strong>{form.form_title || 'Google Form'}</strong><span>{submitted.size}/{total}명 제출</span><small>미제출 {Math.max(total - submitted.size, 0)}명</small></div>; })}</div> : <div className="empty-state compact"><div className="empty-icon">☷</div><strong>추적 중인 제출 항목이 없습니다</strong><p>Google Form이나 과제를 연결하면 제출 현황을 확인할 수 있어요.</p><button className="outline-button" onClick={() => setActive('forms')}>제출 항목 연결하기</button></div>}</section>
              </div>
              <section className="panel upcoming-panel"><div className="panel-heading"><div><h2>다가오는 일정</h2><p>현재 트랙의 다음 운영 일정</p></div><button className="text-button" onClick={() => setActive('schedules')}>일정 관리 →</button></div>{upcomingSchedules.length ? <div className="simple-list">{upcomingSchedules.map((item) => <div className="simple-list-row" key={item.id}><strong>{item.title}</strong><span>{formatDateTime(item.starts_at)}</span><small>{categoryLabel(item.category)}</small></div>)}</div> : <div className="table-empty">예정된 일정이 없습니다.</div>}</section>
            </>}


            {active === 'announcements' && <div className={`announcement-page ${recurringAnnouncements.length === 0 ? 'announcement-page-empty' : ''}`}>
              <header className="announcement-hero">
                <div className="announcement-hero-icon">↗</div>
                <div className="announcement-hero-copy"><span className="announcement-eyebrow">AUTOMATION</span><h2>자동 공지 관리</h2><p>{selectedTrackInfo?.name} {selectedTrackInfo?.cohort} 공지방에 반복 메시지를 등록하고, 정해진 시간에 자동 발송할 수 있어요.</p></div>
                <div className="announcement-hero-count"><strong>{recurringAnnouncements.length}</strong><span>등록된 공지</span></div>
              </header>
              <div className="announcement-tip"><div className="announcement-tip-icon">✦</div><div><strong>반복되는 안내는 자동 공지로 간편하게</strong><p>입실·퇴실 안내, 코드카타, 정기 공지처럼 매번 보내는 메시지를 미리 등록해 보세요.</p></div></div>
              {(!selectedTrackInfo?.slack_workspace_id || !selectedTrackInfo.announcement_channel_id) && <div className="feedback error-feedback announcement-feedback">이 트랙은 Slack 워크스페이스 또는 공지 채널이 연결되지 않았어요. 트랙 목록에서 먼저 연결해 주세요.</div>}
              <section className="announcement-create panel">
                <div className="announcement-section-heading"><div><span className="announcement-step">NEW ANNOUNCEMENT</span><h3>새 공지 등록</h3><p>발송할 내용과 반복 일정을 설정해 주세요.</p></div></div>
                <form className="data-form announcement-form" onSubmit={createRecurringAnnouncement}>
                  <label>공지 이름<input value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.target.value)} placeholder="예: 오전 입실 안내" required /></label>
                  <label>공지 메시지<textarea value={announcementMessage} onChange={(event) => setAnnouncementMessage(event.target.value)} rows={4} placeholder={'안녕하세요! 오늘도 좋은 하루 보내세요.\n오전 9시까지 입실 체크 부탁드립니다.'} required /></label>
                  <div className="announcement-form-grid">
                    <label>반복 주기<select value={announcementRepeat} onChange={(event) => setAnnouncementRepeat(event.target.value as typeof announcementRepeat)}><option value="weekdays">평일마다</option><option value="daily">매일</option><option value="weekly">매주 선택 요일</option><option value="custom">선택 요일 반복</option></select></label>
                    <label>발송 시간<input type="time" value={announcementTime} onChange={(event) => setAnnouncementTime(event.target.value)} required /></label>
                  </div>
                  {(announcementRepeat === 'weekly' || announcementRepeat === 'custom') && <div className="announcement-days"><span>발송 요일</span><div className="announcement-day-options">{[{v:1,l:'월'},{v:2,l:'화'},{v:3,l:'수'},{v:4,l:'목'},{v:5,l:'금'},{v:6,l:'토'},{v:7,l:'일'}].map((day) => <label key={day.v} className={announcementWeekdays.includes(day.v) ? 'selected' : ''}><input type="checkbox" checked={announcementWeekdays.includes(day.v)} onChange={(event) => setAnnouncementWeekdays((current) => event.target.checked ? [...current,day.v].sort() : current.filter((value) => value !== day.v))} />{day.l}</label>)}</div></div>}
                  <label>공지 시작 날짜<input type="date" value={announcementStartDate} onChange={(event) => setAnnouncementStartDate(event.target.value)} required /></label>
                  <label>Slack 발송 채널 ID <span className="field-hint">비워두면 트랙 기본 공지 채널로 발송돼요.</span><input value={announcementChannelId} onChange={(event) => setAnnouncementChannelId(event.target.value.trim())} placeholder={selectedTrackInfo?.announcement_channel_id || '예: C0123456789'} /></label><div className="announcement-form-footer"><p>선택한 날짜부터 발송해요. 시간은 한국 시간(KST) 기준이에요.</p><div style={{display:'flex',gap:8}}>{editingAnnouncementId && <button className="outline-button" type="button" onClick={resetAnnouncementForm}>수정 취소</button>}<button className="primary-button announcement-submit" type="submit" disabled={saving || !selectedTrackInfo?.slack_workspace_id || (!announcementChannelId.trim() && !selectedTrackInfo.announcement_channel_id)}>{saving ? '저장 중...' : editingAnnouncementId ? '공지 수정' : '자동 공지 등록'}</button></div></div>
                </form>
              </section>
              <section className="announcement-list-section">
                <div className="announcement-list-heading"><div><h3>등록된 자동 공지</h3><p>공지별 발송 시간과 반복 주기를 확인하고 관리할 수 있어요.</p></div><span>{recurringAnnouncements.filter((item) => item.is_active).length}개 활성</span></div>
                {recurringAnnouncements.length ? <div className="announcement-card-list">{recurringAnnouncements.map((item, index) => {
                  const repeatLabel = item.repeat_type === 'daily' ? '매일' : item.repeat_type === 'weekdays' ? '평일' : item.weekdays.map((day) => ['','월','화','수','목','금','토','일'][day]).join(' · ');
                  return <article className="announcement-item-card" key={item.id}>
                    <div className={'announcement-item-icon announcement-item-icon-' + (index % 3)}>{index % 3 === 0 ? '↗' : index % 3 === 1 ? '⌘' : '◷'}</div>
                    <div className="announcement-item-main"><div className="announcement-item-title-row"><h4>{item.title}</h4><span className={item.is_active ? 'announcement-status active' : 'announcement-status'}>{item.is_active ? '활성' : '일시 중지'}</span></div><p className="announcement-message-preview">{item.message_template}</p><div className="announcement-meta"><span>▦ {repeatLabel}</span><span>◷ {item.send_time.slice(0,5)}</span><span>시작 {item.starts_on}</span><span>채널 {item.channel_id || selectedTrackInfo?.announcement_channel_id || '미설정'}</span><span>◉ {selectedTrackInfo?.name} {selectedTrackInfo?.cohort}</span></div></div>
                    <div className="announcement-item-actions"><button type="button" className="outline-button" onClick={() => editRecurringAnnouncement(item)}>수정</button><button type="button" className="outline-button" onClick={() => void toggleRecurringAnnouncement(item)}>{item.is_active ? '일시 중지' : '다시 시작'}</button><button type="button" className="announcement-delete" onClick={() => void deleteRecurringAnnouncement(item)}>삭제</button></div>
                  </article>;
                })}</div> : <div className="announcement-empty panel"><div className="announcement-empty-icon">◷</div><strong>아직 등록된 자동 공지가 없어요</strong><p>반복해서 보내는 안내를 등록하면 이곳에서 한눈에 관리할 수 있어요.</p></div>}
              </section>
            </div>}

            {active === 'history' && <section className="panel tracks-panel"><div className="panel-heading"><div><h2>메시지 발송 내역</h2><p>Slack 발송 결과와 실패 사유를 확인할 수 있어요.</p></div><span className="count-label">최근 {sendLogs.length}건</span></div>{sendLogs.length ? <div className="student-table-wrap"><table className="student-table history-table"><thead><tr><th>발송 시각</th><th>일정</th><th>유형</th><th>대상</th><th>상태</th><th>오류 내용</th></tr></thead><tbody>{sendLogs.map((log) => { const reminder = reminders.find((item) => item.id === log.reminder_id); const schedule = reminder ? schedules.find((item) => item.id === reminder.schedule_id) : null; return <tr key={log.id}><td>{formatDateTime(log.sent_at)}</td><td><strong>{schedule?.title || '—'}</strong></td><td>{({channel:'채널 공지',dm:'개별 DM',operations:'운영 채널'})[log.message_type]}</td><td>{studentLabel(log.student_id)}</td><td><span className={log.status === 'sent' ? 'status-active' : log.status === 'failed' ? 'status-inactive' : 'muted-label'}>{({sent:'성공',failed:'실패',skipped:'건너뜀'})[log.status]}</span></td><td>{log.error_message || '—'}</td></tr>; })}</tbody></table></div> : <div className="empty-state"><div className="empty-icon">↗</div><strong>아직 발송 내역이 없습니다</strong><p>Slack 발송 기능을 연결하면 성공·실패 내역이 이곳에 쌓여요.</p></div>}</section>}


            {active === 'schedules' && <section className="panel tracks-panel"><div className="panel-heading"><div><h2>일정 관리</h2><p>선택한 트랙의 주요 운영 일정을 등록하고 관리해요.</p></div><button className="primary-button" onClick={() => { setEditingScheduleId(null); setScheduleTitle(''); setScheduleDescription(''); setScheduleCategory('lecture'); setScheduleStart(''); setScheduleDeadline(''); setScheduleLocation(''); setScheduleTrack(selectedTrack); setShowScheduleForm(true); }} disabled={!selectedTrack}>＋ 일정 등록</button></div>{schedules.length ? <div className="student-table-wrap"><table className="student-table schedule-table"><thead><tr><th>번호</th><th>일정</th><th>트랙</th><th>구분</th><th>시작</th><th>마감</th><th>장소</th><th></th></tr></thead><tbody>{schedules.map((item, index) => {
                  const linkedReminders = reminders.filter((reminder) => reminder.schedule_id === item.id);
                  return <tr key={item.id}><td><span className="schedule-number">{index + 1}</span></td><td><strong>{item.title}</strong>{item.description && <div className="schedule-description">{item.description}</div>}<div className="schedule-reminder-inline"><div className="schedule-reminder-list">{linkedReminders.length ? linkedReminders.map((reminder) => <div className="schedule-reminder-item" key={reminder.id}><span className={`reminder-status-dot ${reminder.status}`}></span><span className="schedule-reminder-timing">{reminder.auto_generated ? 'Slack 리마인드' : `${reminder.offset_minutes}분 전`}</span><span className="schedule-reminder-date">{formatDateTime(reminder.scheduled_for)}</span><span className={`schedule-reminder-status ${reminder.status}`}>{({pending:'발송 대기',processing:'처리 중',sent:'발송 완료',failed:'실패',cancelled:'취소'})[reminder.status]}</span>{reminder.status === 'pending' && <button type="button" className="reminder-cancel-inline" onClick={() => void cancelReminder(reminder)}>취소</button>}</div>) : <span className="schedule-no-reminder">등록된 리마인더가 없어요.</span>}</div><button type="button" className="reminder-inline-add" onClick={() => { setReminderSchedule(item.id); setReminderAt(''); setShowReminderForm(true); }}>＋ 리마인더 추가</button></div></td><td>{trackLabel(item.track_id)}</td><td>{categoryLabel(item.category)}</td><td>{formatDateTime(item.starts_at)}</td><td>{formatDateTime(item.deadline_at)}</td><td>{item.location || '—'}</td><td><div className="schedule-row-actions"><button type="button" className="schedule-action-button schedule-edit-button" onClick={() => openScheduleEditor(item)} aria-label={`${item.title} 수정`}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.8 2.2a1.4 1.4 0 0 1 2 2L6 12l-3 .8.8-3 8-7.6Z" /><path d="m10.8 3.2 2 2" /></svg><span>수정</span></button><button type="button" className="schedule-action-button schedule-delete-button" onClick={() => void deleteSchedule(item)} aria-label={`${item.title} 삭제`}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3h4v1.5m-5.5 0 .6 8h5.8l.6-8M6.5 7v3.5M9.5 7v3.5" /></svg><span>삭제</span></button></div></td></tr>;
                })}</tbody></table></div> : <div className="empty-state"><div className="empty-icon">▤</div><strong>등록된 일정이 없습니다</strong><p>OT, 특강, 팀 편성, 프로젝트 마일스톤 등을 등록해 보세요.</p>{!tracks.length ? <p>일정을 등록하려면 먼저 트랙을 만들어야 해요.</p> : <button className="primary-button" onClick={() => { setEditingScheduleId(null); setScheduleTitle(''); setScheduleDescription(''); setScheduleCategory('lecture'); setScheduleStart(''); setScheduleDeadline(''); setScheduleLocation(''); setScheduleTrack(selectedTrack); setShowScheduleForm(true); }}>첫 일정 등록하기</button>}</div>}</section>}

            {active === 'tracks' && <section className="track-card-grid">
              {tracks.length ? tracks.map((track) => <article className="track-card" key={track.id}>
                <div className="track-card-top"><span className="track-card-mark">R</span><span className={track.is_active ? 'track-state active' : 'track-state'}>{track.is_active ? '운영 중' : '종료'}</span></div>
                <h2>{track.name}</h2><p>{track.cohort}</p>
                <div className="track-card-meta"><span>트랙별 운영 공간</span><span>{track.start_date || '시작일 미정'}{track.end_date ? ` — ${track.end_date}` : ''}</span></div>
                <div className="track-card-actions"><button className="primary-button" onClick={() => chooseTrack(track.id)}>트랙 열기 →</button><button className="outline-button" onClick={() => { setEditingTrackId(track.id); setTrackName(track.name); setCohort(track.cohort); setTrackStartDate(track.start_date || ''); setTrackEndDate(track.end_date || ''); setTrackWorkspaceId(track.slack_workspace_id || ''); setTrackAnnouncementChannel(track.announcement_channel_id || ''); setTrackOperationsChannel(track.operations_channel_id || ''); setShowTrackForm(true); }}>수정</button><button className="outline-button danger-text" onClick={() => void deleteTrack(track)}>삭제</button></div>
              </article>) : <div className="panel empty-state"><div className="empty-icon">♙</div><strong>등록된 트랙이 없습니다</strong><p>첫 트랙을 등록하면 이곳에서 운영을 시작할 수 있어요.</p></div>}
            </section>}

            {active === 'students' && <section className="panel tracks-panel">
              <div className="panel-heading"><div><h2>수강생 관리</h2><p>{selectedTrackInfo?.name} {selectedTrackInfo?.cohort} 소속 수강생만 표시합니다.</p></div><div className="track-summary-actions"><span className="count-label">{filteredStudents.length}명</span><button className="primary-button" onClick={() => { setStudentAnnouncementChannel(selectedTrackInfo?.announcement_channel_id || ''); setStudentNames(''); setMappingResult(null); setShowStudentForm(true); }}>＋ 수강생 등록</button></div></div>
              <div className="track-toolbar"><div className="track-search"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="수강생 검색" /></div><label className="outline-button" style={{cursor:"pointer"}}>{teamUploadBusy ? "엑셀 반영 중..." : "팀 정보 엑셀 업로드"}<input type="file" accept=".xlsx,.xls" disabled={teamUploadBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadTeamExcel(file); event.currentTarget.value=""; }} style={{display:"none"}} /></label></div><p className="form-help">엑셀 첫 번째 시트의 첫 행에 '이름', '팀명' 열을 넣어 주세요. 동명이인이 있으면 '이메일' 열도 추가해 주세요. 기존 수강생의 팀 정보만 갱신하며, 수강생 명단은 추가·삭제하지 않습니다.</p>
              {filteredStudents.length ? <div className="student-table-wrap"><table className="student-table"><thead><tr><th>이름</th><th>팀</th><th>Slack ID</th><th>활성</th><th></th></tr></thead><tbody>{filteredStudents.map((student) => <tr key={student.id}><td><strong>{student.name}</strong></td><td>{student.team_name || '미배정'}</td><td><code>{student.slack_user_id || '—'}</code></td><td><button className={student.is_active ? 'toggle-pill on' : 'toggle-pill'} onClick={() => void toggleStudent(student)}>{student.is_active ? 'ON' : 'OFF'}</button></td><td><button className="outline-button danger-text" onClick={() => void deleteStudent(student)}>삭제</button></td></tr>)}</tbody></table></div> : <div className="empty-state"><div className="empty-icon">♙</div><strong>등록된 수강생이 없습니다</strong><p>이 트랙의 수강생을 한 번에 등록해 보세요.</p><button className="primary-button" onClick={() => { setStudentAnnouncementChannel(selectedTrackInfo?.announcement_channel_id || ''); setShowStudentForm(true); }}>첫 수강생 등록하기</button></div>}
            </section>}

            {active === 'forms' && <section className="panel tracks-panel">
              <div className="panel-heading">
                <div><h2>Google Form 제출 추적</h2><p>연결된 폼별 제출자와 미제출자를 확인하고 응답 시트를 바로 열 수 있어요.</p></div>
                <button className="primary-button" onClick={openNewFormSetup} disabled={!googleConnectedEmail}>＋ Google Form 연결</button>
              </div>
              {formTrackings.length ? <div className="form-tracking-list">
                {formTrackings.map((form) => {
                  const rows = formSubmissions.filter((item) => item.form_tracking_id === form.id);
                  const matchedIds = new Set(rows.filter((item) => item.match_status === 'matched' && item.student_id).map((item) => item.student_id));
                  const submittedStudents = activeStudents.filter((student) => matchedIds.has(student.id));
                  const missingStudents = activeStudents.filter((student) => !matchedIds.has(student.id));
                  const ambiguousCount = rows.filter((item) => item.match_status === 'ambiguous').length;
                  const unmatchedCount = rows.filter((item) => item.match_status === 'unmatched').length;
                  const teamCount = form.team_count || 0;
                  const submittedTeamSet = new Set<number>();
                  let unknownTeamResponseCount = 0;
                  if (form.submission_mode === 'team' && form.team_question_id) {
                    rows.forEach((row) => {
                      const teamNumber = responseTeamNumber(row, form.team_question_id);
                      if (teamNumber && teamNumber <= teamCount) submittedTeamSet.add(teamNumber);
                      else unknownTeamResponseCount++;
                    });
                  }
                  const submittedTeams = Array.from({ length: teamCount }, (_, index) => index + 1).filter((team) => submittedTeamSet.has(team));
                  const missingTeams = Array.from({ length: teamCount }, (_, index) => index + 1).filter((team) => !submittedTeamSet.has(team));
                  const linkedSchedule = schedules.find((item) => item.id === form.schedule_id);
                  return <article className="form-tracking-card" key={form.id}>
                    <div className="form-tracking-card-heading">
                      <div className="form-tracking-card-title">
                        <span className="form-card-eyebrow">연결된 GOOGLE FORM</span>
                        <h3>{form.form_title || 'Google Form'}</h3>
                        <p>{linkedSchedule?.title || '연결 일정 없음'} <span>·</span> 마감 {formatDateTime(linkedSchedule?.deadline_at || null)}</p>
                      </div>
                      <div className="form-tracking-card-actions">
                        <a className="outline-button" href={form.form_url} target="_blank" rel="noreferrer">폼 열기 ↗</a>
                        {form.response_sheet_id
                          ? <a className="outline-button" href={'https://docs.google.com/spreadsheets/d/' + form.response_sheet_id} target="_blank" rel="noreferrer">응답 시트 열기 ↗</a>
                          : <span className="form-sheet-unlinked">응답 시트 미연결</span>}
                        <button className="outline-button" onClick={() => void syncGoogleForm(form)} disabled={syncingFormId === form.id}>{syncingFormId === form.id ? '동기화 중...' : '↻ 지금 동기화'}</button>
                        <button className="outline-button" onClick={() => openFormEditor(form)}>수정</button>
                        <button className="outline-button danger-button" onClick={() => void deleteFormTracking(form)} disabled={saving}>삭제</button>
                      </div>
                    </div>
                    {form.submission_mode === 'team' ? <>
                      <div className="form-tracking-meta">
                        <span>전체 조 <strong>{teamCount}개</strong></span>
                        <span>제출 완료 <strong className="form-count-submitted">{submittedTeams.length}개 조</strong></span>
                        <span>미제출 <strong className="form-count-missing">{missingTeams.length}개 조</strong></span>
                        <span>제출률 <strong>{teamCount ? Math.round(submittedTeams.length / teamCount * 100) : 0}%</strong></span>
                        <small>최근 동기화 {form.last_synced_at ? formatDateTime(form.last_synced_at) : '기록 없음'}</small>
                      </div>
                      <div className="form-roster-columns">
                        <div className="form-roster-box">
                          <div className="form-roster-box-heading"><strong>제출 완료 조</strong><span>{submittedTeams.length}개 조</span></div>
                          {submittedTeams.length
                            ? <div className="form-roster-name-list">{submittedTeams.map((team) => <span key={team}>{team}조</span>)}</div>
                            : <p className="form-roster-empty-text">아직 제출한 조가 없습니다.</p>}
                        </div>
                        <div className="form-roster-box">
                          <div className="form-roster-box-heading"><strong>미제출 조</strong><span>{missingTeams.length}개 조</span></div>
                          {missingTeams.length
                            ? <div className="form-roster-name-list">{missingTeams.map((team) => <span key={team}>{team}조</span>)}</div>
                            : <p className="form-roster-empty-text">모든 조가 제출을 완료했습니다.</p>}
                        </div>
                      </div>
                      <p className="form-help">조별 제출 현황만 집계합니다. 미제출 조에 속한 수강생 개인에게 자동 DM을 보내지 않습니다.</p>
                      {unknownTeamResponseCount > 0 && <p className="form-match-warning">조를 확인할 수 없는 응답 {unknownTeamResponseCount}건이 있어요. Google Form의 조/팀 질문 답변을 확인해 주세요.</p>}
                    </> : <>
                      <div className="form-tracking-meta">
                        <span>전체 <strong>{activeStudents.length}명</strong></span>
                        <span>제출 완료 <strong className="form-count-submitted">{submittedStudents.length}명</strong></span>
                        <span>미제출 <strong className="form-count-missing">{missingStudents.length}명</strong></span>
                        <span>제출률 <strong>{activeStudents.length ? Math.round(submittedStudents.length / activeStudents.length * 100) : 0}%</strong></span>
                        <small>최근 동기화 {form.last_synced_at ? formatDateTime(form.last_synced_at) : '기록 없음'}</small>
                      </div>
                      <div className="form-roster-columns">
                        <div className="form-roster-box">
                          <div className="form-roster-box-heading"><strong>제출자</strong><span>{submittedStudents.length}명</span></div>
                          {submittedStudents.length
                            ? <div className="form-roster-name-list">{submittedStudents.map((student) => <span key={student.id}>{student.name}</span>)}</div>
                            : <p className="form-roster-empty-text">아직 제출한 수강생이 없습니다.</p>}
                        </div>
                        <div className="form-roster-box">
                          <div className="form-roster-box-heading"><strong>미제출자</strong><span>{missingStudents.length}명</span></div>
                          {missingStudents.length
                            ? <div className="form-roster-name-list">{missingStudents.map((student) => <span key={student.id}>{student.name}</span>)}</div>
                            : <p className="form-roster-empty-text">미제출자가 없습니다.</p>}
                      </div>
                    </div>
                    {(ambiguousCount > 0 || unmatchedCount > 0) && <p className="form-match-warning">응답 매칭 확인 필요: 중복 {ambiguousCount}건 · 미매칭 {unmatchedCount}건</p>}
                    </>}
                  </article>;
                })}
              </div> : <div className="empty-state"><div className="empty-icon">☷</div><strong>연결된 Google Form이 없습니다</strong><p>제출/설문 일정에 Google Form을 연결하면 폼별 제출자와 미제출자를 확인할 수 있어요.</p><button className="primary-button" onClick={openNewFormSetup} disabled={!googleConnectedEmail}>첫 Google Form 연결하기</button></div>}
              <div className="notice-box google-account-box"><strong>{googleConnectedEmail ? 'Google 계정 연결됨' : 'Google 계정 미연결'}</strong><p>{googleConnectedEmail ? `연결된 계정: ${googleConnectedEmail} · 폼 편집 권한이 있는 Google 계정이어야 응답을 읽을 수 있어요.` : '먼저 Google 계정을 연결해 주세요.'}</p><p>응답자용 링크를 자동으로 실제 양식과 연결하려면 Google Cloud에서 <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer">Google Drive API 사용 설정 ↗</a> 후 아래 버튼으로 Google 계정 권한을 갱신해 주세요.</p><div className="track-summary-actions"><button type="button" className={googleConnectedEmail ? 'outline-button' : 'primary-button'} onClick={() => void connectGoogleAccount()} disabled={googleConnectBusy}>{googleConnectBusy ? '연결 준비 중...' : googleConnectedEmail ? 'Google 계정 권한 갱신' : 'Google 계정 연결'}</button>{googleConnectedEmail && <button type="button" className="outline-button danger-text" onClick={() => void disconnectGoogleAccount()} disabled={googleConnectBusy}>연결 해제</button>}</div></div>
              {showFormSetup && <div className="form-setup-panel form-setup-redesign">
                <div className="form-setup-header">
                  <div>
                    <p className="eyebrow">GOOGLE FORMS · SETUP</p>
                    <h2>{editingFormId ? 'Google Form 설정 수정' : 'Google Form 연결하기'}</h2>
                    <p>기본 정보를 입력하고 제출 방식에 맞는 추적 옵션을 설정해 주세요.</p>
                  </div>
                  <button type="button" className="icon-button" onClick={() => setShowFormSetup(false)} aria-label="설정 닫기">×</button>
                </div>

                <div className="form-setup-steps" aria-label="설정 단계">
                  <div className="form-setup-step is-active"><span>01</span><div><strong>기본 정보</strong><small>일정과 Google Form 연결</small></div></div>
                  <div className="form-setup-step"><span>02</span><div><strong>제출 방식</strong><small>개인별 또는 팀별 설정</small></div></div>
                  <div className="form-setup-step"><span>03</span><div><strong>저장 및 동기화</strong><small>제출 현황 불러오기</small></div></div>
                </div>

                <form className="data-form form-setup-form" onSubmit={saveFormTracking}>
                  <section className="form-setup-section">
                    <div className="form-setup-section-heading">
                      <span className="form-section-number">01</span>
                      <div><h3>기본 정보</h3><p>어떤 일정의 제출 현황을 추적할지 선택해 주세요.</p></div>
                    </div>
                    <label className="form-field-label">연결할 제출 일정
                      <select value={formScheduleId} onChange={(event) => setFormScheduleId(event.target.value)} required>
                        <option value="">제출 일정을 선택해 주세요</option>
                        {schedules.filter((item) => item.category === 'survey' && !formTrackings.some((form) => form.schedule_id === item.id && form.id !== editingFormId)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                      </select>
                    </label>
                    <div className="form-url-field">
                      <label className="form-field-label" htmlFor="google-form-url">수강생용 Google Form 링크</label>
                      <div className="form-url-input-row">
                        <input id="google-form-url" value={formUrl} onChange={(event) => { setFormUrl(event.target.value); setFormQuestions([]); setFormQuestionsLoadedFor(''); setFormTeamQuestionId(''); }} placeholder="https://forms.gle/..." required />
                        <button type="button" className="primary-button form-load-questions-button" onClick={() => void loadFormQuestions()} disabled={formQuestionsLoading || !formUrl.trim() || !googleConnectedEmail}>
                          {formQuestionsLoading ? <><span className="form-mini-spinner" /> 질문 확인 중</> : '질문 불러오기'}
                        </button>
                      </div>
                      <div className={formQuestionsLoadedFor === formUrl.trim() ? 'form-question-status is-ready' : 'form-question-status'}>
                        <span className="form-status-dot" />
                        {formQuestionsLoadedFor === formUrl.trim()
                          ? `질문 ${formQuestions.length}개를 불러왔어요. 아래에서 제출 방식을 설정해 주세요.`
                          : googleConnectedEmail ? '링크를 입력한 뒤 질문 불러오기를 눌러 주세요.' : '먼저 Google 계정을 연결해야 질문을 불러올 수 있어요.'}
                      </div>
                    </div>
                  </section>

                  <section className="form-setup-section">
                    <div className="form-setup-section-heading">
                      <span className="form-section-number">02</span>
                      <div><h3>제출 방식 선택</h3><p>제출 완료 여부를 어떤 단위로 확인할지 선택해 주세요.</p></div>
                    </div>
                    <div className="form-submission-mode-grid">
                      <button type="button" className={formSubmissionMode === 'individual' ? 'form-submission-mode-card is-selected' : 'form-submission-mode-card'} onClick={() => { setFormSubmissionMode('individual'); if (formReminderTimings.length === 0) setFormReminderTimings([{ id: 'deadline-default', direction: 'at', amount: '0', unit: 'minutes' }]); }}>
                        <span className="form-mode-icon">개인</span>
                        <span className="form-mode-copy"><strong>개인별 제출</strong><small>수강생 한 명씩 제출 여부를 확인하고, 미제출자에게 DM을 보낼 수 있어요.</small></span>
                        <span className="form-mode-radio">{formSubmissionMode === 'individual' ? '✓' : ''}</span>
                      </button>
                      <button type="button" className={formSubmissionMode === 'team' ? 'form-submission-mode-card is-selected' : 'form-submission-mode-card'} onClick={() => setFormSubmissionMode('team')}>
                        <span className="form-mode-icon">팀별</span>
                        <span className="form-mode-copy"><strong>팀별 제출</strong><small>조별 제출 여부만 집계해요. 미제출 조에 속한 수강생에게 개인 DM은 보내지 않아요.</small></span>
                        <span className="form-mode-radio">{formSubmissionMode === 'team' ? '✓' : ''}</span>
                      </button>
                    </div>

                    {formSubmissionMode === 'team' ? <div className="form-mode-detail-card">
                      <div className="form-detail-heading"><strong>팀별 제출 기준</strong><span>TEAM TRACKING</span></div>
                      <div className="form-team-settings-grid">
                        <label className="form-field-label">전체 조 수
                          <input type="number" min="1" max="300" step="1" value={formTeamCount} onChange={(event) => setFormTeamCount(event.target.value)} placeholder="예: 6" required />
                        </label>
                        <label className="form-field-label">조/팀을 구분할 질문
                          <select value={formTeamQuestionId} onChange={(event) => setFormTeamQuestionId(event.target.value)} required>
                            <option value="">Google Form 질문 선택</option>
                            {formQuestions.map((question) => <option key={question.id} value={question.id}>{question.title} · {question.type}</option>)}
                          </select>
                        </label>
                      </div>
                      <div className="form-inline-tip"><strong>폼 질문 예시</strong><span>“소속된 조를 선택해 주세요.” → 1조, 2조, 3조 ...</span></div>
                      <p className="form-help">답변은 “1조”, “2조”, “3팀” 또는 숫자 “1”, “2”, “3” 형식으로 통일해 주세요. 해당 조에서 한 명이라도 제출하면 조 전체를 제출 완료로 처리합니다.</p>
                    </div> : <div className="form-mode-detail-card">
                      <div className="form-detail-heading"><strong>미제출자 Slack DM</strong><span className="form-detail-pill">개인별 전용</span></div>
                      <p className="form-detail-description">마감 시각을 기준으로 원하는 발송 시점을 추가해 주세요. 각 발송 시점마다 응답을 다시 확인하고, 아직 제출하지 않은 수강생에게만 DM을 보냅니다.</p>
                      <div className="form-reminder-timing-list">
                        {formReminderTimings.length ? formReminderTimings.map((timing, index) => (
                          <div className="form-reminder-timing-card" key={timing.id}>
                            <div className="form-reminder-timing-card-heading">
                              <span className="form-reminder-index">{String(index + 1).padStart(2, '0')}</span>
                              <strong>{timing.direction === 'at' ? '마감 시각에 발송' : `마감 ${timing.direction === 'before' ? '전' : '후'} 리마인드`}</strong>
                              <button type="button" className="form-timing-remove" onClick={() => setFormReminderTimings((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`${index + 1}번째 발송 시점 삭제`}>삭제</button>
                            </div>
                            <div className="form-reminder-timing-controls">
                              <label className="form-field-label">발송 시점
                                <select value={timing.direction} onChange={(event) => setFormReminderTimings((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, direction: event.target.value as FormReminderTiming['direction'], amount: event.target.value === 'at' ? '0' : (item.amount === '0' ? '1' : item.amount) } : item))}>
                                  <option value="before">마감 전</option>
                                  <option value="at">마감 시각</option>
                                  <option value="after">마감 후</option>
                                </select>
                              </label>
                              {timing.direction !== 'at' && <>
                                <label className="form-field-label">간격
                                  <input type="number" min="1" max={timing.unit === 'days' ? 365 : timing.unit === 'hours' ? 8760 : 525600} step="1" value={timing.amount} onChange={(event) => setFormReminderTimings((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, amount: event.target.value } : item))} placeholder="숫자 입력" />
                                </label>
                                <label className="form-field-label">단위
                                  <select value={timing.unit} onChange={(event) => setFormReminderTimings((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, unit: event.target.value as FormReminderTiming['unit'] } : item))}>
                                    <option value="minutes">분</option>
                                    <option value="hours">시간</option>
                                    <option value="days">일</option>
                                  </select>
                                </label>
                              </>}
                            </div>
                          </div>
                        )) : <div className="form-reminder-empty"><strong>예약된 리마인드가 없어요.</strong><span>아래 버튼으로 발송 시점을 추가하면 미제출자 DM을 예약할 수 있어요.</span></div>}
                      </div>
                      <div className="form-reminder-add-row">
                        <button type="button" className="outline-button" onClick={() => setFormReminderTimings((current) => [...current, { id: 'timing-' + Date.now(), direction: 'before', amount: '1', unit: 'hours' }])}>+ 발송 시점 추가</button>
                        <span>{formReminderTimings.length}회 발송 설정</span>
                      </div>
                      <div className="form-reminder-example">
                        <strong>예시</strong>
                        <span>마감 1일 전 + 마감 1시간 전 + 마감 시각에 각각 발송하도록 설정할 수 있어요.</span>
                      </div>
                      <p className="form-help">이미 지난 발송 시점은 예약에서 자동 제외됩니다. 발송 시점을 모두 삭제하면 자동 DM은 발송하지 않습니다.</p>
                    </div>}
                    {formSubmissionMode === 'individual' && <div className="form-inline-tip form-matching-tip"><strong>수강생 매칭 기준</strong><span>폼에 이름 또는 이메일 질문을 추가해 주세요. Google 계정 이메일 자동 수집도 지원합니다.</span></div>}
                  </section>

                  <div className="form-setup-footer">
                    <div><strong>저장하면 자동으로 응답을 동기화해요.</strong><span>설정한 기준으로 제출 현황을 바로 확인할 수 있습니다.</span></div>
                    <button className="primary-button form-save-button" type="submit" disabled={saving || !googleConnectedEmail || formQuestionsLoadedFor !== formUrl.trim()}>
                      {saving ? '저장 및 동기화 중...' : (editingFormId ? '수정 내용 저장하기' : 'Google Form 연결하기')}
                    </button>
                  </div>
                </form>
              </div>}</section>}

            {active === 'settings' && <section className="panel section-empty"><div className="empty-state"><div className="empty-icon">{menus.find((m) => m.key === active)?.icon ?? '⚙'}</div><strong>{active === 'settings' ? '연동 및 계정 설정' : `${pageTitles[active]} 준비 중`}</strong><p>{active === 'settings' ? 'Slack, Google 계정과 운영자 권한을 설정할 수 있도록 준비하고 있습니다.' : '이 화면은 다음 단계에서 실제 데이터베이스와 연결할 예정입니다.'}</p></div></section>}
          </>}
        </div>
      </section>

      {showReminderForm && <div className="modal-backdrop" onClick={() => { setShowReminderForm(false); setReminderAt(''); }}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">SLACK REMINDER</p><h2>리마인드 공지 예약</h2></div><button className="icon-button" onClick={() => { setShowReminderForm(false); setReminderAt(''); }} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createReminder}><label>연결할 일정<select value={reminderSchedule} onChange={(event) => setReminderSchedule(event.target.value)} required>{schedules.map((item) => <option key={item.id} value={item.id}>{item.title} · {scheduleAnchorLabel(item.category)} 기준</option>)}</select></label><label>Slack 리마인드 발송 일시<input type="datetime-local" value={reminderAt} onChange={(event) => setReminderAt(event.target.value)} required /></label>{(() => { const selected = schedules.find((item) => item.id === reminderSchedule); const track = selected ? tracks.find((item) => item.id === selected.track_id) : null; const workspace = track?.slack_workspace_id ? workspaces.find((item) => item.id === track.slack_workspace_id) : null; const channelId = track?.announcement_channel_id || workspace?.announcement_channel_id; return <><div className="notice-box"><strong>Slack 채널 공지로 자동 발송</strong><p>{channelId ? `공지 채널 ID: ${channelId}` : '트랙 설정에서 Slack 공지 채널을 먼저 연결해 주세요.'}</p>{selected && <p>일정 기준: {scheduleAnchorLabel(selected.category)} · {scheduleAnchor(selected) ? formatDateTime(scheduleAnchor(selected)) : '일정 시각 미입력'}</p>}</div><label>자동 생성될 공지 미리보기<textarea value={selected ? buildReminderPreview(selected) : ''} rows={4} readOnly /></label></>; })()}<p className="form-help">특강/세션/발제·과정운영은 시작 일시를, 프로젝트/과제·설문은 마감 일시를 공지에 자동으로 넣어요. 직접 메시지를 작성할 필요 없이 선택한 발송 일시에 Slack 봇이 공지 채널로 전송해요.</p><button className="primary-button full" type="submit" disabled={saving}>{saving ? '예약 중...' : '리마인드 공지 예약'}</button></form></section></div>}
      {showScheduleForm && <div className="modal-backdrop" onClick={resetScheduleForm}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">{editingScheduleId ? 'EDIT SCHEDULE' : 'NEW SCHEDULE'}</p><h2>{editingScheduleId ? '일정 수정' : '일정 등록'}</h2></div><button className="icon-button" onClick={resetScheduleForm} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createSchedule}><label>대상 트랙<input value={selectedTrackInfo ? `${selectedTrackInfo.name} ${selectedTrackInfo.cohort}` : ''} readOnly /></label><label>일정명<input value={scheduleTitle} onChange={(event) => setScheduleTitle(event.target.value)} placeholder="예: 최종 프로젝트 발표" required /></label><label>일정 유형<select value={scheduleCategory} onChange={(event) => setScheduleCategory(event.target.value as ScheduleCategory)}><option value="lecture">특강/세션/발제</option><option value="operation">과정운영(발표회,수료식,밍글데이 등)</option><option value="project">프로젝트 / 과제</option><option value="survey">설문</option></select></label><label>시작 일시 {isStartBased(scheduleCategory) ? '*' : '(선택)'}<input type="datetime-local" value={scheduleStart} onChange={(event) => setScheduleStart(event.target.value)} required={isStartBased(scheduleCategory)} /></label><label>마감 일시 {!isStartBased(scheduleCategory) ? '*' : '(선택)'}<input type="datetime-local" value={scheduleDeadline} onChange={(event) => setScheduleDeadline(event.target.value)} required={!isStartBased(scheduleCategory)} /></label><label>장소 / 링크 (선택)<input value={scheduleLocation} onChange={(event) => setScheduleLocation(event.target.value)} placeholder="예: Zoom 또는 강의실" /></label><label>메모 (선택)<textarea value={scheduleDescription} onChange={(event) => setScheduleDescription(event.target.value)} rows={3} placeholder="일정 관련 안내 사항" /></label><p className="form-help">{editingScheduleId ? '일정의 시작/마감 일시를 바꿔도 이미 예약된 리마인드 발송 시각은 바뀌지 않아. 예약을 확인하고 필요하면 다시 설정해 줘.' : '일정 저장 후 각 일정에 리마인드 공지를 예약하면 지정한 시각에 Slack 봇이 자동으로 공지해요.'}</p><div className="modal-actions"><button type="button" className="outline-button" onClick={resetScheduleForm}>취소</button><button className="primary-button" type="submit" disabled={saving}>{saving ? '저장 중...' : editingScheduleId ? '수정 완료' : '일정 등록'}</button></div></form></section></div>}

      {showTrackForm && <div className="modal-backdrop" onClick={() => setShowTrackForm(false)}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">TRACK SETTINGS</p><h2>{editingTrackId ? '트랙 수정' : '새 트랙 추가'}</h2></div><button className="icon-button" onClick={() => setShowTrackForm(false)} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createTrack}><label>트랙명 *<input value={trackName} onChange={(event) => setTrackName(event.target.value)} placeholder="예: Unreal" required /></label><label>기수 *<input value={cohort} onChange={(event) => setCohort(event.target.value)} placeholder="예: 7" required /></label><div className="form-two-col"><label>시작일<input type="date" value={trackStartDate} onChange={(event) => setTrackStartDate(event.target.value)} /></label><label>종료일<input type="date" value={trackEndDate} min={trackStartDate || undefined} onChange={(event) => setTrackEndDate(event.target.value)} /></label></div><label>Slack 워크스페이스<select value={trackWorkspaceId} onChange={(event) => { setTrackWorkspaceId(event.target.value); const workspace = workspaces.find((item) => item.id === event.target.value); if (workspace) { setTrackAnnouncementChannel(workspace.announcement_channel_id || ''); setTrackOperationsChannel(workspace.operations_channel_id || ''); } }}><option value="">선택 안 함</option>{workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select><span className="form-help">{workspaces.length ? '연결할 워크스페이스를 선택해 주세요.' : '등록된 워크스페이스가 없습니다. 먼저 Slack 설정에서 워크스페이스를 추가해 주세요.'}</span></label><label>Slack 공지 채널 ID<input value={trackAnnouncementChannel} onChange={(event) => setTrackAnnouncementChannel(event.target.value)} placeholder="예: C012ABC34EF" /></label><label>운영진 채널 ID<input value={trackOperationsChannel} onChange={(event) => setTrackOperationsChannel(event.target.value)} placeholder="예: C012ABC34EF" /><span className="form-help">채널 우클릭 → 채널 세부 정보 보기 → 하단 ID 복사</span></label><div className="modal-actions"><button type="button" className="outline-button" onClick={() => { setShowTrackForm(false); setEditingTrackId(null); }}>취소</button><button className="primary-button" type="submit" disabled={saving}>{saving ? '저장 중...' : editingTrackId ? '수정 완료' : '추가'}</button></div></form></section></div>}

      {showStudentForm && <div className="modal-backdrop" onClick={() => { setShowStudentForm(false); setMappingResult(null); }}><section className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">ADD STUDENTS</p><h2>교육생 일괄 등록</h2></div><button className="icon-button" onClick={() => { setShowStudentForm(false); setMappingResult(null); }} aria-label="닫기">×</button></div><form className="data-form" onSubmit={createStudents}><label>등록할 트랙<input value={selectedTrackInfo ? `${selectedTrackInfo.name} ${selectedTrackInfo.cohort}` : ''} readOnly /></label><label>Slack 공지 채널 ID<input value={studentAnnouncementChannel} onChange={(event) => { setStudentAnnouncementChannel(event.target.value); setMappingResult(null); }} placeholder="예: C012ABC34EF" required /></label><label>교육생 이름<textarea value={studentNames} onChange={(event) => { setStudentNames(event.target.value); setMappingResult(null); }} placeholder={'김민수\n이서연\n박지훈'} rows={8} required /></label><p className="form-help">한 줄에 한 명씩 입력해 주세요. 자동 매핑은 입력한 이름과 Slack 채널 멤버의 표시 이름 또는 실제 이름이 일치하면 연결해요. 두 이름 중 하나만 일치해도 매핑되며, 이름 뒤에 붙은 기수 정보는 제외하고 비교해요. 워크스페이스에는 있지만 이 채널에 없는 사람과 워크스페이스에서도 찾지 못한 사람은 구분해서 표시해요.</p><button type="button" className="outline-button full" onClick={() => void runSlackMapping()} disabled={mappingBusy || saving}>{mappingBusy ? 'Slack 멤버 확인 중...' : '자동 매핑 시작'}</button>{mappingResult && <div className="mapping-result"><strong>{mappingResult.message}</strong><span>{(mappingResult.results || []).map((item: any) => { const label = item.status === 'matched' ? '매핑 성공' : item.status === 'ambiguous' ? '동일 이름의 Slack 멤버가 여러 명' : item.status === 'not_in_channel' ? '워크스페이스에는 있지만 이 채널에는 없음' : '워크스페이스에서 이름을 찾지 못함'; const detail = item.status === 'matched' ? (item.matched_by?.join(', ') || item.slack_display_name) : item.candidates?.map((candidate: any) => typeof candidate === 'string' ? candidate : candidate.display_name).join(', '); return `${item.name}: ${label}${detail ? ` (${detail})` : ''}`; }).join(' · ')}</span><span>{mappingResult.results?.every((item: any) => item.status === 'matched') ? '모든 수강생의 Slack 계정이 확인됐어. 이제 등록할 수 있어.' : '모든 수강생이 매핑 성공해야 등록할 수 있어. 채널 미참여자는 Slack 채널에 초대한 뒤 다시 매핑해 줘.'}</span></div>}<button className="primary-button full" type="submit" disabled={saving || mappingBusy || !mappingResult?.ok || !(mappingResult?.results?.length) || !mappingResult.results.every((item: any) => item.status === 'matched' && item.slack_user_id)}>{saving ? '등록 중...' : '교육생 등록'}</button></form></section></div>}
    </main>
  );
}