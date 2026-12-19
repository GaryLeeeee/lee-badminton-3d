// Stable IDs travel with the seat. Teams and jersey numbers are never user input.
export type Style = 0 | 1 | 2 | 3
export const choices = [0,1,2,3] as const
export const catalog = {
  character: ['形象','凌风','夏晴','小葵','阿焰'],
  tone:      ['肤色','暖杏','浅桃','小麦','棕褐'],
  jersey:    ['球衣','经典','疾电','逐浪','夜翼'],
  racket:    ['球拍','原装','青柠','霓虹','黑金'],
  skin:      ['皮肤','原色','新芽','樱花','星冠']
} as const
export type Part = keyof typeof catalog
export const parts = Object.keys(catalog) as Part[]
export type Outfit = Readonly<Record<Part,Style>>
export const originals:readonly Outfit[] = choices.map(character=>({
  character, tone:character===2?2:0, jersey:0, racket:0, skin:0
}))
export const defaultOutfit=originals[0]

function valid(value:unknown):value is Style {
  return value===0||value===1||value===2||value===3
}

// Rebuild the object rather than echoing arbitrary client data in a broadcast.
export function readOutfit(raw:unknown):Outfit|undefined {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return
  const {character,tone,jersey,racket,skin}=raw as Record<string,unknown>
  if(valid(character)&&valid(tone)&&valid(jersey)&&valid(racket)&&valid(skin))
    return {character,tone,jersey,racket,skin}
}
export const sameOutfit=(a:Outfit,b:Outfit)=>a===b||parts.every(key=>a[key]===b[key])

export type OutfitAction = 'wardrobe'|'wear-save'|'wear-reset'|'wear-turn'|'wear-front'|'wear-left'|'wear-right'|
  'wear-blue'|'wear-orange'|`wear-${Part}-${Style}`

// Preview changes are local until Save. Previewing the other team never moves a seat.
export class Fitting {
  angle=0
  seat:number
  constructor(public draft:Outfit, readonly at=0){
    this.seat=at
  }
  get turned(){return Math.abs(this.angle)>.03}
  turn(radians:number){
    const angle=this.angle+radians
    this.angle=Math.atan2(Math.sin(angle),Math.cos(angle))
  }
  select(action:string) {
    if(action==='wear-reset'){
      this.draft=defaultOutfit
      this.seat=this.at
      this.angle=0
    }else if(action==='wear-blue'||action==='wear-orange'){
      this.seat=(this.at&2)+(action==='wear-orange'?1:0)
    }else if(action==='wear-left'||action==='wear-right'){
      this.turn(action==='wear-left'?-Math.PI/3:Math.PI/3)
    }else if(action==='wear-front')this.angle=0
    else{
      const [,part,id]=/^wear-(\w+)-([0-3])$/.exec(action)??[]
      if(parts.includes(part as Part))this.draft={...this.draft,[part]:Number(id)}
    }
  }
}
