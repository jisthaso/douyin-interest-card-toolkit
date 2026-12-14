/**
 * 《crush凌晨发来一条消息》定版剧情数据（与试玩版一致）：
 * 10 轮对话，每轮 2-5 个选项不等、顺序打乱；选项带迷惑性。
 * 明面只有「聊天热度」模糊条，暗地里真实好感 / 舒适度 / 暧昧张力
 * 三个隐藏维度决定 12 个结局，只揭晓打出的那一个。
 */

export type OptionKind =
  | 'pull'
  | 'test'
  | 'direct'
  | 'oily'
  | 'fake'
  | 'honest'
  | 'space'
  | 'end'

export interface ChatOption {
  text: string
  kind: OptionKind
  reaction: string
}

export interface Round {
  time: string
  opening: { high: string; mid: string; low: string }
  photo?: boolean
  options: ChatOption[]
}

export const KIND_EFFECT: Record<
  OptionKind,
  { aff: number; comfort: number; tension: number; heat: number }
> = {
  pull: { aff: 7, comfort: -3, tension: 8, heat: 9 },
  test: { aff: 3, comfort: -6, tension: 5, heat: 8 },
  direct: { aff: 6, comfort: 1, tension: 6, heat: 6 },
  oily: { aff: -4, comfort: -7, tension: 2, heat: 5 },
  fake: { aff: 2, comfort: -5, tension: 1, heat: 7 },
  honest: { aff: 5, comfort: 7, tension: 2, heat: 0.5 },
  space: { aff: 3, comfort: 8, tension: -1, heat: 0 },
  end: { aff: -9, comfort: -2, tension: -6, heat: -8 },
}

export const START = { aff: 35, comfort: 50, tension: 20, heat: 30 }

export function tierOf(aff: number): 'high' | 'mid' | 'low' {
  if (aff >= 60) return 'high'
  if (aff >= 32) return 'mid'
  return 'low'
}

