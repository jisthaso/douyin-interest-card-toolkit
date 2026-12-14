/**
 * CardData 类型定义（SSOT）。
 * 扩展业务时改本文件，并同步 server/src/card-data/card-data.types.ts 与 buildCardData() 返回值。
 * `@/services/card-data` 会 re-export 本文件全部类型；业务类型写在这里即可从服务层导入。
 */

/** 卡面首屏：眼力挑战标题与 3×3 试玩色块，均为静态配置，由服务端统一组装；称号不在卡面提前展示 */
export interface InitialViewPayload {
  /** 卡名，与卡片标题一致 */
  title: string
  /** 一句话卖点 */
  tagline: string
  /** 卡面试玩标题 */
  gridTitle: string
  /** 试玩色块底色 */
  baseColor: string
  /** 试玩色块异常块颜色 */
  oddColor: string
  /** 异常块位置（0-8） */
  oddIndex: number
  /** 点对反馈 */
  feedbackRight: string
  /** 点错反馈 */
  feedbackWrong: string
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
