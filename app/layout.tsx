import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Reminder | 운영 일정 관리',
  description: '트랙 운영 일정과 제출 현황을 한곳에서 관리하는 Reminder',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body>{children}</body></html>;
}
