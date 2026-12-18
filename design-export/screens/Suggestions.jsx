/* Add to your CSS:
@theme {
  --font-roboto: 'Roboto', sans-serif;
}
*/
import type { CSSProperties } from "react";

export type AppNavProps = {
  style?: CSSProperties;
};

export function AppNav({ style }: AppNavProps) {
  return (
    <div className="relative m-0 p-[12px_24px] font-roboto [border-bottom:1px_solid_rgba(255,255,255,0.06)] flex items-center justify-between gap-4 bg-[rgba(5,5,5,0.85)]" style={{ ...style }}>
      <div className="relative m-0 p-0 font-roboto flex items-center gap-2.5">
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto w-[34px] h-[34px] rounded-[9px] flex items-center justify-center text-[16px] text-[color:#fff] bg-[#dc2626]">▶</div>
        <div className="relative m-0 p-0 font-roboto">
          <div className="whitespace-pre-wrap m-0 p-0 font-roboto font-bold text-[15px]">YouTube Downloader</div>
          <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373]">v2.1.30</div>
        </div>
      </div>
      <div className="relative m-[0_16px] p-0 font-roboto flex-1 max-w-[640px]">
        <div className="relative m-0 p-0 font-roboto flex items-center gap-2">
          <div className="whitespace-pre-wrap m-0 p-[8px_18px] font-roboto flex-1 [border:1px_solid_rgba(255,255,255,0.07)] text-[color:#fff] rounded-[999px] text-[13px] bg-[rgba(255,255,255,0.04)]">Coller une URL YouTube...</div>
          <button className="whitespace-nowrap m-0 p-[8px_18px] font-roboto rounded-[999px] text-[13px] font-semibold [border:none] text-[color:#fff] shadow-[0_8px_20px_rgba(37,99,235,0.25)] bg-[#2563eb]">Télécharger</button>
          <button className="whitespace-nowrap m-0 p-[7px_10px] font-roboto rounded-[999px] text-[13px] font-semibold [border:1px_solid_rgba(255,255,255,0.12)] text-[color:#e5e5e5] bg-[transparent]">📂</button>
        </div>
      </div>
      <div className="relative m-0 p-0 font-roboto w-[120px]"></div>
    </div>
  );
}

