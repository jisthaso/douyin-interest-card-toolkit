/**
 * CardData 类型定义（SSOT）。
 * 扩展业务时改本文件，并同步 server/src/card-data/card-data.types.ts 与 buildCardData() 返回值。
 * `@/services/card-data` 会 re-export 本文件全部类型；业务类型写在这里即可从服务层导入。
 */

/** 卡面首屏：打砖块标题、砖块试玩与卖点，均为静态配置，由服务端统一组装 */
export interface InitialViewPayload {
  /** 卡名，与卡片标题一致 */
  title: string
  /** 一句话卖点 */
  tagline: string
  /** 卡面试玩标题 */
  playTitle: string
  /** 点碎砖块后的反馈文案（轮换） */
  feedbacks: string[]
  /** 交互提示 */
  hint: string
}

export interface CardDataViews {
  initial: InitialViewPayload
}

export interface CardData {
  contractVersion: string
  displayMode: string
  views: CardDataViews
  meta?: {
    source?: string
  }
}

/** 平台 dy_card/data 外层响应壳（固定） */
export interface DyCardApiResponse {
  success: boolean
  data: string
}
