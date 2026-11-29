import type { Visit } from "./types";

export const OUTCOME = {
  order: { hi: "ऑर्डर मिला", en: "Got order", tone: "ok" as const },
  no_order: { hi: "ऑर्डर नहीं", en: "No order", tone: "neutral" as const },
  follow_up: { hi: "फिर आना है", en: "Follow up", tone: "warn" as const },
  closed: { hi: "दुकान बंद", en: "Shop closed", tone: "bad" as const },
};
export const outcomeLabel = (o: Visit["outcome"], lang: "hi" | "en") => OUTCOME[o][lang];
