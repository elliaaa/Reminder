# 🔔 Reminder

<p align="center">
  <strong>교육 운영에 필요한 일정 관리와 제출 확인, 반복 안내를 한곳에서.</strong><br/>
  운영자가 매번 직접 확인하고 전달하던 일을 조금 더 간단하게 만들기 위한 교육 운영 관리 도구입니다.
</p>

<p align="center">
  <a href="https://reminder-khaki-two.vercel.app"><img src="https://img.shields.io/badge/서비스-바로%20가기-5366ce?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo"/></a>
  <a href="https://github.com/elliaaa/Reminder"><img src="https://img.shields.io/badge/GitHub-Repository-24292f?style=for-the-badge&logo=github&logoColor=white" alt="GitHub Repository"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-15-black?logo=next.js" alt="Next.js 15"/>
  <img src="https://img.shields.io/badge/React-19-149eca?logo=react" alt="React 19"/>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Supabase-3ECF8E?logo=supabase&logoColor=white" alt="Supabase"/>
  <img src="https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white" alt="Vercel"/>
</p>

<p align="center">
  <img src="docs/reminder-overview.svg" alt="Reminder 서비스 개요 일러스트" width="100%"/>
</p>

---

## 👀 Reminder는 어떤 서비스인가요?

교육 운영을 하다 보면 일정 안내, 과제 제출 확인, 미제출자 리마인드처럼 반복해서 챙겨야 하는 일이 많습니다.

Reminder는 이런 업무를 한곳에서 관리하고, **Slack과 Google Form을 연결해 반복적인 확인과 안내를 줄이기 위해 만든 서비스**입니다.

예를 들어 설문 제출 마감일이 다가오면 Google Form 응답을 확인해 아직 제출하지 않은 교육생에게만 Slack DM을 보내도록 예약할 수 있습니다. 특강이나 수료식처럼 정해진 일정은 원하는 시각에 공지 채널로 안내할 수 있습니다.

여러 도구에 흩어져 있던 운영 정보를 한곳에서 확인하고, 사람이 직접 반복하던 확인 작업을 줄이는 것이 목표입니다.

## ✨ 주요 기능

### 📊 1. 대시보드

선택한 트랙의 운영 현황을 한눈에 확인할 수 있습니다.

- 트랙에 등록된 일정과 교육생 정보 확인
- 일정별 리마인더 및 Google Form 추적 현황 확인
- 제출 현황과 발송 내역 확인
- 트랙을 기준으로 데이터를 구분해 관리

### 🗂️ 2. 트랙 관리

교육 과정과 기수를 기준으로 운영 정보를 나눠 관리합니다.

- 트랙명과 기수 등록 및 수정
- 과정 시작일과 종료일 설정
- Slack 워크스페이스 연결
- 공지 채널과 운영진 채널 지정
- 교육생이나 일정이 연결된 트랙은 바로 삭제되지 않도록 확인

여러 과정을 동시에 운영하더라도 트랙별 교육생, 일정, 공지 채널을 구분해서 관리할 수 있도록 구성했습니다.

### 🗓️ 3. 일정 관리

교육 운영 중 발생하는 일정을 유형별로 등록합니다.

| 일정 유형 | 관리 기준 |
|---|---|
| 특강 / 세션 / 발제 | 시작 일시 |
| 과정 운영 | 발표회, 수료식, 밍글데이 등 |
| 프로젝트 / 과제 | 마감 일시 |
| 설문 | Google Form과 연결해 제출 현황 추적 |

일정명, 시작 및 마감 일시, 장소나 링크, 메모를 입력할 수 있으며 등록한 일정은 트랙별로 확인할 수 있습니다.

### 💬 4. Slack 자동 공지 및 리마인더

일정에 맞춰 Slack 공지를 미리 예약하고 자동으로 발송합니다.

- 일정별 공지 발송 시각 예약
- 트랙에 설정한 Slack 공지 채널로 발송
- 일정 유형에 따라 시작 일시 또는 마감 일시를 공지 내용에 자동 반영
- 발송 전에 자동 생성될 공지 내용 미리보기
- 특강, 세션, 과정 운영 일정은 시작 시각 기준으로 안내
- 프로젝트, 과제, 설문은 마감 시각 기준으로 안내

