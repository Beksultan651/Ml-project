import checkpoint from './report-model.json' with { type: 'json' };
import { predictReport, readReportModel, type ReportModel } from './report-model.ts';
export type { ReportClassification, ReportTopic } from './report-model.ts';

const bundledModel = readReportModel(checkpoint);

/** Use the shipped checkpoint unless the caller supplies its own trained model. */
export function classifyReport(input: string, model: ReportModel = bundledModel) {
  return predictReport(input, model);
}
