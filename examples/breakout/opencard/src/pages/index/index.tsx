import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text } from "@tarojs/components";
import { useLoad, useCardTaro, useReady, useDidShow } from "@tarojs/taro";
import { navigateToMiniProgram } from "@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard";
import {
  extractOpenCardLoadData,
  resolveCardData,
  type CardData,
  type OpenCardLoadData,
} from "@/services/card-data";
import "./index.css";

type LoadPhase = "loading" | "ready" | "error";

// 卡面内大按钮跳转落地页的小程序预加载（APP_ID 由构建阶段注入）
const miniAppPreloadAppList = [APP_ID].filter((id) => id.length > 0);

const BRICK_COLORS = [
  "#ff4d6d", "#ff8c42", "#ffd60a", "#3ddc84",
  "#22d3ee", "#818cf8", "#e879f9", "#fb7185",
];
const ROWS = 4;
const COLS = 6;

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const mountedRef = useRef(true);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const [cardData, setCardData] = useState<CardData | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("loading");
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [ctaPressed, setCtaPressed] = useState(false);
  const miniAppReadyRef = useRef(false);
  const miniAppShownRef = useRef(false);
  const miniAppPreloadAttemptedRef = useRef(false);

  const tryPreloadMiniApps = () => {
    if (
      miniAppPreloadAttemptedRef.current ||
      !miniAppReadyRef.current ||
      !miniAppShownRef.current
    ) {
      return;
    }
    const taro = taroRef.current;
    if (!taro) return;
    miniAppPreloadAttemptedRef.current = true;
    if (miniAppPreloadAppList.length === 0) return;
    if (typeof taro?.preloadMiniApp !== "function") return;
    try {
      void Promise.resolve(
        taro.preloadMiniApp({ appList: miniAppPreloadAppList }),
      ).catch(() => undefined);
    } catch {
      // best-effort
    }
  };

  useReady(() => {
    miniAppReadyRef.current = true;
    tryPreloadMiniApps();
  });

  useDidShow(() => {
    miniAppShownRef.current = true;
    tryPreloadMiniApps();
  });

  const openLanding = () => {
    // 点击必须有可见响应：先变文案，再发起跳转
    setCtaPressed(true);
    const taro = taroRef.current;
    if (!taro) return;
    void navigateToMiniProgram(taro, { path: "pages/index/index" });
  };

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) return;
    const data = await resolveCardData(taro, loadDataRef.current);
    if (!mountedRef.current) return;
    if (data) {
      setCardData(data);
      setPhase("ready");
    } else {
      setPhase("error");
    }
  }, []);

  const tryBootstrapCardData = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) return;
    bootstrappedRef.current = true;
    void bootstrapCardData();
  }, [bootstrapCardData]);

  const retryLoad = useCallback(() => {
    bootstrappedRef.current = false;
    setPhase("loading");
    tryBootstrapCardData();
  }, [tryBootstrapCardData]);

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    loadDataRef.current = extractOpenCardLoadData(query, data);
    tryBootstrapCardData();
  });

  useCardTaro((taro) => {
    taroRef.current = taro;
    tryBootstrapCardData();
    tryPreloadMiniApps();
  });

  const view = cardData?.views?.initial;
  const brokenCount = Object.keys(broken).length;

  // 【待发】卡面点砖触感：opencard capability 索引未收录 vibrateShort/Long，
  // 官方不支持；此处防御式可选调用——运行时若宿主暴露则短震，否则静默 no-op。
  const lastTapVibrateRef = useRef(0);
  const tapVibrate = () => {
    const now = Date.now();
    if (now - lastTapVibrateRef.current < 90) return;
    lastTapVibrateRef.current = now;
    try {
      const taro = taroRef.current as
        | (openCardTaro & {
            vibrateShort?: (opts: { fail?: () => void }) => unknown;
          })
        | undefined;
      taro?.vibrateShort?.({ fail: () => undefined });
    } catch {
      // 静默：震动不可用不影响点砖试玩
    }
  };

  const tapBrick = (index: number) => {
    if (!view || broken[index]) return;
    tapVibrate();
    const next = { ...broken, [index]: true };
    setBroken(next);
    const count = Object.keys(next).length;
    if (count >= ROWS * COLS) {
      setFeedback("整面墙都点碎了！正式局等你清，点下方大按钮开打。");
    } else {
      setFeedback(view.feedbacks[(count - 1) % view.feedbacks.length]);
    }
  };

  const resetBricks = () => {
    setBroken({});
    setFeedback(null);
  };

  return (
    <View className="widget-root">
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {phase === "loading" ? (
          <View className="widget-adaptive">
            <Text className="widget-state-message">正在摆砖块…</Text>
          </View>
        ) : null}

        {phase === "error" ? (
          <View className="widget-adaptive" onClick={retryLoad}>
            <Text className="widget-state-message">
              砖块没摆好，点一下重试
            </Text>
          </View>
        ) : null}

        {phase === "ready" && view ? (
          <View className="bk-main">
            <View className="bk-title-block">
              <Text className="bk-title">{view.title}</Text>
              <Text className="bk-tagline">{view.tagline}</Text>
            </View>

            <View className="bk-play">
              <View className="bk-play-head">
                <Text className="bk-play-title">{view.playTitle}</Text>
                <Text className="bk-play-count">已碎 {brokenCount} 块</Text>
              </View>
              <View className="bk-grid">
                {Array.from({ length: ROWS }).map((_, row) => (
                  <View key={row} className="bk-grid-row">
                    {Array.from({ length: COLS }).map((__, col) => {
                      const index = row * COLS + col;
                      const isBroken = Boolean(broken[index]);
                      return (
                        <View
                          key={index}
                          className={
                            "bk-brick" + (isBroken ? " bk-brick-broken" : "")
                          }
                          style={{
                            backgroundColor: isBroken
                              ? "rgba(255,255,255,0.06)"
                              : BRICK_COLORS[(row * 2 + col) % BRICK_COLORS.length],
                          }}
                          onClick={() => tapBrick(index)}
                        >
                          <Text className="bk-brick-mark">
                            {isBroken ? "碎" : ""}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
              <View className="bk-paddle-row">
                <View className="bk-ball" />
                <View className="bk-paddle" />
              </View>
              <Text className="bk-feedback">{feedback ?? view.hint}</Text>
              {brokenCount > 0 ? (
                <View
                  className="bk-reset"
                  onClick={resetBricks}
                >
                  <Text className="bk-reset-text">重新摆墙</Text>
                </View>
              ) : null}
            </View>

            <View
              className={"bk-cta" + (ctaPressed ? " bk-cta-pressed" : "")}
              onClick={openLanding}
            >
              <Text className="bk-cta-text">
                {ctaPressed ? "正在进入…" : "开始打砖块"}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
