import type { Metadata } from 'next';
import { Home } from './Home';
import './home.css';

export const metadata: Metadata = {
  title: 'Tổng quan',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <Home />;
}