export const ROUNDS: Round[] = [
  {
    time: '凌晨 0:47',
    opening: { high: '睡了吗', mid: '睡了吗', low: '睡了吗' },
    options: [
      { text: '没睡，在等你消息呢', kind: 'pull', reaction: '嘴这么甜？那我可就不客气了' },
      { text: '刚要睡，被你吵醒了，你得负责', kind: 'pull', reaction: '负责？行啊，你想让我怎么负责' },
      { text: '还没，你怎么也这么晚', kind: 'honest', reaction: '加班刚到家，累瘫了，刷到你动态就想聊聊' },
      { text: '没。有事？', kind: 'end', reaction: '……没事，就问问' },
    ],
  },
  {
    time: '凌晨 0:52',
    opening: {
      high: '今天被老板留到十一点，整个人都麻了',
      mid: '今天加班到好晚，累死了',
      low: '刚加完班',
    },
    options: [
      { text: '心疼，要不我给你点杯热牛奶', kind: 'direct', reaction: '这么晚还点外卖？你这人还挺会照顾人的' },
      { text: '那你还不睡，是想我想到睡不着？', kind: 'test', reaction: '……你想多了，我就是刷手机' },
      { text: '早点休息吧，明天还要上班', kind: 'space', reaction: '嗯，你也是。不过……再聊五分钟也行' },
    ],
  },
  {
    time: '凌晨 1:03',
    opening: {
      high: '给你分享首歌，我最近单曲循环，你听听像不像今晚',
      mid: '分享你一首歌，挺适合深夜听的',
      low: '随便发你首歌',
    },
    options: [
      { text: '歌词第一句就扎心，你是故意的吧', kind: 'pull', reaction: '被你发现了。那你说说，扎哪儿了' },
      { text: '好听，我存了，以后睡前都听', kind: 'honest', reaction: '真的？这歌我都没给别人发过' },
      { text: '哇这歌太好听了！！！绝了！！！', kind: 'fake', reaction: '……你听了吗就绝了' },
      { text: '你发歌的样子，像在跟我表白', kind: 'test', reaction: '发首歌就是表白？那你也太好追了' },
      { text: '嗯，听了', kind: 'end', reaction: '哦' },
    ],
  },
  {
    time: '凌晨 1:15',
    opening: {
      high: '你平时都这么晚睡？还是只有今晚陪我',
      mid: '你平时都这么晚睡吗',
      low: '你还不睡啊',
    },
    options: [
      { text: '平时十一点就睡，今晚破例', kind: 'direct', reaction: '破例……那我还挺荣幸的' },
      { text: '看情况，看跟谁聊', kind: 'pull', reaction: '那我算哪种情况，你说清楚' },
      { text: '夜猫子，专等你这种小妖精', kind: 'oily', reaction: '……你能不能正常点' },
    ],
  },
  {
    time: '凌晨 1:24',
    opening: {
      high: '饿了，好想吃楼下那家烧烤',
      mid: '有点饿，想吃烧烤',
      low: '饿了',
    },
    options: [
      { text: '走，我陪你去吃，现在', kind: 'direct', reaction: '现在？凌晨一点多……你认真的？' },
      { text: '凌晨吃烧烤伤胃，明天陪你吃正经的', kind: 'honest', reaction: '……行吧，那明天你可别放我鸽子' },
    ],
  },
  {
    time: '凌晨 1:33',
    opening: {
      high: '给你看我今天新剪的头发，好看吗',
      mid: '刚剪了头发，你看看',
      low: '（发来一张照片）',
    },
    photo: true,
    options: [
      { text: '好看，比上次那个发型适合你', kind: 'honest', reaction: '你还记得我上次的发型？' },
      { text: '帅到我了，这谁顶得住', kind: 'pull', reaction: '顶不住就别顶了，哈哈' },
      { text: '哇塞！！！绝世神颜！！！', kind: 'fake', reaction: '夸得我有点慌，你是不是对谁都这么说' },
      { text: '还行吧', kind: 'end', reaction: '……哦' },
    ],
  },
  {
    time: '凌晨 1:45',
    opening: {
      high: '说真的，你觉得我怎么样',
      mid: '你觉得我这人怎么样',
      low: '随便问问，你觉得我怎么样',
    },
    options: [
      { text: '挺好的，相处起来很舒服', kind: 'honest', reaction: '舒服……这个评价我喜欢' },
      { text: '你猜，猜对了有奖励', kind: 'pull', reaction: '奖励是什么，先说好我可不要口头表扬' },
      { text: '完美！毫无缺点！', kind: 'fake', reaction: '假。你根本没认真想' },
      { text: '你是不是对每个女生都这么问', kind: 'test', reaction: '……没有。你这么想我？' },
      { text: '还行，就那样', kind: 'end', reaction: '行吧' },
    ],
  },
  {
    time: '凌晨 1:56',
    opening: {
      high: '明天周末，你有什么安排',
      mid: '明天周末，你打算干嘛',
      low: '明天周末了',
    },
    options: [
      { text: '没安排，你要是约我就有安排了', kind: 'direct', reaction: '这话可是你说的' },
      { text: '可能在家躺一天，你呢', kind: 'space', reaction: '我也想躺……但要是有人约我出门，也不是不行' },
      { text: '你约我我就去，要喂饭那种', kind: 'oily', reaction: '……你正经一点' },
    ],
  },
  {
    time: '凌晨 2:05',
    opening: {
      high: '那……明天要不要一起吃个饭',
      mid: '明天要不要出来吃个饭',
      low: '算了，没什么',
    },
    options: [
      { text: '好啊，你定地方，我准时到', kind: 'honest', reaction: '真的？那我可订了，不许反悔' },
      { text: '看你表现，今晚聊得好就去', kind: 'pull', reaction: '我表现还不够好吗……行，我继续努力' },
      { text: '吃饭可以，但你要喂我', kind: 'oily', reaction: '……你能不能别这样' },
      { text: '明天再说吧，看情况', kind: 'space', reaction: '嗯，看情况。那你明天记得回我消息' },
      { text: '不了吧，懒得出门', kind: 'end', reaction: '……好吧' },
    ],
  },
  {
    time: '凌晨 2:14',
    opening: {
      high: '都两点多了……但我还不想睡',
      mid: '两点多了，有点困了',
      low: '困了，睡了',
    },
    options: [
      { text: '困就睡吧，明天第一条消息发我', kind: 'honest', reaction: '好。晚安，明天见' },
      { text: '别睡，再陪我聊十块钱的', kind: 'pull', reaction: '十块钱的？那聊完你得负责哄我睡' },
      { text: '晚安，梦里见', kind: 'direct', reaction: '梦里见……那你可要来哦' },
      { text: '哦，晚安', kind: 'end', reaction: '嗯' },
    ],
  },
]

