import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text } from "@tarojs/components";
import { useLoad, useCardTaro, useReady, useDidShow } from "@tarojs/taro";
import { navigateToMiniProgram } from "@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard";
import {
  extractOpenCardLoadData,
  resolveCardData,
  type OpenCardLoadData,
} from "@/services/card-data";
import "./index.css";

const miniAppPreloadAppList = [APP_ID].filter((id) => id.length > 0);

const PALETTE = ["#ff5252", "#ff9800", "#ffd93d", "#4caf50", "#00bcd4", "#42a5f5", "#ab47bc", "#ff6b9d"];
const FEEDBACKS = [
  "哇，这个颜色好漂亮！",
  "小恐龙穿上新衣啦！",
  "再换个颜色试试？",
  "里面还有小猫和火箭等你涂！",
];

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const loadDataRef = useRef<OpenCardLoadData>();
  const [bodyColor, setBodyColor] = useState("#66bb6a");
  const [feedback, setFeedback] = useState("点下面的颜色，给小恐龙换新衣！");
  const [ctaPressed, setCtaPressed] = useState(false);
  const tapCountRef = useRef(0);
  const miniAppReadyRef = useRef(false);
  const miniAppShownRef = useRef(false);
  const miniAppPreloadAttemptedRef = useRef(false);

  const tryPreloadMiniApps = useCallback(() => {
    if (miniAppPreloadAttemptedRef.current || !miniAppReadyRef.current || !miniAppShownRef.current) return;
    const taro = taroRef.current;
    if (!taro) return;
    miniAppPreloadAttemptedRef.current = true;
    if (miniAppPreloadAppList.length === 0) return;
    if (typeof taro?.preloadMiniApp !== "function") return;
    try {
      void Promise.resolve(taro.preloadMiniApp({ appList: miniAppPreloadAppList })).catch(() => undefined);
    } catch {
      // best-effort
    }
  }, []);

  useReady(() => { miniAppReadyRef.current = true; tryPreloadMiniApps(); });
  useDidShow(() => { miniAppShownRef.current = true; tryPreloadMiniApps(); });

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    loadDataRef.current = extractOpenCardLoadData(query, data);
  });

  useCardTaro((taro) => {
    taroRef.current = taro;
    tryPreloadMiniApps();
    // 卡面内容本地渲染，不依赖服务端数据；仍触发一次解析保持宿主链路
    void resolveCardData(taro, loadDataRef.current).catch(() => undefined);
  });

  useEffect(() => () => undefined, []);

  const openLanding = () => {
    setCtaPressed(true);
    const taro = taroRef.current;
    if (!taro) return;
    void navigateToMiniProgram(taro, { path: "pages/index/index" });
  };

  const pickColor = (col: string) => {
    setBodyColor(col);
    tapCountRef.current += 1;
    setFeedback(FEEDBACKS[(tapCountRef.current - 1) % FEEDBACKS.length]);
    try {
      const taro = taroRef.current as
        | (openCardTaro & { vibrateShort?: (opts: { fail?: () => void }) => unknown })
        | undefined;
      taro?.vibrateShort?.({ fail: () => undefined });
    } catch {
      // 静默
    }
  };

  return (
    <View className="widget-root">
      <View className="widget-body" __lynx_timing_flag="__lynx_timing_actual_fmp">
        <View className="cl-main">
          <Text className="cl-title">涂色乐园</Text>
          <Text className="cl-tagline">点一点，给小伙伴涂上漂亮颜色</Text>

          <View className="cl-stage">
            <View className="cl-dot cl-dot-a" />
            <View className="cl-dot cl-dot-b" />
            <View className="cl-dot cl-dot-c" />
            <View className="cl-tail" style={{ backgroundColor: bodyColor }} />
            <View className="cl-leg cl-leg-l" style={{ backgroundColor: bodyColor }} />
            <View className="cl-leg cl-leg-r" style={{ backgroundColor: bodyColor }} />
            <View className="cl-body" style={{ backgroundColor: bodyColor }} onClick={() => pickColor(PALETTE[Math.floor(Math.random() * PALETTE.length)])} />
            <View className="cl-spike cl-spike-1" />
            <View className="cl-spike cl-spike-2" />
            <View className="cl-spike cl-spike-3" />
            <View className="cl-belly" />
            <View className="cl-head" style={{ backgroundColor: bodyColor }} />
            <View className="cl-snout" />
            <View className="cl-eye" />
            <View className="cl-cheek" />
          </View>

          <View className="cl-palette">
            {PALETTE.map((col) => (
              <View
                key={col}
                className={"cl-swatch" + (bodyColor === col ? " cl-swatch-on" : "")}
                style={{ backgroundColor: col }}
                onClick={() => pickColor(col)}
              />
            ))}
          </View>
          <Text className="cl-feedback">{feedback}</Text>

          <View className={"cl-cta" + (ctaPressed ? " cl-cta-pressed" : "")} onClick={openLanding}>
            <Text className="cl-cta-text">{ctaPressed ? "正在进入…" : "开始涂色"}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
