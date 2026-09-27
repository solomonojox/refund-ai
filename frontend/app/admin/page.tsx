import type { Metadata } from 'next';
import AdminApp from '@/components/admin/AdminApp';

export const metadata: Metadata = { title: 'Support dashboard | WORKNOON' };

export default function AdminPage() {
  return <AdminApp />;
}