export interface Ending {
  title: string
  lastWords: string
  verdict: string
}

export interface Stats {
  aff: number
  comfort: number
  tension: number
  oilyCount: number
  endCount: number
}

export function resolveEnding(s: Stats): Ending {
  const { aff, comfort, tension } = s
  if (s.oilyCount >= 3 && comfort < 40)
    return {
      title: '拉黑警告',
      lastWords: '你再这样，我真删了',
      verdict: '油腻不是撩，是把人往外推。今晚他忍了三次，第四次不会了。',
    }
  if (aff <= 10 || s.endCount >= 4)
    return {
      title: '已读不回',
      lastWords: '（对方已开启朋友验证）',
      verdict: '话题终结者的每一句都精准踩灭火花。凌晨的消息，以后不会再有了。',
    }
  if (comfort < 30 && aff >= 50)
    return {
      title: '他开始防备了',
      lastWords: '你是不是对谁都这样',
      verdict: '拉扯拉满，信任清零。他心动过，但他怕自己只是你的消遣。',
    }
  if (aff >= 80 && comfort >= 65 && tension >= 50)
    return {
      title: '他先开口了',
      lastWords: '其实……我喜欢你很久了',
      verdict: '真诚和拉扯配比完美。凌晨两点，他先投降了。',
    }
  if (aff >= 72 && comfort >= 58)
    return {
      title: '明天见',
      lastWords: '订好了，明天六点，不许迟到',
      verdict: '聊得舒服又心动，约饭水到渠成。明天记得洗头。',
    }
  if (aff >= 65 && tension >= 58 && comfort >= 48)
    return {
      title: '语音晚安',
      lastWords: '（发来一条 12 秒语音）晚安，梦里见',
      verdict: '张力拉满，他舍不得用打字告别。语音条建议收藏。',
    }
  if (aff >= 58 && tension >= 45)
    return {
      title: '晚安吻表情包',
      lastWords: '（发来一个亲亲表情包）睡吧',
      verdict: '暧昧到位，临门一脚还差一点真诚。表情包先收下。',
    }
  if (tension >= 55 && aff < 55 && comfort < 55)
    return {
      title: '反客为主',
      lastWords: '你这人……有点意思，明天继续',
      verdict: '你撩得他心痒，但他还没交心。主动权在你手里，别玩脱。',
    }
  if (aff >= 52 && comfort >= 62 && tension < 42)
    return {
      title: '下次一定',
      lastWords: '下次一定约你，这次真困了',
      verdict: '舒服是舒服，就是少了点心跳。他把你放进了「下次」名单。',
    }
  if (comfort >= 68 && aff < 50)
    return {
      title: '朋友卡',
      lastWords: '跟你聊天真舒服，像哥们儿一样',
      verdict: '舒适度拉满，心动值欠费。好人卡虽迟但到。',
    }
  if (aff < 32)
    return {
      title: '他睡着了',
      lastWords: '（再无回复，头像灰了）',
      verdict: '聊着聊着他睡着了。不是困，是没劲。',
    }
  return {
    title: '暧昧未完',
    lastWords: '明天……还聊吗',
    verdict: '不上不下，意犹未尽。今晚没分胜负，明晚继续。',
  }
}

export function statusWord(heat: number, comfort: number, round: number): string {
  if (comfort < 32 && heat >= 55)
    return ['他有点上头，但也有点防备', '热度很高，信任在掉'][round % 2]
  if (heat >= 78) return ['他有点上头', '气氛升温中'][round % 2]
  if (heat >= 58) return ['气氛微妙', '他聊得挺投入'][round % 2]
  if (heat >= 38) return ['不冷不热', '他在试探你'][round % 2]
  if (heat >= 22) return ['气氛有点凉', '他回复变慢了'][round % 2]
  return ['快聊死了', '他快睡着了'][round % 2]
}
