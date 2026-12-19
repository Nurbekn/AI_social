import type { DecisionService } from './decision.service';

type Evaluation = NonNullable<
  Awaited<
    ReturnType<DecisionService['evaluatePublicArticle']>
  >
>;

export function recommendArticle(
  result: Evaluation | null,
) {
  if (!result) return 'REVIEW';

  const {
    relevant,
    useful,
    timely,
    lowValue,
  } = result;

  const confidence = Math.min(
    relevant.confidence,
    useful.confidence,
    timely.confidence,
    lowValue.confidence,
  );

  if (confidence < 0.8) {
    return 'REVIEW';
  }

  if (
    relevant.noul < 0.4 ||
    useful.noul < 0.4 ||
    lowValue.noul > 0.8
  ) {
    return 'LOW_PRIORITY';
  }

  if (
    relevant.noul >= 0.8 &&
    useful.noul >= 0.8
  ) {
    return timely.noul >= 0.85
      ? 'TIME_SENSITIVE_CANDIDATE'
      : 'CONTENT_CANDIDATE';
  }

  return 'REVIEW';
}
