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

interface Round {
  baseColor: string;
  oddColor: string;
  oddIndex: number;
}

/** 本地生成一局试玩色块：随机色系，关卡越高色差越小 */
function makeRound(level: number): Round {
  const hue = Math.floor(Math.random() * 360);
  const sat = 68 + Math.floor(Math.random() * 18);
  const light = 44 + Math.floor(Math.random() * 12);
  const delta = Math.max(4, 15 - level * 1.6);
  const oddLight = Math.min(78, light + delta);
  return {
    baseColor: `hsl(${hue}, ${sat}%, ${light}%)`,
    oddColor: `hsl(${hue}, ${sat}%, ${oddLight}%)`,
    oddIndex: Math.floor(Math.random() * 9),
  };
}

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const mountedRef = useRef(true);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const [cardData, setCardData] = useState<CardData | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("loading");
  const [round, setRound] = useState<Round | null>(null);
  const [level, setLevel] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [wrongIdx, setWrongIdx] = useState<number | null>(null);
  const [rightIdx, setRightIdx] = useState<number | null>(null);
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
    if (!taro) {
      return;
    }

    const data = await resolveCardData(taro, loadDataRef.current);
    if (!mountedRef.current) {
      return;
    }
    if (data) {
      setCardData(data);
      const view = data.views.initial;
      setRound({
        baseColor: view.baseColor,
        oddColor: view.oddColor,
        oddIndex: view.oddIndex,
      });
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

  const tapTile = (index: number) => {
    if (!round || !view || rightIdx !== null) {
      return;
    }
    if (index === round.oddIndex) {
      setRightIdx(index);
      setWrongIdx(null);
      setFeedback(
        level >= 3
          ? `连过 ${level} 关了！点下方按钮，看看你能不能过第 10 关。`
          : view.feedbackRight,
      );
      const nextLevel = level + 1;
      setTimeout(() => {
        if (!mountedRef.current) {
          return;
        }
        setLevel(nextLevel);
        setRound(makeRound(nextLevel));
        setRightIdx(null);
      }, 650);
    } else {
      setWrongIdx(index);
      setFeedback(view.feedbackWrong);
      setTimeout(() => {
        if (mountedRef.current) {
          setWrongIdx(null);
        }
      }, 450);
    }
  };

  return (
    <View className="widget-root">
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {phase === "loading" ? (
          <View className="widget-adaptive">
            <Text className="widget-state-message">正在摆色块…</Text>
          </View>
        ) : null}

        {phase === "error" ? (
          <View className="widget-adaptive" onClick={retryLoad}>
            <Text className="widget-state-message">
              色块没摆好，点一下重试
            </Text>
          </View>
        ) : null}

        {phase === "ready" && view && round ? (
          <View className="eye-main">
            <View className="eye-title-block">
              <View className="eye-title-row">
                <Text className="eye-title eye-title-hl">99%</Text>
                <Text className="eye-title eye-title-main">的人过不了</Text>
                <Text className="eye-title eye-title-hl2">第10关</Text>
              </View>
              <Text className="eye-tagline">{view.tagline}</Text>
            </View>

            <View className="eye-play">
              <View className="eye-grid-head">
                <Text className="eye-grid-title">{view.gridTitle}</Text>
                <Text className="eye-level">试玩第 {level} 关</Text>
              </View>
              <View className="eye-grid">
                {[0, 1, 2].map((row) => (
                  <View key={row} className="eye-grid-row">
                    {[0, 1, 2].map((col) => {
                      const index = row * 3 + col;
                      return (
                        <View
                          key={index}
                          className={
                            "eye-tile" +
                            (wrongIdx === index ? " eye-tile-wrong" : "") +
                            (rightIdx === index ? " eye-tile-right" : "")
                          }
                          style={{
                            backgroundColor:
                              index === round.oddIndex
                                ? round.oddColor
                                : round.baseColor,
                          }}
                          onClickCatch={(event) => {
                            event.stopPropagation();
                            tapTile(index);
                          }}
                        />
                      );
                    })}
                  </View>
                ))}
              </View>
              <Text className="eye-feedback">
                {feedback ?? view.hint}
              </Text>
            </View>

            <Text className="eye-hint">
              打完揭晓你的眼力境界
            </Text>

            <View className="eye-cta" onClick={openLanding}>
              <Text className="eye-cta-text">我偏要试试</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