매번 공지 문구를 새로 작성하지 않아도 일정 정보를 바탕으로 안내할 수 있도록 했습니다.

### 🔁 5. 반복 공지

매일 또는 정해진 요일에 반복해서 안내해야 하는 내용을 관리합니다.

- 매일 / 평일 / 매주 / 원하는 요일 반복 설정
- 공지 제목과 메시지 내용 작성
- 발송 시각과 시작일 설정
- 종료일 설정 및 활성화 여부 관리
- 지정한 Slack 채널로 반복 공지 발송

정기적인 출석 안내처럼 같은 내용을 반복해서 전달해야 하는 업무를 줄이는 기능입니다.

### 📝 6. Google Form 제출 현황 추적

Google 계정을 연결한 뒤 Google Form URL을 등록하면 폼의 질문을 불러오고 응답을 동기화합니다.

- Google 계정 OAuth 연결
- Google Form URL 등록 및 질문 목록 불러오기
- 연결할 일정 지정
- 응답자 이름 또는 이메일을 기준으로 교육생 매칭
- Google 계정 이메일 자동 수집 응답 지원
- 마지막 동기화 시각 확인
- 제출 응답과 매칭 상태 확인

**개인별 제출과 팀별 제출을 구분해서 관리합니다.**

<details>
<summary><strong>개인별 제출</strong> — 교육생 한 명씩 제출 여부를 확인하는 방식</summary>

- 교육생별 제출 여부 확인
- 미제출자에게만 Slack DM 발송 예약
- 마감 전, 마감 시각, 마감 후 등 원하는 발송 시점 설정
- 여러 개의 리마인드 시점 등록 가능
- 발송 시점마다 응답을 다시 확인해 이미 제출한 교육생은 발송 대상에서 제외
- 이미 지난 발송 시점은 예약에서 제외

</details>

<details>
<summary><strong>팀별 제출</strong> — 조별 제출 여부를 집계하는 방식</summary>

- 전체 팀 수 설정
- Google Form에서 팀을 구분할 질문 선택
- 팀별 제출 여부 집계
- 해당 팀에서 한 명이라도 제출하면 팀 전체를 제출 완료로 처리
- 팀별 제출 방식에서는 개인별 미제출 DM을 발송하지 않음

</details>

### 👥 7. 교육생 관리

트랙에 참여하는 교육생 정보를 등록하고 Slack 계정과 연결합니다.

- 교육생 이름 일괄 등록
- 이름을 기준으로 Slack 멤버 자동 매핑
- Slack 표시 이름 또는 실제 이름을 기준으로 매칭
- 동일한 이름의 계정이 여러 개일 경우 중복 매칭 상태 표시
- 워크스페이스에는 있지만 지정 채널에 없는 교육생 구분
- 매칭이 완료된 교육생의 Slack 계정으로 개별 DM 발송 가능

Slack 계정이 정확히 연결된 경우에만 등록할 수 있도록 해 잘못된 계정으로 안내가 발송되는 상황을 줄였습니다.

### 📬 8. 발송 내역

자동 공지와 리마인더가 실제로 어떻게 처리됐는지 확인할 수 있습니다.

- 발송 유형 확인: 채널 공지 / 개인 DM / 운영진 안내
- 발송 성공 / 실패 / 건너뜀 상태 확인
- 발송 시각과 대상 정보 확인
- 실패한 경우 오류 메시지 확인
- Slack 메시지 식별 정보 기록

예약을 설정하는 것에서 끝나지 않고, 실제 발송 결과까지 확인할 수 있도록 했습니다.

### 🔐 9. 계정 및 권한

운영 담당자별 접근 권한을 구분합니다.

- 관리자 및 매니저 권한
- 조회 전용 Viewer 권한
- 승인 대기 계정 처리
- Supabase 인증과 데이터베이스 RLS(Row Level Security)를 이용한 접근 제어

포트폴리오 확인용 계정은 조회 전용 권한으로 제공하는 것을 기준으로 구성했습니다.

---

## 🔄 실제 사용 흐름

