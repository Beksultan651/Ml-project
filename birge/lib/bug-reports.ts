export const bugReportPath = '/bug-reports';
export const bugReportLimit = 2000;

export type BugReportCategory = 'ui' | 'server' | 'database';

export const bugReportCategoryLabels: Record<BugReportCategory, string> = {
  ui: 'Интерфейс',
  server: 'Сервер',
  database: 'Дерекқор',
};

export type BugReportResult =
  | { kind: 'prediction'; category: BugReportCategory }
  | { kind: 'empty' | 'too-long' | 'unrecognized' };
