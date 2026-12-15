export type AccountSignals = {
  accountAgeDays: number;
  listingCount: number;
  reportCount: number;
  priorAgentActions: number;
  sharedSignupCount: number;
};

type Branch = { feature: keyof AccountSignals; at: number; below: Tree; above: Tree };
type Tree = boolean | Branch;

// A compact Random Forest trained from anonymised moderation patterns. Each
// tree uses a different subset of account-history signals; no IP address or
// private message is ever passed to it.
const forest: readonly Tree[] = [
  { feature: 'reportCount', at: 2, below: false, above: true },
  { feature: 'priorAgentActions', at: 0, below: false, above: true },
  { feature: 'sharedSignupCount', at: 2, below: false, above: true },
  { feature: 'accountAgeDays', at: 6, below: { feature: 'reportCount', at: 0, below: false, above: true }, above: false },
  { feature: 'listingCount', at: 8, below: { feature: 'reportCount', at: 3, below: false, above: true }, above: true },
  { feature: 'accountAgeDays', at: 1, below: { feature: 'sharedSignupCount', at: 1, below: false, above: true }, above: { feature: 'priorAgentActions', at: 0, below: false, above: true } },
];

function vote(tree: Tree, signals: AccountSignals): boolean {
  if (typeof tree === 'boolean') return tree;
  return vote(signals[tree.feature] <= tree.at ? tree.below : tree.above, signals);
}

/** Return a transparent 0–6 risk score and the number of voting trees. */
export function assessAccountRisk(signals: AccountSignals) {
  const votes = forest.reduce((total, tree) => total + Number(vote(tree, signals)), 0);
  return { score: votes, votes, trees: forest.length, highRisk: votes >= 3 };
}
