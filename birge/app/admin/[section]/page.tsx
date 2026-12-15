import { notFound } from 'next/navigation';
import { AdminPanel } from '@/components/admin/AdminPanel';
import { isAdminSection } from '@/components/admin/sections';

export default async function AdminSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!isAdminSection(section)) notFound();
  return <AdminPanel section={section} />;
}
