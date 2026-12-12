export const DIRECT_REACTIONS=['👍','❤️','😂','😮','😢','🙏'] as const;
export type DirectReaction=typeof DIRECT_REACTIONS[number];
export const DIRECT_REACTION_LABELS:Record<DirectReaction,string>={
  '👍':'Beğen','❤️':'Kalp','😂':'Gül','😮':'Şaşır','😢':'Üzül','🙏':'Teşekkür',
};
export function isDirectReaction(value:unknown):value is DirectReaction {
  return (DIRECT_REACTIONS as readonly unknown[]).includes(value);
}
