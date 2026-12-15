import * as T from 'three'
import { bake, cyl, egg, group, PI, rod, seedRandom } from './art'
import type { Team } from '../game/model'

type Fan={body:T.Group;arms:T.Group[];side:Team;offset:number;balloon:boolean}
export class Crowd {
  private fans:Fan[]=[]
  root:T.Group
  constructor(parent:T.Object3D,staticPose=false){
    this.root=group(parent)
    const r=seedRandom(871)
    const light=0xfcfbef,ink=0x243964
    const lower=group(this.root)
    const rows=[[0,1],[1,3],[0,5],[1,6],[2,1],[2,4]]
    for (const d of [-1,1])for(const q of [-1,1]){
      const stand=group(this.root,d*7.72,0,q*4.37)
      stand.rotation.y=-d*PI/2
      const base=group(lower,d*7.72,0,q*4.37);base.rotation.y=stand.rotation.y
      const team:Team=q*d<0?0:1
      for(const [row,col] of rows){
        const v=Math.round(r()*23)
        const jersey=[team?0xf36e42:0x2978e5,light,team?0xff9c36:0x10afdb,0x225486][v%4]
        const accent=team?0xff4e25:0x1d70dd
        const skin=[0xf2b384,0xb96d4a,0xf9ba89,0xd88863,0xffcfa1][(v+col)%5]
        const hair=[0x663126,0x16223e,0x402739,0xb46632][(v+row)%4]
        const x=(q*d>0?col:8-col)*.561-2.24, y=.36+row*.36,z=-.61*row
        const legs=group(base,x,y,z)
        if(row>0)legs.scale.z=.61
        const body=group(stand,x,y,z+.038)
        for(const side of [-1,1]){
          rod(legs,ink,[side*.085,.107,.022],[side*.112,.082,.3],.084,.075,8)
          rod(legs,skin,[side*.112,.082,.3],[side*.117,-.177,.34],.059,.05,7)
          egg(legs,light,side*.117,-.201,.38,.075,.061,.131,true)
        }
        const torso=.41+r()*.09
        cyl(body,jersey,0,torso*.5,0,.176,.157,torso,10).scale.z=.72
        cyl(body,accent,0,torso-.056,0,.174,.175,.049,10).scale.z=.74
        egg(body,skin,0,torso+.197,.025,.215,.232,.207,true)
        egg(body,hair,0,torso+.25,-.024,.236,.233,.222,true)
        egg(body,hair,-.054,torso+.326,.132,.185,.094,.104,true).rotation.z=.21
        for(const sign of [-1,1]){
          egg(body,ink,sign*.079,torso+.173,.216,.017,.034,.014,true)
          egg(body,skin,sign*.207,torso+.159,.05,.036,.048,.035,true)
        }
        if(v%3===0){
          cyl(body,accent,0,torso+.37,-.003,.2,.248,.084,14)
          egg(body,accent,0,torso+.418,.011,.216,.113,.206,true)
          egg(body,light,0,torso+.342,.197,.229,.023,.139,true)
        } else if(v%3===1)egg(body,hair,-.081,torso+.471,-.075,.128,.126,.114,true)
        if(!staticPose)bake(body,false)
        const arms=[-1,1].map(sign=>{
          const arm=group(body,.159*sign,torso-.079,0)
          rod(arm,jersey,[0,0,0],[sign*.041,.154,0],.071,.068,7)
          rod(arm,skin,[sign*.041,.154,0],[sign*.038,.33,.04],.056,.045,7)
          egg(arm,skin,sign*.038,.333,.04,.057,.069,.061,true)
          if(v%4===0){
            cyl(arm,accent,sign*.037,.517,.037,.055,.035,.306,7)
            cyl(arm,light,sign*.037,.604,.037,.055,.055,.03,7)
          }
          if(staticPose)arm.rotation.x=v%4===0?.84:1.84
          else bake(arm,false)
          arm.rotation.z=sign*-.22
          return arm
        })
        if(!staticPose)this.fans.push({side:team,body,arms,offset:r()*8,balloon:v%4===0})
      }
    }
    bake(staticPose?this.root:lower,false)
  }
  update(t:number,winner:Team|-1,age:number,low:boolean) {
    this.root.visible=!low
    if(low)return
    for(const fan of this.fans) {
      const phase=t*3.1+fan.offset,cheer=winner===fan.side && age<2.38
      fan.body.rotation.x=.14+Math.sin(phase)*.055-(cheer?.14:0)
      fan.body.rotation.y=Math.cos(phase*.32)*.23
      const lift=cheer?.144*Math.abs(Math.sin(phase*2.7)):.008*Math.sin(phase)
      fan.body.scale.y=1+lift
      for(const [j,arm] of fan.arms.entries()){
        const wave=cheer?.358:.19
        arm.rotation.x=(cheer?.25:fan.balloon?.84:1.84)+wave*Math.sin(phase*(cheer?2.51:1.1)+j*1.45)
      }
    }
  }
}
