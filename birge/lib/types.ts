import type { LucideIcon } from 'lucide-react';

export type Service = {
  id: string;
  name: string;
  text: string;
  icon: LucideIcon;
  listing: string;
};

export type Person = { name: string; handle: string; city: string; bio: string };

export type Category = 'swap' | 'help' | 'study' | 'aid' | 'task';
export type ReviewSentiment = 'positive' | 'neutral' | 'negative';
export type TrustLevel = 'high' | 'medium' | 'low';
export type UserTrustScore = {
  percent: number;
  level: TrustLevel;
  reviewCount: number;
  positiveReviews: number;
  neutralReviews: number;
  negativeReviews: number;
  averageRating: number;
  mlSentimentPercent: number;
};
export type UserReview = {
  id: string;
  targetUserId: string;
  authorId: string;
  kind: ReviewSentiment;
  rating: number;
  body: string;
  mlSentiment: ReviewSentiment;
  mlScore: number;
  createdAt: string;
  updatedAt: string;
};
export type UserProfile = {
  id: string; name: string; handle: string; city: string; bio: string; avatar: string;
  isDemo: boolean; followers: number; following: number; followed: boolean;
  role: 'user' | 'admin'; blocked: boolean; blockReason: string; deleted: boolean;
  phone: string; createdAt: string; accountRisk?: number; trustScore: UserTrustScore;
};
export type Listing = {
  id: string; ownerId: string; category: Category; title: string; description: string;
  city: string; district: string; price: number; image: string;
  status: 'active' | 'completed'; createdAt: string; updatedAt: string;
  moderation: 'visible' | 'removed'; moderationReason: string;
};
export type ListingInput = Pick<Listing, 'category' | 'title' | 'description' | 'city' | 'district' | 'price' | 'image'>;
export type Conversation = {
  id: string; title: string; kind: 'direct' | 'group'; members: string[]; unread: number; updatedAt: string;
};
export type Message = {
  id: string; conversationId: string; senderId: string; body: string; createdAt: string; read: boolean;
};
export type Notice = { id: string; text: string; href: string; read: boolean; createdAt: string };
export type ReportTriage = {
  topic: 'threat' | 'fraud' | 'spam' | 'abuse' | 'other';
  modelTopic?: ReportTriage['topic'];
  agentDecision?: 'none' | 'hidden' | 'blocked';
  contextScore?: number;
  contextSummary?: string;
  priority: 'urgent' | 'normal';
  action: 'escalated' | 'queued' | 'needs_details' | 'duplicate';
  relatedId?: string;
};
export type ActivityEvent = {
  kind: 'page' | 'action'; code: string; at: string;
};
export type Report = {
  id: string; targetType: 'listing' | 'user'; targetId: string; targetLabel: string; targetUserId: string;
  reporterId: string; reason: string; details: string; status: 'open' | 'resolved' | 'dismissed';
  resolution: string; createdAt: string; resolvedAt: string; reviewedBy: string;
  triage?: ReportTriage; clarification?: string; needsDetails?: boolean;
};
export type ModerationEvent = { id: string; actorId: string; action: string; targetId: string; reason: string; createdAt: string };
export type SuspiciousGroup = { ipTag: string; signupCount: number; deniedCount: number; lastSeen: string; accounts: Pick<UserProfile, 'id' | 'name' | 'handle'>[] };
export type Snapshot = {
  analyticsOwner?: true;
  accountActivity?: ActivityEvent[];
  activeSessions?: number;
  profile: UserProfile; people: UserProfile[]; listings: Listing[]; favorites: string[];
  conversations: Conversation[]; messages: Message[]; notifications: Notice[];
  reports: Report[]; reviews: UserReview[];
  moderation?: { users: UserProfile[]; listings: Listing[]; log: ModerationEvent[]; suspicious: SuspiciousGroup[]; spamReviews: Record<string, string> };
};
export type Action =
  | { action: 'profile'; data: Pick<UserProfile, 'name' | 'handle' | 'city' | 'bio' | 'avatar'> }
  | { action: 'createListing'; data: ListingInput }
  | { action: 'updateListing'; data: ListingInput & { id: string } }
  | { action: 'listingStatus'; data: { id: string; status: 'active' | 'completed' } }
  | { action: 'deleteListing'; data: { id: string } }
  | { action: 'favorite'; data: { id: string; enabled: boolean } }
  | { action: 'follow'; data: { id: string; enabled: boolean } }
  | { action: 'conversation'; data: { members: string[]; title?: string } }
  | { action: 'message'; data: { conversationId: string; body: string } }
  | { action: 'readConversation'; data: { id: string } }
  | { action: 'report'; data: { targetType: 'listing' | 'user'; targetId: string; reason: string; details: string } }
  | { action: 'clarifyReport'; data: { id: string; details: string } }
  | { action: 'resolveReport'; data: { id: string; status: 'resolved' | 'dismissed'; resolution: string } }
  | { action: 'moderateListing'; data: { id: string; removed: boolean; reason: string } }
  | { action: 'dismissListingFlag'; data: { id: string; revision: string; reason: string } }
  | { action: 'blockUser'; data: { id: string; blocked: boolean; reason: string } }
  | { action: 'adminRole'; data: { id: string; role: 'user' | 'admin' } }
  | { action: 'adminProfile'; data: Pick<UserProfile, 'name' | 'handle' | 'city' | 'bio' | 'avatar'> & { id: string; reason: string } }
  | { action: 'deleteUser'; data: { id: string; reason: string } }
  | { action: 'restoreUser'; data: { id: string; reason: string } }
  | { action: 'submitReview'; data: { targetUserId: string; kind: ReviewSentiment; rating: number; body: string } }
  | { action: 'deleteReview'; data: { targetUserId: string } }
  | { action: 'readNotifications'; data: Record<string, never> };

export type ActionResult = { snapshot: Snapshot; id?: string };
export type AuthState = { authenticated: boolean };
export type AuthCommand = { action: 'logout'; data: Record<string, never> };
export type SiteResult = { snapshot: Snapshot | null; auth: AuthState; id?: string };
