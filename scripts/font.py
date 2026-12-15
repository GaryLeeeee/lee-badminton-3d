"""Optional. Build the small display font with fonttools[woff]."""
import glob,os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset
from fontTools.merge import Merger
from tempfile import TemporaryDirectory
chars=set(map(ord,'飞羽对决快速开赛局域网联机操作指南比赛设置房间选择角色准备退出再来一再接再厉确认继续暂停发球得分获胜失利拍返回大厅模式加入创建单打双控制小添加人更换座位电脑同屏难度图像声音昵称更改保存按键说明配置销新手进阶高海岸落日湾星夜等待胜负本方队伍对方完美击平配团重连链接复制全屏邀请好友新游戏我的资料挑战设置练习进入双方连接玩家换边阵容操作指南手动接球切换应用出界管理帮助机器人'))
with TemporaryDirectory() as d:
    paths=[]
    for file in sorted(glob.glob('node_modules/@fontsource-variable/noto-sans-sc/files/*.woff2')):
        f=TTFont(file)
        keep=chars.intersection(f.getBestCmap().keys())
        if not keep: continue
        chars-=keep
        options=subset.Options()
        options.layout_features=[]
        s=subset.Subsetter(options);s.populate(unicodes=keep);s.subset(f)
        f=instantiateVariableFont(f,{'wght':900})
        f.flavor=None
        for tag in ('GPOS','GSUB','GDEF','vhea','vmtx','STAT','BASE'):
            if tag in f:del f[tag]
        dst=os.path.join(d,str(len(paths))+'.ttf')
        f.save(dst);paths.append(dst)
    merged=Merger().merge(paths)
    merged.flavor='woff2'
    for name in merged['name'].names:
        if name.nameID in (1,3,4,6):name.string='FeatherDisplay'.encode(name.getEncoding())
    merged.save('src/client/display.woff2')
    print('Missing', ''.join(map(chr,chars)))
