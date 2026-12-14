/**
 * CardData 类型定义（SSOT）。
 * 扩展业务时改本文件，并同步 server/src/card-data/card-data.types.ts 与 buildCardData() 返回值。
 * `@/services/card-data` 会 re-export 本文件全部类型；业务类型写在这里即可从服务层导入。
 */

/** 卡面首屏：凌晨聊天钩子 + 未读气泡 + 3 个可点回复选项，均为静态配置，由服务端统一组装 */
export interface InitialViewPayload {
  /** 大字钩子，如「crush 凌晨发来一条消息」 */
  title: string
  /** 时间戳文案，如「凌晨 0:47」 */
  timeText: string
  /** crush 的未读消息 */
  message: string
  /** 3 个回复选项：文案 + 点选后的对方反应预告 */
  options: { text: string; preview: string }[]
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
