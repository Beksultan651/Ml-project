'use client';

import { useLanguage } from '@/components/LanguageProvider';

import Link from 'next/link';
import { Leaf } from 'lucide-react';

export default function Brand() {
  const { t } = useLanguage();
  return <Link className="brand" href="/" aria-label={t("Birge басты беті")}><i><Leaf /></i><b>birge<span>.</span></b></Link>;
}
