export const world = [
  { name: '旧馆侧门', tag: '赛季序章', image: 'stage.webp', alt: '旧体育馆的钛灰擂台', description: '一处原本用来课后练球的旧馆，成了城里第一场溜溜球公开赛的起点。馆方只留出六席，这一次，第一次来的人也能拿到号码牌。' },
  { name: '公开赛擂台', tag: '对决场地', image: 'arena.webp', alt: '竞技场的对决球台', description: '灯亮起时，对面的选手已经站定。起手会被人看见，收球也一样。让下一轮仍然想不透你的打法。' },
  { name: '候场观察室', tag: '赛前与复盘', image: 'waiting.webp', alt: '带看台显示屏的候场观察室', description: '场外的人能看清台上错过的一拍。星织会把录像从失手的地方重放，Tangle 则记住每个人最习惯的起手。' },
  { name: '器材工坊', tag: '训练与改装', image: 'workshop.webp', alt: '陈列零件和工具的器材工坊', description: '赛前把球拆开，看看哪一部分还跟不上自己的节奏。轴承、球体、球线和回收垫，都能改变下一次出手。' }
];

export const fighters = [
  { id: 'emberfang', name: 'Emberfang', role: '强攻', yoyo: 'Crimson Edge', finisher: 'Crimson Sunpiercer', kits: '疾风 · 锋刃', color: '#f59876', film: '第三场以后', filmRevision: 'after-the-third-r2', description: '用强攻逼对手交出节奏。把握出手窗口，在对方还来不及重整时打进下一段。' },
  { id: 'bulwark', name: 'Bulwark', role: '防守', yoyo: 'Mountain Guard', finisher: 'Mountain Rampart', kits: '磐石 · 回簧', color: '#e6ba82', film: '六张牌', filmRevision: 'six-tags-r2', description: '先稳住旋转，等对手的攻势落空，再把留在手里的空间变成反击。' },
  { id: 'tangle', name: 'Tangle', role: '干扰', yoyo: 'Coiling Thread', finisher: 'Thousand Coils', kits: '以太 · 回簧', color: '#e0a3da', film: '第一拍往左', filmRevision: 'first-beat-left-r2', description: '擅长捕捉重复的线路，用干扰打断对手的连续动作，再改变下一拍的方向。' },
  { id: 'starweave', name: 'Starweave', role: '技巧', yoyo: 'Star Mesh', finisher: 'Star Orbit', kits: '机巧 · 以太', color: '#b9a9fb', film: '第八条线', description: '有更宽的节拍窗口。在不同的搭线点之间保持稳定，最后用一次准确的回收完成连段。' },
  { id: 'gale', name: 'Gale', role: '速度', yoyo: 'Shadowstreak', finisher: 'Triple Streak', kits: '疾风 · 机巧', color: '#8ae2f0', film: '再接一拍', filmRevision: 'side-door-r2', description: '飞快的动作让他能抢先变线。判断何时放慢一拍，才能把最快的一抛接回来。' },
  { id: 'lumen', name: 'Lumen', role: '均衡', yoyo: 'Lightwheel', finisher: 'Lightloop', kits: '机巧 · 磐石', color: '#d4edf5', film: '第六张牌', filmRevision: 'sixth-tag-r2', description: '招式之间衔接从容，攻守切换稳定。清楚地判断每一拍，再把球稳稳收回手中。' }
];

export const parts = [
  { image: 'body.webp', title: '球体', copy: '球体与外缘影响球的惯性和操控感。选择能够配合当前出手方式的球体。' },
  { image: 'bearing.webp', title: '轴承', copy: '保持球在睡眠状态持续旋转，为动作和下一次回收提供时间。' },
  { image: 'string.webp', title: '球线', copy: '球线是搭线、绕线与回收动作的基础。不同部件可以强化不同的对局属性。' },
  { image: 'grip.webp', title: '回收垫', copy: '负责回收时的摩擦响应，在完成连段或调整节奏时将球收回手中。' }
];

export const lessons = [
  ['抛球', '抛出球并成功回收三次。'], ['方向', '保持方向再出手，尝试斜向抛球。'], ['搭线', '在判定环收拢时连续搭线。'],
  ['连招', '连接三段动作，最后按空格收球。'], ['意图', '根据对手意图切换攻守。'], ['终结技', '充能后跟随角色的节拍提示。'],
  ['改装', '为不同槽位装上同套装部件。'], ['人机赛', '完成一场六人对局，练习补给和观战。']
];
