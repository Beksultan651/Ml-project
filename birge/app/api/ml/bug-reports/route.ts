import { bugReportLimit, type BugReportResult } from '@/lib/bug-reports';
import { classifyBugReport } from '@/lib/ml/bug-report';

export async function POST(request: Request) {
  const payload: unknown = await request.json().catch(() => null);
  const text = payload && typeof payload === 'object' && 'text' in payload ? payload.text : null;
  if (typeof text !== 'string' || !text.trim()) {
    return Response.json({ kind: 'empty' } satisfies BugReportResult, { status: 400 });
  }
  if (text.length > bugReportLimit) {
    return Response.json({ kind: 'too-long' } satisfies BugReportResult, { status: 400 });
  }

  const category = classifyBugReport(text);
  const result: BugReportResult = category ? { kind: 'prediction', category } : { kind: 'unrecognized' };
  return Response.json(result);
}
