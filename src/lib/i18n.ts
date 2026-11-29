"use client";

import { useStore } from "./store";
import type { Lang } from "./types";

const dict = {
  home: { hi: "होम", en: "Home" },
  speak: { hi: "बोलो", en: "Speak" },
  dues: { hi: "उधार", en: "Dues" },
  stock: { hi: "स्टॉक", en: "Stock" },
  todayOrders: { hi: "आज के ऑर्डर", en: "Today's orders" },
  todaySales: { hi: "आज की बिक्री", en: "Today's sales" },
  totalDues: { hi: "कुल उधार", en: "Total dues" },
  lowStock: { hi: "कम स्टॉक", en: "Low stock" },
  briefing: { hi: "आज का हिसाब सुनिए", en: "Hear today's briefing" },
  briefingSub: { hi: "20 सेकंड में पूरा बिज़नेस", en: "Your business in 20 seconds" },
  last7: { hi: "पिछले 7 दिन की बिक्री", en: "Sales, last 7 days" },
  recentOrders: { hi: "हाल के ऑर्डर", en: "Recent orders" },
  topDues: { hi: "सबसे ज़्यादा उधार", en: "Highest dues" },
  learnedWords: { hi: "VoiceKhata ने सीखे शब्द", en: "Words VoiceKhata learned" },
  learnedHint: { hi: "गलत सुना? एक बार सही कीजिए — अगली बार याद रहेगा।", en: "Misheard? Correct it once and it remembers." },
  tapToSpeak: { hi: "बोलने के लिए टैप करें", en: "Tap to speak" },
  listening: { hi: "मैं सुन रहा हूँ…", en: "I'm listening…" },
  understanding: { hi: "आपकी बात समझ रहा हूँ…", en: "Understanding what you said…" },
  recorded: { hi: "सफलतापूर्वक दर्ज हुआ ✓", en: "Recorded successfully ✓" },
  orType: { hi: "या लिखिए…", en: "or type…" },
  tryThese: { hi: "ये बोलकर देखिए", en: "Try saying" },
  confirm: { hi: "हाँ, पक्का", en: "Confirm" },
  cancel: { hi: "रद्द", en: "Cancel" },
  sayHaan: { hi: "बोलिए \"हाँ\" या \"नहीं\"", en: "Say \"haan\" or \"nahi\"" },
  total: { hi: "कुल", en: "Total" },
  inclGst: { hi: "GST सहित", en: "incl. GST" },
  heard: { hi: "सुना", en: "Heard" },
  pickRetailer: { hi: "दुकान चुनिए", en: "Choose shop" },
  pickProduct: { hi: "सामान चुनिए", en: "Choose product" },
  search: { hi: "खोजिए…", en: "Search…" },
  orderSaved: { hi: "ऑर्डर बन गया", en: "Order created" },
  viewInvoice: { hi: "बिल देखिए", en: "View invoice" },
  sendWhatsApp: { hi: "WhatsApp पर भेजिए", en: "Send on WhatsApp" },
  paymentSaved: { hi: "पेमेंट जमा", en: "Payment recorded" },
  balance: { hi: "बाकी", en: "Balance" },
  recordPayment: { hi: "पेमेंट जमा कीजिए", en: "Record payment" },
  remind: { hi: "याद दिलाइए", en: "Remind" },
  ledger: { hi: "खाता", en: "Ledger" },
  daysPending: { hi: "दिन से बाकी", en: "days pending" },
  lastPaid: { hi: "आखिरी पेमेंट", en: "Last paid" },
  addItem: { hi: "सामान जोड़िए", en: "Add item" },
  newOrder: { hi: "नया ऑर्डर", en: "New order" },
  print: { hi: "प्रिंट / PDF", en: "Print / PDF" },
  settings: { hi: "सेटिंग्स", en: "Settings" },
  resetDemo: { hi: "डेमो डेटा रीसेट", en: "Reset demo data" },
  voiceLang: { hi: "आवाज़ की भाषा", en: "Voice language" },
  learned: { hi: "सीखा हुआ", en: "learned" },
  notSure: { hi: "पक्का नहीं", en: "not sure" },
  unknownRetailer: { hi: "कौनसी दुकान?", en: "Which shop?" },
  unknownProduct: { hi: "कौनसा सामान?", en: "Which product?" },
  didntGet: { hi: "समझ नहीं आया, फिर से बोलिए", en: "Didn't get that, please try again" },
  items: { hi: "आइटम", en: "items" },
  all: { hi: "सब", en: "All" },
  reorderLevel: { hi: "रीऑर्डर लेवल", en: "Reorder level" },
  amount: { hi: "रकम", en: "Amount" },
  save: { hi: "सेव", en: "Save" },
  allDone: { hi: "हो गया", en: "Done" },
  readAloud: { hi: "सुनाइए", en: "Read aloud" },
  noMic: { hi: "इस ब्राउज़र में माइक सपोर्ट नहीं — Chrome खोलिए या नीचे लिखिए।", en: "Voice isn't supported in this browser — use Chrome, or type below." },
} satisfies Record<string, Record<Lang, string>>;

export type TKey = keyof typeof dict;

export function useT() {
  const lang = useStore((s) => s.lang);
  return { lang, t: (k: TKey) => dict[k][lang] };
}
