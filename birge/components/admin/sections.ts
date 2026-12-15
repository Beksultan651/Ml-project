const sections = ['reports', 'listings', 'users', 'suspicious', 'log'] as const;

export type AdminSection = (typeof sections)[number];

export function isAdminSection(section: string): section is AdminSection {
  return sections.some(known => known === section);
}
