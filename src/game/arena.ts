// The queue, scoreboard and result screens share these rules. Identities and
// the inputs to the rating calculation stay on the room server.
const targets = { quick: 11, ranked: 11 } as const
export type ArenaMode = keyof typeof targets
export const arenaTarget = (mode:ArenaMode) => targets[mode]
export const QUEUE_MS=60_000, CONFIRM_MS=12_000
export const START_POINTS=1000, TIER_STEP=100, QUIT_PENALTY=16
export const REPEAT_MINUTES=30, REPEAT_LIMIT=2, RANK_HISTORY=100
export const tiers=['青铜','白银','黄金','铂金','钻石','王者'] as const
export function tier(points:number){
  const index=Math.min(tiers.length-1,Math.max(0,Math.floor((points-START_POINTS)/TIER_STEP)))
  return {name:tiers[index],index,next:tiers[index+1],goal:START_POINTS+TIER_STEP*(index+1)}
}
export type QueueState={
  mode:ArenaMode; doubles:boolean; seconds:number; players:number
  offer?:string; ready?:number; accepted?:boolean
}
export type RankReason='win'|'loss'|'quit'|'void'|'repeat'
export type RankChange={points:number;delta:number;reason:RankReason}
export type Rating={points:number;games:number;wins:number;recent:RankChange[]}
export type RankCard={singles:Rating;doubles:Rating}
export const blankRating=():Rating=>({points:START_POINTS,games:0,wins:0,recent:[]})
export type RankReceipt=RankChange|'failed'|'invalid'
export const deltaText=(n:number)=>(n>0?'+':'')+n
