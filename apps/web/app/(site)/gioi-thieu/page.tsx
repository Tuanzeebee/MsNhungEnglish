import type { Metadata } from 'next';
import HomePage from '../page';

// The home page for people who are signed in: for them "/" opens the web app (proxy.ts).
export const metadata: Metadata = { alternates: { canonical: '/' } };

export default HomePage;
