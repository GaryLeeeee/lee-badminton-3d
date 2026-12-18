import { HISTORY_SIZE, type WinTotals } from '../../src/game/records'

export const scoreKey='feather_v4'
export const boardWidth=600,boardHeight=176
// Treat storage as an untrusted display cache. It never feeds matchmaking,
// a match result, the server-side leaderboard or an individual player's record.
export function readTotals(value:string):WinTotals|undefined{
  try{
    const {games,wins}=JSON.parse(value)
    if(Number.isInteger(games)&&games>=1&&games<=HISTORY_SIZE&&Number.isInteger(wins)&&wins>=0&&wins<=games)
      return {wins,games}
  }catch{ /* Other versions or malformed entries do not join this board. */ }
}