운영자가 Reminder를 사용하는 흐름은 다음과 같습니다.

```mermaid
flowchart TD
    A[트랙 등록] --> B[교육생 등록 및 Slack 매핑]
    B --> C[일정 등록]
    C --> D[Slack 공지 예약]
    C --> E[Google Form 연결]
    E --> F[응답 동기화]
    F --> G{제출 방식}
    G -->|개인별| H[미제출 교육생 확인]
    G -->|팀별| I[팀별 제출 현황 집계]
    H --> J[미제출자 Slack DM 예약]
    D --> K[발송 내역 확인]
    I --> K
    J --> K
```

1. **트랙 등록** — 과정명과 기수, 운영 기간, Slack 채널을 설정합니다.
2. **교육생 등록** — 교육생 이름을 입력하고 Slack 멤버와 자동 매핑합니다.
3. **일정 등록** — 특강, 프로젝트, 설문 등 운영 일정을 추가합니다.
4. **공지 예약** — 일정에 맞춰 Slack 공지 시각을 지정합니다.
5. **Google Form 연결** — 설문 일정에 폼 URL을 연결하고 제출 방식을 설정합니다.
6. **제출 현황 확인** — 응답을 동기화해 개인별 또는 팀별 제출 여부를 확인합니다.
7. **미제출자 리마인드** — 개인별 제출 방식이라면 미제출자에게만 DM이 발송되도록 예약합니다.
8. **발송 결과 확인** — 발송 내역에서 성공, 실패, 건너뜀 상태를 확인합니다.

## 🧰 기술 스택

| 구분 | 사용 기술 |
|---|---|
| Frontend | Next.js 15, React 19, TypeScript |
| Backend / Database | Supabase |
| Authentication | Supabase Auth |
| Access Control | PostgreSQL RLS |
| External API | Slack API, Google Forms API |
| Server-side Tasks | Supabase Edge Functions, scheduled jobs |
| Deployment | Vercel |
| Source Control | GitHub |

## 🛠️ 구현하면서 신경 쓴 부분

- **트랙 단위 데이터 관리:** 여러 교육 과정의 교육생과 일정이 섞이지 않도록 트랙을 기준으로 데이터를 연결했습니다.
- **잘못된 DM 발송 방지:** Slack 계정 매핑 상태를 구분하고, 모든 교육생의 매핑이 확인된 경우에 등록할 수 있도록 했습니다.
- **제출 여부에 따른 발송 대상 분리:** 개인별 제출 방식에서는 발송 시점마다 응답을 다시 확인해 미제출자만 안내하도록 구성했습니다.
- **운영 방식에 따른 제출 기준:** 개인별 제출과 팀별 제출을 분리해 실제 프로젝트 운영 방식에 맞게 사용할 수 있도록 했습니다.
- **발송 결과 추적:** 성공 여부뿐 아니라 실패와 건너뜀 상태도 기록해 운영자가 결과를 확인할 수 있도록 했습니다.
- **권한별 접근 제어:** 화면에서의 권한 구분뿐 아니라 데이터베이스 RLS 정책으로 쓰기 권한을 제한하도록 구성했습니다.

## ⚠️ 확인 안내

현재 배포된 서비스는 포트폴리오 확인을 위한 데모 환경입니다. 실제 교육생 정보는 포함하지 않습니다.

Slack 및 Google 계정 연동 기능은 외부 서비스의 권한과 환경 설정이 필요합니다. 실제 워크스페이스와 Google 계정에 연결하지 않은 상태에서는 외부 발송이나 응답 동기화가 동작하지 않을 수 있습니다. README의 기능 설명은 구현된 기능 기준이며, 실제 운영 환경에서의 전체 연동 테스트가 완료되었다는 의미는 아닙니다.

## 🔗 프로젝트 링크

- **서비스:** https://reminder-khaki-two.vercel.app
- **GitHub:** https://github.com/elliaaa/Reminder

---

교육 운영 업무를 직접 경험하면서 반복적으로 발생하던 일정 안내와 제출 확인을 조금 더 편하게 관리할 방법이 없을까 하는 생각에서 시작한 프로젝트입니다.
