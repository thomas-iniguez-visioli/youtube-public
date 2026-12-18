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
        <div className="relative m-0 p-0 font-roboto flex gap-6 h-full">
          <div className="relative m-0 p-0 font-roboto [flex:2] flex flex-col gap-3.5 min-w-[0]">
            <div className="relative m-0 p-0 font-roboto w-full [aspect-ratio:16/9] rounded-2xl flex items-center justify-center [border:1px_solid_rgba(255,255,255,0.06)] overflow-hidden shrink-0 bg-[#000]">
              <div className="whitespace-pre-wrap m-0 p-0 font-roboto w-[74px] h-[74px] rounded-[50%] flex items-center justify-center text-[26px] text-[color:#fff] pl-1.5 bg-[rgba(220,38,38,0.95)]">▶</div>
              <div className="absolute m-0 p-[10px_14px] font-roboto left-[0] right-[0] bottom-[0] flex items-center gap-2.5 [background-image:linear-gradient(transparent,_rgba(0,0,0,0.85))] text-[11px] text-[color:#e5e5e5]">
                <span className="whitespace-pre-wrap m-0 p-0 font-roboto">▶</span>
                <span className="whitespace-pre-wrap m-0 p-0 font-roboto">4:47</span>
                <div className="relative m-0 p-0 font-roboto flex-1 h-1 rounded-[2px] bg-[rgba(255,255,255,0.25)]">
                  <div className="absolute m-0 p-0 font-roboto left-[0] top-[0] bottom-[0] w-[38%] rounded-[2px] bg-[#dc2626]"></div>
                </div>
                <span className="whitespace-pre-wrap m-0 p-0 font-roboto">12:04</span>
                <span className="whitespace-pre-wrap m-0 p-0 font-roboto">🔊</span>
                <span className="whitespace-pre-wrap m-0 p-0 font-roboto">⛶</span>
              </div>
            </div>
            <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-xl font-bold text-[color:#fff] leading-[1.3]">Top 10 des jeux de 2026 — le classement complet</div>
            <div className="relative m-0 p-0 font-roboto flex items-center justify-between gap-3">
              <div className="relative m-0 p-0 font-roboto flex items-center gap-2.5 text-[13px] text-[color:#d4d4d4] min-w-[0]">
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto w-9 h-9 rounded-[50%] [background-image:linear-gradient(135deg,#7c3aed,#312e81)] flex items-center justify-center font-bold text-[14px] [border:1px_solid_rgba(255,255,255,0.2)] shrink-0">J</div>
                <div className="relative m-0 p-0 font-roboto">
                  <div className="whitespace-pre-wrap m-0 p-0 font-roboto font-bold text-[color:#fff]">Joueur du Dimanche</div>
                  <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">1,2 M de vues • il y a 3 jours</div>
                </div>
              </div>
              <div className="relative m-0 p-0 font-roboto flex gap-2 shrink-0">
                <button className="whitespace-nowrap m-0 p-[7px_14px] font-roboto rounded-[999px] text-[12px] font-semibold [border:1px_solid_rgba(255,255,255,0.14)] text-[color:#fff] [border-color:transparent] bg-[#059669]">✓ Vu</button>
                <button className="whitespace-nowrap m-0 p-[7px_14px] font-roboto rounded-[999px] text-[12px] font-semibold [border:1px_solid_rgba(255,255,255,0.14)] text-[color:#fff] [border-color:transparent] bg-[#dc2626]">❤ Favori</button>
                <button className="whitespace-nowrap m-0 p-[7px_14px] font-roboto rounded-[999px] text-[12px] font-semibold [border:1px_solid_rgba(255,255,255,0.14)] text-[color:#e5e5e5] bg-[rgba(255,255,255,0.05)]">↗ Partager</button>
                <button className="whitespace-nowrap m-0 p-[7px_14px] font-roboto rounded-[999px] text-[12px] font-semibold [border:1px_solid_rgba(255,255,255,0.14)] text-[color:#e5e5e5] bg-[rgba(255,255,255,0.05)]">+ File</button>
                <button className="whitespace-nowrap m-0 p-[7px_14px] font-roboto rounded-[999px] text-[12px] font-semibold [border:1px_solid_rgba(255,255,255,0.14)] text-[color:#e5e5e5] bg-[rgba(255,255,255,0.05)]">📺 Chaîne</button>
                <button className="whitespace-nowrap m-0 p-[7px_14px] font-roboto rounded-[999px] text-[12px] font-semibold [border:1px_solid_rgba(255,255,255,0.14)] text-[color:#e5e5e5] bg-[rgba(255,255,255,0.05)]">☰ Playlist ▾</button>
              </div>
            </div>
            <div className="relative m-0 p-[14px_16px] font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] bg-[rgba(12,12,12,0.85)]">
              <h3 className="whitespace-pre-wrap text-[13px] font-bold m-0 p-0 font-roboto text-[color:#fff] mb-2">Description</h3>
              <p className="whitespace-pre-wrap m-0 p-0 font-roboto text-xs text-[color:#a3a3a3] leading-[1.6]">Dans ce classement des 10 meilleurs jeux de 2026, on revient sur les sorties qui ont marqué l'année : gameplay, graphismes, et ce qui les rend indispensables. Chapitres : 00:00 intro, 01:12 n°10, 04:47 n°5...</p>
            </div>
          </div>
          <div className="relative m-0 p-0 font-roboto flex-1 flex flex-col gap-2.5 min-w-[0]">
            <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[14px] font-bold text-[color:#fff]">À voir ensuite</div>
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-xl overflow-hidden flex bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto w-[118px] h-[66px] [background-image:linear-gradient(135deg,#065f46,#022c22)] shrink-0"></div>
              <div className="relative m-0 p-[8px_10px] font-roboto min-w-[0]">
                <div className="whitespace-nowrap m-0 p-0 font-roboto text-[11.5px] font-semibold text-[color:#fff] overflow-hidden [text-overflow:ellipsis]">Documentaire nature 4K</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373] mt-0.5">48:31 • Arte • 356 k vues</div>
              </div>
            </div>
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-xl overflow-hidden flex bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto w-[118px] h-[66px] [background-image:linear-gradient(135deg,#9d174d,#500724)] shrink-0"></div>
              <div className="relative m-0 p-[8px_10px] font-roboto min-w-[0]">
                <div className="whitespace-nowrap m-0 p-0 font-roboto text-[11.5px] font-semibold text-[color:#fff] overflow-hidden [text-overflow:ellipsis]">Clip officiel — Nouveau single</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373] mt-0.5">3:52 • Artiste VEVO • 8,4 M vues</div>
              </div>
            </div>
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-xl overflow-hidden flex bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto w-[118px] h-[66px] [background-image:linear-gradient(135deg,#1d4ed8,#172554)] shrink-0"></div>
              <div className="relative m-0 p-[8px_10px] font-roboto min-w-[0]">
                <div className="whitespace-nowrap m-0 p-0 font-roboto text-[11.5px] font-semibold text-[color:#fff] overflow-hidden [text-overflow:ellipsis]">Tutoriel : Electron + yt-dlp</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373] mt-0.5">21:17 • Code Academy • 92 k vues</div>
              </div>
            </div>
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-xl overflow-hidden flex bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto w-[118px] h-[66px] [background-image:linear-gradient(135deg,#b45309,#451a03)] shrink-0"></div>
              <div className="relative m-0 p-[8px_10px] font-roboto min-w-[0]">
                <div className="whitespace-nowrap m-0 p-0 font-roboto text-[11.5px] font-semibold text-[color:#fff] overflow-hidden [text-overflow:ellipsis]">Review tech — le nouveau laptop</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373] mt-0.5">9:58 • TechReview • 210 k vues</div>
              </div>
            </div>
            <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-xl overflow-hidden flex bg-[rgba(12,12,12,0.85)]">
              <div className="relative m-0 p-0 font-roboto w-[118px] h-[66px] [background-image:linear-gradient(135deg,#7c3aed,#312e81)] shrink-0"></div>
              <div className="relative m-0 p-[8px_10px] font-roboto min-w-[0]">
                <div className="whitespace-nowrap m-0 p-0 font-roboto text-[11.5px] font-semibold text-[color:#fff] overflow-hidden [text-overflow:ellipsis]">Podcast #42 — l'IA en 2026</div>
                <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373] mt-0.5">1:02:14 • Radio Lab • 45 k vues</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

