export const featureIds = ['board', 'publish', 'chats', 'people', 'profile'] as const;
export type FeatureId = typeof featureIds[number];

export const feedbackReasons = ['helpful', 'not-needed', 'hard-to-find', 'unclear', 'technical'] as const;
export type FeedbackReason = typeof feedbackReasons[number];

export function isFeatureId(value: unknown): value is FeatureId {
  return featureIds.some(id => id === value);
}

export function isFeedbackReason(value: unknown): value is FeedbackReason {
  return feedbackReasons.some(reason => reason === value);
}

export type FeatureUsage = {
  id: FeatureId;
  users: number;
  visitors: number;
  actors: number;
  visitorsWithAction: number;
  repeatUsers: number;
  visits: number;
  actions: number;
  reasons: Record<FeedbackReason, number>;
};

export type UsageReport = {
  days: 7 | 30;
  trackingStartedAt: string;
  fromDay: string;
  toDay: string;
  activeUsers: number;
  totalUsers: number;
  features: FeatureUsage[];
};