export function Frame() {
  return (
    <div className="relative m-0 p-0 font-roboto w-[1280px] h-[800px] text-[color:#f5f5f5] flex flex-col bg-[#050505]">
      <AppNav style={{ padding: "0" }} />
      <div className="relative m-0 p-6 font-roboto flex-1 overflow-hidden">
        <h2 className="whitespace-pre-wrap text-[20px] font-bold m-0 p-0 font-roboto text-[color:#fff]">✨ Suggestions</h2>
        <div className="relative m-[18px_0_20px] p-0 font-roboto flex justify-center gap-2">
          <div className="whitespace-pre-wrap m-0 p-[10px_20px] font-roboto w-[420px] [border:1px_solid_rgba(255,255,255,0.12)] text-[color:#fff] rounded-[999px] text-[13px] bg-[rgba(255,255,255,0.05)]">Rechercher des vidéos sur YouTube... « tutoriel electron »</div>
          <button className="whitespace-pre-wrap m-0 p-[10px_22px] font-roboto [border:none] text-[color:#fff] rounded-[999px] text-[13px] font-semibold bg-[#16a34a]">Rechercher</button>
        </div>
        <div className="relative m-0 p-0 font-roboto grid [grid-template-columns:repeat(4,1fr)] gap-3.5">
          <div className="relative m-0 p-0 font-roboto flex flex-col">
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] overflow-hidden flex flex-col bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto h-[110px] [background-image:linear-gradient(135deg,#334155,#0f172a)] flex items-center justify-center text-[30px]">
                <div className="whitespace-pre-wrap">🎮</div>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-mono absolute left-2 bottom-2 text-[color:#e5e5e5] text-[10px] rounded-[5px] bg-[rgba(0,0,0,0.8)]">21:17</span>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-roboto absolute right-2 bottom-2 [border:1px_solid_#404040] text-[color:#d4d4d4] text-[9px] rounded-[4px] font-semibold bg-[rgba(23,23,23,0.9)]">📦 zip</span>
              </div>
              <div className="relative m-0 p-[10px_12px] font-roboto flex flex-col gap-1.5 flex-1">
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[13px] font-semibold text-[color:#fff] leading-[1.3]">Tutoriel complet : Electron + yt-dlp</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">Code Academy • 92 k vues</div>
              </div>
            </div>
            <button className="whitespace-pre-wrap m-0 p-[8px_0] font-roboto w-full [border:none] text-[color:#fff] rounded-lg text-[12px] font-semibold mt-2 bg-[#059669]">Télécharger</button>
          </div>
          <div className="relative m-0 p-0 font-roboto flex flex-col">
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] overflow-hidden flex flex-col bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto h-[110px] [background-image:linear-gradient(135deg,#334155,#0f172a)] flex items-center justify-center text-[30px]">
                <div className="whitespace-pre-wrap">🎮</div>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-mono absolute left-2 bottom-2 text-[color:#e5e5e5] text-[10px] rounded-[5px] bg-[rgba(0,0,0,0.8)]">48:31</span>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-roboto absolute right-2 bottom-2 [border:1px_solid_#404040] text-[color:#d4d4d4] text-[9px] rounded-[4px] font-semibold bg-[rgba(23,23,23,0.9)]">📦 zip</span>
              </div>
              <div className="relative m-0 p-[10px_12px] font-roboto flex flex-col gap-1.5 flex-1">
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[13px] font-semibold text-[color:#fff] leading-[1.3]">Documentaire nature 4K</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">Arte • 356 k vues</div>
              </div>
            </div>
            <button className="whitespace-pre-wrap m-0 p-[8px_0] font-roboto w-full [border:none] text-[color:#fff] rounded-lg text-[12px] font-semibold mt-2 bg-[#059669]">Télécharger</button>
          </div>
          <div className="relative m-0 p-0 font-roboto flex flex-col">
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] overflow-hidden flex flex-col bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto h-[110px] [background-image:linear-gradient(135deg,#334155,#0f172a)] flex items-center justify-center text-[30px]">
                <div className="whitespace-pre-wrap">🎮</div>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-mono absolute left-2 bottom-2 text-[color:#e5e5e5] text-[10px] rounded-[5px] bg-[rgba(0,0,0,0.8)]">3:52</span>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-roboto absolute right-2 bottom-2 [border:1px_solid_#404040] text-[color:#d4d4d4] text-[9px] rounded-[4px] font-semibold bg-[rgba(23,23,23,0.9)]">📦 zip</span>
              </div>
              <div className="relative m-0 p-[10px_12px] font-roboto flex flex-col gap-1.5 flex-1">
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[13px] font-semibold text-[color:#fff] leading-[1.3]">Clip officiel — Nouveau single</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">Artiste VEVO • 8,4 M vues</div>
              </div>
            </div>
            <button className="whitespace-pre-wrap m-0 p-[8px_0] font-roboto w-full [border:none] text-[color:#fff] rounded-lg text-[12px] font-semibold mt-2 bg-[#059669]">Télécharger</button>
          </div>
          <div className="relative m-0 p-0 font-roboto flex flex-col">
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] overflow-hidden flex flex-col bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto h-[110px] [background-image:linear-gradient(135deg,#334155,#0f172a)] flex items-center justify-center text-[30px]">
                <div className="whitespace-pre-wrap">🎮</div>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-mono absolute left-2 bottom-2 text-[color:#e5e5e5] text-[10px] rounded-[5px] bg-[rgba(0,0,0,0.8)]">9:58</span>
                <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-roboto absolute right-2 bottom-2 [border:1px_solid_#404040] text-[color:#d4d4d4] text-[9px] rounded-[4px] font-semibold bg-[rgba(23,23,23,0.9)]">📦 zip</span>
              </div>
              <div className="relative m-0 p-[10px_12px] font-roboto flex flex-col gap-1.5 flex-1">
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[13px] font-semibold text-[color:#fff] leading-[1.3]">Review tech — le nouveau laptop</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">TechReview • 210 k vues</div>
              </div>
            </div>
            <button className="whitespace-pre-wrap m-0 p-[8px_0] font-roboto w-full [border:none] text-[color:#fff] rounded-lg text-[12px] font-semibold mt-2 bg-[#059669]">Télécharger</button>
          </div>
        </div>
      </div>
    </div>
  );
}

