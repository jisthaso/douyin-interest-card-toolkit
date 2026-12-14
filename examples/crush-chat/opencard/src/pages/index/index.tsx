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

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const mountedRef = useRef(true);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const [cardData, setCardData] = useState<CardData | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("loading");
  const [picked, setPicked] = useState<number | null>(null);
  const [bubbleRead, setBubbleRead] = useState(false);
  const [opening, setOpening] = useState(false);
  const [ctaFallback, setCtaFallback] = useState(false);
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
    setOpening(false);
  });

  // 卡面触感：opencard 能力清单未列 vibrate，宿主若提供则短震，不支持静默（落地页有完整震动）
  const tryVibrate = () => {
    try {
      const taro = taroRef.current as
        | { vibrateShort?: (opts: { fail?: () => void }) => void }
        | undefined;
      taro?.vibrateShort?.({ fail: () => undefined });
    } catch {
      // 静默
    }
  };

  const openLanding = () => {
    if (opening) return;
    setOpening(true);
    setCtaFallback(false);
    const taro = taroRef.current;
    if (!taro) {
      setOpening(false);
      setCtaFallback(true);
      return;
    }
    void Promise.resolve(
      navigateToMiniProgram(taro, { path: "pages/index/index" }),
    ).catch(() => {
      if (!mountedRef.current) return;
      setOpening(false);
      setCtaFallback(true);
    });
    setTimeout(() => {
      if (!mountedRef.current) return;
      setOpening((prev) => {
        if (prev) setCtaFallback(true);
        return false;
      });
    }, 4000);
  };

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) {
      return;
    }
    const data = await resolveCardData(taro, loadDataRef.current);
    if (!mountedRef.current) {
      return;
    }
    if (data) {
      setCardData(data);
      setPhase("ready");
    } else {
      setPhase("error");
    }
  }, []);

  const tryBootstrapCardData = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) {
      return;
    }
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

  const previewText = ctaFallback
    ? "没打开的话，点卡片下方「回他消息」按钮也能进聊天"
    : picked !== null && view
      ? view.options[picked].preview
      : bubbleRead
        ? "已读。他还在等你回——选一句发过去试试"
        : view?.hint;

  return (
    <View className="widget-root">
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {phase === "loading" ? (
          <View className="widget-adaptive">
            <Text className="widget-state-message">手机亮了…</Text>
          </View>
        ) : null}

        {phase === "error" ? (
          <View className="widget-adaptive" onClick={retryLoad}>
            <Text className="widget-state-message">
              消息没加载出来，点一下重试
            </Text>
          </View>
        ) : null}

        {phase === "ready" && view ? (
          <View className="chat-main">
            <Text className="chat-time">{view.timeText}</Text>
            <Text className="chat-title">{view.title}</Text>

            <View
              className="chat-row"
              onClickCatch={(event) => {
                event.stopPropagation();
                tryVibrate();
                setBubbleRead((prev) => !prev);
                setCtaFallback(false);
              }}
            >
              <View className="chat-avatar">
                <View className="chat-heart">
                  <View className="chat-heart-l" />
                  <View className="chat-heart-r" />
                </View>
              </View>
              <View className="chat-bubble">
                <Text className="chat-bubble-text">{view.message}</Text>
              </View>
              {bubbleRead ? null : <View className="chat-dot" />}
            </View>

            <View className="chat-options">
              {view.options.map((option, index) => (
                <View
                  key={option.text}
                  className={
                    "chat-option" +
                    (picked === index ? " chat-option-picked" : "")
                  }
                  onClickCatch={(event) => {
                    event.stopPropagation();
                    tryVibrate();
                    setPicked((prev) => (prev === index ? null : index));
                    setCtaFallback(false);
                  }}
                >
                  <Text className="chat-option-text">{option.text}</Text>
                  {picked === index ? (
                    <Text className="chat-option-check">✓ 已选</Text>
                  ) : null}
                </View>
              ))}
            </View>

            <Text className="chat-preview">{previewText}</Text>

            <View
              className={"chat-cta" + (opening ? " chat-cta-opening" : "")}
              onClickCatch={(event) => {
                event.stopPropagation();
                tryVibrate();
                openLanding();
              }}
            >
              <Text className="chat-cta-text">
                {opening ? "正在打开聊天…" : "回他消息 ›"}
              </Text>
            </View>

            <Text className="chat-hint">结局打完才揭晓 · 有些话，越甜越危险</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
