"use client";

import { Khatu, type KhatuState } from "@/components/Khatu";
import { useT } from "@/lib/i18n";

const STATES: KhatuState[] = ["resting", "idle", "listening", "thinking", "speaking", "happy", "confused"];

// Mascot sheet — handy for the pitch deck and demo video.
export default function MascotPage() {
  const { lang } = useT();
  return (
    <div className="pt-2">
      <h1 className="text-2xl font-extrabold">Khatu</h1>
      <p className="text-sm text-ink-2">{lang === "hi" ? "VoiceKhata का साथी — लाल बही-खाता, कान पर पेंसिल।" : "VoiceKhata's buddy — a red bahi-khata with a munim's pencil."}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STATES.map((s) => (
          <div key={s} className="grid place-items-center rounded-2xl border border-line bg-card py-4">
            <Khatu state={s} size={110} label lang={lang} />
          </div>
        ))}
      </div>
    </div>
  );
}
